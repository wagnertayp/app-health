import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownLeft, Database, Eraser, Loader2, MessageSquareReply, Send } from "lucide-react";
import {
  getGetArenaOverviewQueryKey, getListArenaEventsQueryKey, getListArenaMessagesQueryKey,
  useClearArenaMessages, useGetArenaOverview, useListArenaEvents, useListArenaMessages, useSendArenaMessage,
  type ArenaAgent, type ArenaEvent,
} from "@workspace/api-client-react";
import { WarpCarousel, type WarpCard } from "@/components/ui/warp-carousel";
import { Button } from "@/components/ui/button";
import { Confirm, ErrorState, LoadingRows, Notice, PageHeader } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg, relative, usePageMeta } from "@/lib/format";
import liaArt from "@/assets/octo/arena-lia.webp";
import nicoArt from "@/assets/octo/arena-nico.webp";
import ottoArt from "@/assets/octo/arena-otto.webp";

type Look = { art: string; color: string; soft: string; card: Omit<WarpCard, "title" | "value" | "footer"> };

/** Visual identity per agent; the numbers on each card come from the live overview. */
const LOOK: Record<string, Look> = {
  lia: {
    art: liaArt, color: "#b45ce6", soft: "rgba(180, 92, 230, .12)",
    card: {
      detail: "ring", numeral: ["#ffd3f4", "#f2a3ff"], accent: "#ffb8f0", glow: "#c46cf0",
      mesh: ["#4c2d5f", "#3b2245", "#3e285b", "#33204f", "#381844", "#572571", "#644096", "#4f3688", "#8358f6", "#8d54f3", "#5e20ac", "#6e24b7", "#482e6d", "#261b48", "#825bf6", "#d48cff", "#d07bff", "#b359ff", "#2d1837", "#140a1b", "#2c1d66", "#3a2383", "#693bca", "#8b42ef", "#411c5b", "#300753", "#3b006e", "#500f79", "#7e31c1", "#9541f3", "#44245a", "#3f0c69", "#6f15b9", "#d17cff", "#e2a3ff", "#a668ff", "#4b2f60", "#4d2172", "#6819aa", "#9b48dc", "#965dc9", "#7745c4"],
    },
  },
  nico: {
    art: nicoArt, color: "#12a8c9", soft: "rgba(18, 168, 201, .12)",
    card: {
      detail: "wave", numeral: ["#3ad2ff", "#8cf6ff"], accent: "#7fe8ff", glow: "#12b0e8",
      mesh: ["#022852", "#031e3f", "#031934", "#021831", "#021b36", "#022246", "#022345", "#020e1e", "#01040f", "#000416", "#020b31", "#021c57", "#01172f", "#01010c", "#03001d", "#0a0f4c", "#112383", "#0b36af", "#021142", "#050b47", "#0c2e8f", "#165bd4", "#1675fd", "#167bff", "#03288e", "#0438af", "#0d66e7", "#107eec", "#30afff", "#71dcff", "#0356e8", "#0259ec", "#0945b0", "#001a49", "#3f7c9d", "#d4ffff", "#0365ff", "#0256ea", "#052a87", "#00001f", "#1f4c7b", "#9ee7ff"],
    },
  },
  otto: {
    art: ottoArt, color: "#4c4fe0", soft: "rgba(76, 79, 224, .12)",
    card: {
      detail: "cross", labels: ["Administrativo", "8", "∞"], numeral: ["#c9ccff", "#ffffff"], accent: "#a9b0ff", glow: "#5b63f0",
      mesh: ["#05061f", "#0b0f4a", "#161a78", "#06072a", "#1b1f8f", "#2a2fd0", "#0c0d3a", "#3a3ff0", "#5a55ff", "#140a3a", "#2b1d8a", "#6c63ff", "#030418", "#1a1f9a", "#8f8cff", "#04051a"],
    },
  },
};

const STATUS: Record<ArenaAgent["status"], { label: string; dot: string }> = {
  idle: { label: "Disponível", dot: "bg-emerald-500" },
  working: { label: "Trabalhando agora", dot: "bg-amber-400 animate-pulse" },
  error: { label: "Último pedido falhou", dot: "bg-red-500" },
};

const QUICK: Record<string, string[]> = {
  lia: ["Quais compromissos temos nos próximos dias?", "Quais horários ainda estão livres para agendamento?", "Há algum conflito na agenda que eu deva remarcar?"],
  nico: ["Como está o funil do CRM hoje?", "Quais oportunidades devo priorizar agora?", "Sugira perguntas de qualificação para o próximo contato."],
  otto: ["Quais pendências administrativas temos hoje?", "Qual é o saldo de horas de cada cliente?", "Há invoices vencidas ou em rascunho?"],
};

const EVENT_ICON: Record<ArenaEvent["type"], typeof Send> = {
  request: ArrowDownLeft, lookup: Database, reply: MessageSquareReply, error: AlertTriangle,
};

const time = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function AgentesArena() {
  usePageMeta("Arena dos agentes", "Acompanhe Lia, Nico e Otto trabalhando em tempo real.");
  const qc = useQueryClient();
  const { toast } = useToast();
  const overview = useGetArenaOverview({ query: { queryKey: getGetArenaOverviewQueryKey(), refetchInterval: 2500 } });
  const agents = overview.data?.agents ?? [];
  const [index, setIndex] = useState(0);
  const agent = agents[index] ?? agents[0];
  const key = agent?.key ?? "lia";
  const look = LOOK[key] ?? LOOK.lia!;

  const eventsParams = { agentKey: key, limit: 60 };
  const events = useListArenaEvents(eventsParams, { query: { queryKey: getListArenaEventsQueryKey(eventsParams), refetchInterval: 2500, enabled: !!agent } });
  const messages = useListArenaMessages(key, { query: { queryKey: getListArenaMessagesQueryKey(key), enabled: !!agent, refetchInterval: agent?.status === "working" ? 2500 : false } });
  const send = useSendArenaMessage();
  const clear = useClearArenaMessages();
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  // Card content only changes when a count or status changes, so the 3D ring is not rebuilt on every poll.
  const cardSignature = agents.map(a => `${a.key}:${a.actionsToday}:${a.status}`).join("|");
  const cards = useMemo<WarpCard[]>(() => agents.map(a => ({
    ...(LOOK[a.key] ?? LOOK.lia!).card,
    title: `${a.name}\n${a.role}`,
    value: String(a.actionsToday),
    footer: `Ações hoje · ${STATUS[a.status].label}`,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [cardSignature]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages.data?.length, pending, key]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: getGetArenaOverviewQueryKey() });
    void qc.invalidateQueries({ queryKey: getListArenaEventsQueryKey(eventsParams) });
    void qc.invalidateQueries({ queryKey: getListArenaMessagesQueryKey(key) });
  };

  const ask = (text: string) => {
    const message = text.trim();
    if (!message || send.isPending) return;
    setPending(message);
    setDraft("");
    send.mutate({ agentKey: key, data: { message } }, {
      onError: (e) => toast({ title: `${agent?.name ?? "Agente"} não respondeu`, description: errMsg(e), variant: "destructive" }),
      onSettled: () => { setPending(null); refresh(); },
    });
    // the request and lookup events are written right away; show them without waiting for the reply
    setTimeout(refresh, 400);
  };

  const submit = (e: FormEvent) => { e.preventDefault(); ask(draft); };

  if (overview.isLoading) return <div className="space-y-6"><PageHeader title="Arena dos agentes" back={{ href: "/agentes", label: "Agentes Octo" }} /><LoadingRows rows={4} /></div>;
  if (overview.isError || !agent) return <div className="space-y-6"><PageHeader title="Arena dos agentes" back={{ href: "/agentes", label: "Agentes Octo" }} /><ErrorState error={overview.error} onRetry={() => overview.refetch()} /></div>;

  const engine = overview.data!.engine;
  const status = STATUS[agent.status];
  const busy = agent.status === "working" || send.isPending;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title="Arena dos agentes" back={{ href: "/agentes", label: "Agentes Octo" }} />

      {!engine.configured && (
        <Notice tone="red" icon={AlertTriangle} title="Inteligência artificial indisponível">
          Nenhum provedor de IA está configurado no servidor. Os agentes não respondem até que a conexão seja feita.
        </Notice>
      )}

      <section aria-label="Família Octo" className="overflow-hidden rounded-3xl bg-[#05060d]">
        <div className="mx-auto max-w-[900px]">
          <WarpCarousel
            cards={cards}
            index={index}
            onIndexChange={setIndex}
            autoplay={false}
            background="#05060d"
            font="'Stage Grotesk', Arial, sans-serif"
            ariaLabel="Agentes da Família Octo"
            style={{ minHeight: 360, aspectRatio: "16 / 9" }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3" role="tablist" aria-label="Escolher agente">
          {agents.map((a, i) => {
            const s = STATUS[a.status];
            return (
              <button
                key={a.key}
                role="tab"
                aria-selected={i === index}
                onClick={() => setIndex(i)}
                data-testid={`tab-arena-${a.key}`}
                className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${i === index ? "bg-white text-[#05060d]" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
              >
                <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden />{a.name.replace("Octo ", "")}
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)_340px]">
        {/* Identity and live status */}
        <aside className="rounded-2xl border border-[hsl(var(--border))] bg-card p-5" style={{ background: `linear-gradient(180deg, ${look.soft}, transparent 55%)` }}>
          <div className="relative mx-auto aspect-square w-full max-w-[240px]">
            <img src={look.art} alt={`Ilustração de ${agent.name}`} className={`h-full w-full object-contain drop-shadow-xl ${busy ? "arena-working" : "arena-idle"}`} data-testid="img-arena-agent" />
          </div>
          <h2 className="mt-3 text-xl font-semibold">{agent.name}</h2>
          <div className="text-sm font-medium" style={{ color: look.color }}>{agent.role}</div>
          <p className="font-description mt-2 text-[13px] leading-relaxed text-muted-foreground">{agent.personality}</p>
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm" data-testid="text-arena-status">
            <span className={`h-2.5 w-2.5 rounded-full ${status.dot}`} aria-hidden />
            <span className="font-semibold">{status.label}</span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-[hsl(var(--border))] p-3"><dt className="text-xs text-muted-foreground">Ações hoje</dt><dd className="num mt-1 text-xl font-semibold">{agent.actionsToday}</dd></div>
            <div className="rounded-xl border border-[hsl(var(--border))] p-3"><dt className="text-xs text-muted-foreground">Mensagens</dt><dd className="num mt-1 text-xl font-semibold">{agent.messagesTotal}</dd></div>
          </dl>
          <div className="mt-4 text-xs text-muted-foreground">
            <div className="font-semibold uppercase tracking-[.12em]">Consulta</div>
            <div className="font-description mt-1 text-[13px]">{agent.area} · somente leitura</div>
          </div>
        </aside>

        {/* Conversation */}
        <section className="flex min-h-[560px] flex-col rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label={`Conversa com ${agent.name}`}>
          <div className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] px-5 py-3.5">
            <h3 className="font-semibold">Conversa com {agent.name.replace("Octo ", "")}</h3>
            <Button variant="ghost" size="sm" disabled={!messages.data?.length || clear.isPending} onClick={() => setConfirmClear(true)} data-testid="button-arena-clear">
              <Eraser className="mr-1.5 h-4 w-4" />Limpar conversa
            </Button>
          </div>
          <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-5 py-4" style={{ maxHeight: 520 }} data-testid="list-arena-messages">
            {messages.isLoading ? <LoadingRows rows={3} /> : messages.isError ? <ErrorState error={messages.error} onRetry={() => messages.refetch()} /> : (
              <>
                {!messages.data?.length && !pending && (
                  <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                    <p className="font-description max-w-sm text-sm text-muted-foreground">Faça uma pergunta ou escolha um pedido rápido. {agent.name.replace("Octo ", "")} consulta o painel na hora para responder.</p>
                  </div>
                )}
                {messages.data?.map(m => (
                  <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-foreground text-background" : "border border-[hsl(var(--border))]"}`}
                      style={m.role === "assistant" ? { background: look.soft } : undefined}
                      data-testid={`msg-arena-${m.role}`}
                    >
                      {m.content}
                      <div className={`mt-1 text-[10px] ${m.role === "user" ? "text-background/60" : "text-muted-foreground"}`}>{time(m.createdAt)}</div>
                    </div>
                  </div>
                ))}
                {pending && (
                  <>
                    <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-foreground px-4 py-2.5 text-sm text-background">{pending}</div></div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{agent.name.replace("Octo ", "")} está consultando o painel…</div>
                  </>
                )}
              </>
            )}
          </div>
          <div className="border-t border-[hsl(var(--border))] p-4">
            <div className="mb-3 flex flex-wrap gap-2">
              {(QUICK[key] ?? []).map(q => (
                <button key={q} type="button" disabled={busy || !engine.configured} onClick={() => ask(q)}
                  className="rounded-full border border-[hsl(var(--border))] px-3 py-1.5 text-left text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50"
                  data-testid="button-arena-quick">{q}</button>
              ))}
            </div>
            <form onSubmit={submit} className="flex gap-2">
              <label htmlFor="arena-input" className="sr-only">Mensagem</label>
              <input id="arena-input" className="field flex-1" value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)}
                placeholder={`Peça algo para ${agent.name.replace("Octo ", "")}…`} disabled={!engine.configured} data-testid="input-arena-message" />
              <Button type="submit" disabled={!draft.trim() || busy || !engine.configured} data-testid="button-arena-send">
                {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span className="ml-1.5 hidden sm:inline">Enviar</span>
              </Button>
            </form>
          </div>
        </section>

        {/* Live action history */}
        <section className="rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label="Histórico de ações">
          <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-5 py-3.5">
            <h3 className="font-semibold">Histórico de ações</h3>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />Ao vivo</span>
          </div>
          <div className="max-h-[620px] overflow-y-auto px-5 py-4" data-testid="list-arena-events">
            {events.isLoading ? <LoadingRows rows={4} /> : events.isError ? <ErrorState error={events.error} onRetry={() => events.refetch()} /> : !events.data?.length ? (
              <p className="font-description py-8 text-center text-sm text-muted-foreground">Nenhuma ação registrada ainda.</p>
            ) : (
              <ol className="relative space-y-4 border-l border-[hsl(var(--border))] pl-5">
                {events.data.map(ev => {
                  const Icon = EVENT_ICON[ev.type];
                  return (
                    <li key={ev.id} className="relative">
                      <span className={`absolute -left-[31px] top-0 flex h-5 w-5 items-center justify-center rounded-full border bg-card ${ev.type === "error" ? "border-red-300 text-red-600" : "border-[hsl(var(--border))]"}`} style={ev.type === "error" ? undefined : { color: look.color }}>
                        <Icon className="h-3 w-3" />
                      </span>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold">{ev.title}</span>
                        <time className="num shrink-0 text-[11px] text-muted-foreground" dateTime={ev.createdAt} title={time(ev.createdAt)}>{relative(ev.createdAt)}</time>
                      </div>
                      {ev.detail && <p className="font-description mt-0.5 line-clamp-3 text-[12.5px] leading-relaxed text-muted-foreground">{ev.detail}</p>}
                      {ev.durationMs > 0 && <div className="num mt-0.5 text-[11px] text-muted-foreground">{ev.durationMs < 1000 ? `${ev.durationMs} ms` : `${(ev.durationMs / 1000).toFixed(1)} s`}</div>}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>
      </div>

      <Confirm
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Limpar conversa?"
        body={`As mensagens com ${agent.name} serão apagadas. O histórico de ações continua registrado.`}
        confirmLabel="Limpar"
        destructive
        onConfirm={() => clear.mutate({ agentKey: key }, {
          onSuccess: refresh,
          onError: (e) => toast({ title: "Não foi possível limpar", description: errMsg(e), variant: "destructive" }),
        })}
      />
    </div>
  );
}
