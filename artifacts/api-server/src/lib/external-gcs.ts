import { createPrivateKey } from "node:crypto";
import { Storage } from "@google-cloud/storage";

type Env = Record<string, string | undefined>;
export const isExternalGcs = () => process.env.OBJECT_STORAGE_DRIVER === "gcs";

export function externalGcsConfig(env: Env = process.env) {
  const issues: string[] = [];
  const bucket = env.GCS_BUCKET || "";
  if (!/^[a-z0-9][a-z0-9._-]{1,220}[a-z0-9]$/.test(bucket)) {
    issues.push("GCS_BUCKET precisa ser o nome de um bucket privado, sem gs:// ou caminhos.");
  }
  const prefix = (env.GCS_PRIVATE_PREFIX || "private").replace(/^\/+|\/+$/g, "");
  if (!prefix || !/^[a-zA-Z0-9/_-]+$/.test(prefix)) issues.push("GCS_PRIVATE_PREFIX deve ser um caminho simples e privado.");
  let account: { type?: unknown; project_id?: unknown; client_email?: unknown; private_key?: unknown } | null = null;
  try { account = JSON.parse(env.GCS_SERVICE_ACCOUNT_JSON || ""); }
  catch { issues.push("Configure GCS_SERVICE_ACCOUNT_JSON com o JSON completo da conta de serviço."); }
  if (!account || account.type !== "service_account" || typeof account.project_id !== "string" || !account.project_id
    || typeof account.client_email !== "string" || !/^[^@\s]+@[^@\s]+\.gserviceaccount\.com$/.test(account.client_email)
    || typeof account.private_key !== "string") {
    if (account) issues.push("GCS_SERVICE_ACCOUNT_JSON não é uma credencial de conta de serviço válida.");
    if (!issues.some(issue => issue.includes("GCS_SERVICE_ACCOUNT_JSON"))) {
      issues.push("GCS_SERVICE_ACCOUNT_JSON não é uma credencial de conta de serviço válida.");
    }
  } else {
    try {
      if (createPrivateKey(account.private_key).asymmetricKeyType !== "rsa") throw new Error();
    } catch { issues.push("A chave privada de GCS_SERVICE_ACCOUNT_JSON é inválida."); }
  }
  if (issues.length) throw new Error(issues.join("\n"));
  return { bucket, prefix, projectId: account!.project_id as string, clientEmail: account!.client_email as string, privateKey: account!.private_key as string };
}

let externalClient: Storage | undefined;
export function externalGcsClient(): Storage {
  if (!externalClient) {
    const config = externalGcsConfig();
    externalClient = new Storage({
      projectId: config.projectId,
      credentials: { client_email: config.clientEmail, private_key: config.privateKey },
    });
  }
  return externalClient;
}
export function externalPrivateDirectory() {
  const config = externalGcsConfig();
  return `/${config.bucket}/${config.prefix}`;
}
export async function externalUploadUrl(bucketName: string, objectName: string, ttlSec: number): Promise<string> {
  const config = externalGcsConfig();
  if (bucketName !== config.bucket || !objectName.startsWith(`${config.prefix}/uploads/`)) {
    throw new Error("O envio precisa ficar no diretório privado configurado.");
  }
  const [url] = await externalGcsClient().bucket(bucketName).file(objectName).getSignedUrl({
    version: "v4", action: "write", expires: Date.now() + ttlSec * 1000, virtualHostedStyle: false,
  });
  return url;
}
export async function verifyExternalGcsAccess(client: Storage = externalGcsClient(), env: Env = process.env): Promise<void> {
  const { bucket, prefix } = externalGcsConfig(env);
  try {
    // Read-only existence check; never creates, changes, or removes a bucket object.
    await client.bucket(bucket).file(`${prefix}/.octo-access-check`).exists();
  } catch {
    throw new Error("A conta de serviço não consegue ler o bucket privado configurado. Confira bucket, projeto e permissões.");
  }
}
