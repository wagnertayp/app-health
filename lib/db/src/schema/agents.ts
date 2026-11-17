import { doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { healthfyEntities } from "./healthfy";

export const agentProviderConfigsTable = pgTable("agent_provider_configs", {
  id: uuid("id").primaryKey().defaultRandom(),
  scopeKey: text("scope_key").notNull(),
  agentId: uuid("agent_id").references(() => healthfyEntities.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("agent_provider_configs_scope_provider_uq").on(table.scopeKey, table.provider),
  index("agent_provider_configs_agent_idx").on(table.agentId),
]);

export const agentCredentialsTable = pgTable("agent_credentials", {
  id: uuid("id").primaryKey().defaultRandom(),
  scopeKey: text("scope_key").notNull(),
  agentId: uuid("agent_id").references(() => healthfyEntities.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  ciphertext: text("ciphertext").notNull(),
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("agent_credentials_scope_provider_uq").on(table.scopeKey, table.provider),
  index("agent_credentials_agent_idx").on(table.agentId),
]);

export const agentConversationsTable = pgTable("agent_conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => healthfyEntities.id, { onDelete: "cascade" }),
  contactId: text("contact_id").notNull(),
  contactPhone: text("contact_phone").notNull().default(""),
  contactName: text("contact_name").notNull().default(""),
  status: text("status").notNull().default("active"),
  summary: text("summary").notNull().default(""),
  memory: jsonb("memory").$type<Record<string, unknown>>().notNull().default({}),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("agent_conversations_agent_contact_uq").on(table.agentId, table.contactId),
  index("agent_conversations_agent_activity_idx").on(table.agentId, table.lastMessageAt),
]);

export const agentMessagesTable = pgTable("agent_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => healthfyEntities.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").notNull().references(() => agentConversationsTable.id, { onDelete: "cascade" }),
  externalMessageId: text("external_message_id"),
  direction: text("direction").notNull(),
  messageType: text("message_type").notNull().default("text"),
  content: text("content").notNull().default(""),
  mediaName: text("media_name").notNull().default(""),
  tokens: integer("tokens").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("agent_messages_agent_external_uq").on(table.agentId, table.externalMessageId),
  index("agent_messages_conversation_time_idx").on(table.conversationId, table.createdAt),
]);

export const agentExecutionsTable = pgTable("agent_executions", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => healthfyEntities.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id").references(() => agentConversationsTable.id, { onDelete: "set null" }),
  inboundMessageId: uuid("inbound_message_id").references(() => agentMessagesTable.id, { onDelete: "set null" }),
  status: text("status").notNull(),
  tokensInput: integer("tokens_input").notNull().default(0),
  tokensOutput: integer("tokens_output").notNull().default(0),
  estimatedCost: doublePrecision("estimated_cost").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  errorMessage: text("error_message").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("agent_executions_agent_time_idx").on(table.agentId, table.createdAt),
]);

export const agentKnowledgeTable = pgTable("agent_knowledge", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: uuid("agent_id").notNull().references(() => healthfyEntities.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("agent_knowledge_agent_idx").on(table.agentId),
]);
