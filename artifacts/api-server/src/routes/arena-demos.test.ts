import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { after, before, test } from "node:test";
import express from "express";
import { inArray } from "drizzle-orm";
import { arenaDemoCleanupsTable, arenaDemoMessagesTable, arenaDemosTable, db } from "@workspace/db";
import arenaDemosRouter from "./arena-demos";
import publicDemosRouter from "./public-demos";
import demoWebhookRouter from "./demo-webhook";
import { setSharedEvolutionForTests, setDemoSweepScopeForTests, sweepExpiredDemos } from "../lib/arena-demos";
import { logger } from "../lib/logger";

/*
 * OpenAI and Evolution are both replaced by an in-process fetch mock: nothing leaves this machine
 * and no WhatsApp message is ever sent. Every sweep (including list refreshes) is scoped strictly
 * to this suite's IDs and instance identities; existing demos and cleanup jobs are never processed.
 */
const EVO = "http://evolution.test";
const realFetch = globalThis.fetch;
const calls: Array<{ url: string; method: string; body: any }> = [];
let aiReply = "Olá! Aqui é a Bia da Padaria Teste.";
let base = "";
const created: string[] = [];
let closeServer = async () => {};
/** URL fragment → number of upcoming calls that should fail with HTTP 503. */
const failures = new Map<string, number>();
const failNext = (fragment: string, times = 1) => failures.set(fragment, times);

before(async () => {
  setDemoSweepScopeForTests(() => created);
  process.env.OPENAI_API_KEY = "test-key-not-real";
  setSharedEvolutionForTests(async () => ({ baseUrl: EVO, apiKey: "evo-test", publicBaseUrl: "https://painel.test" }));
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("http://127.0.0.1")) return realFetch(input, init);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url, method: init?.method ?? "GET", body });
    for (const [fragment, left] of failures) {
      if (left > 0 && url.includes(fragment)) {
        failures.set(fragment, left - 1);
        return new Response("indisponível", { status: 503 });
      }
    }
    if (url.includes("api.openai.com")) {
      return Response.json({ choices: [{ message: { content: aiReply } }] });
    }
    if (url.startsWith(EVO)) {
      if (url.includes("/instance/connectionState/")) return Response.json({ instance: { state: "connecting" } });
      if (url.includes("/instance/connect/")) return Response.json({ base64: "data:image/png;base64,QR" });
      return Response.json({ ok: true });
    }
    throw new Error(`unexpected outbound request ${url}`);
  }) as typeof fetch;

  const app = express();
  app.use((req, _res, next) => { req.log = logger; next(); });
  app.use("/api/webhooks/demo", express.json(), demoWebhookRouter);
  app.use(express.json());
  app.use("/api", publicDemosRouter);
  app.use("/api", arenaDemosRouter);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  closeServer = () => new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  base = `http://127.0.0.1:${address.port}/api`;
});

after(async () => {
  await closeServer();
  globalThis.fetch = realFetch;
  setSharedEvolutionForTests(undefined);
  if (created.length) {
    const rows = await db.select({ instanceName: arenaDemosTable.instanceName }).from(arenaDemosTable).where(inArray(arenaDemosTable.id, created));
    await db.delete(arenaDemosTable).where(inArray(arenaDemosTable.id, created));
    if (rows.length) await db.delete(arenaDemoCleanupsTable).where(inArray(arenaDemoCleanupsTable.instanceName, rows.map(r => r.instanceName)));
  }
});

const call = async (path: string, method = "GET", body?: unknown) => {
  const res = await realFetch(`${base}${path}`, {
    method, headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : null, text };
};

const company = (name: string) => ({
  companyName: name, segment: "Padaria", offering: "Pães artesanais e bolos sob encomenda",
  audience: "Famílias do bairro", location: "Belém, 7h às 19h", tone: "Acolhedor",
  faqs: [{ question: "Fazem entrega?", answer: "Sim, no bairro, com taxa de R$5." }], website: "",
});

async function createDemo(name: string) {
  const res = await call("/arena/demos", "POST", {
    ...company(name), persona: "Bia, atendente simpática", instructions: "Responda com base nas informações.",
    greeting: "Oi! Sou a Bia.", validityDays: 7,
  });
  assert.equal(res.status, 200);
  created.push(res.json.id);
  return res.json as { id: string; status: string };
}

test("Nico generates persona, instructions and greeting from the form only", async () => {
  aiReply = JSON.stringify({ persona: "Bia, simpática", instructions: ["Cumprimente", "Responda dúvidas"], greeting: "Oi!" });
  calls.length = 0;
  const res = await call("/arena/demos/generate", "POST", company("Padaria Geração"));
  assert.equal(res.status, 200);
  assert.equal(res.json.persona, "Bia, simpática");
  assert.match(res.json.instructions, /Cumprimente\nResponda dúvidas/);
  const prompt = JSON.stringify(calls[0]!.body.messages);
  assert.match(prompt, /Padaria Geração/);
  assert.match(prompt, /Fazem entrega/);

  aiReply = "isto não é json";
  const bad = await call("/arena/demos/generate", "POST", company("Padaria Geração"));
  assert.equal(bad.status, 502);
  assert.match(bad.json.error, /Tente gerar novamente/);
  assert.equal(bad.text.includes("test-key"), false);
});

test("new demos start as drafts and the simulator never calls WhatsApp", async () => {
  const demo = await createDemo("Padaria Simulador");
  assert.equal(demo.status, "draft");
  aiReply = "Temos pão de queijo fresquinho!";
  calls.length = 0;
  const res = await call(`/arena/demos/${demo.id}/simulate`, "POST", { message: "Tem pão de queijo?" });
  assert.equal(res.status, 200);
  assert.equal(res.json.content, "Temos pão de queijo fresquinho!");
  assert.equal(calls.some(c => c.url.startsWith(EVO)), false);
  const conversations = await call(`/arena/demos/${demo.id}/conversations`);
  assert.equal(conversations.json.length, 1);
  assert.equal(conversations.json[0].channel, "simulator");
  assert.equal(conversations.json[0].messages, 2);
});

test("demo webhook replies with the demo persona and rejects wrong tokens", async () => {
  const demo = await createDemo("Padaria Webhook");
  assert.equal((await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" })).status, 200);
  calls.length = 0;
  const connect = await call(`/arena/demos/${demo.id}/whatsapp/connect`, "POST");
  assert.equal(connect.json.status, "connecting");
  assert.equal(connect.json.qrCodeBase64, "data:image/png;base64,QR");
  const webhookCall = calls.find(c => c.url.includes("/webhook/set/"))!;
  const webhookUrl: string = webhookCall.body.webhook.url;
  assert.match(webhookUrl, new RegExp(`^https://painel.test/api/webhooks/demo/${demo.id}/`));
  const token = webhookUrl.split("/").pop()!;

  const event = (id: string, text: string) => ({ data: {
    key: { remoteJid: "5591999990000@s.whatsapp.net", id, fromMe: false }, pushName: "Prospect", message: { conversation: text },
  } });
  const wrong = await realFetch(`${base}/webhooks/demo/${demo.id}/token-errado`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event("m0", "oi")),
  });
  assert.equal(wrong.status, 401);

  aiReply = "Fazemos entrega no bairro!";
  calls.length = 0;
  const hook = (id: string) => realFetch(`${base.replace(/\/api$/, "")}/api/webhooks/demo/${demo.id}/${token}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(event(id, "Vocês entregam?")),
  });
  assert.equal((await hook("m1")).status, 202);
  const ai = calls.find(c => c.url.includes("api.openai.com"))!;
  assert.match(ai.body.messages[0].content, /Padaria Webhook/);
  assert.match(ai.body.messages[0].content, /Bia, atendente simpática/);
  const sent = calls.find(c => c.url.includes("/message/sendText/"))!;
  assert.equal(sent.body.text, "Fazemos entrega no bairro!");
  assert.equal(sent.body.number, "5591999990000");

  calls.length = 0;
  assert.equal(((await (await hook("m1")).json()) as { status: string }).status, "duplicate");
  assert.equal(calls.length, 0);

  await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "paused" });
  calls.length = 0;
  assert.equal(((await (await hook("m2")).json()) as { status: string }).status, "ignored");
  assert.equal(calls.some(c => c.url.includes("/message/sendText/")), false);
});

test("public link works until expired or revoked, and exposes no internal data", async () => {
  const demo = await createDemo("Padaria Link");
  await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" });
  const link = await call(`/arena/demos/${demo.id}/link`, "POST", { validityDays: 7 });
  assert.equal(link.status, 200);
  const token: string = link.json.token;

  const page = await call(`/public/demos/${token}`);
  assert.equal(page.status, 200);
  assert.deepEqual(Object.keys(page.json).sort(), ["companyName", "linkExpiresAt", "segment", "status"]);
  assert.equal(page.json.companyName, "Padaria Link");
  const qr = await call(`/public/demos/${token}/qrcode`, "POST");
  assert.equal(qr.json.status, "waiting");
  assert.equal(qr.text.includes(demo.id), false);
  assert.equal(qr.text.includes("octo-demo-"), false);
  assert.equal(qr.text.includes("evo-test"), false);

  assert.equal((await call(`/public/demos/token-inventado`)).status, 404);

  // revoked
  assert.equal((await call(`/arena/demos/${demo.id}/link`, "DELETE")).status, 204);
  assert.equal((await call(`/public/demos/${token}`)).status, 404);
  assert.equal((await call(`/public/demos/${token}/qrcode`, "POST")).status, 404);

  // expired: a fresh link stops working once its expiry has passed
  const fresh = await call(`/arena/demos/${demo.id}/link`, "POST", { validityDays: 1 });
  assert.equal((await call(`/public/demos/${fresh.json.token}`)).status, 200);
  await db.update(arenaDemosTable).set({ linkExpiresAt: new Date(Date.now() - 1000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  assert.equal((await call(`/public/demos/${fresh.json.token}`)).status, 404);

  // a link never outlives the demo itself
  const renewed = await call(`/arena/demos/${demo.id}/link`, "POST", { validityDays: 30 });
  assert.equal((await call(`/public/demos/${renewed.json.token}`)).status, 200);
  await db.update(arenaDemosTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  assert.equal((await call(`/public/demos/${renewed.json.token}`)).status, 404);
  const list = await call("/arena/demos");
  assert.equal(list.json.find((d: { id: string }) => d.id === demo.id).status, "expired");
});

test("demos are isolated: one demo's conversations and tokens never reach another", async () => {
  const a = await createDemo("Empresa A Isolada");
  const b = await createDemo("Empresa B Isolada");
  for (const demo of [a, b]) await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" });
  aiReply = "Resposta A";
  await call(`/arena/demos/${a.id}/simulate`, "POST", { message: "segredo da empresa A" });

  const convA = (await call(`/arena/demos/${a.id}/conversations`)).json[0];
  assert.equal((await call(`/arena/demos/${b.id}/conversations`)).json.length, 0);
  assert.equal((await call(`/arena/demos/${b.id}/conversations/${convA.id}/messages`)).status, 404);
  assert.equal((await call(`/arena/demos/${b.id}/conversations/${convA.id}`, "DELETE")).status, 404);

  calls.length = 0;
  aiReply = "Resposta B";
  await call(`/arena/demos/${b.id}/simulate`, "POST", { message: "oi" });
  const prompt = JSON.stringify(calls.find(c => c.url.includes("api.openai.com"))!.body.messages);
  assert.equal(prompt.includes("segredo da empresa A"), false);
  assert.equal(prompt.includes("Empresa A Isolada"), false);

  // webhook token of A cannot deliver messages to B
  calls.length = 0;
  await call(`/arena/demos/${a.id}/whatsapp/connect`, "POST");
  const tokenA = String(calls.find(c => c.url.includes("/webhook/set/"))!.body.webhook.url).split("/").pop();
  const cross = await realFetch(`${base}/webhooks/demo/${b.id}/${tokenA}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: { key: { remoteJid: "5591@s.whatsapp.net", id: "x", fromMe: false }, message: { conversation: "oi" } } }),
  });
  assert.equal(cross.status, 401);

  // links are per demo
  const linkA = (await call(`/arena/demos/${a.id}/link`, "POST", { validityDays: 7 })).json.token;
  assert.equal((await call(`/public/demos/${linkA}`)).json.companyName, "Empresa A Isolada");

  // deleting a conversation removes only that one
  assert.equal((await call(`/arena/demos/${a.id}/conversations/${convA.id}`, "DELETE")).status, 204);
  assert.equal((await call(`/arena/demos/${b.id}/conversations`)).json.length, 1);
});

test("deleting a demo removes its own WhatsApp instance", async () => {
  const demo = await createDemo("Padaria Exclusão");
  await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" });
  await call(`/arena/demos/${demo.id}/whatsapp/connect`, "POST");
  calls.length = 0;
  assert.equal((await call(`/arena/demos/${demo.id}`, "DELETE")).status, 204);
  assert.ok(calls.some(c => c.method === "DELETE" && c.url.includes("/instance/logout/octo-demo-")));
  assert.ok(calls.some(c => c.method === "DELETE" && c.url.includes("/instance/delete/octo-demo-")));
  assert.equal((await call(`/arena/demos/${demo.id}`)).status, 404);
});

async function connectedDemo(name: string) {
  const demo = await createDemo(name);
  await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" });
  calls.length = 0;
  await call(`/arena/demos/${demo.id}/whatsapp/connect`, "POST");
  const url = String(calls.find(c => c.url.includes("/webhook/set/"))?.body.webhook.url ?? "");
  const [row] = await db.select().from(arenaDemosTable).where(inArray(arenaDemosTable.id, [demo.id]));
  return { demo, token: url.split("/").pop()!, instanceName: row!.instanceName };
}

const pendingCleanup = async (instanceName: string) =>
  (await db.select().from(arenaDemoCleanupsTable).where(inArray(arenaDemoCleanupsTable.instanceName, [instanceName]))).length > 0;

test("a failed instance removal is retried until Evolution confirms it, even after the demo is deleted", async () => {
  const { demo, instanceName } = await connectedDemo("Padaria Limpeza");
  failNext("/instance/delete/", 1);
  assert.equal((await call(`/arena/demos/${demo.id}`, "DELETE")).status, 204);
  assert.equal(await pendingCleanup(instanceName), true);

  calls.length = 0;
  await sweepExpiredDemos();
  assert.ok(calls.some(c => c.method === "DELETE" && c.url.endsWith(`/instance/delete/${instanceName}`)));
  assert.equal(await pendingCleanup(instanceName), false);
});

test("an expired demo is disabled locally at once and its instance removal survives provider outages", async () => {
  const { demo, token, instanceName } = await connectedDemo("Padaria Expirada");
  await db.update(arenaDemosTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  failNext("/instance/delete/", 2);
  await sweepExpiredDemos();
  assert.equal(await pendingCleanup(instanceName), true);
  const hook = await realFetch(`${base}/webhooks/demo/${demo.id}/${token}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: { key: { remoteJid: "5591000@s.whatsapp.net", id: "exp-1", fromMe: false }, message: { conversation: "oi" } } }),
  });
  assert.equal(hook.status, 401);
  await sweepExpiredDemos();
  await sweepExpiredDemos();
  assert.equal(await pendingCleanup(instanceName), false);
});

test("a half-provisioned instance (webhook setup failed) is still tracked and removed", async () => {
  const demo = await createDemo("Padaria Parcial");
  await call(`/arena/demos/${demo.id}/status`, "PUT", { status: "active" });
  failNext("/webhook/set/", 1);
  const res = await call(`/arena/demos/${demo.id}/whatsapp/connect`, "POST");
  assert.equal(res.json.status, "error");
  const [row] = await db.select().from(arenaDemosTable).where(inArray(arenaDemosTable.id, [demo.id]));
  assert.equal(row!.instanceCreated, true);
  calls.length = 0;
  await call(`/arena/demos/${demo.id}`, "DELETE");
  assert.ok(calls.some(c => c.url.endsWith(`/instance/delete/${row!.instanceName}`)));
  assert.equal(await pendingCleanup(row!.instanceName), false);
});

test("webhook retries resume after AI or WhatsApp failures and deliver exactly one reply", async () => {
  const { demo, token } = await connectedDemo("Padaria Retentativa");
  const send = (id: string) => realFetch(`${base}/webhooks/demo/${demo.id}/${token}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: { key: { remoteJid: "5591888@s.whatsapp.net", id, fromMe: false }, message: { conversation: "Qual o horário?" } } }),
  });
  const delivered = () => calls.filter(c => c.url.includes("/message/sendText/")).length;
  const history = async () => db.select().from(arenaDemoMessagesTable).where(inArray(arenaDemoMessagesTable.demoId, [demo.id]));

  // AI fails first: nothing sent, nothing stored as a reply; the retry completes it.
  aiReply = "Abrimos às 7h.";
  calls.length = 0;
  failNext("api.openai.com", 1);
  assert.equal((await send("r1")).status, 500);
  assert.equal(delivered(), 0);
  assert.equal((await history()).filter(m => m.role === "assistant").length, 0);
  assert.equal((await send("r1")).status, 202);
  assert.equal(delivered(), 1);

  // WhatsApp send fails: the reply is not shown as sent; the retry delivers it once.
  calls.length = 0;
  failNext("/message/sendText/", 1);
  assert.equal((await send("r2")).status, 500);
  assert.equal((await history()).filter(m => m.role === "assistant").length, 1);
  assert.equal((await send("r2")).status, 202);
  assert.equal((await send("r2")).status, 202);
  assert.equal(delivered(), 2); // one failed attempt + one success, the third call is a duplicate
  const rows = await history();
  assert.equal(rows.filter(m => m.role === "assistant").length, 2);
  assert.ok(rows.filter(m => m.role === "user").every(m => m.replyStatus === "replied"));
});

test("renewal provisions a fresh identity while removal of the expired instance remains pending", async () => {
  const { demo, instanceName: oldName } = await connectedDemo("Padaria Renovação");
  await db.update(arenaDemosTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  failNext("/instance/delete/", 2);
  await sweepExpiredDemos();
  assert.equal(await pendingCleanup(oldName), true);
  await db.update(arenaDemosTable).set({ expiresAt: new Date(Date.now() + 86400_000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  await call(`/arena/demos/${demo.id}/whatsapp/connect`, "POST");
  const [fresh] = await db.select().from(arenaDemosTable).where(inArray(arenaDemosTable.id, [demo.id]));
  assert.notEqual(fresh!.instanceName, oldName);
  calls.length = 0;
  await sweepExpiredDemos();
  assert.ok(calls.some(c => c.url.endsWith(`/instance/delete/${oldName}`)));
  assert.ok(!calls.some(c => c.url.endsWith(`/instance/delete/${fresh!.instanceName}`)));
});

test("mocked sweeps and list refresh leave unrelated demo and cleanup records untouched", async () => {
  const { demo, instanceName } = await connectedDemo("Padaria Escopo Sentinela");
  await db.update(arenaDemosTable).set({ expiresAt: new Date(Date.now() - 1000) }).where(inArray(arenaDemosTable.id, [demo.id]));
  const unrelatedName = `unrelated-test-${demo.id}`;
  await db.insert(arenaDemoCleanupsTable).values({ instanceName: unrelatedName });
  setDemoSweepScopeForTests(() => created.filter(id => id !== demo.id));
  try {
    calls.length = 0;
    await sweepExpiredDemos();
    await call("/arena/demos");
    const [row] = await db.select().from(arenaDemosTable).where(inArray(arenaDemosTable.id, [demo.id]));
    assert.equal(row!.instanceCreated, true);
    assert.equal(await pendingCleanup(unrelatedName), true);
    assert.ok(!calls.some(c => c.url.includes(instanceName) || c.url.includes(unrelatedName)));
  } finally {
    setDemoSweepScopeForTests(() => created);
    await db.delete(arenaDemoCleanupsTable).where(inArray(arenaDemoCleanupsTable.instanceName, [unrelatedName]));
  }
});
