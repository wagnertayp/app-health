/** Pure configuration: never include connection strings in thrown errors or logs. */
export function databaseConfig(env: Record<string, string | undefined> = process.env) {
  function parse(value: string | undefined) {
    if (!value) throw new Error("DATABASE_URL precisa estar configurada.");
    try {
      const url = new URL(value);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) throw new Error();
      if (url.hostname.endsWith(".neon.tech")) {
        if (url.searchParams.get("sslmode") === "disable") throw new Error();
        url.searchParams.set("sslmode", "verify-full");
      }
      return url;
    } catch { throw new Error("Conexão PostgreSQL inválida. Use a string completa do Neon com TLS."); }
  }
  const runtime = parse(env.DATABASE_URL);
  const migration = env.MIGRATION_DATABASE_URL ? parse(env.MIGRATION_DATABASE_URL) : runtime;
  const endpoint = (url: URL) => url.hostname.replace(/-pooler\./, ".");
  if (endpoint(runtime) !== endpoint(migration) || runtime.pathname !== migration.pathname) {
    throw new Error("DATABASE_URL e MIGRATION_DATABASE_URL precisam apontar para o mesmo banco e endpoint Neon.");
  }
  const max = Number(env.DB_POOL_MAX || 10);
  if (!Number.isInteger(max) || max < 1 || max > 20) throw new Error("DB_POOL_MAX deve ser um inteiro entre 1 e 20.");
  return {
    connectionString: runtime.toString(), migrationConnectionString: migration.toString(),
    max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000,
  };
}
