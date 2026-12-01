import type { ArenaOfficePlan, ArenaOfficePlanActionsItem } from "@workspace/api-zod";
import { ArenaError, type ArenaAgentKey } from "./arena";

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const statuses = ["Novo", "Em negociação", "Ganho", "Perda"];

/** Provider output is untrusted. A small, closed action vocabulary is enforced independently of prompts. */
export function validateOfficePlan(value: unknown, agent: ArenaAgentKey): ArenaOfficePlan {
  if (!value || typeof value !== "object") throw new ArenaError("O agente não retornou um plano válido.");
  const plan = value as Record<string, unknown>;
  if (typeof plan.reply !== "string" || plan.reply.length > 8000 || !Array.isArray(plan.actions) || plan.actions.length > 3) {
    throw new ArenaError("O agente não retornou um plano válido.");
  }
  if (!plan.reply.trim() && !plan.actions.length) throw new ArenaError("O agente retornou uma resposta vazia.");
  const actions = plan.actions.map((raw: unknown): ArenaOfficePlanActionsItem => {
    if (!raw || typeof raw !== "object") throw new ArenaError("Ação inválida.");
    const a = raw as Record<string, unknown>;
    const fields = ["type", "title", "description", "recordId", "customerId", "status", "date", "endDate", "responsible"];
    if (Object.keys(a).some(k => !fields.includes(k)) || typeof a.title !== "string" || !a.title.trim() || a.title.length > 200) {
      throw new ArenaError("Confira o título e os campos da ação.");
    }
    if (a.type !== "create_task" && !(a.type === "create_appointment" && agent === "lia") && !(a.type === "update_lead" && agent === "nico")) {
      throw new ArenaError("Essa ação não é permitida para este agente.");
    }
    for (const field of ["description", "date", "endDate", "responsible"] as const) {
      if (a[field] !== undefined && (typeof a[field] !== "string" || a[field].length > (field === "description" ? 2000 : 120))) {
        throw new ArenaError("Os campos da ação são inválidos.");
      }
    }
    for (const field of ["recordId", "customerId"]) {
      if (a[field] !== undefined && (typeof a[field] !== "string" || !uuid.test(a[field]))) throw new ArenaError("Registro vinculado inválido.");
    }
    if (a.type === "update_lead" && (!a.recordId || !statuses.includes(String(a.status)))) throw new ArenaError("Informe a oportunidade e uma etapa válida.");
    if (a.type === "create_appointment" && (
      typeof a.date !== "string" || typeof a.endDate !== "string" || !/[zZ]|[+-]\d{2}:\d{2}$/.test(a.date) ||
      !/[zZ]|[+-]\d{2}:\d{2}$/.test(a.endDate) || !Number.isFinite(Date.parse(a.date)) ||
      !Number.isFinite(Date.parse(a.endDate)) || Date.parse(a.endDate) <= Date.parse(a.date) ||
      typeof a.responsible !== "string" || !a.responsible.trim()
    )) throw new ArenaError("Informe data, início, término, fuso horário e responsável para agendar.");
    return a as ArenaOfficePlanActionsItem;
  });
  return { reply: plan.reply, actions };
}
