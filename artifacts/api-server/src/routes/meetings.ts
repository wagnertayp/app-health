import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import {
  CreateMeetingBody, CreateMeetingResponse, UpdateMeetingBody, UpdateMeetingParams, UpdateMeetingResponse,
  DeleteMeetingParams, JoinMeetingBody, JoinMeetingParams, JoinMeetingResponse,
  EndMeetingParams, EndMeetingResponse, CancelMeetingParams, CancelMeetingResponse,
  CreateMeetingInviteParams, CreateMeetingInviteResponse, RevokeMeetingInviteParams,
  ListMeetingsResponse, GetMeetingConfigResponse, GetPublicMeetingBody, GetPublicMeetingResponse,
  JoinPublicMeetingBody, JoinPublicMeetingResponse,
} from "@workspace/api-zod";
import { livekitConfig, MeetingError } from "../lib/meeting-livekit";
import * as meetings from "../lib/meetings";

export const meetingsRouter: IRouter = Router();
export const publicMeetingsRouter: IRouter = Router();
const noStore = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
};
meetingsRouter.use("/meetings", noStore);
publicMeetingsRouter.use("/public/meetings", noStore);

// Bounded per-process protection. Use the actual peer IP, never an untrusted client header.
const requests = new Map<string, { until: number; info: number; join: number }>();
publicMeetingsRouter.use("/public/meetings", (req, res, next) => {
  const now = Date.now(), key = req.ip ?? req.socket.remoteAddress ?? "unknown";
  if (requests.size >= 5000) for (const [ip, item] of requests) if (item.until < now) requests.delete(ip);
  if (!requests.has(key) && requests.size >= 5000) { res.status(429).json({ error: "Muitas tentativas. Aguarde um minuto." }); return; }
  let item = requests.get(key);
  if (!item || item.until < now) { item = { until: now + 60_000, info: 0, join: 0 }; requests.set(key, item); }
  const kind = req.path.endsWith("/join") ? "join" : "info";
  if (++item[kind] > (kind === "join" ? 40 : 240)) { res.status(429).json({ error: "Muitas tentativas. Aguarde um minuto." }); return; }
  next();
});
function failure(res: Response, error: unknown) {
  if (!(error instanceof MeetingError)) throw error;
  res.status(error.status).json({ error: error.message });
}
function invalid(res: Response) { res.status(400).json({ error: "Revise os dados e as datas da reunião." }); }

meetingsRouter.get("/meetings/config", (_req, res) => {
  res.json(GetMeetingConfigResponse.parse({ configured: !!livekitConfig() }));
});
meetingsRouter.get("/meetings", async (_req, res): Promise<void> => {
  res.json(ListMeetingsResponse.parse(await meetings.listMeetings()));
});
meetingsRouter.post("/meetings", async (req, res): Promise<void> => {
  const data = CreateMeetingBody.safeParse(req.body);
  if (!data.success) { invalid(res); return; }
  try { res.status(201).json(CreateMeetingResponse.parse(await meetings.createMeeting(data.data))); }
  catch (e) { failure(res, e); }
});
meetingsRouter.put("/meetings/:meetingId", async (req, res): Promise<void> => {
  const params = UpdateMeetingParams.safeParse(req.params), data = UpdateMeetingBody.safeParse(req.body);
  if (!params.success || !data.success) { invalid(res); return; }
  try { res.json(UpdateMeetingResponse.parse(await meetings.updateMeeting(params.data.meetingId, data.data))); }
  catch (e) { failure(res, e); }
});
meetingsRouter.delete("/meetings/:meetingId", async (req, res): Promise<void> => {
  const params = DeleteMeetingParams.safeParse(req.params);
  if (!params.success) { invalid(res); return; }
  try { await meetings.closeMeeting(params.data.meetingId, "delete"); res.sendStatus(204); }
  catch (e) { failure(res, e); }
});
meetingsRouter.post("/meetings/:meetingId/join", async (req, res): Promise<void> => {
  const params = JoinMeetingParams.safeParse(req.params), data = JoinMeetingBody.safeParse(req.body);
  if (!params.success || !data.success) { invalid(res); return; }
  try { res.json(JoinMeetingResponse.parse(await meetings.joinHost(params.data.meetingId, data.data.name))); }
  catch (e) { failure(res, e); }
});
for (const [action, schema, response, state] of [
  ["end", EndMeetingParams, EndMeetingResponse, "ended"],
  ["cancel", CancelMeetingParams, CancelMeetingResponse, "cancelled"],
] as const) {
  meetingsRouter.post(`/meetings/:meetingId/${action}`, async (req, res): Promise<void> => {
    const params = schema.safeParse(req.params);
    if (!params.success) { invalid(res); return; }
    try { res.json(response.parse(await meetings.closeMeeting(params.data.meetingId, state))); }
    catch (e) { failure(res, e); }
  });
}
meetingsRouter.post("/meetings/:meetingId/invite", async (req, res): Promise<void> => {
  const params = CreateMeetingInviteParams.safeParse(req.params);
  if (!params.success) { invalid(res); return; }
  try { res.json(CreateMeetingInviteResponse.parse(await meetings.createInvite(params.data.meetingId))); }
  catch (e) { failure(res, e); }
});
meetingsRouter.delete("/meetings/:meetingId/invite", async (req, res): Promise<void> => {
  const params = RevokeMeetingInviteParams.safeParse(req.params);
  if (!params.success) { invalid(res); return; }
  try { await meetings.revokeInvite(params.data.meetingId); res.sendStatus(204); }
  catch (e) { failure(res, e); }
});
publicMeetingsRouter.post("/public/meetings/info", async (req, res): Promise<void> => {
  const data = GetPublicMeetingBody.safeParse(req.body);
  if (!data.success) { res.status(404).json({ error: "Convite indisponível." }); return; }
  try { res.json(GetPublicMeetingResponse.parse(await meetings.publicMeetingInfo(data.data.inviteToken))); }
  catch (e) { failure(res, e); }
});
publicMeetingsRouter.post("/public/meetings/join", async (req, res): Promise<void> => {
  const data = JoinPublicMeetingBody.safeParse(req.body);
  if (!data.success) { invalid(res); return; }
  try { res.json(JoinPublicMeetingResponse.parse(await meetings.joinGuest(data.data.inviteToken, data.data.name))); }
  catch (e) { failure(res, e); }
});
