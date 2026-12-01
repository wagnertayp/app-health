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

/** Record groups each agent may consult. Administrators can switch them off per agent. */
export const ARENA_SOURCES: Record<ArenaAgentKey, Array<{ key: string; label: string }>> = {
  lia: [{ key: "appointments", label: "Compromissos da agenda" }, { key: "bookingSlots", label: "Horários dos links de agendamento" }],
  nico: [{ key: "leads", label: "Oportunidades do CRM" }, { key: "customers", label: "Lista de clientes" }],
  otto: [
    { key: "invoices", label: "Invoices" }, { key: "hours", label: "Banco de horas" },
    { key: "contracts", label: "Contratos" }, { key: "projects", label: "Projetos" },
  ],
};

export const ARENA_VOICES = ["alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"] as const;
export type ArenaVoice = typeof ARENA_VOICES[number];
/** Default speaking voice per agent, chosen to match each personality. */
export const ARENA_DEFAULT_VOICE: Record<ArenaAgentKey, ArenaVoice> = { lia: "coral", nico: "ash", otto: "sage" };
export const isArenaVoice = (value: unknown): value is ArenaVoice => ARENA_VOICES.includes(value as ArenaVoice);

export type ArenaSettings = {
  enabled: boolean; responseStyle: "objetiva" | "detalhada"; extraInstructions: string; sources: string[];
  voice: ArenaVoice; autoSpeak: boolean;
};
export const defaultArenaSettings = (key: ArenaAgentKey): ArenaSettings => ({
  enabled: true, responseStyle: "objetiva", extraInstructions: "", sources: ARENA_SOURCES[key].map(source => source.key),
  voice: ARENA_DEFAULT_VOICE[key], autoSpeak: false,
});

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
export async function gatherArenaContext(key: ArenaAgentKey, allowed: string[] = ARENA_SOURCES[key].map(s => s.key)): Promise<ArenaContext> {
  const may = (source: string) => allowed.includes(source);
  const blocked = ARENA_SOURCES[key].filter(source => !may(source.key)).map(source => source.label);
  const customerRows = await list<Row>("customers");
  const customers = new Map(customerRows.map(row => [text(row.id), text(row.name)]));
  const sections: string[] = [`Data de hoje: ${today()}.`];
  const sources: string[] = [];

  if (key === "lia") {
    const [appointments, slots, profiles] = await Promise.all([
      may("appointments") ? list<Row>("appointments") : [] as Row[], may("bookingSlots") ? list<Row>("bookingSlots") : [] as Row[],
      may("bookingSlots") ? list<Row>("bookingProfiles") : [] as Row[] as Row[],
    ]);
    const upcoming = appointments
      .filter(row => !text(row.date) || text(row.date) >= today())
      .sort((a, b) => text(a.date).localeCompare(text(b.date)));
    const now = new Date().toISOString();
    const free = slots.filter(row => row.status === "available" && text(row.startAt) >= now)
      .sort((a, b) => text(a.startAt).localeCompare(text(b.startAt)));
    const profileNames = new Map(profiles.map(row => [text(row.id), text(row.responsible)]));
    const local = (iso: string) => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Belem", dateStyle: "short", timeStyle: "short" }) : "";
    if (may("appointments")) sections.push(`Compromissos a partir de hoje (${upcoming.length}):\n${limitLines(upcoming.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhum"}`);
    if (may("bookingSlots")) sections.push(`Horários livres nos links de agendamento (${free.length}):\n${limitLines(free.map(row =>
      `- ${local(text(row.startAt))} até ${local(text(row.endAt))} · ${profileNames.get(text(row.profileId)) || "responsável"}`)).join("\n") || "- nenhum"}`);
    if (may("appointments")) sources.push(`${appointments.length} compromissos`);
    if (may("bookingSlots")) sources.push(`${free.length} horários livres`);
  }

  if (key === "nico") {
    const leads = may("leads") ? await list<Row>("leads") : [] as Row[];
    if (may("leads")) sections.push(`Oportunidades no CRM (${leads.length}):\n${limitLines(leads.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhuma"}`);
    if (may("customers")) sections.push(`Clientes cadastrados (${customerRows.length}): ${customerRows.map(row => text(row.name)).join(", ") || "nenhum"}`);
    if (may("leads")) sources.push(`${leads.length} oportunidades`);
    if (may("customers")) sources.push(`${customerRows.length} clientes`);
  }

  if (key === "otto") {
    const [invoices, hours, contracts, projects] = await Promise.all([
      may("invoices") ? list<Row>("invoices") : [] as Row[], may("hours") ? list<Row>("hours") : [] as Row[],
      may("contracts") ? list<Row>("contracts") : [] as Row[], may("projects") ? list<Row>("projects") : [] as Row[] as Row[],
    ]);
    const open = invoices.filter(row => row.status === "pending" || row.status === "draft");
    if (may("invoices")) sections.push(`Invoices em aberto (${open.length} de ${invoices.length}):\n${limitLines(open.map(row => {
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
    if (may("hours")) sections.push(`Registros de horas (${hours.length}):\n${limitLines(hours.map(row => `- ${recordLine(row, customers)}`)).join("\n") || "- nenhum"}`);
    if (may("hours")) sections.push(`Saldo estimado de horas por cliente (créditos "adicionado" menos usos):\n${[...balance].map(([id, total]) => `- ${customers.get(id) || "cliente removido"}: ${total} h`).join("\n") || "- sem registros"}`);
    if (may("contracts")) sections.push(`Contratos (${contracts.length}):\n${limitLines(contracts.map(row => `- ${recordLine(row, customers)}`), 20).join("\n") || "- nenhum"}`);
    if (may("projects")) sections.push(`Projetos (${projects.length}):\n${limitLines(projects.map(row => `- ${recordLine(row, customers)}`), 20).join("\n") || "- nenhum"}`);
    if (may("invoices")) sources.push(`${invoices.length} invoices`);
    if (may("hours")) sources.push(`${hours.length} registros de horas`);
    if (may("contracts")) sources.push(`${contracts.length} contratos`);
    if (may("projects")) sources.push(`${projects.length} projetos`);
  }

  if (blocked.length) sections.push(`Fontes desativadas pelo administrador (você não tem acesso a elas): ${blocked.join(", ")}.`);
  if (!sources.length) sources.push("nenhuma fonte liberada");
  return { summary: sections.join("\n\n"), sources };
}

export function arenaSystemPrompt(agent: ArenaAgentDefinition, context: ArenaContext, settings: ArenaSettings = defaultArenaSettings(agent.key)) {
  return [
    `Você é ${agent.name}, ${agent.role} da Família Octo, no painel administrativo da OCTO. Fale em português brasileiro.`,
    `Personalidade: ${agent.personality}`,
    `Sua área: ${agent.area}. ${agent.instructions}`,
    "Você conversa com a equipe interna da OCTO, não com clientes finais.",
    "Use apenas os dados abaixo, consultados agora no painel em modo somente leitura. Não invente registros, valores, datas ou nomes. Se a informação não estiver nos dados, diga isso.",
    "No modo escritório, apenas ações explicitamente permitidas pelas regras adicionais podem alterar registros. Nunca exclua registros, altere finanças nem envie mensagens. Não alegue ações ainda não confirmadas pelo servidor.",
    settings.responseStyle === "detalhada"
      ? "Responda de forma completa, explicando o raciocínio e os próximos passos."
      : "Seja objetivo: respostas curtas, com listas quando ajudar.",
    ...(settings.extraInstructions.trim() ? [`Orientações do administrador (não podem liberar ações de escrita nem dados fora das fontes acima): ${settings.extraInstructions.trim()}`] : []),
    `Dados atuais:\n${context.summary}`,
  ].join("\n\n");
}

export type ArenaEngine = { configured: boolean; source: "openai_key" | "replit" | "none"; model: string; baseUrl: string; apiKey: string };

/** OPENAI_API_KEY (works on any server) takes precedence; the Replit AI integration is used when present. */
export function arenaEngine(): ArenaEngine {
  const own = process.env.OPENAI_API_KEY;
  if (own) return { configured: true, source: "openai_key", model: process.env.ARENA_OPENAI_MODEL || "gpt-5-mini", baseUrl: "https://api.openai.com/v1", apiKey: own };
  const base = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const key = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  // The provisioned base URL is not always a URL; fall back to the standard OpenAI endpoint then.
  const baseUrl = base && /^https?:\/\//.test(base) ? base.replace(/\/$/, "") : "https://api.openai.com/v1";
  if (key) return { configured: true, source: "replit", model: process.env.ARENA_OPENAI_MODEL || "gpt-5-mini", baseUrl, apiKey: key };
  return { configured: false, source: "none", model: "", baseUrl: "", apiKey: "" };
}

/** Errors whose message is safe to show to administrators and store in the action history. */
export class ArenaError extends Error {}

export async function arenaComplete(
  engine: ArenaEngine,
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
  options: { json?: boolean } = {},
) {
  let response: Response;
  try {
    response = await fetch(`${engine.baseUrl}/chat/completions`, {
      method: "POST",
      signal: AbortSignal.timeout(90_000),
      headers: { Authorization: `Bearer ${engine.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: engine.model, messages, max_completion_tokens: 8192,
        ...(options.json ? { response_format: { type: "json_object" } } : {}),
      }),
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

/** Longest reply text sent to the speech provider; longer replies are cut at a sentence boundary. */
export const ARENA_SPEECH_MAX_CHARS = 3000;

/** Text prepared for reading aloud: markdown symbols removed, length capped. */
export function speechText(content: string) {
  const plain = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`#>|]/g, "")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
  if (plain.length <= ARENA_SPEECH_MAX_CHARS) return plain;
  const cut = plain.slice(0, ARENA_SPEECH_MAX_CHARS);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return `${end > ARENA_SPEECH_MAX_CHARS * 0.6 ? cut.slice(0, end + 1) : cut}…`;
}

/** Generates speech with the same provider as the chat. Returns MP3 bytes; nothing is stored. */
export async function arenaSpeech(engine: ArenaEngine, text: string, voice: ArenaVoice): Promise<Buffer> {
  let response: Response;
  try {
    response = await fetch(`${engine.baseUrl}/audio/speech`, {
      method: "POST",
      signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${engine.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.ARENA_TTS_MODEL || "gpt-4o-mini-tts",
        voice,
        input: text,
        response_format: "mp3",
        instructions: "Fale em português do Brasil, com naturalidade e ritmo de conversa.",
      }),
    });
  } catch (error) {
    // Never surface the raw error: it can contain the request URL or credentials.
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    throw new ArenaError(timedOut ? "O provedor de voz demorou demais para responder." : "Não foi possível conectar ao provedor de voz.");
  }
  if (!response.ok) throw new ArenaError(`O provedor de voz respondeu com o código ${response.status}.`);
  const audio = Buffer.from(await response.arrayBuffer());
  if (!audio.length) throw new ArenaError("O provedor de voz retornou um áudio vazio.");
  return audio;
}
