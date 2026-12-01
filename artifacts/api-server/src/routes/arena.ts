import { Router, type IRouter } from "express";
import { desc, eq, gte, sql } from "drizzle-orm";
import { arenaEventsTable, arenaMessagesTable, db } from "@workspace/db";
import {
  ClearArenaMessagesParams, GetArenaOverviewResponse, ListArenaEventsQueryParams, ListArenaEventsResponse,
  ListArenaMessagesParams, ListArenaMessagesResponse, SendArenaMessageBody, SendArenaMessageParams, SendArenaMessageResponse,
} from "@workspace/api-zod";
import { ARENA_AGENTS, ArenaError, arenaAgent, arenaComplete, arenaEngine, arenaSystemPrompt, gatherArenaContext } from "../lib/arena";

const router: IRouter = Router();
/** Agents currently processing a request in this server process. */
const working = new Set<string>();
const HISTORY_TURNS = 12;

const iso = (value: Date) => value.toISOString();
async function logEvent(agentKey: string, type: "request" | "lookup" | "reply" | "error", title: string, detail = "", durationMs = 0) {
  await db.insert(arenaEventsTable).values({ agentKey, type, title, detail: detail.slice(0, 600), durationMs });
}

router.get("/arena", async (_req, res): Promise<void> => {
  const engine = arenaEngine();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [todayCounts, messageCounts, latest] = await Promise.all([
    db.select({ agentKey: arenaEventsTable.agentKey, count: sql<number>`count(*)` }).from(arenaEventsTable)
      .where(gte(arenaEventsTable.createdAt, startOfDay)).groupBy(arenaEventsTable.agentKey),
    db.select({ agentKey: arenaMessagesTable.agentKey, count: sql<number>`count(*)` }).from(arenaMessagesTable)
      .groupBy(arenaMessagesTable.agentKey),
    db.selectDistinctOn([arenaEventsTable.agentKey]).from(arenaEventsTable)
      .orderBy(arenaEventsTable.agentKey, desc(arenaEventsTable.createdAt)),
  ]);
  const count = (rows: Array<{ agentKey: string; count: number }>, key: string) => Number(rows.find(row => row.agentKey === key)?.count ?? 0);
  res.json(GetArenaOverviewResponse.parse({
    engine: { configured: engine.configured, source: engine.source, model: engine.model },
    agents: ARENA_AGENTS.map(agent => {
      const last = latest.find(row => row.agentKey === agent.key);
      return {
        key: agent.key, name: agent.name, role: agent.role, personality: agent.personality, area: agent.area,
        status: working.has(agent.key) ? "working" : last?.type === "error" ? "error" : "idle",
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
    const context = await gatherArenaContext(agent.key);
    await logEvent(agent.key, "lookup", "Consultou o painel", context.sources.join(" · "), Date.now() - lookupStart);

    const reply = await arenaComplete(engine, [
      { role: "system", content: arenaSystemPrompt(agent, context) },
      ...history.map(row => ({ role: row.role === "assistant" ? "assistant" as const : "user" as const, content: row.content })),
      { role: "user", content: message },
    ]);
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

router.delete("/arena/agents/:agentKey/messages", async (req, res): Promise<void> => {
  const params = ClearArenaMessagesParams.safeParse(req.params);
  if (!params.success || !arenaAgent(params.data.agentKey)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  await db.delete(arenaMessagesTable).where(eq(arenaMessagesTable.agentKey, params.data.agentKey));
  res.sendStatus(204);
});

export default router;
