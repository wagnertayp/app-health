import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { getGetArenaOverviewQueryKey, useGetArenaOverview, type ArenaAgent } from "@workspace/api-client-react";
import type { WarpCard } from "@/components/ui/warp-carousel";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingRows, Notice, PageHeader } from "@/components/kit";
import { usePageMeta } from "@/lib/format";
import { LOOK, STATUS, lookFor, shortName } from "@/components/arena/arena-look";
import { ArenaStudio } from "@/components/arena/arena-studio";
import { markArenaEntered, markArenaLeft } from "@/components/arena/arena-return";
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

  const [, navigate] = useLocation();
  // leaving the arena by any route must not replay the Agentes Octo welcome intro
  useEffect(() => { markArenaEntered(); return markArenaLeft; }, []);
  const exit = useCallback(() => navigate("/agentes"), [navigate]);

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
      {phase === "open" ? (
        <AgentField agent={agent} engineReady={engine.configured} onBack={() => setPhase("gallery")} />
      ) : (
        <ArenaStudio
          agents={agents}
          cards={cards}
          index={index}
          onIndexChange={setIndex}
          dissolving={phase === "dissolving"}
          engineReady={engine.configured}
          onSelect={select}
          onDissolved={() => setPhase("open")}
          onExit={exit}
        />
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
