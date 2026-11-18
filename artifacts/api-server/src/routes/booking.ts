import { Router, type IRouter } from "express";
import { sql } from "drizzle-orm";
import {
  CreateBookingProfileBody,
  CreateBookingProfileResponse,
  CreateBookingSlotBody,
  CreateBookingSlotResponse,
  CreatePublicBookingBody,
  CreatePublicBookingParams,
  CreatePublicBookingResponse,
  DeleteBookingProfileParams,
  DeleteBookingSlotParams,
  GetPublicBookingPageParams,
  GetPublicBookingPageResponse,
  ListBookingProfilesResponse,
  ListBookingSlotsQueryParams,
  ListBookingSlotsResponse,
  UpdateBookingProfileBody,
  UpdateBookingProfileParams,
  UpdateBookingProfileResponse,
} from "@workspace/api-zod";
import { db } from "@workspace/db";
import { requireAdmin } from "../middlewares/authMiddleware";
import { activity, find, insert, list, remove, replace } from "../lib/healthfy-store";
import { getLogoUpload, logoStorage, validLogoPath, validateOwnedLogo } from "../lib/customer-logos";
import { ObjectNotFoundError } from "../lib/objectStorage";
import { createLocalObjectReadStream, getLocalObjectMetadata, isLocalObjectStorage } from "../lib/local-storage";

const router: IRouter = Router();
const profilesKind = "bookingProfiles";
const slotsKind = "bookingSlots";
type BookingProfile = { id: string; createdAt: string; responsible: string; specialty: string; slug: string; photoPath: string | null; bannerPath: string | null; published: boolean };
type BookingSlot = { id: string; createdAt: string; profileId: string; startAt: string; endAt: string; status: "available" | "booked"; appointmentId?: string | null };
const bookingRates = new Map<string, { count: number; until: number }>();

const rawParam = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
const imageUrl = (slug: string, type: "photo" | "banner") => `/api/public/booking/${encodeURIComponent(slug)}/assets/${type}`;

async function saveProfile(req: import("express").Request, res: import("express").Response, editing: boolean): Promise<void> {
  const params = editing ? UpdateBookingProfileParams.safeParse(req.params) : { success: true as const, data: {} };
  const body = (editing ? UpdateBookingProfileBody : CreateBookingProfileBody).safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Confira o nome, especialidade, link e imagens do perfil." }); return; }
  const old = editing ? await find<BookingProfile>(profilesKind, rawParam(req.params.id)) : undefined;
  if (editing && !old) { res.sendStatus(404); return; }
  try {
    for (const path of [body.data.photoPath, body.data.bannerPath]) {
      if (path && path !== old?.photoPath && path !== old?.bannerPath) await validateOwnedLogo(path, req.user!.id);
    }
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : "Confira as imagens enviadas." }); return;
  }
  const result = await db.transaction(async tx => {
    if (old) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${old.id}`}))`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`slug:${body.data.slug.toLowerCase()}`}))`);
    const current = old ? await find<BookingProfile>(profilesKind, old.id, tx) : undefined;
    if (old && !current) return { state: "missing" as const };
    const collision = (await list<BookingProfile>(profilesKind, tx))
      .some(profile => profile.slug.toLowerCase() === body.data.slug.toLowerCase() && profile.id !== current?.id);
    if (collision) return { state: "duplicate" as const };
    const data = {
      ...body.data,
      responsible: body.data.responsible.trim(),
      specialty: body.data.specialty.trim(),
      slug: body.data.slug.toLowerCase(),
      ...(current ? { id: current.id, createdAt: current.createdAt } : {}),
    };
    const profile = current ? (await replace(profilesKind, current.id, data, tx)) as BookingProfile
      : (await insert(profilesKind, data, tx)).entity as BookingProfile;
    await activity(`Perfil de agenda ${current ? "atualizado" : "criado"}`, profile.responsible, profilesKind, profile.id, tx);
    return { state: "saved" as const, profile };
  });
  if (result.state === "missing") { res.sendStatus(404); return; }
  if (result.state === "duplicate") { res.status(409).json({ error: "Este endereço de agenda já está em uso." }); return; }
  res.status(editing ? 200 : 201).json((editing ? UpdateBookingProfileResponse : CreateBookingProfileResponse).parse(result.profile));
}

router.get("/booking/profiles", requireAdmin, async (_req, res): Promise<void> => {
  res.json(ListBookingProfilesResponse.parse(await list<BookingProfile>(profilesKind)));
});
router.post("/booking/profiles", requireAdmin, (req, res) => saveProfile(req, res, false));
router.put("/booking/profiles/:id", requireAdmin, (req, res) => saveProfile(req, res, true));
router.delete("/booking/profiles/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = DeleteBookingProfileParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Perfil inválido." }); return; }
  const result = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${params.data.id}`}))`);
    const profile = await find<BookingProfile>(profilesKind, params.data.id, tx);
    if (!profile) return { state: "missing" as const };
    const related = (await list<BookingSlot>(slotsKind, tx)).filter(slot => slot.profileId === profile.id);
    if (related.some(slot => slot.status === "booked")) return { state: "booked" as const };
    for (const slot of related) await remove(slotsKind, slot.id, tx);
    await remove(profilesKind, profile.id, tx);
    await activity("Perfil de agenda excluído", profile.responsible, profilesKind, profile.id, tx);
    return { state: "deleted" as const };
  });
  if (result.state === "missing") { res.sendStatus(404); return; }
  if (result.state === "booked") { res.status(409).json({ error: "Este perfil tem agendamentos confirmados e não pode ser excluído." }); return; }
  res.sendStatus(204);
});

router.get("/booking/slots", requireAdmin, async (req, res): Promise<void> => {
  const params = ListBookingSlotsQueryParams.safeParse(req.query);
  if (!params.success) { res.status(400).json({ error: "Selecione um perfil válido." }); return; }
  res.json(ListBookingSlotsResponse.parse((await list<BookingSlot>(slotsKind)).filter(slot => slot.profileId === params.data.profileId)));
});
router.post("/booking/slots", requireAdmin, async (req, res): Promise<void> => {
  const body = CreateBookingSlotBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Informe início e fim do horário." }); return; }
  const { profileId, startAt, endAt } = body.data;
  const start = new Date(startAt);
  const end = new Date(endAt);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start || start <= new Date()) {
    res.status(400).json({ error: "O horário precisa ser futuro e ter um término posterior ao início." }); return;
  }
  const profile = await find<BookingProfile>(profilesKind, profileId);
  if (!profile) { res.status(404).json({ error: "Perfil não encontrado." }); return; }
  const outcome = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${profileId}`}))`);
    const slots = (await list<BookingSlot>(slotsKind, tx)).filter(slot => slot.profileId === profileId);
    if (slots.some(slot => start < new Date(slot.endAt) && end > new Date(slot.startAt))) return null;
    const slot = (await insert(slotsKind, { profileId, startAt: start.toISOString(), endAt: end.toISOString(), status: "available" }, tx)).entity as BookingSlot;
    await activity("Horário público liberado", `${profile.responsible} · ${start.toLocaleString("pt-BR")}`, slotsKind, slot.id, tx);
    return slot;
  });
  if (!outcome) { res.status(409).json({ error: "Este horário se sobrepõe a outro horário liberado." }); return; }
  res.status(201).json(CreateBookingSlotResponse.parse(outcome));
});
router.delete("/booking/slots/:id", requireAdmin, async (req, res): Promise<void> => {
  const params = DeleteBookingSlotParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Horário inválido." }); return; }
  const deleted = await db.transaction(async tx => {
    const initial = await find<BookingSlot>(slotsKind, params.data.id, tx);
    if (!initial) return "missing";
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${initial.profileId}`}))`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`slot:${params.data.id}`}))`);
    const slot = await find<BookingSlot>(slotsKind, params.data.id, tx);
    if (!slot) return "missing";
    if (slot.status !== "available") return "booked";
    await remove(slotsKind, slot.id, tx);
    return "deleted";
  });
  if (deleted === "missing") { res.sendStatus(404); return; }
  if (deleted === "booked") { res.status(409).json({ error: "Este horário já está reservado e não pode ser removido." }); return; }
  res.sendStatus(204);
});

router.get("/public/booking/:slug", async (req, res): Promise<void> => {
  const params = GetPublicBookingPageParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Link de agenda inválido." }); return; }
  const profile = (await list<BookingProfile>(profilesKind)).find(item => item.slug === params.data.slug && item.published);
  if (!profile) { res.status(404).json({ error: "Este link de agenda não está disponível." }); return; }
  const now = Date.now();
  const slots = (await list<BookingSlot>(slotsKind))
    .filter(slot => slot.profileId === profile.id && slot.status === "available" && new Date(slot.startAt).getTime() > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map(({ id, startAt, endAt }) => ({ id, startAt, endAt }));
  res.json(GetPublicBookingPageResponse.parse({
    profile: {
      responsible: profile.responsible,
      specialty: profile.specialty,
      slug: profile.slug,
      photoUrl: profile.photoPath ? imageUrl(profile.slug, "photo") : null,
      bannerUrl: profile.bannerPath ? imageUrl(profile.slug, "banner") : null,
    },
    slots,
  }));
});
router.get("/public/booking/:slug/assets/:asset", async (req, res): Promise<void> => {
  const slug = rawParam(req.params.slug);
  const asset = rawParam(req.params.asset);
  if (!slug || (asset !== "photo" && asset !== "banner")) { res.sendStatus(404); return; }
  const profile = (await list<BookingProfile>(profilesKind)).find(item => item.slug === slug && item.published);
  const path = asset === "photo" ? profile?.photoPath : profile?.bannerPath;
  if (!path || !validLogoPath(path)) { res.sendStatus(404); return; }
  const upload = await getLogoUpload(path);
  if (!upload || !["image/png", "image/jpeg", "image/webp"].includes(upload.contentType)) { res.sendStatus(404); return; }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.setHeader("Content-Type", upload.contentType);
  if (isLocalObjectStorage()) {
    try {
      const metadata = await getLocalObjectMetadata(path);
      if (!metadata.size || metadata.size > 5 * 1024 * 1024 || metadata.size !== upload.size) { res.sendStatus(404); return; }
      res.setHeader("Content-Length", metadata.size);
      createLocalObjectReadStream(path).on("error", () => res.destroy()).pipe(res);
      return;
    } catch { res.sendStatus(404); return; }
  }
  try {
    const file = await logoStorage.getObjectEntityFile(path);
    const [metadata] = await file.getMetadata();
    if (Number(metadata.size) !== upload.size || Number(metadata.size) > 5 * 1024 * 1024 || metadata.contentType !== upload.contentType) { res.sendStatus(404); return; }
    const [bytes] = await file.download();
    res.send(bytes);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) { res.sendStatus(404); return; }
    throw error;
  }
});
router.post("/public/booking/:slug/book", async (req, res): Promise<void> => {
  const params = CreatePublicBookingParams.safeParse(req.params);
  const body = CreatePublicBookingBody.safeParse(req.body);
  if (!params.success || !body.success || body.data.customerName.trim().length < 2 || body.data.phone.replace(/\D/g, "").length < 8) {
    res.status(400).json({ error: "Informe seu nome, telefone e escolha um horário." }); return;
  }
  const ip = String(req.ip || req.socket.remoteAddress || "unknown");
  const now = Date.now();
  if (bookingRates.size > 5000) {
    for (const [key, value] of bookingRates) if (value.until < now) bookingRates.delete(key);
  }
  let rate = bookingRates.get(ip);
  if (!rate || rate.until < now) { rate = { count: 0, until: now + 60 * 60 * 1000 }; bookingRates.set(ip, rate); }
  if (++rate.count > 30) { res.status(429).json({ error: "Muitas tentativas. Aguarde um pouco e tente novamente." }); return; }
  const profile = (await list<BookingProfile>(profilesKind)).find(item => item.slug === params.data.slug && item.published);
  if (!profile) { res.status(404).json({ error: "Este link de agenda não está disponível." }); return; }
  const confirmation = await db.transaction(async tx => {
    const currentProfile = await find<BookingProfile>(profilesKind, profile.id, tx);
    if (!currentProfile) return null;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${profile.id}`}))`);
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`slot:${body.data.slotId}`}))`);
    const refreshedProfile = await find<BookingProfile>(profilesKind, profile.id, tx);
    const slot = await find<BookingSlot>(slotsKind, body.data.slotId, tx);
    if (!slot || slot.profileId !== profile.id || slot.status !== "available" || !refreshedProfile?.published || refreshedProfile.slug !== params.data.slug || new Date(slot.startAt) <= new Date()) return null;
    const note = body.data.note?.trim() || "";
    const appointment = (await insert("appointments", {
      title: `Agendamento · ${body.data.customerName.trim()}`,
      status: "Agendado",
      description: note,
      responsible: refreshedProfile.responsible,
      customerId: "",
      value: 0,
      date: slot.startAt,
      endDate: slot.endAt,
      priority: "medium",
      tags: ["Agendamento online"],
      metadata: {
        channel: "Link público",
        reminder: "none",
        participants: [],
        bookingSlotId: slot.id,
        bookingPhone: body.data.phone.trim(),
      },
    }, tx)).entity;
    await replace(slotsKind, slot.id, { ...slot, status: "booked", appointmentId: appointment.id }, tx);
    await activity("Novo agendamento público", currentProfile.responsible, "appointments", appointment.id, tx);
    return { responsible: refreshedProfile.responsible, startAt: slot.startAt, endAt: slot.endAt };
  });
  if (!confirmation) { res.status(409).json({ error: "Esse horário acabou de ser reservado. Escolha outro horário disponível." }); return; }
  res.status(201).json(CreatePublicBookingResponse.parse(confirmation));
});

export default router;
