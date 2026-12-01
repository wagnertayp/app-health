import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import {
  agentConversationsTable, agentExecutionsTable, agentKnowledgeTable,
  agentMessagesTable, db, healthfyEntities,
} from "@workspace/db";
import {
  ConfigureAgentWebhookParams, ConfigureAgentWebhookResponse, ConnectAgentWhatsappParams,
  ConnectAgentWhatsappResponse, CreateAgentKnowledgeBody, CreateAgentKnowledgeParams,
  CreateAgentKnowledgeResponse, DeleteAgentConversationParams, DeleteAgentKnowledgeParams,
  DeleteAgentKnowledgeResponse, DeleteAgentConversationResponse, DisconnectAgentWhatsappParams,
  DisconnectAgentWhatsappResponse, GetAgentConfigurationParams, GetAgentConfigurationResponse,
  GetAgentMetricsParams, GetAgentMetricsResponse, GetSharedEvolutionSettingsResponse,
  ListAgentConversationsParams, ListAgentConversationsResponse, ListAgentKnowledgeParams,
  ListAgentKnowledgeResponse, ListAgentMessagesParams, ListAgentMessagesResponse,
  SimulateAgentConversationBody, SimulateAgentConversationParams, SimulateAgentConversationResponse,
  TestAgentEvolutionConnectionParams, TestAgentEvolutionConnectionResponse,
  TestAgentOpenAiConnectionParams, TestAgentOpenAiConnectionResponse, UpdateAgentConfigurationBody,
  UpdateAgentConfigurationParams, UpdateAgentConfigurationResponse, UpdateAgentConversationBody,
  UpdateAgentConversationParams, UpdateAgentConversationResponse, UpdateAgentCredentialsBody,
  UpdateAgentCredentialsParams, UpdateAgentCredentialsResponse, UpdateSharedEvolutionSettingsBody,
  UpdateSharedEvolutionSettingsResponse,
} from "@workspace/api-zod";
import { activity, isUuid } from "../lib/healthfy-store";
import {
  agentConfigFromRecord, agentScopeKey, credentialStatus, getAgent,
  getCredential, getProviderConfig, hasCredential, removeCredential, saveAgentConfig,
  saveCredential, saveProviderConfig, SHARED_SCOPE_KEY,
} from "../lib/agent-config";
import { isCredentialEncryptionConfigured, hashWebhookToken, newWebhookToken } from "../lib/agent-security";
import {
  connectEvolutionInstance, disconnectEvolutionInstance, setEvolutionWebhook, testEvolutionConnection,
} from "../lib/agent-evolution";
import { askOpenAi, testOpenAiConnection } from "../lib/agent-openai";
import {
  buildAgentSystemPrompt, estimateAgentCost, evolutionSettingsFor, selectRelevantKnowledge,
} from "../lib/agent-messaging";

const router: IRouter = Router();

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

async function currentConfig(agentId: string) {
  const agent = await getAgent(agentId);
  if (!agent) return null;
  return { agent, config: agentConfigFromRecord(agent) };
}

async function configurationResponse(agentId: string) {
  const result = await currentConfig(agentId);
  if (!result) return null;
  const { agent, config } = result;
  const [credentials, sharedProvider, agentProvider] = await Promise.all([
    credentialStatus(agentId, config),
    getProviderConfig(SHARED_SCOPE_KEY, "evolution"),
    getProviderConfig(agentScopeKey(agentId), "evolution"),
  ]);
  const provider = config.instanceMode === "shared" ? sharedProvider : agentProvider;
  const publicBaseUrl = String(
    config.publicBaseUrl || (config.instanceMode === "shared" ? sharedProvider.publicBaseUrl : ""),
  );
  const webhookConfigured = Boolean(agentProvider.webhookTokenHash);
  const rawStatus = String(agentProvider.status ?? provider.status ?? (credentials.evolutionConfigured ? "unknown" : "not_configured"));
  const evolutionStatus = ["unknown", "connected", "disconnected", "not_configured", "error"].includes(rawStatus)
    ? rawStatus
    : "unknown";
  return GetAgentConfigurationResponse.parse({
    agentId,
    config,
    credentials: { ...credentials, encryptionConfigured: isCredentialEncryptionConfigured() },
    evolutionStatus,
    webhookUrl: webhookConfigured && publicBaseUrl
      ? `${publicBaseUrl.replace(/\/+$/, "")}/api/webhooks/evolution/${agentId}/[token-protegido]`
      : null,
  });
}

router.get("/agents/shared/evolution", async (_req, res): Promise<void> => {
  const [settings, apiKeyConfigured] = await Promise.all([
    getProviderConfig(SHARED_SCOPE_KEY, "evolution"),
    hasCredential(SHARED_SCOPE_KEY, "evolution"),
  ]);
  res.json(GetSharedEvolutionSettingsResponse.parse({
    baseUrl: String(settings.baseUrl ?? ""),
    instanceName: String(settings.instanceName ?? ""),
    publicBaseUrl: String(settings.publicBaseUrl ?? ""),
    apiKeyConfigured,
    encryptionConfigured: isCredentialEncryptionConfigured(),
    status: settings.status ?? "unknown",
  }));
});

router.put("/agents/shared/evolution", async (req, res): Promise<void> => {
  const parsed = UpdateSharedEvolutionSettingsBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Confira os dados da conexão compartilhada." }); return; }
  if (parsed.data.clearApiKey && process.env.EVOLUTION_API_KEY?.trim()) {
    res.status(409).json({ error: "Existe uma chave Evolution configurada nos Secrets do projeto. Remova EVOLUTION_API_KEY nos Secrets para desativar essa chave." }); return;
  }
  for (const value of [parsed.data.baseUrl, parsed.data.publicBaseUrl]) {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    } catch {
      res.status(400).json({ error: "Informe URLs válidas usando HTTP ou HTTPS." }); return;
    }
  }
  if (parsed.data.apiKey?.trim() && !isCredentialEncryptionConfigured()) {
    res.status(503).json({ error: "Configure AGENT_CREDENTIALS_ENCRYPTION_KEY como segredo do servidor antes de salvar credenciais." }); return;
  }
  const configuredAgents = await db.select({ data: healthfyEntities.data })
    .from(healthfyEntities).where(eq(healthfyEntities.kind, "agents"));
  const sharedInstanceNames = configuredAgents.flatMap(({ data }) => {
    const recordData = data && typeof data === "object" ? data as Record<string, unknown> : {};
    const metadata = recordData.metadata && typeof recordData.metadata === "object"
      ? recordData.metadata as Record<string, unknown>
      : {};
    const saved = metadata.agentConfig && typeof metadata.agentConfig === "object"
      ? metadata.agentConfig as Record<string, unknown>
      : {};
    if (saved.instanceMode !== "shared") return [];
    return [String(saved.evolutionInstanceName ?? "").trim() || parsed.data.instanceName];
  });
  if (new Set(sharedInstanceNames).size !== sharedInstanceNames.length) {
    res.status(409).json({ error: "Os agentes que usam esta conexão precisam ter nomes de instância diferentes." }); return;
  }
  const { apiKey, clearApiKey, ...settings } = parsed.data;
  await saveProviderConfig(SHARED_SCOPE_KEY, null, "evolution", { ...settings, status: "unknown" });
  if (apiKey?.trim()) await saveCredential(SHARED_SCOPE_KEY, null, "evolution", apiKey.trim());
  if (clearApiKey) await removeCredential(SHARED_SCOPE_KEY, "evolution");
  res.json(UpdateSharedEvolutionSettingsResponse.parse({
    ...settings,
    apiKeyConfigured: await hasCredential(SHARED_SCOPE_KEY, "evolution"),
    encryptionConfigured: isCredentialEncryptionConfigured(),
    status: "unknown",
  }));
});

router.get("/agents/:agentId/configuration", async (req, res): Promise<void> => {
  const params = GetAgentConfigurationParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const response = await configurationResponse(params.data.agentId);
  if (!response) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  res.json(response);
});

router.put("/agents/:agentId/configuration", async (req, res): Promise<void> => {
  const params = UpdateAgentConfigurationParams.safeParse(req.params);
  const body = UpdateAgentConfigurationBody.safeParse(req.body);
  if (!params.success || !body.success || !isUuid(req.params.agentId)) {
    res.status(400).json({ error: "Confira a configuração do agente." }); return;
  }
  const agent = await getAgent(params.data.agentId);
  if (!agent) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const config = body.data;
  if (config.instanceMode === "dedicated" && config.evolutionBaseUrl.trim()) {
    try {
      const url = new URL(config.evolutionBaseUrl);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    } catch {
      res.status(400).json({ error: "Informe uma URL HTTP ou HTTPS válida para a Evolution API." }); return;
    }
  }
  if (config.publicBaseUrl.trim()) {
    try {
      const url = new URL(config.publicBaseUrl);
      if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    } catch {
      res.status(400).json({ error: "Informe a URL pública do servidor usando HTTP ou HTTPS." }); return;
    }
  }
  if (config.instanceMode === "shared") {
    const shared = await getProviderConfig(SHARED_SCOPE_KEY, "evolution");
    if (!shared.baseUrl || !shared.instanceName || !await hasCredential(SHARED_SCOPE_KEY, "evolution")) {
      res.status(409).json({ error: "Configure a conexão Evolution compartilhada antes de vinculá-la." }); return;
    }
    const instanceName = config.evolutionInstanceName.trim() || String(shared.instanceName);
    const otherAgents = await db.select({
      id: healthfyEntities.id,
      data: healthfyEntities.data,
    }).from(healthfyEntities).where(eq(healthfyEntities.kind, "agents"));
    const duplicate = otherAgents.find((other) => {
      if (other.id === agent.id) return false;
      const recordData = other.data && typeof other.data === "object" ? other.data as Record<string, unknown> : {};
      const metadata = recordData.metadata && typeof recordData.metadata === "object"
        ? recordData.metadata as Record<string, unknown>
        : {};
      const saved = metadata.agentConfig && typeof metadata.agentConfig === "object"
        ? metadata.agentConfig as Record<string, unknown>
        : {};
      return saved.instanceMode === "shared"
        && (String(saved.evolutionInstanceName ?? "").trim() || String(shared.instanceName)) === instanceName;
    });
    if (duplicate) {
      res.status(409).json({ error: "Cada agente conectado à API compartilhada precisa de um nome de instância próprio." }); return;
    }
  }
  const previousConfig = agentConfigFromRecord(agent);
  const evolutionChanged = previousConfig.instanceMode !== config.instanceMode
    || previousConfig.evolutionBaseUrl !== config.evolutionBaseUrl
    || previousConfig.evolutionInstanceName !== config.evolutionInstanceName
    || previousConfig.publicBaseUrl !== config.publicBaseUrl;
  await saveAgentConfig(agent, config);
  if (evolutionChanged) {
    const provider = await getProviderConfig(agentScopeKey(agent.id), "evolution");
    await saveProviderConfig(agentScopeKey(agent.id), agent.id, "evolution", {
      ...provider,
      status: "unknown",
      webhookTokenHash: "",
      webhookConfigured: false,
    });
  }
  await activity("Configuração do agente atualizada", agent.title, "agents", agent.id);
  const response = await configurationResponse(agent.id);
  if (!response) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  res.json(UpdateAgentConfigurationResponse.parse(response));
});

router.put("/agents/:agentId/credentials", async (req, res): Promise<void> => {
  const params = UpdateAgentCredentialsParams.safeParse(req.params);
  const body = UpdateAgentCredentialsBody.safeParse(req.body);
  if (!params.success || !body.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "Confira as credenciais." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  if ((body.data.openAiKey?.trim() || body.data.evolutionApiKey?.trim()) && !isCredentialEncryptionConfigured()) {
    res.status(503).json({ error: "Configure AGENT_CREDENTIALS_ENCRYPTION_KEY como segredo do servidor antes de salvar credenciais." }); return;
  }
  if (result.config.instanceMode === "shared" && body.data.evolutionApiKey?.trim()) {
    res.status(400).json({ error: "A chave Evolution compartilhada deve ser salva na seção de conexão compartilhada." }); return;
  }
  const scope = agentScopeKey(params.data.agentId);
  if (body.data.openAiKey?.trim()) await saveCredential(scope, params.data.agentId, "openai", body.data.openAiKey.trim());
  if (body.data.evolutionApiKey?.trim()) await saveCredential(scope, params.data.agentId, "evolution", body.data.evolutionApiKey.trim());
  if (body.data.clearOpenAiKey) await removeCredential(scope, "openai");
  if (body.data.clearEvolutionApiKey) await removeCredential(scope, "evolution");
  if (body.data.evolutionApiKey?.trim() || body.data.clearEvolutionApiKey) {
    const providerScope = result.config.instanceMode === "shared" ? SHARED_SCOPE_KEY : scope;
    const provider = await getProviderConfig(providerScope, "evolution");
    await saveProviderConfig(
      providerScope,
      result.config.instanceMode === "shared" ? null : params.data.agentId,
      "evolution",
      { ...provider, status: "unknown" },
    );
  }
  const status = await credentialStatus(params.data.agentId, result.config);
  res.json(UpdateAgentCredentialsResponse.parse({ ...status, encryptionConfigured: isCredentialEncryptionConfigured() }));
});

router.post("/agents/:agentId/connections/openai/test", async (req, res): Promise<void> => {
  const params = TestAgentOpenAiConnectionParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const key = await getCredential(agentScopeKey(params.data.agentId), "openai");
  let connected = false;
  let message = "Configure uma chave OpenAI criptografada para testar a conexão.";
  if (key) {
    try { await testOpenAiConnection(key); connected = true; message = "Conexão OpenAI confirmada."; }
    catch (error) { message = error instanceof Error ? error.message : "Falha ao conectar à OpenAI."; }
  }
  res.json(TestAgentOpenAiConnectionResponse.parse({ connected, message, checkedAt: new Date().toISOString() }));
});

router.post("/agents/:agentId/connections/evolution/test", async (req, res): Promise<void> => {
  const params = TestAgentEvolutionConnectionParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const settings = await evolutionSettingsFor(result.agent, result.config);
  let connected = false;
  let message = "Configure URL, instância e chave da Evolution API para testar a conexão.";
  if (settings) {
    try {
      const state = await testEvolutionConnection(settings);
      connected = true;
      const status = state === "open" ? "connected" : state === "close" || state === "closed" ? "disconnected" : "unknown";
      message = status === "connected"
        ? "API disponível e WhatsApp conectado."
        : `API disponível, estado do WhatsApp: ${state}.`;
      const providerScope = result.config.instanceMode === "shared" ? SHARED_SCOPE_KEY : agentScopeKey(params.data.agentId);
      const current = await getProviderConfig(providerScope, "evolution");
      await saveProviderConfig(providerScope, result.config.instanceMode === "shared" ? null : params.data.agentId, "evolution", { ...current, status, lastTestAt: new Date().toISOString() });
      const agentProvider = await getProviderConfig(agentScopeKey(params.data.agentId), "evolution");
      await saveProviderConfig(agentScopeKey(params.data.agentId), params.data.agentId, "evolution", { ...agentProvider, status, lastTestAt: new Date().toISOString() });
    } catch (error) {
      message = error instanceof Error ? error.message : "Falha ao conectar à Evolution API.";
      const current = await getProviderConfig(agentScopeKey(params.data.agentId), "evolution");
      await saveProviderConfig(agentScopeKey(params.data.agentId), params.data.agentId, "evolution", { ...current, status: "error" });
    }
  }
  res.json(TestAgentEvolutionConnectionResponse.parse({ connected, message, checkedAt: new Date().toISOString() }));
});

router.post("/agents/:agentId/whatsapp/connect", async (req, res): Promise<void> => {
  const params = ConnectAgentWhatsappParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const settings = await evolutionSettingsFor(result.agent, result.config);
  if (!settings) {
    res.json(ConnectAgentWhatsappResponse.parse({ status: "error", qrCodeBase64: null, message: "Configure a conexão Evolution API antes de conectar o WhatsApp." })); return;
  }
  try {
    const connection = await connectEvolutionInstance(settings);
    const current = await getProviderConfig(agentScopeKey(params.data.agentId), "evolution");
    await saveProviderConfig(agentScopeKey(params.data.agentId), params.data.agentId, "evolution", {
      ...current, status: connection.status === "connected" ? "connected" : "unknown",
    });
    res.json(ConnectAgentWhatsappResponse.parse({
      ...connection,
      message: connection.qrCodeBase64 ? "Leia o QR Code no WhatsApp para conectar." : "Instância solicitada; confira o estado de conexão.",
    }));
  } catch (error) {
    res.json(ConnectAgentWhatsappResponse.parse({ status: "error", qrCodeBase64: null, message: error instanceof Error ? error.message : "Falha ao conectar." }));
  }
});

router.post("/agents/:agentId/whatsapp/disconnect", async (req, res): Promise<void> => {
  const params = DisconnectAgentWhatsappParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const settings = await evolutionSettingsFor(result.agent, result.config);
  if (!settings) {
    res.json(DisconnectAgentWhatsappResponse.parse({ status: "error", qrCodeBase64: null, message: "Configure a conexão Evolution API primeiro." })); return;
  }
  try {
    await disconnectEvolutionInstance(settings);
    const current = await getProviderConfig(agentScopeKey(params.data.agentId), "evolution");
    await saveProviderConfig(agentScopeKey(params.data.agentId), params.data.agentId, "evolution", { ...current, status: "disconnected" });
    res.json(DisconnectAgentWhatsappResponse.parse({ status: "disconnected", qrCodeBase64: null, message: "WhatsApp desconectado." }));
  } catch (error) {
    res.json(DisconnectAgentWhatsappResponse.parse({ status: "error", qrCodeBase64: null, message: error instanceof Error ? error.message : "Falha ao desconectar." }));
  }
});

router.put("/agents/:agentId/whatsapp/webhook", async (req, res): Promise<void> => {
  const params = ConfigureAgentWebhookParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const settings = await evolutionSettingsFor(result.agent, result.config);
  if (!settings || !settings.publicBaseUrl) {
    res.json(ConfigureAgentWebhookResponse.parse({ configured: false, webhookUrl: "", message: "Configure a conexão e a URL pública do servidor primeiro." })); return;
  }
  const token = newWebhookToken();
  const url = `${settings.publicBaseUrl.replace(/\/+$/, "")}/api/webhooks/evolution/${params.data.agentId}/${token}`;
  try {
    await setEvolutionWebhook(settings, url);
    const scope = agentScopeKey(params.data.agentId);
    const current = await getProviderConfig(scope, "evolution");
    await saveProviderConfig(scope, params.data.agentId, "evolution", {
      ...current,
      webhookTokenHash: hashWebhookToken(token),
      webhookConfigured: true,
    });
    res.json(ConfigureAgentWebhookResponse.parse({
      configured: true,
      webhookUrl: `${settings.publicBaseUrl.replace(/\/+$/, "")}/api/webhooks/evolution/${params.data.agentId}/[token-protegido]`,
      message: "Webhook configurado na Evolution API.",
    }));
  } catch (error) {
    res.json(ConfigureAgentWebhookResponse.parse({ configured: false, webhookUrl: "", message: error instanceof Error ? error.message : "Falha ao configurar webhook." }));
  }
});

async function pruneExpiredConversations(agentId: string, days: number) {
  if (days <= 0) return;
  const before = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  await db.delete(agentConversationsTable)
    .where(and(eq(agentConversationsTable.agentId, agentId), sql`${agentConversationsTable.lastMessageAt} < ${before}`));
}

router.get("/agents/:agentId/conversations", async (req, res): Promise<void> => {
  const params = ListAgentConversationsParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  await pruneExpiredConversations(params.data.agentId, result.config.memoryRetentionDays);
  const rows = await db.select().from(agentConversationsTable)
    .where(eq(agentConversationsTable.agentId, params.data.agentId))
    .orderBy(desc(agentConversationsTable.lastMessageAt)).limit(100);
  res.json(ListAgentConversationsResponse.parse(rows.map(row => ({
    ...row,
    lastMessageAt: iso(row.lastMessageAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }))));
});

router.get("/agents/:agentId/conversations/:conversationId/messages", async (req, res): Promise<void> => {
  const params = ListAgentMessagesParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId) || !isUuid(req.params.conversationId)) { res.status(400).json({ error: "ID de conversa inválido." }); return; }
  const [conversation] = await db.select({ id: agentConversationsTable.id }).from(agentConversationsTable)
    .where(and(eq(agentConversationsTable.id, params.data.conversationId), eq(agentConversationsTable.agentId, params.data.agentId)));
  if (!conversation) { res.status(404).json({ error: "Conversa não encontrada." }); return; }
  const rows = await db.select().from(agentMessagesTable)
    .where(eq(agentMessagesTable.conversationId, params.data.conversationId))
    .orderBy(asc(agentMessagesTable.createdAt)).limit(200);
  res.json(ListAgentMessagesResponse.parse(rows.map(row => ({ ...row, createdAt: iso(row.createdAt) }))));
});

router.patch("/agents/:agentId/conversations/:conversationId", async (req, res): Promise<void> => {
  const params = UpdateAgentConversationParams.safeParse(req.params);
  const body = UpdateAgentConversationBody.safeParse(req.body);
  if (!params.success || !body.success || !isUuid(req.params.agentId) || !isUuid(req.params.conversationId)) {
    res.status(400).json({ error: "Confira o estado da conversa." }); return;
  }
  const [row] = await db.select().from(agentConversationsTable)
    .where(and(eq(agentConversationsTable.id, params.data.conversationId), eq(agentConversationsTable.agentId, params.data.agentId)));
  if (!row) { res.status(404).json({ error: "Conversa não encontrada." }); return; }
  if (body.data.status === "handoff") {
    const config = agentConfigFromRecord((await getAgent(params.data.agentId))!);
    if (!config.capabilities.humanHandoff) {
      res.status(409).json({ error: "Ative a transferência humana nas capacidades deste agente primeiro." }); return;
    }
  }
  const [updated] = await db.update(agentConversationsTable).set({ ...body.data, updatedAt: new Date() })
    .where(eq(agentConversationsTable.id, row.id)).returning();
  res.json(UpdateAgentConversationResponse.parse({
    ...updated,
    lastMessageAt: iso(updated!.lastMessageAt),
    createdAt: iso(updated!.createdAt),
    updatedAt: iso(updated!.updatedAt),
  }));
});

router.delete("/agents/:agentId/conversations/:conversationId", async (req, res): Promise<void> => {
  const params = DeleteAgentConversationParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId) || !isUuid(req.params.conversationId)) { res.status(400).json({ error: "ID de conversa inválido." }); return; }
  const [row] = await db.delete(agentConversationsTable)
    .where(and(eq(agentConversationsTable.id, params.data.conversationId), eq(agentConversationsTable.agentId, params.data.agentId)))
    .returning({ id: agentConversationsTable.id });
  if (!row) { res.status(404).json({ error: "Conversa não encontrada." }); return; }
  res.sendStatus(204);
});

router.post("/agents/:agentId/simulate", async (req, res): Promise<void> => {
  const params = SimulateAgentConversationParams.safeParse(req.params);
  const body = SimulateAgentConversationBody.safeParse(req.body);
  if (!params.success || !body.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "Confira a mensagem de teste." }); return; }
  const result = await currentConfig(params.data.agentId);
  if (!result) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const apiKey = await getCredential(agentScopeKey(params.data.agentId), "openai");
  if (!apiKey) {
    res.status(503).json({ error: "Configure uma credencial OpenAI antes de testar o agente." }); return;
  }
  const knowledge = result.config.capabilities.useKnowledgeBase
    ? await db.select({ title: agentKnowledgeTable.title, content: agentKnowledgeTable.content })
      .from(agentKnowledgeTable).where(eq(agentKnowledgeTable.agentId, params.data.agentId)).limit(40)
    : [];
  const prompt = buildAgentSystemPrompt(result.agent, result.config, {}, selectRelevantKnowledge(knowledge, body.data.message));
  const messages = [
    { role: "system" as const, content: prompt },
    ...body.data.history.map(turn => ({ role: turn.role, content: turn.content })),
    { role: "user" as const, content: body.data.message },
  ];
  try {
    const reply = await askOpenAi(apiKey, result.config, messages);
    res.json(SimulateAgentConversationResponse.parse({
      reply: reply.text,
      tokensInput: reply.tokensInput,
      tokensOutput: reply.tokensOutput,
      estimatedCost: estimateAgentCost(result.config, reply.tokensInput, reply.tokensOutput),
    }));
  } catch (error) {
    res.status(502).json({ error: error instanceof Error ? error.message : "Falha ao testar o agente." });
  }
});

router.get("/agents/:agentId/metrics", async (req, res): Promise<void> => {
  const params = GetAgentMetricsParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  if (!await getAgent(params.data.agentId)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const [messageStats] = await db.select({
    received: sql<number>`count(*) filter (where ${agentMessagesTable.direction} = 'inbound')`,
    responded: sql<number>`count(*) filter (where ${agentMessagesTable.direction} = 'outbound')`,
  }).from(agentMessagesTable).where(eq(agentMessagesTable.agentId, params.data.agentId));
  const [conversationStats] = await db.select({
    open: sql<number>`count(*) filter (where ${agentConversationsTable.status} <> 'closed')`,
  }).from(agentConversationsTable).where(eq(agentConversationsTable.agentId, params.data.agentId));
  const [executionStats] = await db.select({
    cost: sql<number>`coalesce(sum(${agentExecutionsTable.estimatedCost}), 0)`,
    errors: sql<number>`count(*) filter (where ${agentExecutionsTable.status} = 'error')`,
    tokensUsed: sql<number>`coalesce(sum(${agentExecutionsTable.tokensInput} + ${agentExecutionsTable.tokensOutput}), 0)`,
  }).from(agentExecutionsTable).where(eq(agentExecutionsTable.agentId, params.data.agentId));
  const runs = await db.select().from(agentExecutionsTable)
    .where(eq(agentExecutionsTable.agentId, params.data.agentId))
    .orderBy(desc(agentExecutionsTable.createdAt)).limit(20);
  res.json(GetAgentMetricsResponse.parse({
    received: Number(messageStats?.received ?? 0),
    responded: Number(messageStats?.responded ?? 0),
    conversationsOpen: Number(conversationStats?.open ?? 0),
    tokensUsed: Number(executionStats?.tokensUsed ?? 0),
    estimatedCost: Number(executionStats?.cost ?? 0),
    errors: Number(executionStats?.errors ?? 0),
    executions: runs.map(run => ({
      ...run,
      createdAt: iso(run.createdAt),
    })),
  }));
});

router.get("/agents/:agentId/knowledge", async (req, res): Promise<void> => {
  const params = ListAgentKnowledgeParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "ID de agente inválido." }); return; }
  if (!await getAgent(params.data.agentId)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const rows = await db.select().from(agentKnowledgeTable)
    .where(eq(agentKnowledgeTable.agentId, params.data.agentId))
    .orderBy(desc(agentKnowledgeTable.updatedAt)).limit(100);
  res.json(ListAgentKnowledgeResponse.parse(rows.map(row => ({
    ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
  }))));
});

router.post("/agents/:agentId/knowledge", async (req, res): Promise<void> => {
  const params = CreateAgentKnowledgeParams.safeParse(req.params);
  const body = CreateAgentKnowledgeBody.safeParse(req.body);
  if (!params.success || !body.success || !isUuid(req.params.agentId)) { res.status(400).json({ error: "Confira o conteúdo da base de conhecimento." }); return; }
  if (!await getAgent(params.data.agentId)) { res.status(404).json({ error: "Agente não encontrado." }); return; }
  const [row] = await db.insert(agentKnowledgeTable).values({
    agentId: params.data.agentId,
    title: body.data.title.trim(),
    content: body.data.content.trim(),
  }).returning();
  res.status(201).json(CreateAgentKnowledgeResponse.parse({
    ...row!, createdAt: iso(row!.createdAt), updatedAt: iso(row!.updatedAt),
  }));
});

router.delete("/agents/:agentId/knowledge/:knowledgeId", async (req, res): Promise<void> => {
  const params = DeleteAgentKnowledgeParams.safeParse(req.params);
  if (!params.success || !isUuid(req.params.agentId) || !isUuid(req.params.knowledgeId)) { res.status(400).json({ error: "ID de conteúdo inválido." }); return; }
  const [row] = await db.delete(agentKnowledgeTable)
    .where(and(eq(agentKnowledgeTable.id, params.data.knowledgeId), eq(agentKnowledgeTable.agentId, params.data.agentId)))
    .returning({ id: agentKnowledgeTable.id });
  if (!row) { res.status(404).json({ error: "Conteúdo não encontrado." }); return; }
  res.sendStatus(204);
});

export default router;
