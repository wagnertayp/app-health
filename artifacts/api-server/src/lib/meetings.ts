import { createHash, randomBytes } from "node:crypto";
import { db, meetingsTable, type MeetingRow } from "@workspace/db";
import { desc, eq, sql } from "drizzle-orm";
import { MeetingError, meetingGateway } from "./meeting-livekit";

type MeetingTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const hashInvite = (token: string) => createHash("sha256").update(token).digest("hex");
const GRACE_MS = 30 * 60_000;
export const inMeetingWindow = (m: Pick<MeetingRow, "startAt" | "endAt">, now = Date.now()) =>
  now >= m.startAt.getTime() - GRACE_MS && now < m.endAt.getTime() + GRACE_MS;

export function serializeMeeting(m: MeetingRow) {
  return {
    id: m.id, title: m.title, description: m.description,
    startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString(), status: m.status,
    inviteEnabled: m.status === "scheduled" && !!m.inviteHash && !!m.inviteExpiresAt && m.inviteExpiresAt.getTime() > Date.now(),
    createdAt: m.createdAt.toISOString(),
  };
}
export async function listMeetings() {
  return (await db.select().from(meetingsTable).orderBy(desc(meetingsTable.startAt))).map(serializeMeeting);
}

function validateInput(input: { title: string; description: string; startAt: Date; endAt: Date }) {
  const title = input.title.trim();
  if (!title) throw new MeetingError(400, "Informe o título da reunião.");
  if (input.endAt <= input.startAt || input.endAt.getTime() - input.startAt.getTime() > 24 * 60 * 60_000) {
    throw new MeetingError(400, "O término deve ser posterior ao início e a reunião pode durar até 24 horas.");
  }
  if (input.endAt.getTime() + GRACE_MS <= Date.now()) throw new MeetingError(400, "Informe uma reunião que ainda não terminou.");
  return { ...input, title };
}
export async function createMeeting(input: { title: string; description: string; startAt: Date; endAt: Date }) {
  const [m] = await db.insert(meetingsTable).values(validateInput(input)).returning();
  return serializeMeeting(m!);
}

async function withMeeting<T>(id: string, fn: (m: MeetingRow, tx: MeetingTx) => Promise<T>) {
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`meeting:${id}`}, 0))`);
    const [m] = await tx.select().from(meetingsTable).where(eq(meetingsTable.id, id));
    if (!m) throw new MeetingError(404, "Reunião não encontrada.");
    return fn(m, tx);
  });
}
function requireScheduled(m: MeetingRow) {
  if (m.status !== "scheduled") throw new MeetingError(409, "Esta reunião já foi encerrada ou cancelada.");
}

export async function updateMeeting(id: string, input: { title: string; description: string; startAt: Date; endAt: Date }) {
  return withMeeting(id, async (m, tx) => {
    requireScheduled(m);
    const value = validateInput(input);
    const [updated] = await tx.update(meetingsTable).set({
      ...value,
      ...(m.inviteHash ? { inviteExpiresAt: new Date(value.endAt.getTime() + GRACE_MS) } : {}),
    }).where(eq(meetingsTable.id, id)).returning();
    return serializeMeeting(updated!);
  });
}
export async function closeMeeting(id: string, state: "ended" | "cancelled" | "delete") {
  return withMeeting(id, async (m, tx) => {
    if (m.roomProvisioned) await meetingGateway.close(id);
    if (state === "delete") { await tx.delete(meetingsTable).where(eq(meetingsTable.id, id)); return null; }
    const [updated] = await tx.update(meetingsTable).set({
      status: state, roomProvisioned: false, inviteHash: null, inviteExpiresAt: null,
    }).where(eq(meetingsTable.id, id)).returning();
    return serializeMeeting(updated!);
  });
}
export async function createInvite(id: string) {
  return withMeeting(id, async (m, tx) => {
    requireScheduled(m);
    const expiresAt = new Date(m.endAt.getTime() + GRACE_MS);
    if (expiresAt.getTime() <= Date.now()) throw new MeetingError(409, "O horário de entrada desta reunião já terminou.");
    const token = randomBytes(32).toString("base64url");
    await tx.update(meetingsTable).set({ inviteHash: hashInvite(token), inviteExpiresAt: expiresAt }).where(eq(meetingsTable.id, id));
    return { token, expiresAt: expiresAt.toISOString() };
  });
}
export async function revokeInvite(id: string) {
  return withMeeting(id, async (_m, tx) => {
    await tx.update(meetingsTable).set({ inviteHash: null, inviteExpiresAt: null }).where(eq(meetingsTable.id, id));
  });
}
function validInvite(m: MeetingRow | undefined, token: string) {
  return m && m.status === "scheduled" && m.inviteHash === hashInvite(token)
    && m.inviteExpiresAt && m.inviteExpiresAt.getTime() > Date.now();
}
const unavailable = () => new MeetingError(404, "Este convite não está disponível. Ele pode ter expirado ou sido revogado.");
async function invitedMeeting(token: string) {
  const [m] = await db.select().from(meetingsTable).where(eq(meetingsTable.inviteHash, hashInvite(token)));
  if (!validInvite(m, token)) throw unavailable();
  return m!;
}
export async function publicMeetingInfo(token: string) {
  const m = await invitedMeeting(token);
  // Deliberately exclude the internal description, UUID, customer records and attendee details.
  return { title: m.title, startAt: m.startAt.toISOString(), endAt: m.endAt.toISOString(), canJoin: inMeetingWindow(m) };
}
async function join(m: MeetingRow, tx: MeetingTx, name: string, host: boolean) {
  requireScheduled(m);
  if (!inMeetingWindow(m)) throw new MeetingError(409, "A entrada é liberada de 30 minutos antes do início até 30 minutos após o término.");
  if (!name.trim()) throw new MeetingError(400, "Informe seu nome para entrar.");
  await meetingGateway.create(m.id);
  const token = await meetingGateway.token(m.id, name.trim(), host);
  await tx.update(meetingsTable).set({ roomProvisioned: true }).where(eq(meetingsTable.id, m.id));
  return { ...token, title: m.title };
}
export async function joinHost(id: string, name: string) {
  return withMeeting(id, (m, tx) => join(m, tx, name, true));
}
export async function joinGuest(token: string, name: string) {
  const snapshot = await invitedMeeting(token);
  return withMeeting(snapshot.id, (m, tx) => {
    // Recheck under the same lock as revocation/end. A read made before revocation is not authority.
    if (!validInvite(m, token)) throw unavailable();
    return join(m, tx, name, false);
  });
}
