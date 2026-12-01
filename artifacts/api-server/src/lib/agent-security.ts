import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export type EncryptedSecret = { ciphertext: string; iv: string; authTag: string };

function masterKey(): Buffer | null {
  const raw = process.env.AGENT_CREDENTIALS_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

export function isCredentialEncryptionConfigured(): boolean {
  return masterKey() !== null;
}

export function encryptAgentSecret(secret: string): EncryptedSecret {
  const key = masterKey();
  if (!key) throw new Error("Configure AGENT_CREDENTIALS_ENCRYPTION_KEY no ambiente do servidor antes de salvar credenciais.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptAgentSecret(secret: Pick<EncryptedSecret, "ciphertext" | "iv" | "authTag">): string {
  const key = masterKey();
  if (!key) throw new Error("Configure AGENT_CREDENTIALS_ENCRYPTION_KEY no ambiente do servidor.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(secret.iv, "base64"));
  decipher.setAuthTag(Buffer.from(secret.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

export function hashWebhookToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function matchesWebhookToken(token: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashWebhookToken(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newWebhookToken(): string {
  return randomBytes(32).toString("base64url");
}

export function redactWebhookTokenFromUrl(url: string): string {
  return url.split("?")[0]!
    .replace(/(^|\/)(api\/webhooks\/(?:evolution|demo)\/[^/]+\/)[^/]+/, "$1$2[redacted]")
    // public demo links carry their secret token in the path
    .replace(/(^|\/)(api\/public\/demos\/)[^/]+/, "$1$2[redacted]");
}
