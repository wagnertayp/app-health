import { Router, type IRouter, type Response } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { arenaDemoConversationsTable, arenaDemoMessagesTable, arenaDemosTable, db } from "@workspace/db";
import {
  ConnectArenaDemoWhatsappParams, ConnectArenaDemoWhatsappResponse, CreateArenaDemoBody, CreateArenaDemoLinkBody,
  CreateArenaDemoLinkParams, CreateArenaDemoLinkResponse, CreateArenaDemoResponse, DeleteArenaDemoConversationParams,
  DeleteArenaDemoParams, DisconnectArenaDemoWhatsappParams, DisconnectArenaDemoWhatsappResponse, GenerateArenaDemoBody,
  GenerateArenaDemoResponse, GetArenaDemoParams, GetArenaDemoResponse, GetArenaDemoWhatsappStateParams,
  GetArenaDemoWhatsappStateResponse, ListArenaDemoConversationsParams, ListArenaDemoConversationsResponse,
  ListArenaDemoMessagesParams, ListArenaDemoMessagesResponse, ListArenaDemosResponse, RevokeArenaDemoLinkParams,
  SetArenaDemoStatusBody, SetArenaDemoStatusParams, SetArenaDemoStatusResponse, SimulateArenaDemoBody,
  SimulateArenaDemoParams, SimulateArenaDemoResponse, UpdateArenaDemoBody, UpdateArenaDemoParams, UpdateArenaDemoResponse,
} from "@workspace/api-zod";
import { hashWebhookToken, newWebhookToken } from "../lib/agent-security";
import { ArenaError } from "../lib/arena";
import {
  connectDemo, conversationCounts, demoEvolutionSettings, demoStatus, disconnectDemo, expiryFromDays, generateDemoDraft,
  isExpired, linkActive, newDemoIdentity, orderedMessages, refreshDemoState, replyAsDemo, sweepExpiredDemos,
  teardownDemoInstance, upsertConversation, type Demo,
} from "../lib/arena-demos";

const router: IRouter = Router();
const iso = (value: Date) => value.toISOString();
const SIMULATOR_CONTACT = "painel-simulador";

async function loadDemo(id: string) {
  const [demo] = await db.select().from(arenaDemosTable).where(eq(arenaDemosTable.id, id));
  return demo;
}

async function demoResponse(demo: Demo) {
  return {
    id: demo.id, companyName: demo.companyName, segment: demo.segment, offering: demo.offering, audience: demo.audience,
    location: demo.location, tone: demo.tone, faqs: demo.faqs, website: demo.website, persona: demo.persona,
    instructions: demo.instructions, greeting: demo.greeting, status: demoStatus(demo),
    whatsappStatus: demo.whatsappStatus, createdAt: iso(demo.createdAt), updatedAt: iso(demo.updatedAt),
    expiresAt: iso(demo.expiresAt),
    link: { active: linkActive(demo), expiresAt: linkActive(demo) && demo.linkExpiresAt ? iso(demo.linkExpiresAt) : null },
    evolutionReady: Boolean(await demoEvolutionSettings(demo)),
  };
}

const notFound = (res: Response) => res.status(404).json({ error: "Agente demonstrativo não encontrado." });
const arenaFailure = (res: Response, error: unknown, fallback: string) =>
  res.status(502).json({ error: error instanceof ArenaError ? error.message : fallback });

type Faq = { question: string; answer: string };
function cleanCompany<T extends object>(data: T & { faqs: Faq[] }): T & { faqs: Faq[] } {
  const trimmed = Object.fromEntries(Object.entries(data as Record<string, unknown>).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
  const faqs = data.faqs.map((faq: Faq) => ({ question: faq.question.trim(), answer: faq.answer.trim() })).filter(faq => faq.question && faq.answer);
  return { ...(trimmed as T), faqs };
}

router.get("/arena/demos", async (_req, res): Promise<void> => {
  await sweepExpiredDemos().catch(() => undefined);
  const [rows, counts] = await Promise.all([
    db.select().from(arenaDemosTable).orderBy(desc(arenaDemosTable.createdAt)),
    conversationCounts(),
  ]);
  res.json(ListArenaDemosResponse.parse(rows.map(demo => ({
    id: demo.id, companyName: demo.companyName, segment: demo.segment, status: demoStatus(demo),
    whatsappStatus: demo.whatsappStatus, createdAt: iso(demo.createdAt), expiresAt: iso(demo.expiresAt),
    conversations: Number(counts.find(row => row.demoId === demo.id)?.count ?? 0),
    link: { active: linkActive(demo), expiresAt: linkActive(demo) && demo.linkExpiresAt ? iso(demo.linkExpiresAt) : null },
  }))));
});

router.post("/arena/demos/generate", async (req, res): Promise<void> => {
  const body = GenerateArenaDemoBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Preencha nome da empresa, segmento e o que ela oferece." }); return; }
  try {
    res.json(GenerateArenaDemoResponse.parse(await generateDemoDraft(cleanCompany(body.data))));
  } catch (error) {
    if (!(error instanceof ArenaError)) req.log.error({ err: error }, "demo generation failed");
    arenaFailure(res, error, "Não foi possível gerar o agente.");
  }
});

router.post("/arena/demos", async (req, res): Promise<void> => {
  const body = CreateArenaDemoBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Confira os dados do agente demonstrativo." }); return; }
  const { validityDays, ...data } = cleanCompany(body.data);
  const [demo] = await db.insert(arenaDemosTable).values({
    ...newDemoIdentity(), ...data, status: "draft", expiresAt: expiryFromDays(validityDays),
  }).returning();
  res.json(CreateArenaDemoResponse.parse(await demoResponse(demo!)));
});

router.get("/arena/demos/:demoId", async (req, res): Promise<void> => {
  const params = GetArenaDemoParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  res.json(GetArenaDemoResponse.parse(await demoResponse(demo)));
});

router.put("/arena/demos/:demoId", async (req, res): Promise<void> => {
  const params = UpdateArenaDemoParams.safeParse(req.params);
  const body = UpdateArenaDemoBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Confira os dados do agente demonstrativo." }); return; }
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  const { validityDays, ...data } = cleanCompany(body.data);
  // validity counts from today, so editing also renews an expired demo
  const [saved] = await db.update(arenaDemosTable)
    .set({ ...data, expiresAt: expiryFromDays(validityDays), updatedAt: new Date() })
    .where(eq(arenaDemosTable.id, demo.id)).returning();
  res.json(UpdateArenaDemoResponse.parse(await demoResponse(saved!)));
});

router.put("/arena/demos/:demoId/status", async (req, res): Promise<void> => {
  const params = SetArenaDemoStatusParams.safeParse(req.params);
  const body = SetArenaDemoStatusBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Status inválido." }); return; }
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  if (body.data.status === "active" && isExpired(demo)) {
    res.status(409).json({ error: "Este teste expirou. Edite e defina uma nova validade para reativar." }); return;
  }
  const [saved] = await db.update(arenaDemosTable).set({ status: body.data.status, updatedAt: new Date() })
    .where(eq(arenaDemosTable.id, demo.id)).returning();
  res.json(SetArenaDemoStatusResponse.parse(await demoResponse(saved!)));
});

router.delete("/arena/demos/:demoId", async (req, res): Promise<void> => {
  const params = DeleteArenaDemoParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  await teardownDemoInstance(demo);
  await db.delete(arenaDemosTable).where(eq(arenaDemosTable.id, demo.id));
  res.sendStatus(204);
});

router.post("/arena/demos/:demoId/simulate", async (req, res): Promise<void> => {
  const params = SimulateArenaDemoParams.safeParse(req.params);
  const body = SimulateArenaDemoBody.safeParse(req.body);
  if (!body.success || !body.data.message.trim()) { res.status(400).json({ error: "Escreva uma mensagem." }); return; }
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  const conversation = await upsertConversation(demo.id, "simulator", SIMULATOR_CONTACT, "Simulador do painel");
  await db.insert(arenaDemoMessagesTable).values({ demoId: demo.id, conversationId: conversation.id, role: "user", content: body.data.message.trim() });
  try {
    const reply = await replyAsDemo(demo, conversation.id);
    res.json(SimulateArenaDemoResponse.parse({ ...reply, createdAt: iso(reply.createdAt) }));
  } catch (error) {
    if (!(error instanceof ArenaError)) req.log.error({ err: error }, "demo simulation failed");
    arenaFailure(res, error, "O agente não conseguiu responder.");
  }
});

router.get("/arena/demos/:demoId/conversations", async (req, res): Promise<void> => {
  const params = ListArenaDemoConversationsParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  const rows = await db.select({
    id: arenaDemoConversationsTable.id, channel: arenaDemoConversationsTable.channel,
    contactName: arenaDemoConversationsTable.contactName, lastMessageAt: arenaDemoConversationsTable.lastMessageAt,
    messages: sql<number>`(select count(*) from arena_demo_messages m where m.conversation_id = "arena_demo_conversations"."id")`,
  }).from(arenaDemoConversationsTable).where(eq(arenaDemoConversationsTable.demoId, demo.id))
    .orderBy(desc(arenaDemoConversationsTable.lastMessageAt));
  res.json(ListArenaDemoConversationsResponse.parse(rows.map(row => ({ ...row, messages: Number(row.messages), lastMessageAt: iso(row.lastMessageAt) }))));
});

async function ownedConversation(demoId: string, conversationId: string) {
  const [row] = await db.select().from(arenaDemoConversationsTable)
    .where(and(eq(arenaDemoConversationsTable.id, conversationId), eq(arenaDemoConversationsTable.demoId, demoId)));
  return row;
}

router.get("/arena/demos/:demoId/conversations/:conversationId/messages", async (req, res): Promise<void> => {
  const params = ListArenaDemoMessagesParams.safeParse(req.params);
  const conversation = params.success ? await ownedConversation(params.data.demoId, params.data.conversationId) : undefined;
  if (!conversation) { res.status(404).json({ error: "Conversa não encontrada." }); return; }
  const rows = await orderedMessages(conversation.id);
  res.json(ListArenaDemoMessagesResponse.parse(rows.map(row => ({ ...row, createdAt: iso(row.createdAt) }))));
});

router.delete("/arena/demos/:demoId/conversations/:conversationId", async (req, res): Promise<void> => {
  const params = DeleteArenaDemoConversationParams.safeParse(req.params);
  const conversation = params.success ? await ownedConversation(params.data.demoId, params.data.conversationId) : undefined;
  if (!conversation) { res.status(404).json({ error: "Conversa não encontrada." }); return; }
  await db.delete(arenaDemoConversationsTable).where(eq(arenaDemoConversationsTable.id, conversation.id));
  res.sendStatus(204);
});

router.post("/arena/demos/:demoId/whatsapp/connect", async (req, res): Promise<void> => {
  const params = ConnectArenaDemoWhatsappParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  if (isExpired(demo)) { res.status(409).json({ error: "Este teste expirou. Renove a validade antes de conectar." }); return; }
  if (demo.status !== "active") { res.status(409).json({ error: "Ative o teste antes de conectar o WhatsApp." }); return; }
  res.json(ConnectArenaDemoWhatsappResponse.parse(await connectDemo(demo)));
});

router.get("/arena/demos/:demoId/whatsapp/state", async (req, res): Promise<void> => {
  const params = GetArenaDemoWhatsappStateParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  res.json(GetArenaDemoWhatsappStateResponse.parse({ ...await refreshDemoState(demo), qrCodeBase64: null }));
});

router.post("/arena/demos/:demoId/whatsapp/disconnect", async (req, res): Promise<void> => {
  const params = DisconnectArenaDemoWhatsappParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  res.json(DisconnectArenaDemoWhatsappResponse.parse({ ...await disconnectDemo(demo), qrCodeBase64: null }));
});

router.post("/arena/demos/:demoId/link", async (req, res): Promise<void> => {
  const params = CreateArenaDemoLinkParams.safeParse(req.params);
  const body = CreateArenaDemoLinkBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Escolha a validade do link (1 a 30 dias)." }); return; }
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  if (isExpired(demo)) { res.status(409).json({ error: "Este teste expirou. Renove a validade antes de gerar um link." }); return; }
  const token = newWebhookToken();
  const requested = expiryFromDays(body.data.validityDays);
  // a link never outlives the demo itself
  const expiresAt = requested > demo.expiresAt ? demo.expiresAt : requested;
  await db.update(arenaDemosTable).set({
    linkTokenHash: hashWebhookToken(token), linkExpiresAt: expiresAt, linkRevokedAt: null, updatedAt: new Date(),
  }).where(eq(arenaDemosTable.id, demo.id));
  res.setHeader("Cache-Control", "no-store");
  res.json(CreateArenaDemoLinkResponse.parse({ token, expiresAt: iso(expiresAt) }));
});

router.delete("/arena/demos/:demoId/link", async (req, res): Promise<void> => {
  const params = RevokeArenaDemoLinkParams.safeParse(req.params);
  const demo = params.success ? await loadDemo(params.data.demoId) : undefined;
  if (!demo) { notFound(res); return; }
  await db.update(arenaDemosTable).set({ linkRevokedAt: new Date(), updatedAt: new Date() }).where(eq(arenaDemosTable.id, demo.id));
  res.sendStatus(204);
});

export default router;
