import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import express from "express";
import type { Server } from "node:http";
import { TokenVerifier } from "livekit-server-sdk";
import { db, pool, meetingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { meetingsRouter, publicMeetingsRouter } from "./meetings";
import { requireAdmin } from "../middlewares/authMiddleware";
import { MeetingError, livekitConfig, meetingGateway, meetingRoomName } from "../lib/meeting-livekit";
import * as service from "../lib/meetings";
import { CreateMeetingResponse, ListMeetingsResponse, GetPublicMeetingResponse, EndMeetingResponse } from "@workspace/api-zod";

const schema = `meetings_test_${randomUUID().replaceAll("-", "")}`;
let server: Server, base: string;
const closes: string[] = [], creates: string[] = [];
const createStub = async (id: string) => { creates.push(id); };
const closeStub = async (id: string) => { closes.push(id); };

before(async () => {
  // No user's appointments, invitations, LiveKit rooms or secrets are touched.
  const c = await pool.connect();
  try {
    await c.query(`CREATE SCHEMA "${schema}"`);
    await c.query(`CREATE TABLE "${schema}".octo_meetings (LIKE public.octo_meetings INCLUDING ALL)`);
  } finally { c.release(true); }
  pool.options.options = `-c search_path=${schema}`;
  process.env.LIVEKIT_URL = "wss://test.livekit.cloud";
  process.env.LIVEKIT_API_KEY = "test-only-key";
  process.env.LIVEKIT_API_SECRET = "test-only-secret-not-used-outside-this-process";
  meetingGateway.create = createStub;
  meetingGateway.close = closeStub;
  const app = express();
  app.use(express.json());
  app.use(publicMeetingsRouter);
  app.use((req, _res, next) => {
    req.isAuthenticated = (() => req.headers["x-test-admin"] === "yes") as typeof req.isAuthenticated;
    if (req.headers["x-test-admin"] === "yes") req.user = { id: "test", email: "test@example.invalid", isAdmin: true } as Express.User;
    next();
  });
  app.use(requireAdmin);
  app.use(meetingsRouter);
  server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Test server missing address");
  base = `http://127.0.0.1:${addr.port}`;
});
after(async () => {
  await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
  await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
  await pool.end();
});
const input = (title = "Reunião isolada") => ({
  title, description: "Descrição interna que não deve aparecer para o convidado",
  startAt: new Date(Date.now() - 60_000), endAt: new Date(Date.now() + 60 * 60_000),
});
async function request(path: string, method = "GET", data?: unknown, admin = false) {
  return fetch(`${base}${path}`, {
    method, headers: { "Content-Type": "application/json", ...(admin ? { "x-test-admin": "yes" } : {}) },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
}

test("LiveKit config is server-only and rejects insecure URLs", () => {
  assert.equal(livekitConfig({ LIVEKIT_URL: "https://example.invalid", LIVEKIT_API_KEY: "x", LIVEKIT_API_SECRET: "y" }), null);
  assert.equal(livekitConfig({ LIVEKIT_URL: "wss://user:pass@example.invalid", LIVEKIT_API_KEY: "x", LIVEKIT_API_SECRET: "y" }), null);
  assert.ok(livekitConfig({ LIVEKIT_URL: "wss://example.invalid", LIVEKIT_API_KEY: "x", LIVEKIT_API_SECRET: "y" }));
});
test("meeting management and host tokens require admin authentication", async () => {
  assert.equal((await request("/meetings")).status, 401);
  assert.equal((await request("/meetings", "POST", input())).status, 401);
  assert.equal((await request(`/meetings/${randomUUID()}/join`, "POST", { name: "Host" })).status, 401);
  const config = await request("/meetings/config", "GET", undefined, true);
  assert.deepEqual(await config.json(), { configured: true });
});
test("meeting form rejects invalid ranges, blank names and past meetings", async () => {
  for (const body of [
    { ...input(), startAt: "not-a-date" },
    { ...input(), title: " " },
    { ...input(), endAt: new Date(Date.now() - 120_000) },
    { ...input(), endAt: new Date(Date.now() + 25 * 60 * 60_000) },
  ]) assert.equal((await request("/meetings", "POST", body, true)).status, 400);
});
test("meeting creation, editing and listing persist real data", async () => {
  const response = await request("/meetings", "POST", input("Original"), true);
  assert.equal(response.status, 201);
  const m = CreateMeetingResponse.parse(await response.json());
  const update = await request(`/meetings/${m.id}`, "PUT", input("Alterada"), true);
  assert.equal(update.status, 200);
  const list = ListMeetingsResponse.parse(await (await request("/meetings", "GET", undefined, true)).json());
  assert.ok(list.some((row: { id: string; title: string }) => row.id === m.id && row.title === "Alterada"));
  assert.equal((await request("/meetings/not-a-uuid", "DELETE", undefined, true)).status, 400);
});
test("public invitations store only a hash and return no internal fields", async () => {
  const m = await service.createMeeting(input());
  const invite = await service.createInvite(m.id);
  const [stored] = await db.select().from(meetingsTable).where(eq(meetingsTable.id, m.id));
  assert.notEqual(stored!.inviteHash, invite.token);
  assert.equal(stored!.inviteHash, service.hashInvite(invite.token));
  const response = await request("/public/meetings/info", "POST", { inviteToken: invite.token });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const info = GetPublicMeetingResponse.parse(await response.json());
  assert.deepEqual(Object.keys(info).sort(), ["canJoin", "endAt", "startAt", "title"]);
  assert.equal(info.canJoin, true);
});
test("replacing and revoking a link prevent further guest entry", async () => {
  const m = await service.createMeeting(input());
  const first = await service.createInvite(m.id);
  const second = await service.createInvite(m.id);
  assert.equal((await request("/public/meetings/info", "POST", { inviteToken: first.token })).status, 404);
  await service.revokeInvite(m.id);
  assert.equal((await request("/public/meetings/join", "POST", { inviteToken: second.token, name: "Guest" })).status, 404);
});
test("guests cannot enter before the time window or with forged tokens", async () => {
  const m = await service.createMeeting({ ...input(), startAt: new Date(Date.now() + 120 * 60_000), endAt: new Date(Date.now() + 180 * 60_000) });
  const invite = await service.createInvite(m.id);
  assert.equal((await service.publicMeetingInfo(invite.token)).canJoin, false);
  assert.equal((await request("/public/meetings/join", "POST", { inviteToken: invite.token, name: "Guest" })).status, 409);
  assert.equal((await request("/public/meetings/info", "POST", { inviteToken: "x".repeat(43) })).status, 404);
});
test("host and guest JWTs are short-lived and scoped to one room without administrative grants", async () => {
  const m = await service.createMeeting(input());
  const invite = await service.createInvite(m.id);
  const verifier = new TokenVerifier("test-only-key", "test-only-secret-not-used-outside-this-process");
  for (const [host, result] of [
    [true, await service.joinHost(m.id, "Equipe")],
    [false, await service.joinGuest(invite.token, "Cliente")],
  ] as const) {
    const claims = await verifier.verify(result.participantToken);
    assert.equal(claims.video?.room, meetingRoomName(m.id));
    assert.equal(claims.video?.roomJoin, true);
    assert.equal(claims.video?.roomAdmin, false);
    assert.equal(claims.video?.roomCreate, false);
    assert.equal(claims.video?.roomList, false);
    assert.equal(claims.video?.roomRecord, false);
    assert.ok(claims.sub?.startsWith(host ? "staff-" : "guest-"));
    assert.ok((claims.exp! - claims.nbf!) <= 30);
  }
  assert.ok(creates.includes(m.id));
});
test("ending disconnects the provider room and disables links and tokens", async () => {
  const m = await service.createMeeting(input()), invite = await service.createInvite(m.id);
  await service.joinHost(m.id, "Equipe");
  const response = await request(`/meetings/${m.id}/end`, "POST", undefined, true);
  assert.equal(response.status, 200);
  assert.equal(EndMeetingResponse.parse(await response.json()).status, "ended");
  assert.ok(closes.includes(m.id));
  assert.equal((await request("/public/meetings/info", "POST", { inviteToken: invite.token })).status, 404);
  assert.equal((await request(`/meetings/${m.id}/join`, "POST", { name: "Equipe" }, true)).status, 409);
  assert.equal((await request(`/meetings/${m.id}`, "PUT", input(), true)).status, 409);
});
test("provider failure does not falsely mark a room ended or lose its invitation", async () => {
  const m = await service.createMeeting(input()), invite = await service.createInvite(m.id);
  await service.joinHost(m.id, "Equipe");
  meetingGateway.close = async () => { throw new MeetingError(502, "LiveKit indisponível"); };
  try {
    assert.equal((await request(`/meetings/${m.id}/cancel`, "POST", undefined, true)).status, 502);
    assert.equal((await service.publicMeetingInfo(invite.token)).canJoin, true);
  } finally { meetingGateway.close = closeStub; }
});
test("join and end serialize so end cannot miss a concurrently provisioned room", async () => {
  const m = await service.createMeeting(input());
  let started!: () => void, release!: () => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  meetingGateway.create = async () => { started(); await gate; };
  try {
    const join = service.joinHost(m.id, "Equipe");
    await entered;
    const end = service.closeMeeting(m.id, "ended");
    release();
    await join;
    await end;
    assert.ok(closes.includes(m.id));
    await assert.rejects(service.joinHost(m.id, "Equipe"), /encerrada/);
  } finally { meetingGateway.create = createStub; }
});
test("cancel and delete invalidate links without touching other meetings", async () => {
  const m = await service.createMeeting(input()), other = await service.createMeeting(input("Outra"));
  const invite = await service.createInvite(m.id);
  assert.equal((await request(`/meetings/${m.id}/cancel`, "POST", undefined, true)).status, 200);
  assert.equal((await request(`/meetings/${m.id}`, "DELETE", undefined, true)).status, 204);
  await assert.rejects(service.publicMeetingInfo(invite.token));
  assert.ok((await service.listMeetings()).some(row => row.id === other.id));
});
