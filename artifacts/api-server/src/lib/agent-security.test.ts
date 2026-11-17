import test from "node:test";
import assert from "node:assert/strict";
import {
  decryptAgentSecret, encryptAgentSecret, hashWebhookToken, matchesWebhookToken,
  newWebhookToken, redactWebhookTokenFromUrl,
} from "./agent-security";

test("agent credentials are encrypted and authenticated with AES-GCM", () => {
  const previous = process.env.AGENT_CREDENTIALS_ENCRYPTION_KEY;
  process.env.AGENT_CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
  try {
    const encrypted = encryptAgentSecret("unit-test-provider-secret");
    assert.notEqual(encrypted.ciphertext, "unit-test-provider-secret");
    assert.equal(decryptAgentSecret(encrypted), "unit-test-provider-secret");
    assert.throws(() => decryptAgentSecret({ ...encrypted, authTag: Buffer.alloc(16).toString("base64") }));
  } finally {
    if (previous === undefined) delete process.env.AGENT_CREDENTIALS_ENCRYPTION_KEY;
    else process.env.AGENT_CREDENTIALS_ENCRYPTION_KEY = previous;
  }
});

test("webhook token comparison validates hashes without storing raw tokens", () => {
  const token = newWebhookToken();
  const hash = hashWebhookToken(token);
  assert.equal(matchesWebhookToken(token, hash), true);
  assert.equal(matchesWebhookToken(`${token}x`, hash), false);
});

test("webhook token is redacted from request paths and query strings", () => {
  const path = "/api/webhooks/evolution/12345678/secret-bearer-token?debug=1";
  const safe = redactWebhookTokenFromUrl(path);
  assert.equal(safe, "/api/webhooks/evolution/12345678/[redacted]");
  assert.equal(safe.includes("secret-bearer-token"), false);
});
