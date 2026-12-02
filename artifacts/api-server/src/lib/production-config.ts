import { databaseConfig } from "@workspace/db/config";
import { externalGcsConfig } from "./external-gcs";

type Env = Record<string, string | undefined>;
export function validateProductionConfig(env: Env = process.env) {
  const runningOnHeroku = Boolean(env.DYNO || env.HEROKU_APP_NAME);
  const isHeroku = env.DEPLOYMENT_TARGET === "heroku" || runningOnHeroku;
  if (!isHeroku) return;
  const issues: string[] = [];
  if (env.DEPLOYMENT_TARGET !== "heroku") issues.push("Defina DEPLOYMENT_TARGET=heroku nos processos de release e web.");
  if (env.AUTH_DRIVER !== "local") issues.push("Defina AUTH_DRIVER=local para preservar o login por e-mail e senha.");
  if (env.SERVE_WEB !== "true") issues.push("Defina SERVE_WEB=true para servir a interface.");
  if (env.OBJECT_STORAGE_DRIVER !== "gcs") issues.push("Defina OBJECT_STORAGE_DRIVER=gcs. Arquivos locais seriam perdidos nos reinícios.");
  const encryptionKey = env.AGENT_CREDENTIALS_ENCRYPTION_KEY?.trim() || "";
  let encryptionBytes: Buffer;
  try {
    encryptionBytes = /^[0-9a-f]{64}$/i.test(encryptionKey) ? Buffer.from(encryptionKey, "hex") : Buffer.from(encryptionKey, "base64");
  } catch { encryptionBytes = Buffer.alloc(0); }
  if (encryptionBytes.length !== 32) {
    issues.push("Configure AGENT_CREDENTIALS_ENCRYPTION_KEY como 32 bytes Base64 ou 64 caracteres hexadecimais.");
  }
  try {
    const origin = new URL(env.APP_BASE_URL || "");
    if (origin.protocol !== "https:" || origin.username || origin.password || origin.search || origin.hash
      || (origin.pathname !== "" && origin.pathname !== "/")) throw new Error();
  } catch { issues.push("Configure APP_BASE_URL com a origem HTTPS final, sem caminho ou credenciais."); }
  try { databaseConfig(env); } catch (error) {
    issues.push(error instanceof Error ? error.message : "Verifique DATABASE_URL e MIGRATION_DATABASE_URL.");
  }
  try { externalGcsConfig(env); } catch (error) {
    issues.push(...(error instanceof Error ? error.message.split("\n") : ["Verifique GCS_BUCKET e GCS_SERVICE_ACCOUNT_JSON."]));
  }
  for (const name of ["EVOLUTION_API_URL", "EVOLUTION_PUBLIC_BASE_URL"]) {
    if (!env[name]) continue;
    try {
      const url = new URL(env[name]);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error();
      if (name === "EVOLUTION_PUBLIC_BASE_URL" && url.origin !== new URL(env.APP_BASE_URL!).origin) throw new Error();
    } catch { issues.push(`${name} deve usar HTTPS; a origem pública Evolution deve ser a mesma de APP_BASE_URL.`); }
  }
  if (issues.length) throw new Error(`Configuração da Heroku incompleta (${issues.length} itens):\n${issues.map(issue => `- ${issue}`).join("\n")}`);
}
