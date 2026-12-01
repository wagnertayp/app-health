import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
