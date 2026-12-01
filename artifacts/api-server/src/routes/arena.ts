import { Router, type IRouter } from "express";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { arenaAgentSettingsTable, arenaEventsTable, arenaMessagesTable, db } from "@workspace/db";
import {
  ClearArenaMessagesParams, GetArenaAgentSettingsParams, GetArenaMessageSpeechParams, GetArenaAgentSettingsResponse, GetArenaOverviewResponse,
  UpdateArenaAgentSettingsBody, UpdateArenaAgentSettingsParams, UpdateArenaAgentSettingsResponse, ListArenaEventsQueryParams, ListArenaEventsResponse,
  ListArenaMessagesParams, ListArenaMessagesResponse, SendArenaMessageBody, SendArenaMessageParams, SendArenaMessageResponse,
} from "@workspace/api-zod";
import { ARENA_AGENTS, ARENA_SOURCES, ArenaError, arenaSpeech, defaultArenaSettings, isArenaVoice, speechText, type ArenaAgentKey, type ArenaSettings, arenaAgent, arenaEngine, gatherArenaContext } from "../lib/arena";
import { officeWorking, planOfficeReply, executeOfficeActions } from "../lib/arena-office";

const router: IRouter = Router();
/** Agents currently processing a request in this server process. */
const working = new Set<string>();
const HISTORY_TURNS = 12;

const iso = (value: Date) => value.toISOString();
async function logEvent(agentKey: string, type: "request" | "lookup" | "reply" | "error" | "settings", title: string, detail = "", durationMs = 0) {
  await db.insert(arenaEventsTable).values({ agentKey, type, title, detail: detail.slice(0, 600), durationMs });
}

async function loadSettings(key: ArenaAgentKey): Promise<ArenaSettings & { updatedAt: string | null }> {
  const [row] = await db.select().from(arenaAgentSettingsTable).where(eq(arenaAgentSettingsTable.agentKey, key));
  const defaults = defaultArenaSettings(key);
  if (!row) return { ...defaults, updatedAt: null };
  const known = ARENA_SOURCES[key].map(source => source.key);
  return {
    enabled: row.enabled,
    responseStyle: row.responseStyle === "detalhada" ? "detalhada" : "objetiva",
    extraInstructions: row.extraInstructions,
    sources: (row.sources ?? defaults.sources).filter(source => known.includes(source)),
    voice: isArenaVoice(row.voice) ? row.voice : defaults.voice,
    autoSpeak: row.autoSpeak,
    updatedAt: iso(row.updatedAt),
  };
}

const settingsResponse = (key: ArenaAgentKey, settings: Awaited<ReturnType<typeof loadSettings>>) => ({
  agentKey: key,
  enabled: settings.enabled,
  responseStyle: settings.responseStyle,
  extraInstructions: settings.extraInstructions,
  sources: ARENA_SOURCES[key].map(source => ({ ...source, enabled: settings.sources.includes(source.key) })),
  voice: settings.voice,
  autoSpeak: settings.autoSpeak,
  updatedAt: settings.updatedAt,
});

router.get("/arena", async (_req, res): Promise<void> => {
  const engine = arenaEngine();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [todayCounts, messageCounts, latest, settingsRows] = await Promise.all([
    db.select({ agentKey: arenaEventsTable.agentKey, count: sql<number>`count(*)` }).from(arenaEventsTable)
      .where(gte(arenaEventsTable.createdAt, startOfDay)).groupBy(arenaEventsTable.agentKey),
    db.select({ agentKey: arenaMessagesTable.agentKey, count: sql<number>`count(*)` }).from(arenaMessagesTable)
      .groupBy(arenaMessagesTable.agentKey),
    db.selectDistinctOn([arenaEventsTable.agentKey]).from(arenaEventsTable)
      .orderBy(arenaEventsTable.agentKey, desc(arenaEventsTable.createdAt)),
    db.select({ agentKey: arenaAgentSettingsTable.agentKey, enabled: arenaAgentSettingsTable.enabled }).from(arenaAgentSettingsTable),
  ]);
  const count = (rows: Array<{ agentKey: string; count: number }>, key: string) => Number(rows.find(row => row.agentKey === key)?.count ?? 0);
  res.json(GetArenaOverviewResponse.parse({
    engine: { configured: engine.configured, source: engine.source, model: engine.model },
    agents: ARENA_AGENTS.map(agent => {
      const last = latest.find(row => row.agentKey === agent.key);
      return {
        key: agent.key, name: agent.name, role: agent.role, personality: agent.personality, area: agent.area,
        status: working.has(agent.key) || officeWorking.has(agent.key) ? "working"
          : settingsRows.find(row => row.agentKey === agent.key)?.enabled === false ? "paused"
          : last?.type === "error" ? "error" : "idle",
        actionsToday: count(todayCounts, agent.key),
        messagesTotal: count(messageCounts, agent.key),
        lastAction: last?.title ?? null,
        lastActionAt: last ? iso(last.createdAt) : null,
      };
    }),
  }));
});

router.get("/arena/events", async (req, res): Promise<void> => {
  const query = ListArenaEventsQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Filtro inválido." }); return; }
  const limit = Math.min(Math.max(query.data.limit, 1), 200);
  const rows = await db.select().from(arenaEventsTable)
    .where(query.data.agentKey ? eq(arenaEventsTable.agentKey, query.data.agentKey) : undefined)
    .orderBy(desc(arenaEventsTable.createdAt)).limit(limit);
  res.json(ListArenaEventsResponse.parse(rows.map(row => ({ ...row, createdAt: iso(row.createdAt) }))));
});

router.get("/arena/agents/:agentKey/messages", async (req, res): Promise<void> => {
  const params = ListArenaMessagesParams.safeParse(req.params);
  if (!params.success || !arenaAgent(params.data.agentKey)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const rows = await db.select().from(arenaMessagesTable)
    .where(eq(arenaMessagesTable.agentKey, params.data.agentKey))
    .orderBy(desc(arenaMessagesTable.createdAt)).limit(100);
  res.json(ListArenaMessagesResponse.parse(rows.reverse().map(row => ({ ...row, createdAt: iso(row.createdAt) }))));
});

router.post("/arena/agents/:agentKey/messages", async (req, res): Promise<void> => {
  const params = SendArenaMessageParams.safeParse(req.params);
  const body = SendArenaMessageBody.safeParse(req.body);
  const agent = params.success ? arenaAgent(params.data.agentKey) : undefined;
  if (!agent) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  if (!body.success || !body.data.message.trim()) { res.status(400).json({ error: "Escreva uma mensagem." }); return; }
  const engine = arenaEngine();
  if (!engine.configured) { res.status(503).json({ error: "Nenhum provedor de IA configurado. Cadastre OPENAI_API_KEY no servidor." }); return; }
  const settings = await loadSettings(agent.key);
  if (!settings.enabled) { res.status(409).json({ error: `${agent.name} está pausado. Ative o agente nas configurações.` }); return; }
  if (working.has(agent.key)) { res.status(409).json({ error: `${agent.name} ainda está respondendo o pedido anterior.` }); return; }

  working.add(agent.key);
  const started = Date.now();
  try {
    const message = body.data.message.trim();
    const history = (await db.select().from(arenaMessagesTable)
      .where(eq(arenaMessagesTable.agentKey, agent.key))
      .orderBy(desc(arenaMessagesTable.createdAt)).limit(HISTORY_TURNS)).reverse();
    await db.insert(arenaMessagesTable).values({ agentKey: agent.key, role: "user", content: message });
    await logEvent(agent.key, "request", "Recebeu um pedido", message);

    const lookupStart = Date.now();
    const context = await gatherArenaContext(agent.key, settings.sources);
    await logEvent(agent.key, "lookup", "Consultou o painel", context.sources.join(" · "), Date.now() - lookupStart);

    const plan = await planOfficeReply(agent.key, message, settings, history);
    const results = await executeOfficeActions(agent.key, message, plan.actions);
    const reply = results.length ? `${plan.reply}\n\nExecutado no sistema:\n${results.map(r => `• ${r}`).join("\n")}` : plan.reply;
    const [saved] = await db.insert(arenaMessagesTable).values({ agentKey: agent.key, role: "assistant", content: reply }).returning();
    await logEvent(agent.key, "reply", "Respondeu", reply, Date.now() - started);
    res.json(SendArenaMessageResponse.parse({ ...saved!, createdAt: iso(saved!.createdAt) }));
  } catch (error) {
    const detail = error instanceof ArenaError ? error.message : "Falha ao processar o pedido.";
    if (!(error instanceof ArenaError)) req.log.error({ err: error }, "arena request failed");
    await logEvent(agent.key, "error", "Não conseguiu responder", detail, Date.now() - started).catch(() => undefined);
    res.status(502).json({ error: detail });
  } finally {
    working.delete(agent.key);
  }
});

router.get("/arena/agents/:agentKey/settings", async (req, res): Promise<void> => {
  const params = GetArenaAgentSettingsParams.safeParse(req.params);
  const agent = params.success ? arenaAgent(params.data.agentKey) : undefined;
  if (!agent) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  res.json(GetArenaAgentSettingsResponse.parse(settingsResponse(agent.key, await loadSettings(agent.key))));
});

router.put("/arena/agents/:agentKey/settings", async (req, res): Promise<void> => {
  const params = UpdateArenaAgentSettingsParams.safeParse(req.params);
  const body = UpdateArenaAgentSettingsBody.safeParse(req.body);
  const agent = params.success ? arenaAgent(params.data.agentKey) : undefined;
  if (!agent) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  if (!body.success) { res.status(400).json({ error: "Confira as configurações do agente." }); return; }
  const known = ARENA_SOURCES[agent.key].map(source => source.key);
  const values = {
    enabled: body.data.enabled,
    responseStyle: body.data.responseStyle,
    extraInstructions: body.data.extraInstructions.trim(),
    sources: known.filter(source => body.data.sources.includes(source)),
    voice: body.data.voice,
    autoSpeak: body.data.autoSpeak,
    updatedAt: new Date(),
  };
  await db.insert(arenaAgentSettingsTable).values({ agentKey: agent.key, ...values })
    .onConflictDoUpdate({ target: arenaAgentSettingsTable.agentKey, set: values });
  await logEvent(agent.key, "settings", values.enabled ? "Configurações atualizadas" : "Agente pausado",
    `${values.sources.length} de ${known.length} fontes liberadas · respostas ${values.responseStyle}`);
  res.json(UpdateArenaAgentSettingsResponse.parse(settingsResponse(agent.key, await loadSettings(agent.key))));
});

router.get("/arena/agents/:agentKey/messages/:messageId/speech", async (req, res): Promise<void> => {
  const params = GetArenaMessageSpeechParams.safeParse(req.params);
  const agent = params.success ? arenaAgent(params.data.agentKey) : undefined;
  if (!params.success || !agent) { res.status(404).json({ error: "Mensagem não encontrada." }); return; }
  const engine = arenaEngine();
  if (!engine.configured) { res.status(503).json({ error: "Nenhum provedor de IA configurado. Cadastre OPENAI_API_KEY no servidor." }); return; }
  const [message] = await db.select().from(arenaMessagesTable).where(and(
    eq(arenaMessagesTable.id, params.data.messageId),
    eq(arenaMessagesTable.agentKey, agent.key),
    eq(arenaMessagesTable.role, "assistant"),
  ));
  if (!message) { res.status(404).json({ error: "Mensagem não encontrada." }); return; }
  const text = speechText(message.content);
  if (!text) { res.status(404).json({ error: "Essa mensagem não tem texto para ler." }); return; }
  try {
    const settings = await loadSettings(agent.key);
    const audio = await arenaSpeech(engine, text, settings.voice);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "private, no-store");
    res.send(audio);
  } catch (error) {
    const detail = error instanceof ArenaError ? error.message : "Falha ao gerar o áudio.";
    if (!(error instanceof ArenaError)) req.log.error({ err: error }, "arena speech failed");
    res.status(502).json({ error: detail });
  }
});

router.delete("/arena/agents/:agentKey/messages", async (req, res): Promise<void> => {
  const params = ClearArenaMessagesParams.safeParse(req.params);
  if (!params.success || !arenaAgent(params.data.agentKey)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  await db.delete(arenaMessagesTable).where(eq(arenaMessagesTable.agentKey, params.data.agentKey));
  res.sendStatus(204);
});

export default router;
