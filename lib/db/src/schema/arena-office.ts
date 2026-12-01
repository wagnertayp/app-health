import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const arenaOfficeTable = pgTable("arena_office", {
  id: text("id").primaryKey(),
  autonomous: boolean("autonomous").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  nextRunAt: timestamp("next_run_at", { withTimezone: true }),
  lastError: text("last_error"),
});

/** Unique source keys prevent the unattended routine from duplicating work across restarts. */
export const arenaOfficeTasksTable = pgTable("arena_office_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  sourceKey: text("source_key").notNull().unique(),
  agentKey: text("agent_key").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  status: text("status").notNull().default("pending"),
  sourceKind: text("source_kind").notNull().default("manual"),
  sourceId: uuid("source_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
