import { list } from "./healthfy-store";

export type ArenaAgentKey = "lia" | "nico" | "otto";

export type ArenaAgentDefinition = {
  key: ArenaAgentKey;
  name: string;
  role: string;
  personality: string;
  area: string;
  instructions: string;
};

/** The Octo family. Personalities follow the commercial naming brief supplied by the client. */
export const ARENA_AGENTS: ArenaAgentDefinition[] = [
  {
    key: "lia",
    name: "Octo Lia",
    role: "Secretária virtual",
    personality: "A atenciosa da família. Cuida da agenda, confirma compromissos e encontra outro horário quando os planos mudam.",
    area: "Agenda, links de agendamento e horários disponíveis",
    instructions: "Responda sobre compromissos, horários livres e confirmações. Sugira remarcações quando houver conflito.",
  },
  {
    key: "nico",
    name: "Octo Nico",
    role: "Agente de pré-vendas · SDR",
    personality: "O comunicativo da família. Puxa conversa, faz as perguntas certas e marca a reunião com o comercial.",
    area: "CRM, oportunidades e clientes",
    instructions: "Responda sobre o funil (Novo, Em negociação, Ganho, Perda), priorize oportunidades e sugira próximos contatos e perguntas de qualificação.",
  },
  {
    key: "otto",
    name: "Octo Otto",
    role: "Agente administrativo",
    personality: "O metódico da família. Organiza documentos, acompanha pendências e deixa tudo pronto para aprovação.",
    area: "Invoices, banco de horas, contratos e projetos",
    instructions: "Responda sobre cobranças pendentes ou vencidas, saldo de horas, contratos e projetos. Liste pendências em ordem de prioridade.",
  },
];

export const arenaAgent = (key: string) => ARENA_AGENTS.find(agent => agent.key === key);

type Row = Record<string, unknown>;
const text = (value: unknown) => typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
const today = () => new Date().toISOString().slice(0, 10);
const limitLines = (lines: string[], max = 40) =>
  lines.length > max ? [...lines.slice(0, max), `… mais ${lines.length - max} registros não listados`] : lines;

function recordLine(row: Row, customers: Map<string, string>) {
  return [
    text(row.date) && `data ${text(row.date)}${text(row.endDate) ? ` até ${text(row.endDate)}` : ""}`,
    `"${text(row.title) || "sem título"}"`,
    text(row.status) && `status ${text(row.status)}`,
    customers.get(text(row.customerId)) && `cliente ${customers.get(text(row.customerId))}`,
    text(row.responsible) && `responsável ${text(row.responsible)}`,
    typeof row.value === "number" && row.value ? `valor ${row.value}` : "",
    text(row.description) && `obs: ${text(row.description).slice(0, 140)}`,
  ].filter(Boolean).join(" · ");
}

export type ArenaContext = { summary: string; sources: string[] };

/** Read-only snapshot of the records each agent is allowed to consult. Never mutates data. */
export async function gatherArenaContext(key: ArenaAgentKey): Promise<ArenaContext> {
  const customerRows = await list<Row>("customers");
  const customers = new Map(customerRows.map(row => [text(row.id), text(row.name)]));
  const sections: string[] = [`Data de hoje: ${today()}.`];
  const sources: string[] = [];

  if (key === "lia") {
    const [appointments, slots, profiles] = await Promise.all([
      list<Row>("appointments"), list<Row>("bookingSlots"), list<Row>("bookingProfiles"),
    ]);
    const upcoming = appointments
      .filter(row => !text(row.date) || text(row.date) >= today())
      .sort((a, b) => text(a.date).localeCompare(text(b.date)));
    const now = new Date().toISOString();
    const free = slots.filter(row => row.status === "available" && text(row.startAt) >= now)
      .sort((a, b) => text(a.startAt).localeCompare(text(b.startAt)));
    const profileNames = new Map(profiles.map(row => [text(row.id), text(row.responsible)]));
    const local = (iso: string) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Belem", dateStyle: "short", timeStyle: "short" }) : "";
    sections.push(`Compromissos a partir de hoje (${upcoming.length}):\n${limitLines(upcoming.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhum"}`);
    sections.push(`Horários livres nos links de agendamento (${free.length}):\n${limitLines(free.map(row =>
      `- ${local(text(row.startAt))} até ${local(text(row.endAt))} · ${profileNames.get(text(row.profileId)) || "responsável"}`)).join("\n") || "- nenhum"}`);
    sources.push(`${appointments.length} compromissos`, `${free.length} horários livres`);
  }

  if (key === "nico") {
    const leads = await list<Row>("leads");
    sections.push(`Oportunidades no CRM (${leads.length}):\n${limitLines(leads.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhuma"}`);
    sections.push(`Clientes cadastrados (${customerRows.length}): ${customerRows.map(row => text(row.name)).join(", ") || "nenhum"}`);
    sources.push(`${leads.length} oportunidades`, `${customerRows.length} clientes`);
  }

  if (key === "otto") {
    const [invoices, hours, contracts, projects] = await Promise.all([
      list<Row>("invoices"), list<Row>("hours"), list<Row>("contracts"), list<Row>("projects"),
    ]);
    const open = invoices.filter(row => row.status === "pending" || row.status === "draft");
    sections.push(`Invoices em aberto (${open.length} de ${invoices.length}):\n${limitLines(open.map(row => {
      const customer = row.customer && typeof row.customer === "object" ? text((row.customer as Row).name) : "";
      const overdue = row.status === "pending" && text(row.dueDate) && text(row.dueDate) < today() ? " · VENCIDA" : "";
      return `- ${text(row.number)} · ${customer} · R$ ${text(row.total)} · vence ${text(row.dueDate)} · ${row.status === "draft" ? "rascunho" : "pendente"}${overdue}`;
    })).join("\n") || "- nenhuma"}`);
    const balance = new Map<string, number>();
    for (const row of hours) {
      const id = text(row.customerId);
      const amount = typeof row.value === "number" ? row.value : 0;
      balance.set(id, (balance.get(id) ?? 0) + (row.status === "adicionado" ? amount : -amount));
    }
    sections.push(`Registros de horas (${hours.length}):\n${limitLines(hours.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhum"}`);
    sections.push(`Saldo estimado de horas por cliente (créditos "adicionado" menos usos):\n${[...balance].map(([id, total]) => `- ${customers.get(id) || "cliente removido"}: ${total} h`).join("\n") || "- sem registros"}`);
    sections.push(`Contratos (${contracts.length}):\n${limitLines(contracts.map(row => `- ${recordLine(row, customers)}`), 20).join("\n") || "- nenhum"}`);
    sections.push(`Projetos (${projects.length}):\n${limitLines(projects.map(row => `- ${recordLine(row, customers)}`), 20).join("\n") || "- nenhum"}`);
    sources.push(`${invoices.length} invoices`, `${hours.length} registros de horas`, `${contracts.length} contratos`, `${projects.length} projetos`);
  }

  return { summary: sections.join("\n\n"), sources };
}

export function arenaSystemPrompt(agent: ArenaAgentDefinition, context: ArenaContext) {
  return [
    `Você é ${agent.name}, ${agent.role} da Família Octo, no painel administrativo da OCTO. Fale em português brasileiro.`,
    `Personalidade: ${agent.personality}`,
    `Sua área: ${agent.area}. ${agent.instructions}`,
    "Você conversa com a equipe interna da OCTO, não com clientes finais.",
    "Use apenas os dados abaixo, consultados agora no painel em modo somente leitura. Não invente registros, valores, datas ou nomes. Se a informação não estiver nos dados, diga isso.",
    "Você não cria, altera nem exclui registros e não envia mensagens. Quando algo precisar ser feito, diga o passo e onde fazer no painel.",
    "Seja objetivo: respostas curtas, com listas quando ajudar.",
    `Dados atuais:\n${context.summary}`,
  ].join("\n\n");
}

export type ArenaEngine = { configured: boolean; source: "openai_key" | "replit" | "none"; model: string; baseUrl: string; apiKey: string };

/** OPENAI_API_KEY (works on any server) takes precedence; the Replit AI integration is used when present. */
export function arenaEngine(): ArenaEngine {
  const own = process.env.OPENAI_API_KEY;
  if (own) return { configured: true, source: "openai_key", model: process.env.ARENA_OPENAI_MODEL || "gpt-4o-mini", baseUrl: "https://api.openai.com/v1", apiKey: own };
  const base = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const key = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  // The provisioned base URL is not always a URL; fall back to the standard OpenAI endpoint then.
  const baseUrl = base && /^https?:\/\//.test(base) ? base.replace(/\/$/, "") : "https://api.openai.com/v1";
  if (key) return { configured: true, source: "replit", model: process.env.ARENA_OPENAI_MODEL || "gpt-5-mini", baseUrl, apiKey: key };
  return { configured: false, source: "none", model: "", baseUrl: "", apiKey: "" };
}

/** Errors whose message is safe to show to administrators and store in the action history. */
export class ArenaError extends Error {}

export async function arenaComplete(engine: ArenaEngine, messages: Array<{ role: "system" | "user" | "assistant"; content: string }>) {
  let response: Response;
  try {
    response = await fetch(`${engine.baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${engine.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: engine.model, messages, max_completion_tokens: 8192 }),
    });
  } catch (error) {
    // Never surface the raw error: it can contain the request URL or credentials.
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ArenaError(timedOut ? "O provedor de IA demorou demais para responder." : "Não foi possível conectar ao provedor de IA.");
  }
  if (!response.ok) throw new ArenaError(`O provedor de IA respondeu com o código ${response.status}.`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: string | null } }> };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new ArenaError("O modelo retornou uma resposta vazia.");
  return reply;
}
