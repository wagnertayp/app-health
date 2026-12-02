import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import pg from "pg";
import { databaseConfig } from "../src/connection.ts";

export async function applyMigrations(client, directory = fileURLToPath(new URL("../migrations", import.meta.url))) {
  const { entries } = JSON.parse(await readFile(join(directory, "meta/_journal.json"), "utf8"));
  if (!Array.isArray(entries) || !entries.length) throw new Error("Nenhuma migração versionada foi encontrada.");
  for (const entry of entries) {
    if (!/^[a-zA-Z0-9_-]+$/.test(entry.tag)) throw new Error("Nome de migração inválido.");
    const source = await readFile(join(directory, `${entry.tag}.sql`), "utf8");
    const checksum = createHash("sha256").update(source).digest("hex");
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL lock_timeout = '15s'");
      await client.query("SET LOCAL statement_timeout = '120s'");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('octo:schema-migrations'))");
      await client.query(`CREATE TABLE IF NOT EXISTS octo_schema_migrations (
        version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
      )`);
      const applied = await client.query("SELECT checksum FROM octo_schema_migrations WHERE version = $1", [entry.tag]);
      if (applied.rowCount) {
        if (applied.rows[0].checksum !== checksum) throw new Error("Uma migração já aplicada foi alterada. Restaure o arquivo original e crie uma nova migração.");
      } else {
        const history = await client.query("SELECT count(*)::int AS count FROM octo_schema_migrations");
        if (!history.rows[0].count) {
          const existing = await client.query("SELECT to_regclass('users') AS users, to_regclass('healthfy_entities') AS entities");
          if (existing.rows[0].users || existing.rows[0].entities) {
            throw new Error("O banco já contém dados sem histórico de migração. Não será sobrescrito: é necessário conferir o esquema e estabelecer uma baseline antes de continuar.");
          }
        }
        await client.query(source);
        await client.query("INSERT INTO octo_schema_migrations(version, checksum) VALUES ($1, $2)", [entry.tag, checksum]);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
}

export async function migrateDatabase(env = process.env) {
  const config = databaseConfig(env);
  const client = new pg.Client({ connectionString: config.migrationConnectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try { await applyMigrations(client); } finally { await client.end(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await migrateDatabase();
    process.stdout.write("Migrações verificadas e aplicadas com sucesso.\n");
  } catch (error) {
    // Postgres errors may contain statements/parameters: only intentional guidance is shown.
    const safe = error instanceof Error && /migraç|baseline|DATABASE_URL|DB_POOL|PostgreSQL/.test(error.message);
    process.stderr.write(safe ? `${error.message}\n` : "Falha ao aplicar migrações. Confira conexão, permissões e disponibilidade do Neon.\n");
    process.exitCode = 1;
  }
}
