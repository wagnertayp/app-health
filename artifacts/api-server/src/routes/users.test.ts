import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import express from "express";
import cookieParser from "cookie-parser";
import { db, pool, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import {
  GetCurrentAuthUserResponse, CreateUserAccountResponse, CreateRecordResponse, ListRecordsResponse,
  ListCustomersResponse, CreateCustomerResponse,
} from "@workspace/api-zod";

// The real password/session middleware runs against disposable tables, never real accounts.
const schema = `users_test_${randomUUID().replaceAll("-", "")}`;
const bootstrapEmail = "bootstrap@example.invalid";
const password = "isolated-initial-password";
const personalPassword = "isolated-personal-password";
let server: Server | undefined, base: string, adminCookie: string;
let adminId: string;
const accounts: Record<string, { id: string; cookie: string; email: string }> = {};
let accountRole: typeof import("../lib/user-access").accountRole;
let operationalRouteAllowed: typeof import("../lib/user-access").operationalRouteAllowed;

async function request(path: string, method = "GET", data?: unknown, cookie?: string) {
  return fetch(`${base}${path}`, {
    method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
}
function cookie(response: Response) {
  const value = response.headers.get("set-cookie")?.split(";")[0];
  assert.ok(value && value.startsWith("sid="), "successful sign-in sets the secure session cookie");
  return value;
}
async function payload<T>(response: Response, contract: { parse(value: unknown): T }): Promise<T> {
  const body: unknown = await response.json();
  assert.ok(!JSON.stringify(body).includes("passwordHash"), "never serialize password hashes");
  return contract.parse(body);
}
const accountInput = (email: string, role = "collaborator") => ({ email, firstName: "Teste", lastName: "Isolado", role, active: true });
const recordInput = (title: string) => ({
  title, status: "Novo", description: "Teste isolado", responsible: "Equipe de teste", customerId: "", value: 900,
  date: "", endDate: "", priority: "medium", tags: [], metadata: {},
});
before(async () => {
  process.env.AUTH_DRIVER = "local";
  process.env.ADMIN_EMAILS = bootstrapEmail;
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    for (const table of ["users", "sessions", "healthfy_entities"]) {
      await client.query(`CREATE TABLE "${schema}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
    }
    await client.query(`CREATE SEQUENCE "${schema}".entity_sequence`);
    await client.query(`ALTER TABLE "${schema}".healthfy_entities ALTER COLUMN sequence SET DEFAULT nextval('"${schema}".entity_sequence')`);
  } finally { client.release(true); }
  pool.options.options = `-c search_path=${schema}`;
  const { hashPassword } = await import("../lib/auth");
  ({ accountRole, operationalRouteAllowed } = await import("../lib/user-access"));
  const [admin] = await db.insert(usersTable).values({ email: bootstrapEmail, firstName: "Bootstrap", passwordHash: await hashPassword(password) }).returning();
  adminId = admin!.id;
  await db.insert(usersTable).values({ email: "unapproved@example.invalid", passwordHash: await hashPassword(password) });
  const { default: authRouter } = await import("./auth");
  const { default: usersRouter } = await import("./users");
  const { default: recordsRouter } = await import("./records");
  const { default: catalogRouter } = await import("./catalog");
  const { default: entriesRouter } = await import("./customer-entries");
  const { authMiddleware, requireAuthenticated, requireOperationalAccess } = await import("../middlewares/authMiddleware");
  const app = express();
  app.use(express.json(), cookieParser(), authMiddleware);
  app.use(authRouter);
  app.use(requireAuthenticated, requireOperationalAccess);
  app.use(usersRouter, recordsRouter, catalogRouter, entriesRouter);
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}`;
});
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
  await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await pool.end();
});

test("bootstrap allowlist remains explicit; unapproved legacy accounts cannot sign in", async () => {
  assert.equal(accountRole({ email: bootstrapEmail, role: null }), "admin");
  assert.equal(accountRole({ email: "other@example.invalid", role: null }), null);
  assert.equal(accountRole({ email: bootstrapEmail, role: "intern" }), "intern", "explicit demotion beats bootstrap allowlist");
  const denied = await request("/login", "POST", { email: "unapproved@example.invalid", password });
  assert.equal(denied.status, 401);
  assert.equal((await request("/users")).status, 401);
  const login = await request("/login", "POST", { email: bootstrapEmail.toUpperCase(), password });
  assert.equal(login.status, 200);
  adminCookie = cookie(login);
  const { user } = await payload(login, GetCurrentAuthUserResponse);
  assert.ok(user);
  assert.equal(user.role, "admin");
  assert.equal(user.isAdmin, true);
  assert.equal("passwordHash" in user, false);
});

test("admin creates both staff profiles with hashed temporary passwords and normalized unique email", async () => {
  for (const role of ["collaborator", "intern"]) {
    const email = `${role}@example.invalid`;
    const response = await request("/users", "POST", { ...accountInput(email.toUpperCase(), role), password }, adminCookie);
    assert.equal(response.status, 201);
    const account = await payload(response, CreateUserAccountResponse);
    assert.equal(account.email, email);
    assert.equal(account.role, role);
    assert.equal(account.mustChangePassword, true);
    assert.equal("passwordHash" in account, false);
    assert.equal("password" in account, false);
    const [row] = await db.select().from(usersTable).where(eq(usersTable.id, account.id));
    assert.ok(row!.passwordHash?.startsWith("scrypt$"));
    assert.notEqual(row!.passwordHash, password);
    accounts[role] = { id: account.id, email, cookie: "" };
  }
  const duplicate = await request("/users", "POST", { ...accountInput(accounts.intern!.email.toUpperCase()), password }, adminCookie);
  assert.equal(duplicate.status, 409);
  assert.equal((await request("/users", "POST", { ...accountInput("weak@example.invalid"), password: "short" }, adminCookie)).status, 400);
});

test("first login enforces personal password, rotates sessions and permits each operational role", async () => {
  for (const role of ["collaborator", "intern"]) {
    const account = accounts[role]!;
    const login = await request("/login", "POST", { email: account.email, password });
    assert.equal(login.status, 200);
    const temporaryCookie = cookie(login);
    assert.equal((await payload(login, GetCurrentAuthUserResponse)).user?.mustChangePassword, true);
    assert.equal((await request("/customers", "GET", undefined, temporaryCookie)).status, 403);
    assert.equal((await request("/auth/password", "POST", { currentPassword: "wrong", newPassword: personalPassword }, temporaryCookie)).status, 400);
    const changed = await request("/auth/password", "POST", { currentPassword: password, newPassword: personalPassword }, temporaryCookie);
    assert.equal(changed.status, 200);
    // clearSession and the renewed cookie both appear; use the final non-empty sid.
    const cookies = changed.headers.getSetCookie().filter(value => value.startsWith("sid=") && !value.startsWith("sid=;"));
    assert.equal(cookies.length, 1);
    account.cookie = cookies[0]!.split(";")[0]!;
    assert.equal((await payload(changed, GetCurrentAuthUserResponse)).user?.mustChangePassword, false);
    assert.equal((await request("/customers", "GET", undefined, temporaryCookie)).status, 401);
    assert.equal((await request("/customers", "GET", undefined, account.cookie)).status, 200);
    assert.equal((await request("/login", "POST", { email: account.email, password })).status, 401);
    assert.equal((await request("/login", "POST", { email: account.email, password: personalPassword })).status, 200);
  }
});

test("staff cannot bypass finance, user management, system or delete guards with direct requests", async () => {
  for (const account of Object.values(accounts)) {
    for (const path of ["/users", "/invoices", "/overview", "/records/transactions", "/records/contracts", "/products", "/agents", "/arena/office", "/octo/voice/status", "/tracking"]) {
      assert.equal((await request(path, "GET", undefined, account.cookie)).status, 403, path);
    }
    assert.equal((await request("/users", "POST", { ...accountInput("escalation@example.invalid", "admin"), password }, account.cookie)).status, 403);
    assert.equal((await request(`/users/${account.id}`, "PUT", accountInput(account.email, "admin"), account.cookie)).status, 403);
    assert.equal((await request(`/customers/${randomUUID()}`, "DELETE", undefined, account.cookie)).status, 403);
    assert.equal((await request(`/records/projects/${randomUUID()}`, "DELETE", undefined, account.cookie)).status, 403);
  }
  assert.equal(operationalRouteAllowed("GET", "/new-finance-feature"), false);
  assert.equal(operationalRouteAllowed("PATCH", "/customers/x"), false);
  assert.equal(operationalRouteAllowed("GET", "/meetings/config"), true);
});

test("staff edits preserve hidden monetary values and do not return financial metadata", async () => {
  const response = await request("/records/projects", "POST", { ...recordInput("Projeto isolado"), metadata: { tasks: [], budget: 7000 } }, adminCookie);
  assert.equal(response.status, 201);
  const project = await payload(response, CreateRecordResponse);
  for (const account of Object.values(accounts)) {
    const list = await payload(await request("/records/projects", "GET", undefined, account.cookie), ListRecordsResponse);
    const redacted = list.find((row: { id: string }) => row.id === project.id);
    assert.ok(redacted);
    assert.equal(redacted.value, 0);
    assert.equal("budget" in redacted.metadata, false);
    const edited = await request(`/records/projects/${project.id}`, "PUT", { ...recordInput("Projeto atualizado"), value: 1, metadata: { tasks: [], budget: 1 } }, account.cookie);
    assert.equal(edited.status, 200);
    assert.equal((await payload(edited, CreateRecordResponse)).value, 0);
  }
  const stored = await payload(await request("/records/projects", "GET", undefined, adminCookie), ListRecordsResponse);
  assert.equal(stored[0]!.value, 900);
  assert.equal(stored[0]!.metadata.budget, 7000);
});

test("financial entries and their direct file URLs stay inaccessible to operational roles", async () => {
  const { insert } = await import("../lib/healthfy-store");
  const { entity: customer } = await insert("customers", {
    name: "Cliente isolado", email: "", phone: "", document: "", address: "", status: "active", responsible: "", notes: "", hoursLimit: 20,
  });
  const fileId = randomUUID();
  const { entity: entry } = await insert("customerEntries", {
    customerId: customer.id, category: "finance", title: "Dados financeiros", attachments: [{ id: fileId }], attachmentPaths: [],
    content: "", responsible: "", status: "open", priority: "medium", dueDate: "", tags: [], createdBy: "Teste", updatedAt: new Date().toISOString(),
  });
  // Use the real entry kind exported by attachment persistence.
  const { customerEntriesKind } = await import("../lib/customer-attachments");
  assert.equal(customerEntriesKind, "customerEntries");
  for (const account of Object.values(accounts)) {
    const entries = await request(`/customers/${customer.id}/entries`, "GET", undefined, account.cookie);
    assert.equal(entries.status, 200);
    assert.deepEqual(await entries.json(), []);
    assert.equal((await request(`/customers/${customer.id}/entries/${entry.id}/files/${fileId}`, "GET", undefined, account.cookie)).status, 404);
    const finances = { title: "Restrito", category: "finance", content: "", responsible: "", status: "open", priority: "medium", dueDate: "", tags: [], attachmentPaths: [] };
    assert.equal((await request(`/customers/${customer.id}/entries`, "POST", finances, account.cookie)).status, 403);
    assert.equal((await request(`/customers/${customer.id}/entries/${entry.id}`, "PUT", { ...finances, category: "other" }, account.cookie)).status, 403);
    const customerInput = { name: "Cliente editado", email: "", phone: "", document: "", address: "", status: "active", responsible: "", notes: "", hoursLimit: 100 };
    const edited = await request(`/customers/${customer.id}`, "PUT", customerInput, account.cookie);
    assert.equal(edited.status, 200);
    assert.equal("hoursLimit" in await payload(edited, CreateCustomerResponse), false);
  }
  const customers = await payload(await request("/customers", "GET", undefined, adminCookie), ListCustomersResponse);
  assert.equal(customers.find((row: { id: string }) => row.id === customer.id)?.hoursLimit, 20);
});

test("staff can log consumed hours but cannot issue or modify credit hours", async () => {
  const input = { ...recordInput("Crédito isolado"), status: "adicionado", value: 10 };
  const creditResponse = await request("/records/hours", "POST", input, adminCookie);
  assert.equal(creditResponse.status, 201);
  const credit = await payload(creditResponse, CreateRecordResponse);
  for (const account of Object.values(accounts)) {
    assert.equal((await request("/records/hours", "POST", input, account.cookie)).status, 403);
    assert.equal((await request(`/records/hours/${credit.id}`, "PUT", { ...input, status: "registrado" }, account.cookie)).status, 403);
    const logged = await request("/records/hours", "POST", { ...input, status: "registrado", value: 2 }, account.cookie);
    assert.equal(logged.status, 201);
    assert.equal((await payload(logged, CreateRecordResponse)).value, 2);
    const records = await payload(await request("/records/hours", "GET", undefined, account.cookie), ListRecordsResponse);
    assert.ok(!records.some((row: { id: string }) => row.id === credit.id));
  }
});

test("disable, reactivation, role changes and password resets invalidate earlier sessions", async () => {
  const account = accounts.collaborator!;
  const update = async (active: boolean, role = "collaborator") => request(`/users/${account.id}`, "PUT", { ...accountInput(account.email, role), active }, adminCookie);
  assert.equal((await update(false)).status, 200);
  assert.equal((await request("/customers", "GET", undefined, account.cookie)).status, 401);
  assert.equal((await request("/login", "POST", { email: account.email, password: personalPassword })).status, 401);
  assert.equal((await update(true)).status, 200);
  assert.equal((await request("/customers", "GET", undefined, account.cookie)).status, 401);
  const newLogin = await request("/login", "POST", { email: account.email, password: personalPassword });
  account.cookie = cookie(newLogin);
  assert.equal((await update(true, "intern")).status, 200);
  assert.equal((await request("/customers", "GET", undefined, account.cookie)).status, 401);
  const changedLogin = await request("/login", "POST", { email: account.email, password: personalPassword });
  account.cookie = cookie(changedLogin);
  assert.equal((await payload(changedLogin, GetCurrentAuthUserResponse)).user?.role, "intern");
  const reset = await request(`/users/${account.id}/password`, "POST", { password }, adminCookie);
  assert.equal(reset.status, 200);
  assert.equal((await payload(reset, CreateUserAccountResponse)).mustChangePassword, true);
  assert.equal((await request("/customers", "GET", undefined, account.cookie)).status, 401);
  assert.equal((await request("/login", "POST", { email: account.email, password: personalPassword })).status, 401);
  const temporary = await request("/login", "POST", { email: account.email, password });
  assert.equal(temporary.status, 200);
  assert.equal((await payload(temporary, GetCurrentAuthUserResponse)).user?.mustChangePassword, true);
});

test("administrator cannot disable/demote self or reset own password via user management", async () => {
  for (const input of [{ ...accountInput(bootstrapEmail, "admin"), active: false }, accountInput(bootstrapEmail, "intern")]) {
    assert.equal((await request(`/users/${adminId}`, "PUT", input, adminCookie)).status, 409);
  }
  assert.equal((await request(`/users/${adminId}/password`, "POST", { password }, adminCookie)).status, 409);
  assert.equal((await request("/users", "GET", undefined, adminCookie)).status, 200);
});

test("an explicitly created administrator can sign in without changing the bootstrap allowlist", async () => {
  const email = "additional-admin@example.invalid";
  const created = await request("/users", "POST", { ...accountInput(email, "admin"), password }, adminCookie);
  assert.equal(created.status, 201);
  const login = await request("/login", "POST", { email, password });
  assert.equal(login.status, 200);
  const changed = await request("/auth/password", "POST", { currentPassword: password, newPassword: personalPassword }, cookie(login));
  assert.equal(changed.status, 200);
  const newCookie = changed.headers.getSetCookie().find(value => value.startsWith("sid=") && !value.startsWith("sid=;"))!.split(";")[0]!;
  assert.equal((await payload(changed, GetCurrentAuthUserResponse)).user?.isAdmin, true);
  assert.equal((await request("/users", "GET", undefined, newCookie)).status, 200);
  assert.equal(process.env.ADMIN_EMAILS, bootstrapEmail);
});

test("login rate limit rejects repeated incorrect passwords without revealing account existence", async () => {
  for (let i = 0; i < 8; i++) assert.equal((await request("/login", "POST", { email: "absent@example.invalid", password: "wrong" })).status, 401);
  assert.equal((await request("/login", "POST", { email: "absent@example.invalid", password: "wrong" })).status, 429);
});
