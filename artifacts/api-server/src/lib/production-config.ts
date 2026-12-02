import { databaseConfig } from "@workspace/db/config";
import { externalGcsConfig } from "./external-gcs";

type Env = Record<string, string | undefined>;
export function validateProductionConfig(env: Env = process.env) {
  const runningOnHeroku = Boolean(env.DYNO || env.HEROKU_APP_NAME);
  if (runningOnHeroku && env.DEPLOYMENT_TARGET !== "heroku") {
    throw new Error("Esta execução foi detectada na Heroku. Configure DEPLOYMENT_TARGET=heroku antes de iniciar.");
  }
  if (env.DEPLOYMENT_TARGET !== "heroku") return;
  if (env.AUTH_DRIVER !== "local") throw new Error("Na Heroku, configure AUTH_DRIVER=local para preservar o login por e-mail e senha.");
  if (env.SERVE_WEB !== "true") throw new Error("Na Heroku, configure SERVE_WEB=true para servir a interface.");
  if (env.OBJECT_STORAGE_DRIVER !== "gcs") throw new Error("Na Heroku, configure OBJECT_STORAGE_DRIVER=gcs. Arquivos locais seriam perdidos nos reinícios.");
  const encryptionKey = env.AGENT_CREDENTIALS_ENCRYPTION_KEY?.trim() || "";
  let encryptionBytes: Buffer;
  try {
    encryptionBytes = /^[0-9a-f]{64}$/i.test(encryptionKey) ? Buffer.from(encryptionKey, "hex") : Buffer.from(encryptionKey, "base64");
  } catch { encryptionBytes = Buffer.alloc(0); }
  if (encryptionBytes.length !== 32) {
    throw new Error("Configure AGENT_CREDENTIALS_ENCRYPTION_KEY como 32 bytes em Base64 ou 64 caracteres hexadecimais.");
  }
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
