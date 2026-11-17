import test from "node:test";
import assert from "node:assert/strict";
import { normalizeEvolutionEvent } from "./agent-messaging";

test("normalizes direct text messages and identifies WhatsApp groups", () => {
  const event = normalizeEvolutionEvent({
    data: {
      key: { remoteJid: "5511999999999@s.whatsapp.net", id: "message-1", fromMe: false },
      pushName: "Cliente",
      message: { conversation: "Preciso agendar uma consulta." },
    },
  });
  assert.ok(event);
  assert.equal(event.contactName, "Cliente");
  assert.equal(event.phone, "5511999999999");
  assert.equal(event.text, "Preciso agendar uma consulta.");
  assert.equal(event.messageType, "text");

  const group = normalizeEvolutionEvent({
    data: {
      key: { remoteJid: "grupo-1@g.us", id: "message-2", fromMe: false },
      message: { conversation: "Oi" },
    },
  });
  assert.equal(group?.contactId.endsWith("@g.us"), true);
});

test("normalizes media metadata without persisting file bytes", () => {
  const event = normalizeEvolutionEvent({
    data: {
      key: { remoteJid: "5511888888888@s.whatsapp.net", id: "message-image", fromMe: false },
      message: { imageMessage: { mimetype: "image/png", caption: "Veja este exame." } },
      base64: "data:image/png;base64,aGVsbG8=",
    },
  });
  assert.equal(event?.messageType, "image");
  assert.equal(event?.text, "Veja este exame.");
  assert.equal(event?.mediaType, "image/png");
  assert.equal(event?.mediaBase64, "data:image/png;base64,aGVsbG8=");
});
