import { spawnSync } from "node:child_process";

// Compilation never opens the database and does not need production credentials.
const env = {
  ...process.env,
  NODE_ENV: "production",
  BASE_PATH: "/",
  PORT: process.env.PORT || "5000",
  VITE_AUTH_MODE: "local",
};
for (const args of [
  ["run", "typecheck:libs"],
  ["--filter", "@workspace/api-server", "run", "typecheck"],
  ["--filter", "@workspace/healthfy-admin", "run", "typecheck"],
  ["--filter", "@workspace/healthfy-admin", "run", "build"],
  ["--filter", "@workspace/api-server", "run", "build"],
]) {
  const result = spawnSync("pnpm", args, { env, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    process.stderr.write("Falha no build de produção. A publicação foi interrompida.\n");
    process.exit(result.status || 1);
  }
}
