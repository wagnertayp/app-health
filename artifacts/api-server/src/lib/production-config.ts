import { databaseConfig } from "@workspace/db/config";
import { externalGcsConfig } from "./external-gcs";

type Env = Record<string, string | undefined>;
export function validateProductionConfig(env: Env = process.env) {
  if (env.DEPLOYMENT_TARGET !== "heroku") return;
  if (env.AUTH_DRIVER !== "local") throw new Error("Na Heroku, configure AUTH_DRIVER=local para preservar o login por e-mail e senha.");
  if (env.SERVE_WEB !== "true") throw new Error("Na Heroku, configure SERVE_WEB=true para servir a interface.");
  if (env.OBJECT_STORAGE_DRIVER !== "gcs") throw new Error("Na Heroku, configure OBJECT_STORAGE_DRIVER=gcs. Arquivos locais seriam perdidos nos reinícios.");
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) throw new Error("Configure SESSION_SECRET com pelo menos 32 caracteres.");
  try {
    const origin = new URL(env.APP_BASE_URL || "");
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash
      || (origin.pathname !== "" && origin.pathname !== "/")) throw new Error();
  } catch { throw new Error("APP_BASE_URL precisa ser a origem HTTPS real da aplicação, sem caminho ou credenciais."); }
  databaseConfig(env);
  externalGcsConfig(env);
  for (const name of ["EVOLUTION_API_URL", "EVOLUTION_PUBLIC_BASE_URL"]) {
    if (!env[name]) continue;
    try {
      const url = new URL(env[name]);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error();
      if (name === "EVOLUTION_PUBLIC_BASE_URL" && url.origin !== new URL(env.APP_BASE_URL!).origin) throw new Error();
    } catch { throw new Error(`${name} deve usar HTTPS; a origem pública Evolution deve ser a mesma de APP_BASE_URL.`); }
  }
}
