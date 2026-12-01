import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, MousePointerClick } from "lucide-react";
import { getGetArenaOverviewQueryKey, useGetArenaOverview, type ArenaAgent } from "@workspace/api-client-react";
import { WarpCarousel, type WarpCard } from "@/components/ui/warp-carousel";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingRows, Notice, PageHeader } from "@/components/kit";
import { usePageMeta } from "@/lib/format";
import { LOOK, STATUS, lookFor, shortName } from "@/components/arena/arena-look";
import { DissolveBurst } from "@/components/arena/dissolve-burst";
import { AgentSettings } from "@/components/arena/agent-settings";
import { AgentChat } from "@/components/arena/agent-chat";
import { AgentHistory } from "@/components/arena/agent-history";

type Phase = "gallery" | "dissolving" | "open";

/** Loads each agent illustration once so the 3D cards can paint it onto their textures. */
function useAgentImages() {
  const [images, setImages] = useState<Record<string, HTMLImageElement>>({});
  useEffect(() => {
    let alive = true;
    Promise.all(Object.entries(LOOK).map(([key, look]) => new Promise<[string, HTMLImageElement] | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve([key, img]);
      img.onerror = () => resolve(null);
      img.src = look.art;
    }))).then((loaded) => {
      if (alive) setImages(Object.fromEntries(loaded.filter((x): x is [string, HTMLImageElement] => x !== null)));
    });
    return () => { alive = false; };
  }, []);
  return images;
}

export default function AgentesArena() {
  usePageMeta("Arena dos agentes", "Acompanhe Lia, Nico e Otto trabalhando em tempo real.");
  const overview = useGetArenaOverview({ query: { queryKey: getGetArenaOverviewQueryKey(), refetchInterval: 2500 } });
  const agents = overview.data?.agents ?? [];
  const images = useAgentImages();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>("gallery");
  const agent = agents[index] ?? agents[0];

  // Cards change only when counts, status or images change, so the 3D ring is not rebuilt on every poll.
  const signature = agents.map(a => `${a.key}:${a.actionsToday}:${a.status}`).join("|") + Object.keys(images).join();
  const cards = useMemo<WarpCard[]>(() => agents.map(a => ({
    ...lookFor(a.key).card,
    title: `${a.name}\n${a.role}`,
    value: `${a.actionsToday} ${a.actionsToday === 1 ? "ação" : "ações"}`,
    footer: STATUS[a.status].label,
    image: images[a.key],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [signature]);

  const select = (i: number) => {
    if (phase !== "gallery") return;
    setIndex(i);
    setPhase("dissolving");
  };

  const header = <PageHeader title="Arena dos agentes" back={{ href: "/agentes", label: "Agentes Octo" }} />;
  if (overview.isLoading) return <div className="space-y-6">{header}<LoadingRows rows={4} /></div>;
  if (overview.isError || !agent) return <div className="space-y-6">{header}<ErrorState error={overview.error} onRetry={() => overview.refetch()} /></div>;
  const engine = overview.data!.engine;

  return (
    <div className="space-y-6 pb-10">
      {header}
      {!engine.configured && (
        <Notice tone="red" icon={AlertTriangle} title="Inteligência artificial indisponível">
          Nenhum provedor de IA está configurado no servidor. Os agentes não respondem até que a conexão seja feita.
        </Notice>
      )}

      {phase !== "open" ? (
        <section aria-label="Família Octo" className="relative overflow-hidden rounded-3xl bg-[#05060d]">
          <div className={`mx-auto max-w-[960px] ${phase === "dissolving" ? "arena-dissolve-out" : "fade-up"}`}>
            <WarpCarousel
              cards={cards}
              index={index}
              onIndexChange={setIndex}
              onSelect={select}
              autoplay={false}
              background="#05060d"
              font="'Stage Grotesk', Arial, sans-serif"
              ariaLabel="Agentes da Família Octo. Use as setas para trocar e Enter para abrir."
              style={{ minHeight: 400, aspectRatio: "16 / 9", cursor: "pointer" }}
            />
          </div>
          {phase === "dissolving" && (
            <DissolveBurst src={lookFor(agent.key).art} color={lookFor(agent.key).color} onDone={() => setPhase("open")} />
          )}
          <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Escolher agente">
              {agents.map((a, i) => (
                <button
                  key={a.key}
                  role="tab"
                  aria-selected={i === index}
                  onClick={() => (i === index ? select(i) : setIndex(i))}
                  data-testid={`tab-arena-${a.key}`}
                  className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${i === index ? "bg-white text-[#05060d]" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
                >
                  <span className={`h-2 w-2 rounded-full ${STATUS[a.status].dot}`} aria-hidden />{shortName(a.name)}
                </button>
              ))}
            </div>
            <button onClick={() => select(index)} disabled={phase !== "gallery"} data-testid="button-arena-open"
              className="ml-1 flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
              <MousePointerClick className="h-4 w-4" />Abrir {shortName(agent.name)}
            </button>
          </div>
        </section>
      ) : (
        <AgentField agent={agent} engineReady={engine.configured} onBack={() => setPhase("gallery")} />
      )}
    </div>
  );
}

/** The full agent field: hero, settings, conversation and live history. */
function AgentField({ agent, engineReady, onBack }: { agent: ArenaAgent; engineReady: boolean; onBack: () => void }) {
  const look = lookFor(agent.key);
  const status = STATUS[agent.status];
  const busy = agent.status === "working";
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, []);
  return (
    <div className="arena-field-in space-y-6" data-testid={`field-arena-${agent.key}`}>
      <section className="relative overflow-hidden rounded-3xl bg-[#05060d] text-white">
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(60% 90% at 22% 50%, ${look.color}55, transparent 70%)` }} />
        <div className="relative flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="arena-reassemble shrink-0">
            <img src={look.art} alt={`Ilustração de ${agent.name}`} className={`h-48 w-48 object-contain drop-shadow-2xl sm:h-56 sm:w-56 ${busy ? "arena-working" : "arena-idle"}`} data-testid="img-arena-agent" />
          </div>
          <div className="min-w-0 flex-1">
            <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 mb-2 text-white/70 hover:bg-white/10 hover:text-white" data-testid="button-arena-back">
              <ArrowLeft className="mr-1.5 h-4 w-4" />Voltar à arena
            </Button>
            <h2 className="text-3xl font-semibold">{agent.name}</h2>
            <div className="mt-1 text-sm font-semibold" style={{ color: look.color }}>{agent.role}</div>
            <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-white/65">{agent.personality}</p>
            <div className="mt-5 flex flex-wrap gap-3 text-sm">
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5" data-testid="text-arena-status"><span className={`h-2 w-2 rounded-full ${status.dot}`} aria-hidden />{status.label}</span>
              <span className="num rounded-full bg-white/10 px-3.5 py-1.5">{agent.actionsToday} ações hoje</span>
              <span className="num rounded-full bg-white/10 px-3.5 py-1.5">{agent.messagesTotal} mensagens</span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)_320px]">
        <section className="rounded-2xl border border-[hsl(var(--border))] bg-card p-5" aria-label="Configurações do agente">
          <h3 className="mb-4 font-semibold">Configurações</h3>
          <AgentSettings agentKey={agent.key} name={shortName(agent.name)} color={look.color} />
        </section>
        <AgentChat agent={agent} engineReady={engineReady} />
        <AgentHistory agentKey={agent.key} />
      </div>
    </div>
  );
}
