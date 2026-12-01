import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, CheckCircle2, Circle, ClipboardList, Loader2, MessageSquare, Pause, Play, RefreshCw, Settings2, ShieldCheck, Sparkles } from "lucide-react";
import {
  getGetArenaOfficeQueryKey, getGetArenaOverviewQueryKey, getListArenaEventsQueryKey, useGetArenaOffice, useGetArenaOverview,
  useListArenaEvents, useRunArenaOffice, useUpdateArenaOffice, useUpdateArenaOfficeTask, type ArenaAgent, type ArenaOfficeTask,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows, Notice, PageHeader, Segmented } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg, relative, usePageMeta } from "@/lib/format";
import { EVENT_ICON, LOOK, STATUS, clock, lookFor, shortName } from "@/components/arena/arena-look";
import { ArenaStudio } from "@/components/arena/arena-studio";
import type { WarpCard } from "@/components/ui/warp-carousel";
import { markArenaEntered, markArenaLeft } from "@/components/arena/arena-return";
import { AgentSettings } from "@/components/arena/agent-settings";
import { AgentChat } from "@/components/arena/agent-chat";
import { AgentHistory } from "@/components/arena/agent-history";
import { DemoAgents } from "@/components/arena/demo-agents";

type Side = "settings" | "history";
const POLL = 4000;
const EVENTS_PARAMS = { limit: 40 };

/** Reuse the original illustrations on the existing Arena carousel's card textures. */
function useAgentImages() {
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
  useEffect(() => {
    let alive = true;
    for (const [key, look] of Object.entries(LOOK)) {
      const image = new Image();
      image.onload = () => { if (alive) setImages(previous => ({ ...previous, [key]: image })); };
      image.src = look.art;
    }
    return () => { alive = false; };
  }, []);
  return images;
}

export default function AgentesArena() {
  usePageMeta("Arena dos agentes", "Escolha Lia, Nico ou Otto para entrar no escritório.");
  const overview = useGetArenaOverview({ query: { queryKey: getGetArenaOverviewQueryKey(), refetchInterval: POLL } });
  const [phase, setPhase] = useState<"gallery" | "dissolving" | "office">("gallery");
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<{ key: string; side: Side } | null>(null);
  const images = useAgentImages();
  const agents = overview.data?.agents ?? [];
  const cards = useMemo<WarpCard[]>(() => agents.map(agent => ({
    ...lookFor(agent.key).card,
    title: `${agent.name}\n${agent.role}`,
    value: `${agent.actionsToday} ${agent.actionsToday === 1 ? "ação" : "ações"}`,
    footer: STATUS[agent.status].label,
    image: images[agent.key],
  })), [agents, images]);
  const [, navigate] = useLocation();
  const exit = useCallback(() => navigate("/agentes"), [navigate]);
  const enterOffice = useCallback(() => setPhase("office"), []);
  useEffect(() => { markArenaEntered(); return markArenaLeft; }, []);

  const header = <PageHeader title={phase === "office" ? "Escritório dos agentes" : "Arena dos agentes"} back={{ href: "/agentes", label: "Agentes Octo" }}
    actions={phase === "office" ? <Button variant="outline" onClick={() => setPhase("gallery")} data-testid="button-office-arena"><ArrowLeft className="mr-1.5 h-4 w-4" />Voltar à arena</Button> : undefined} />;
  if (overview.isLoading) return <div className="space-y-6">{header}<LoadingRows rows={5} /></div>;
  if (overview.isError || !overview.data) return <div className="space-y-6">{header}<ErrorState error={overview.error} onRetry={() => overview.refetch()} /></div>;
  const { engine } = overview.data;
  const agent = open ? agents.find(a => a.key === open.key) : undefined;

  if (agents.length && phase !== "office") {
    return <ArenaStudio
      agents={agents}
      cards={cards}
      index={index}
      onIndexChange={i => { if (phase === "gallery") setIndex(i); }}
      dissolving={phase === "dissolving"}
      engineReady={engine.configured}
      onSelect={i => {
        const selected = agents[i];
        if (phase !== "gallery" || !selected) return;
        setIndex(i);
        setOpen({ key: selected.key, side: "settings" });
        setPhase("dissolving");
      }}
      onDissolved={enterOffice}
      onExit={exit}
    />;
  }

  return (
    <div className="min-w-0 space-y-5 pb-10">
      {header}
      {!engine.configured && (
        <Notice tone="red" icon={AlertTriangle} title="Inteligência artificial indisponível">
          Nenhum provedor de IA está configurado no servidor. As conversas não respondem até que a conexão seja feita.
        </Notice>
      )}
      {agent && open ? (
        <>
          <ControlBar />
          <AgentField key={agent.key} agent={agent} initialSide={open.side} engineReady={engine.configured} onBack={() => setOpen(null)} />
        </>
      ) : (
        <Office agents={agents} onOpen={(key, side) => setOpen({ key, side })} />
      )}
    </div>
  );
}

function Office({ agents, onOpen }: { agents: ArenaAgent[]; onOpen: (key: string, side: Side) => void }) {
  const office = useGetArenaOffice({ query: { queryKey: getGetArenaOfficeQueryKey(), refetchInterval: POLL } });
  const tasks = office.data?.tasks ?? [];
  const pendingBy = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of tasks) if (t.status === "pending") m[t.agentKey] = (m[t.agentKey] ?? 0) + 1;
    return m;
  }, [tasks]);

  return (
    <div className="space-y-5">
      <ControlBar />
      {agents.length === 0 ? (
        <EmptyState icon={ClipboardList} title="Nenhum agente no escritório" body="O servidor não retornou agentes." />
      ) : (
        <div className="grid gap-3 md:grid-cols-3" data-testid="grid-office-agents">
          {agents.map((a, i) => <Desk key={a.key} agent={a} pending={pendingBy[a.key] ?? 0} index={i} onOpen={onOpen} />)}
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <TaskBoard loading={office.isLoading} error={office.isError ? office.error : null} retry={() => office.refetch()} tasks={tasks} />
        <LiveFeed />
      </div>
      <DemoAgents />
    </div>
  );
}

function ControlBar() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const office = useGetArenaOffice({ query: { queryKey: getGetArenaOfficeQueryKey(), refetchInterval: POLL } });
  const update = useUpdateArenaOffice();
  const run = useRunArenaOffice();
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: getGetArenaOfficeQueryKey() });
    void qc.invalidateQueries({ queryKey: getGetArenaOverviewQueryKey() });
    void qc.invalidateQueries({ queryKey: getListArenaEventsQueryKey(EVENTS_PARAMS) });
  };
  if (office.isLoading) return <div className="h-[92px] animate-pulse rounded-2xl bg-muted" />;
  if (office.isError || !office.data) return <ErrorState error={office.error} onRetry={() => office.refetch()} />;
  const o = office.data;
  const toggle = () => update.mutate({ data: { autonomous: !o.autonomous } }, {
    onSuccess: () => { refresh(); toast({ title: o.autonomous ? "Escritório pausado" : "Escritório retomado", description: o.autonomous ? "Rotinas e escritas bloqueadas. Conversas de consulta seguem disponíveis." : "A rotina automática volta a rodar a cada minuto." }); },
    onError: e => toast({ title: "Não foi possível alterar", description: errMsg(e), variant: "destructive" }),
  });
  const runNow = () => run.mutate(undefined, {
    onSuccess: () => { refresh(); toast({ title: "Rotina executada" }); },
    onError: e => toast({ title: "A rotina falhou", description: errMsg(e), variant: "destructive" }),
  });

  return (
    <section className="relative overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-[hsl(222_16%_10%)] p-4 text-[hsl(40_20%_96%)] sm:p-5" data-testid="section-office-control">
      <div aria-hidden className="dot-grid pointer-events-none absolute inset-0 opacity-30 invert" />
      <div className="relative flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            {o.autonomous && <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/60" />}
            <span className={`relative h-3 w-3 rounded-full ${o.running ? "bg-amber-400" : o.autonomous ? "bg-emerald-400" : "bg-zinc-500"}`} />
          </span>
          <div>
            <div className="text-sm font-semibold" data-testid="text-office-state">{o.running ? "Rotina em execução" : o.autonomous ? "Escritório em funcionamento" : "Escritório pausado"}</div>
            <div className="num text-[11px] text-white/55">
              {o.lastRunAt ? `Última rotina ${relative(o.lastRunAt)}` : "Nenhuma rotina ainda"}
              {o.autonomous && o.nextRunAt ? ` · próxima ${clock(o.nextRunAt)}` : ""}
            </div>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={runNow} disabled={!o.autonomous || o.running || run.isPending} data-testid="button-office-run">
            {run.isPending || o.running ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}Rodar agora
          </Button>
          <Button size="sm" onClick={toggle} disabled={update.isPending} className={o.autonomous ? "bg-white/10 text-white hover:bg-white/20" : "bg-emerald-500 text-[hsl(222_20%_8%)] hover:bg-emerald-400"} data-testid="button-office-toggle">
            {update.isPending ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : o.autonomous ? <Pause className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
            {o.autonomous ? "Pausar escritório" : "Retomar escritório"}
          </Button>
        </div>
      </div>
      <p className="relative mt-3 flex items-start gap-1.5 text-[12px] leading-relaxed text-white/60"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />{o.policy}</p>
      {o.lastError && <p className="relative mt-2 rounded-lg bg-red-500/15 px-3 py-2 text-[12px] text-red-200" data-testid="text-office-error">Última falha: {o.lastError}</p>}
    </section>
  );
}

function Desk({ agent, pending, index, onOpen }: { agent: ArenaAgent; pending: number; index: number; onOpen: (key: string, side: Side) => void }) {
  const look = lookFor(agent.key);
  const st = STATUS[agent.status];
  const busy = agent.status === "working";
  return (
    <article className="fade-up group relative overflow-hidden rounded-2xl border border-[hsl(var(--border))] bg-card p-4 transition-transform duration-200 hover:-translate-y-0.5" style={{ animationDelay: `${index * 70}ms` }} data-testid={`card-desk-${agent.key}`}>
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-70 transition-transform duration-500 group-hover:scale-110" style={{ background: look.soft }} />
      <div className="relative flex gap-3">
        <img src={look.art} alt="" className={`h-20 w-20 shrink-0 object-contain ${busy ? "arena-working" : agent.status === "paused" ? "opacity-50 grayscale" : "arena-idle"}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="truncate text-base font-semibold">{shortName(agent.name)}</h3>
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground" data-testid={`status-desk-${agent.key}`}><span className={`h-2 w-2 rounded-full ${st.dot}`} />{st.label}</span>
          </div>
          <div className="text-xs font-semibold" style={{ color: look.color }}>{agent.role}</div>
          <div className="num mt-2 flex gap-3 text-[11px] text-muted-foreground">
            <span><b className="text-foreground">{agent.actionsToday}</b> ações hoje</span>
            <span><b className="text-foreground">{pending}</b> pendentes</span>
          </div>
        </div>
      </div>
      <div className="relative mt-3 min-h-[2.5rem] rounded-lg bg-muted/60 px-3 py-2 text-[12px]" data-testid={`text-desk-last-${agent.key}`}>
        {agent.lastAction ? <><span className="line-clamp-1">{agent.lastAction}</span>{agent.lastActionAt && <span className="text-[11px] text-muted-foreground">{relative(agent.lastActionAt)}</span>}</> : <span className="text-muted-foreground">Sem atividade registrada.</span>}
      </div>
      <div className="relative mt-3 flex gap-2">
        <Button size="sm" className="flex-1" onClick={() => onOpen(agent.key, "history")} data-testid={`button-desk-chat-${agent.key}`}><MessageSquare className="mr-1.5 h-3.5 w-3.5" />Conversar</Button>
        <Button size="sm" variant="outline" onClick={() => onOpen(agent.key, "settings")} aria-label={`Configurar ${shortName(agent.name)}`} data-testid={`button-desk-settings-${agent.key}`}><Settings2 className="h-3.5 w-3.5" /></Button>
      </div>
    </article>
  );
}

function TaskBoard({ tasks, loading, error, retry }: { tasks: ArenaOfficeTask[]; loading: boolean; error: unknown; retry: () => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [filter, setFilter] = useState<"pending" | "done" | "all">("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const update = useUpdateArenaOfficeTask();
  const rows = tasks.filter(t => filter === "all" || t.status === filter);
  const toggle = (t: ArenaOfficeTask) => {
    setBusyId(t.id);
    update.mutate({ taskId: t.id, data: { status: t.status === "pending" ? "done" : "pending" } }, {
      onSuccess: () => { void qc.invalidateQueries({ queryKey: getGetArenaOfficeQueryKey() }); void qc.invalidateQueries({ queryKey: getGetArenaOverviewQueryKey() }); },
      onError: e => toast({ title: "Não foi possível atualizar a tarefa", description: errMsg(e), variant: "destructive" }),
      onSettled: () => setBusyId(null),
    });
  };
  return (
    <section className="rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label="Tarefas internas" data-testid="section-office-tasks">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[hsl(var(--border))] px-4 py-3">
        <h3 className="flex items-center gap-2 font-semibold"><ClipboardList className="h-4 w-4" />Tarefas internas</h3>
        <Segmented value={filter} onChange={(v: "pending" | "done" | "all") => setFilter(v)} testId="filter-office-tasks" options={[{ value: "pending", label: "Pendentes" }, { value: "done", label: "Feitas" }, { value: "all", label: "Todas" }]} />
      </div>
      <div className="max-h-[460px] overflow-y-auto p-2">
        {loading ? <div className="p-2"><LoadingRows rows={4} /></div> : error ? <div className="p-2"><ErrorState error={error} onRetry={retry} /></div> : rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">{filter === "pending" ? "Nada pendente. A rotina cria tarefas a partir de agenda, CRM e administrativo." : "Nenhuma tarefa neste filtro."}</p>
        ) : (
          <ul className="space-y-1">
            {rows.map(t => {
              const look = lookFor(t.agentKey);
              const done = t.status === "done";
              return (
                <li key={t.id} className="fade-up flex gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60" data-testid={`row-task-${t.id}`}>
                  <button onClick={() => toggle(t)} disabled={busyId === t.id} aria-label={done ? "Reabrir tarefa" : "Marcar como feita"} className="mt-0.5 shrink-0 transition-transform active:scale-90" data-testid={`button-task-toggle-${t.id}`}>
                    {busyId === t.id ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /> : done ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4 text-muted-foreground" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-semibold ${done ? "text-muted-foreground line-through" : ""}`}>{t.title}</div>
                    {t.description && <p className="line-clamp-2 text-[12px] text-muted-foreground">{t.description}</p>}
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="font-semibold" style={{ color: look.color }}>{t.agentKey.charAt(0).toUpperCase() + t.agentKey.slice(1)}</span>
                      <span>{{ appointments: "Agenda", leads: "CRM", projects: "Projetos", invoices: "Invoices", manual: "Pedido da equipe" }[t.sourceKind] ?? "Operação interna"}</span><span className="num">{relative(t.createdAt)}</span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function LiveFeed() {
  const events = useListArenaEvents(EVENTS_PARAMS, { query: { queryKey: getListArenaEventsQueryKey(EVENTS_PARAMS), refetchInterval: POLL } });
  return (
    <section className="rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label="Atividade ao vivo" data-testid="section-office-feed">
      <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-4 py-3">
        <h3 className="font-semibold">Atividade ao vivo</h3>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />a cada 4 s</span>
      </div>
      <div className="max-h-[460px] overflow-y-auto px-4 py-3">
        {events.isLoading ? <LoadingRows rows={4} /> : events.isError ? <ErrorState error={events.error} onRetry={() => events.refetch()} /> : !events.data?.length ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Nenhuma ação registrada ainda.</p>
        ) : (
          <ol className="space-y-2.5">
            {events.data.map(ev => {
              const Icon = EVENT_ICON[ev.type] ?? Sparkles;
              const look = lookFor(ev.agentKey);
              return (
                <li key={ev.id} className="fade-up flex gap-2.5" data-testid={`row-event-${ev.id}`}>
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ev.type === "error" ? "bg-red-100 text-red-600" : ""}`} style={ev.type === "error" ? undefined : { background: look.soft, color: look.color }}><Icon className="h-3 w-3" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold">{ev.title}</span>
                      <time className="num shrink-0 text-[11px] text-muted-foreground">{clock(ev.createdAt)}</time>
                    </div>
                    {ev.detail && <p className="line-clamp-2 text-[12px] text-muted-foreground">{ev.detail}</p>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}

/** The full agent field: hero, chat, settings and live history. */
function AgentField({ agent, initialSide, engineReady, onBack }: { agent: ArenaAgent; initialSide: Side; engineReady: boolean; onBack: () => void }) {
  const look = lookFor(agent.key);
  const status = STATUS[agent.status];
  const busy = agent.status === "working";
  const [side, setSide] = useState<Side>(initialSide);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  return (
    <div className="fade-up space-y-5" data-testid={`field-arena-${agent.key}`}>
      <section className="relative overflow-hidden rounded-2xl bg-[hsl(222_16%_10%)] text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 90% at 18% 50%, ${look.color}55, transparent 70%)` }} />
        <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <img src={look.art} alt={`Ilustração de ${agent.name}`} className={`h-32 w-32 shrink-0 object-contain drop-shadow-2xl ${busy ? "arena-working" : "arena-idle"}`} data-testid="img-arena-agent" />
          <div className="min-w-0 flex-1">
            <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 mb-1 text-white/70 hover:bg-white/10 hover:text-white" data-testid="button-arena-back"><ArrowLeft className="mr-1.5 h-4 w-4" />Escritório</Button>
            <h2 className="text-2xl font-semibold">{agent.name}</h2>
            <div className="text-sm font-semibold" style={{ color: look.color }}>{agent.role}</div>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/65">{agent.personality}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1" data-testid="text-arena-status"><span className={`h-2 w-2 rounded-full ${status.dot}`} />{status.label}</span>
              <span className="num rounded-full bg-white/10 px-3 py-1">{agent.actionsToday} ações hoje</span>
              <span className="num rounded-full bg-white/10 px-3 py-1">{agent.messagesTotal} mensagens</span>
            </div>
          </div>
        </div>
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_400px]">
        <AgentChat agent={agent} engineReady={engineReady} />
        <aside className="space-y-3 lg:sticky lg:top-4" aria-label="Painel lateral do agente">
          <div className="flex rounded-xl border border-[hsl(var(--border))] bg-muted/60 p-1" role="tablist">
            {([["settings", "Configurações"], ["history", "Histórico ao vivo"]] as const).map(([value, label]) => (
              <button key={value} role="tab" aria-selected={side === value} onClick={() => setSide(value)} data-testid={`tab-arena-side-${value}`}
                className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition-all ${side === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>{label}</button>
            ))}
          </div>
          {side === "settings" ? (
            <section className="rounded-2xl border border-[hsl(var(--border))] bg-card p-5" role="tabpanel"><AgentSettings agentKey={agent.key} name={shortName(agent.name)} color={look.color} /></section>
          ) : <div role="tabpanel"><AgentHistory agentKey={agent.key} /></div>}
        </aside>
      </div>
      {agent.key === "nico" && <DemoAgents />}
    </div>
  );
}
