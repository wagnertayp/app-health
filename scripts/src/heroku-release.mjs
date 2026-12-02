import { spawnSync } from "node:child_process";

for (const script of [
  "artifacts/api-server/dist/preflight.mjs",
  "lib/db/scripts/migrate.mjs",
  "lib/db/scripts/bootstrap-admin.mjs",
]) {
  const result = spawnSync(process.execPath, [script], { env: process.env, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    process.stderr.write("Preparação da release interrompida. Consulte a etapa anterior, sem compartilhar segredos.\n");
    process.exit(result.status || 1);
  }
}
