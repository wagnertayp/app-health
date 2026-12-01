import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { randomUUID } from "node:crypto";

export class MeetingError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function livekitConfig(env: NodeJS.ProcessEnv = process.env) {
  const serverUrl = env.LIVEKIT_URL?.trim() ?? "";
  const apiKey = env.LIVEKIT_API_KEY?.trim() ?? "";
  const apiSecret = env.LIVEKIT_API_SECRET?.trim() ?? "";
  try {
    const parsed = new URL(serverUrl);
    if (parsed.protocol !== "wss:" || parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  } catch { return null; }
  return serverUrl && apiKey && apiSecret ? { serverUrl, apiKey, apiSecret } : null;
}

function configured() {
  const config = livekitConfig();
  if (!config) throw new MeetingError(503, "A conexão LiveKit não está configurada no servidor.");
  return config;
}

export const meetingRoomName = (id: string) => `octo-${id}`;
function client() {
  const c = configured();
  return new RoomServiceClient(c.serverUrl.replace(/^wss:/, "https:"), c.apiKey, c.apiSecret, { requestTimeout: 12 });
}

/** No provider exception can reach the response or request logger with its authorization context. */
async function providerCall<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); }
  catch (e) {
    if (e instanceof MeetingError) throw e;
    throw new MeetingError(502, "Não foi possível acessar o LiveKit. Verifique a conexão e tente novamente.");
  }
}

/** Injectable boundary lets lifecycle tests run without contacting or modifying the user's LiveKit project. */
export const meetingGateway = {
  create: (id: string) => providerCall(async () => {
    await client().createRoom({ name: meetingRoomName(id), maxParticipants: 20, emptyTimeout: 60, departureTimeout: 20 });
  }),
  close: (id: string) => providerCall(async () => {
    try { await client().deleteRoom(meetingRoomName(id)); }
    catch (e) {
      // Twirp not_found means the room has already closed; other failures must not be hidden.
      if (!(typeof e === "object" && e !== null && "code" in e && e.code === "not_found")) throw e;
    }
  }),
  token: (id: string, name: string, host: boolean) => providerCall(async () => {
    const c = configured();
    const token = new AccessToken(c.apiKey, c.apiSecret, {
      identity: `${host ? "staff" : "guest"}-${randomUUID()}`,
      name,
      // Issued only on explicit entry. Kept short because JWT expiry gates initial connections, not active calls.
      ttl: "30s",
    });
    token.addGrant({
      room: meetingRoomName(id), roomJoin: true, roomAdmin: false,
      roomCreate: false, roomList: false, roomRecord: false,
      canPublish: true, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: false,
    });
    return { serverUrl: c.serverUrl, participantToken: await token.toJwt() };
  }),
};
