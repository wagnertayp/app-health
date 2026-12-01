import { and, eq } from "drizzle-orm";
import { agentCredentialsTable, agentProviderConfigsTable, db } from "@workspace/db";
import { UpdateAgentConfigurationBody, type AgentConfiguration } from "@workspace/api-zod";
import { decryptAgentSecret, encryptAgentSecret } from "./agent-security";
import { find, replace, type Entity } from "./healthfy-store";
import { evolutionEnvironment } from "./evolution-environment";

export type AgentRecord = Entity & {
  kind: string;
  title: string;
  status: string;
  description: string;
  responsible: string;
  customerId: string;
  value: number;
  date: string;
  endDate: string;
  priority: string;
  tags: string[];
  metadata: Record<string, unknown>;
};

export type AgentConfig = AgentConfiguration;

export const defaultAgentConfig: AgentConfig = {
  identity: "",
  role: "",
  personality: "",
  instructions: "",
  model: "gpt-4o-mini",
  temperature: 0.7,
  maxTokens: 1000,
  capabilities: {
    autoReply: false,
    transcribeAudio: false,
    replyWithAudio: false,
    analyzeImages: false,
    analyzeDocuments: false,
    reactToMessages: false,
    conversationMemory: true,
    humanHandoff: true,
    useKnowledgeBase: false,
    sendFiles: false,
  },
  memoryRetentionDays: 180,
  instanceMode: "dedicated",
  evolutionBaseUrl: "",
  evolutionInstanceName: "",
  publicBaseUrl: "",
  inputCostPerMillion: 0,
  outputCostPerMillion: 0,
};

export async function getAgent(agentId: string): Promise<AgentRecord | undefined> {
  const agent = await find<AgentRecord>("agents", agentId);
  return agent?.kind === "agents" ? agent : undefined;
}

export function agentConfigFromRecord(agent: AgentRecord): AgentConfig {
  const metadata = agent.metadata ?? {};
  const saved = metadata.agentConfig;
  const legacy = {
    role: metadata.role,
    instructions: metadata.instructions,
  };
  const parsed = UpdateAgentConfigurationBody.safeParse({
    ...defaultAgentConfig,
    ...legacy,
    ...(saved && typeof saved === "object" ? saved : {}),
  });
  return parsed.success ? parsed.data : defaultAgentConfig;
}

export async function saveAgentConfig(agent: AgentRecord, config: AgentConfig): Promise<AgentRecord> {
  const next: AgentRecord = {
    ...agent,
    metadata: {
      ...(agent.metadata ?? {}),
      role: config.role,
      instructions: config.instructions,
      channel: "WhatsApp",
      agentConfig: config,
    },
  };
  await replace("agents", agent.id, next);
  return next;
}

export const agentScopeKey = (agentId: string) => `agent:${agentId}`;
export const SHARED_SCOPE_KEY = "shared";

export async function getProviderConfig(scopeKey: string, provider: string): Promise<Record<string, unknown>> {
  const [row] = await db.select().from(agentProviderConfigsTable)
    .where(and(eq(agentProviderConfigsTable.scopeKey, scopeKey), eq(agentProviderConfigsTable.provider, provider)));
  const env = evolutionEnvironment(scopeKey, provider);
  // Credentials must never be returned with publicly readable provider settings.
  const defaults = env ? { baseUrl: env.baseUrl, publicBaseUrl: env.publicBaseUrl } : {};
  return { ...defaults, ...(row?.config ?? {}) };
}

export async function saveProviderConfig(
  scopeKey: string,
  agentId: string | null,
  provider: string,
  config: Record<string, unknown>,
) {
  await db.insert(agentProviderConfigsTable)
    .values({ scopeKey, agentId, provider, config, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [agentProviderConfigsTable.scopeKey, agentProviderConfigsTable.provider],
      set: { agentId, config, updatedAt: new Date() },
    });
}

export async function hasCredential(scopeKey: string, provider: string): Promise<boolean> {
  const [row] = await db.select({ id: agentCredentialsTable.id }).from(agentCredentialsTable)
    .where(and(eq(agentCredentialsTable.scopeKey, scopeKey), eq(agentCredentialsTable.provider, provider)));
  return Boolean(row || evolutionEnvironment(scopeKey, provider)?.apiKey);
}

export async function getCredential(scopeKey: string, provider: string): Promise<string | undefined> {
  const [row] = await db.select().from(agentCredentialsTable)
    .where(and(eq(agentCredentialsTable.scopeKey, scopeKey), eq(agentCredentialsTable.provider, provider)));
  return row ? decryptAgentSecret(row) : evolutionEnvironment(scopeKey, provider)?.apiKey;
}

export async function saveCredential(
  scopeKey: string,
  agentId: string | null,
  provider: string,
  value: string,
): Promise<void> {
  const encrypted = encryptAgentSecret(value);
  await db.insert(agentCredentialsTable)
    .values({ scopeKey, agentId, provider, ...encrypted, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [agentCredentialsTable.scopeKey, agentCredentialsTable.provider],
      set: { agentId, ...encrypted, updatedAt: new Date() },
    });
}

export async function removeCredential(scopeKey: string, provider: string): Promise<void> {
  await db.delete(agentCredentialsTable)
    .where(and(eq(agentCredentialsTable.scopeKey, scopeKey), eq(agentCredentialsTable.provider, provider)));
}

export async function credentialStatus(agentId: string, config: AgentConfig) {
  const evolutionScope = config.instanceMode === "shared" ? SHARED_SCOPE_KEY : agentScopeKey(agentId);
  const [openAiConfigured, evolutionConfigured] = await Promise.all([
    hasCredential(agentScopeKey(agentId), "openai"),
    hasCredential(evolutionScope, "evolution"),
  ]);
  return { openAiConfigured, evolutionConfigured };
}
