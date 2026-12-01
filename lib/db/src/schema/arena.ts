import { boolean, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Conversation turns between administrators and the Octo family agents (Lia, Nico, Otto). */
export const arenaMessagesTable = pgTable("arena_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentKey: text("agent_key").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [index("arena_messages_agent_time_idx").on(table.agentKey, table.createdAt)]);

/** Every step an arena agent takes: request received, records consulted, reply, error. */
export const arenaEventsTable = pgTable("arena_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  agentKey: text("agent_key").notNull(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull().default(""),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [index("arena_events_time_idx").on(table.createdAt), index("arena_events_agent_time_idx").on(table.agentKey, table.createdAt)]);

/** Administrator-editable behaviour for each Octo family agent. Missing row = defaults. */
export const arenaAgentSettingsTable = pgTable("arena_agent_settings", {
  agentKey: text("agent_key").primaryKey(),
  enabled: boolean("enabled").notNull().default(true),
  responseStyle: text("response_style").notNull().default("objetiva"),
  extraInstructions: text("extra_instructions").notNull().default(""),
  sources: jsonb("sources").$type<string[]>(),
  /** OpenAI speech voice; null = the agent's default voice. */
  voice: text("voice"),
  autoSpeak: boolean("auto_speak").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
