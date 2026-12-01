import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ArrowLeft, MousePointerClick } from "lucide-react";
import type { ArenaAgent } from "@workspace/api-client-react";
import { WarpCarousel, type WarpCard } from "@/components/ui/warp-carousel";
import { DissolveBurst } from "./dissolve-burst";
import { STATUS, lookFor, shortName } from "./arena-look";

type Props = {
  agents: ArenaAgent[];
  cards: WarpCard[];
  index: number;
  onIndexChange: (index: number) => void;
  dissolving: boolean;
  engineReady: boolean;
  onSelect: (index: number) => void;
  onDissolved: () => void;
  onExit: () => void;
};

/** Full-screen selection studio: the 3D ring of agents covers the whole window until one is opened. */
export function ArenaStudio({ agents, cards, index, onIndexChange, dissolving, engineReady, onSelect, onDissolved, onExit }: Props) {
  const agent = agents[index] ?? agents[0]!;
  const look = lookFor(agent.key);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    stageRef.current?.querySelector<HTMLElement>("[aria-roledescription=carousel]")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onExit(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = overflow; window.removeEventListener("keydown", onKey); };
  }, [onExit]);

  return createPortal(
    <section className="arena-studio fixed inset-0 z-[60] flex flex-col bg-[#05060d] text-white" role="dialog" aria-modal="true" aria-label="Arena dos agentes" data-testid="arena-studio">
      <div aria-hidden className="pointer-events-none absolute inset-0 transition-[background] duration-700" style={{ background: `radial-gradient(55% 45% at 50% 52%, ${look.color}26, transparent 70%)` }} />
      <header className="relative flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <button onClick={onExit} className="flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" data-testid="button-arena-exit">
          <ArrowLeft className="h-4 w-4" />Agentes Octo
        </button>
        <div className="text-center">
          <div className="text-[10px] font-semibold uppercase tracking-[.22em] text-white/45">Família Octo</div>
          <h1 className="text-lg font-semibold sm:text-xl">Arena dos agentes</h1>
        </div>
        <div className="w-[132px]" aria-hidden />
      </header>

      {!engineReady && (
        <div className="relative mx-auto flex items-center gap-2 rounded-full bg-red-500/15 px-4 py-1.5 text-xs text-red-200">
          <AlertTriangle className="h-3.5 w-3.5" />Nenhum provedor de IA configurado. Os agentes não respondem até a conexão ser feita.
        </div>
      )}

      <div ref={stageRef} className="relative min-h-0 flex-1">
        <div className={`h-full w-full ${dissolving ? "arena-dissolve-out" : "fade-up"}`}>
          <WarpCarousel
            cards={cards}
            index={index}
            onIndexChange={onIndexChange}
            onSelect={onSelect}
            autoplay={false}
            background="#05060d"
            font="'Stage Grotesk', Arial, sans-serif"
            ariaLabel="Agentes da Família Octo. Use as setas para trocar e Enter para abrir."
            style={{ height: "100%", minHeight: 320, aspectRatio: "auto", cursor: "pointer" }}
          />
        </div>
        {dissolving && <DissolveBurst src={look.art} color={look.color} onDone={onDissolved} />}
      </div>

      <footer className="relative flex flex-col items-center gap-3 px-5 pb-6 pt-2">
        <p className="max-w-xl text-center text-[13px] text-white/55">{agent.personality}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-full bg-white/[.06] p-1" role="tablist" aria-label="Escolher agente">
            {agents.map((a, i) => (
              <button
                key={a.key}
                role="tab"
                aria-selected={i === index}
                onClick={() => (i === index ? onSelect(i) : onIndexChange(i))}
                data-testid={`tab-arena-${a.key}`}
                className={`flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${i === index ? "bg-white text-[#05060d]" : "text-white/70 hover:bg-white/10 hover:text-white"}`}
              >
                <span className={`h-2 w-2 rounded-full ${STATUS[a.status].dot}`} aria-hidden />{shortName(a.name)}
              </button>
            ))}
          </div>
          <button onClick={() => onSelect(index)} disabled={dissolving} data-testid="button-arena-open"
            className="flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-lg transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
            style={{ background: look.color }}>
            <MousePointerClick className="h-4 w-4" />Abrir {shortName(agent.name)}
          </button>
        </div>
      </footer>
    </section>,
    document.body,
  );
}
