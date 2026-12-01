export type EvolutionSettings = { baseUrl: string; instanceName: string; apiKey: string; publicBaseUrl: string };

export class EvolutionRequestError extends Error {
  constructor(public status: number) {
    super(`Evolution API respondeu com o código ${status}. Confira URL, chave e instância.`);
  }
}

function endpoint(settings: EvolutionSettings, path: string): string {
  const base = new URL(settings.baseUrl);
  if (!["http:", "https:"].includes(base.protocol)) throw new Error("A URL da Evolution API deve usar HTTP ou HTTPS.");
  return `${base.toString().replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

export async function evolutionRequest(
  settings: EvolutionSettings,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<unknown> {
  const response = await fetch(endpoint(settings, path), {
    method,
    headers: {
      apikey: settings.apiKey,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  if (!response.ok) throw new EvolutionRequestError(response.status);
  if (!text) return {};
  try { return JSON.parse(text) as unknown; } catch { return { message: text.slice(0, 500) }; }
}

export async function testEvolutionConnection(settings: EvolutionSettings): Promise<string> {
  const response = await evolutionRequest(
    settings,
    `instance/connectionState/${encodeURIComponent(settings.instanceName)}`,
  ) as Record<string, unknown>;
  const instance = response.instance && typeof response.instance === "object"
    ? response.instance as Record<string, unknown>
    : {};
  return String(instance.state ?? response.state ?? "unknown");
}

export async function connectEvolutionInstance(settings: EvolutionSettings): Promise<{ status: string; qrCodeBase64: string | null }> {
  try {
    await evolutionRequest(settings, `instance/connectionState/${encodeURIComponent(settings.instanceName)}`);
  } catch (error) {
    if (!(error instanceof EvolutionRequestError) || error.status !== 404) throw error;
    await evolutionRequest(settings, "instance/create", "POST", {
      instanceName: settings.instanceName,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
    });
  }
  const response = await evolutionRequest(settings, `instance/connect/${encodeURIComponent(settings.instanceName)}`) as Record<string, unknown>;
  const code = response.base64 ?? response.qrcode ?? response.code;
  const instance = response.instance && typeof response.instance === "object"
    ? response.instance as Record<string, unknown>
    : {};
  const state = response.state ?? instance.state;
  return {
    status: state === "open" || state === "connected" ? "connected" : "connecting",
    qrCodeBase64: typeof code === "string" ? code : null,
  };
}

export async function disconnectEvolutionInstance(settings: EvolutionSettings): Promise<void> {
  await evolutionRequest(settings, `instance/logout/${encodeURIComponent(settings.instanceName)}`, "DELETE");
}

/** Removes the instance entirely (used for per-demo instances that are deleted or expired). */
export async function deleteEvolutionInstance(settings: EvolutionSettings): Promise<void> {
  await evolutionRequest(settings, `instance/delete/${encodeURIComponent(settings.instanceName)}`, "DELETE");
}

export async function setEvolutionWebhook(settings: EvolutionSettings, url: string): Promise<void> {
  await evolutionRequest(settings, `webhook/set/${encodeURIComponent(settings.instanceName)}`, "POST", {
    webhook: {
      enabled: true,
      url,
      webhookByEvents: false,
      webhookBase64: true,
      events: ["MESSAGES_UPSERT"],
    },
  });
}

export async function sendEvolutionText(settings: EvolutionSettings, number: string, text: string): Promise<void> {
  await evolutionRequest(settings, `message/sendText/${encodeURIComponent(settings.instanceName)}`, "POST", {
    number,
    text: text.slice(0, 4000),
    delay: 500,
  });
}

export async function sendEvolutionAudio(settings: EvolutionSettings, number: string, audio: Buffer): Promise<void> {
  await evolutionRequest(settings, `message/sendWhatsAppAudio/${encodeURIComponent(settings.instanceName)}`, "POST", {
    number,
    audio: `data:audio/mpeg;base64,${audio.toString("base64")}`,
    delay: 500,
  });
}

export async function reactEvolutionMessage(
  settings: EvolutionSettings,
  key: { remoteJid: string; id: string; fromMe: boolean },
  reaction: string,
): Promise<void> {
  await evolutionRequest(settings, `message/sendReaction/${encodeURIComponent(settings.instanceName)}`, "POST", {
    key,
    reaction,
  });
}
