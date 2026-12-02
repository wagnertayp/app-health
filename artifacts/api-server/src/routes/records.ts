import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  ListRecordsParams, CreateRecordBody, ListRecordsResponse, CreateRecordResponse,
  ListActivityResponse,
} from "@workspace/api-zod";
import { activity, find, insert, list, remove, replace } from "../lib/healthfy-store";
import { appointmentPhotoPaths } from "../lib/appointment-people";
import { validateOwnedLogo } from "../lib/customer-logos";
import { isConsumedHour, mergeOperationalMetadata, operationalRecord } from "../lib/operational-records";

const router: IRouter = Router();
type ModuleRecord = typeof CreateRecordResponse._output;
type BookingSlot = { id: string; profileId: string; status: "available" | "booked"; appointmentId?: string | null };
const kinds: Record<string, string> = {
  leads: "Oportunidade", projects: "Projeto", transactions: "Transação",
  appointments: "Agendamento", agents: "Agente", tracking: "Evento", hours: "Registro de horas",
  contracts: "Contrato",
};

async function releaseAppointmentSlot(appointment: ModuleRecord, tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const raw = appointment.metadata?.bookingSlotId;
  if (typeof raw !== "string") return;
  const initial = await find<BookingSlot>("bookingSlots", raw, tx);
  if (!initial) return;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`profile:${initial.profileId}`}))`);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`slot:${initial.id}`}))`);
  const slot = await find<BookingSlot>("bookingSlots", initial.id, tx);
  if (slot?.status === "booked" && slot.appointmentId === appointment.id) {
    const { appointmentId: _appointmentId, ...rest } = slot;
    await replace("bookingSlots", slot.id, { ...rest, status: "available" }, tx);
  }
}

router.get("/records/:kind", async (req, res): Promise<void> => {
  const params = ListRecordsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Módulo inválido." }); return; }
  const rows = await list<ModuleRecord>(params.data.kind);
  const output = req.user!.isAdmin ? rows : rows.filter(row => row.kind !== "hours" || isConsumedHour(row)).map(operationalRecord);
  res.json(ListRecordsResponse.parse(output));
});

async function save(req: Request, res: Response, editing: boolean): Promise<void> {
  const params = ListRecordsParams.safeParse(req.params);
  const body = CreateRecordBody.safeParse(req.body);
  if (!params.success || !body.success || !body.data.title.trim()) {
    res.status(400).json({ error: "Confira os dados do registro." }); return;
  }
  const { kind } = params.data;
  const input = body.data;
  if (input.customerId && !(await find("customers", input.customerId))) {
    res.status(400).json({ error: "Cliente vinculado não encontrado." }); return;
  }
  if (kind === "hours" && input.value <= 0) {
    res.status(400).json({ error: "Informe uma quantidade positiva de horas." }); return;
  }
  if (kind === "appointments" && (!input.date || !input.endDate || !Number.isFinite(Date.parse(input.date))
    || !Number.isFinite(Date.parse(input.endDate)) || Date.parse(input.endDate) <= Date.parse(input.date))) {
    res.status(400).json({ error: "Informe início e término válidos; o término deve ser posterior ao início." }); return;
  }
  if (kind === "projects" && input.date && input.endDate && input.endDate < input.date) {
    res.status(400).json({ error: "A conclusão não pode ser anterior ao início." }); return;
  }
  if (kind === "transactions" && !["income", "expense"].includes(String(input.metadata.type))) {
    res.status(400).json({ error: "Selecione receita ou despesa." }); return;
  }
  const old = editing ? await find<ModuleRecord>(kind, req.params.id) : undefined;
  if (editing && !old) { res.status(404).json({ error: "Registro não encontrado." }); return; }
  if (!req.user!.isAdmin) {
    if (kind === "hours" && (!isConsumedHour(input) || (old && !isConsumedHour(old)))) {
      res.status(403).json({ error: "Apenas administradores podem gerenciar créditos de horas." }); return;
    }
    if (kind !== "hours") input.value = old?.value ?? 0;
    input.metadata = mergeOperationalMetadata(kind, input.metadata, old?.metadata);
    // Slot identities come only from the booking flow, never from staff form input.
    if (kind === "appointments") {
      if (old?.metadata.bookingSlotId) input.metadata.bookingSlotId = old.metadata.bookingSlotId;
      else delete input.metadata.bookingSlotId;
    }
  }
  if (kind === "appointments") {
    if (!input.responsible.trim()) { res.status(400).json({ error: "Informe o responsável pelo compromisso." }); return; }
    try {
      const photoPaths = appointmentPhotoPaths(input.metadata);
      let previous: string[] = [];
      try { previous = appointmentPhotoPaths(old?.metadata ?? {}); } catch { /* Invalid legacy metadata is never trusted as an approved image. */ }
      for (const path of photoPaths) {
        if (!previous.includes(path)) await validateOwnedLogo(path, req.user!.id);
      }
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : "Confira as fotos e os participantes." }); return;
    }
  }
  const entity = await db.transaction(async tx => {
    const result = old ? { ...input, id: old.id, kind, createdAt: old.createdAt }
      : (await insert(kind, { ...input, kind }, tx)).entity;
    if (old) await replace(kind, old.id, result, tx);
    if (kind === "appointments" && old && input.status === "Cancelado") await releaseAppointmentSlot(old, tx);
    await activity(`${kinds[kind]} ${old ? "atualizado" : "criado"}`, input.title, kind, result.id, tx);
    return result;
  });
  const parsedEntity = CreateRecordResponse.parse(entity);
  res.status(editing ? 200 : 201).json(req.user!.isAdmin ? parsedEntity : operationalRecord(parsedEntity));
}
router.post("/records/:kind", (req, res) => save(req, res, false));
router.put("/records/:kind/:id", (req, res) => save(req, res, true));
router.delete("/records/:kind/:id", async (req, res): Promise<void> => {
  const params = ListRecordsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Módulo inválido." }); return; }
  const old = await find<ModuleRecord>(params.data.kind, req.params.id);
  if (!old) { res.status(404).json({ error: "Registro não encontrado." }); return; }
  await db.transaction(async tx => {
    if (params.data.kind === "appointments") await releaseAppointmentSlot(old, tx);
    await remove(params.data.kind, old.id, tx);
    await activity(`${kinds[params.data.kind]} excluído`, old.title, params.data.kind, old.id, tx);
  });
  res.sendStatus(204);
});
router.get("/activity", async (req, res): Promise<void> => {
  const rows = await list<typeof ListActivityResponse._output[number]>("activity");
  const safeHours = req.user!.isAdmin ? null : new Set((await list<ModuleRecord>("hours")).filter(isConsumedHour).map(row => row.id));
  const filtered = req.user!.isAdmin ? rows : rows.filter(row => ["leads", "projects", "appointments"].includes(row.entityType)
    || (row.entityType === "hours" && safeHours!.has(row.entityId)));
  res.json(ListActivityResponse.parse(filtered.slice(0, 40)));
});
export default router;
