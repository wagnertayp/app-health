import { createHash } from "node:crypto";
import { Router } from "express";
import { GetOctoVoiceStatusResponse, StartOctoVoiceSessionBody } from "@workspace/api-zod";
import { requireAdmin } from "../middlewares/authMiddleware";
import { OCTO_REALTIME_MODEL, octoVoiceSession } from "../lib/octo-voice";

type Dependencies = {
  getKey: () => string | undefined;
  exchange: typeof fetch;
  now: () => number;
};

/** Dependency injection keeps authorization, validation and failures testable without paid API calls. */
export function createOctoVoiceRouter(overrides: Partial<Dependencies> = {}) {
  const deps: Dependencies = {
    getKey: () => process.env.OPENAI_API_KEY,
    exchange: fetch,
    now: Date.now,
    ...overrides,
  };
  const router = Router();
  const attempts = new Map<string, { count: number; until: number }>();
  router.use(requireAdmin);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/octo/voice/status", (_req, res) => {
    res.json(GetOctoVoiceStatusResponse.parse({
      configured: Boolean(deps.getKey()?.trim()),
      model: OCTO_REALTIME_MODEL,
    }));
  });
  router.post("/octo/voice/session", async (req, res) => {
    const parsed = StartOctoVoiceSessionBody.safeParse(req.body);
    if (!parsed.success || !parsed.data.sdp.startsWith("v=0") || !parsed.data.sdp.includes("m=audio")) {
      res.status(400).json({ error: "Autorize o processamento de áudio e envie uma oferta de voz válida." });
      return;
    }
    const apiKey = deps.getKey()?.trim();
    if (!apiKey) {
      res.status(503).json({ error: "Voz pendente de configuração: cadastre OPENAI_API_KEY nos segredos do servidor." });
      return;
    }
    const now = deps.now();
    for (const [id, item] of attempts) if (item.until <= now) attempts.delete(id);
    const userId = req.user!.id;
    const previous = attempts.get(userId);
    if (previous && previous.count >= 5) {
      res.setHeader("Retry-After", String(Math.ceil((previous.until - now) / 1000)));
      res.status(429).json({ error: "Muitas conexões em sequência. Aguarde um minuto antes de tentar novamente." });
      return;
    }
    attempts.set(userId, { count: (previous?.count ?? 0) + 1, until: previous?.until ?? now + 60_000 });
    const form = new FormData();
    form.set("sdp", parsed.data.sdp);
    form.set("session", JSON.stringify(octoVoiceSession(parsed.data.page ?? "outro")));
    try {
      const upstream = await deps.exchange("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "OpenAI-Safety-Identifier": createHash("sha256").update(userId).digest("hex"),
        },
        body: form,
        signal: AbortSignal.timeout(25_000),
      });
      // Never forward raw provider errors, credentials, SDP, or instructions to logs.
      if (!upstream.ok) {
        await upstream.body?.cancel();
        req.log?.warn({ upstreamStatus: upstream.status }, "Octo voice connection rejected");
        const message = upstream.status === 401 || upstream.status === 403
          ? "A OpenAI recusou a conexão. Confira a chave e o acesso ao modelo Realtime."
          : upstream.status === 429
            ? "A OpenAI atingiu o limite de uso. Confira saldo e limites da sua conta."
            : "A OpenAI não conseguiu iniciar a conversa. Tente novamente.";
        res.status(502).json({ error: message });
        return;
      }
      const sdp = await upstream.text();
      if (!sdp.startsWith("v=0") || sdp.length > 65536) {
        res.status(502).json({ error: "A OpenAI retornou uma resposta de conexão inválida." });
        return;
      }
      res.status(201).json({ sdp });
    } catch {
      req.log?.warn("Octo voice connection timed out or failed");
      res.status(502).json({ error: "Não foi possível conectar à OpenAI. Confira a conexão e tente novamente." });
    }
  });
  return router;
}

export default createOctoVoiceRouter();
