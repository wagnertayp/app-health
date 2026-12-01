import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import {
  DisconnectPublicArenaDemoParams, DisconnectPublicArenaDemoResponse, GetPublicArenaDemoParams,
  GetPublicArenaDemoQrCodeParams, GetPublicArenaDemoQrCodeResponse, GetPublicArenaDemoResponse,
} from "@workspace/api-zod";
import { connectDemo, demoByLinkToken, demoEvolutionSettings, disconnectDemo, refreshDemoState, type Demo } from "../lib/arena-demos";

/**
 * Public, login-free connection page for a demo link. Responses expose only the company name,
 * segment and connection state — never ids, keys, instance names or other demos.
 */
const router: IRouter = Router();
const WINDOW = 10 * 60 * 1000;
const rates = new Map<string, { count: number; until: number }>();

function limit(max: number, bucket: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (rates.size > 5000) for (const [key, value] of rates) if (value.until < now) rates.delete(key);
    const key = `${bucket}:${String(req.ip || req.socket.remoteAddress || "unknown")}`;
    let rate = rates.get(key);
    if (!rate || rate.until < now) { rate = { count: 0, until: now + WINDOW }; rates.set(key, rate); }
    if (++rate.count > max) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
    res.setHeader("Cache-Control", "no-store");
    next();
  };
}

const unavailable = (res: Response) => res.status(404).json({ error: "Este link não está disponível. Ele pode ter expirado ou sido revogado." });

async function publicState(demo: Demo) {
  if (demo.status !== "active" || !await demoEvolutionSettings(demo)) return "unavailable" as const;
  const state = await refreshDemoState(demo);
  return state.status === "connected" ? "connected" as const : "waiting" as const;
}

router.get("/public/demos/:token", limit(240, "view"), async (req, res): Promise<void> => {
  const params = GetPublicArenaDemoParams.safeParse(req.params);
  const demo = params.success ? await demoByLinkToken(params.data.token) : null;
  if (!demo) { unavailable(res); return; }
  res.json(GetPublicArenaDemoResponse.parse({
    companyName: demo.companyName, segment: demo.segment, status: await publicState(demo),
    linkExpiresAt: demo.linkExpiresAt!.toISOString(),
  }));
});

router.post("/public/demos/:token/qrcode", limit(60, "qr"), async (req, res): Promise<void> => {
  const params = GetPublicArenaDemoQrCodeParams.safeParse(req.params);
  const demo = params.success ? await demoByLinkToken(params.data.token) : null;
  if (!demo) { unavailable(res); return; }
  if (demo.status !== "active") {
    res.json(GetPublicArenaDemoQrCodeResponse.parse({ status: "unavailable", qrCodeBase64: null, message: "Este teste está pausado no momento." })); return;
  }
  const result = await connectDemo(demo);
  res.json(GetPublicArenaDemoQrCodeResponse.parse({
    status: result.status === "connected" ? "connected" : result.status === "error" ? "unavailable" : "waiting",
    qrCodeBase64: result.qrCodeBase64,
    // provider details stay in the admin panel
    message: result.status === "error" ? "Não foi possível gerar o QR code agora. Tente novamente em instantes." : result.message,
  }));
});

router.post("/public/demos/:token/disconnect", limit(30, "disconnect"), async (req, res): Promise<void> => {
  const params = DisconnectPublicArenaDemoParams.safeParse(req.params);
  const demo = params.success ? await demoByLinkToken(params.data.token) : null;
  if (!demo) { unavailable(res); return; }
  const result = await disconnectDemo(demo);
  res.json(DisconnectPublicArenaDemoResponse.parse({
    status: result.status === "error" ? "unavailable" : "waiting",
    qrCodeBase64: null,
    message: result.status === "error" ? "Não foi possível desconectar agora. Tente novamente." : "WhatsApp desconectado. O agente não responde mais por este número.",
  }));
});

export default router;
