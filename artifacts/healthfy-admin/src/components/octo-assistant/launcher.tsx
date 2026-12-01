import { ThinkingOrb } from "@/components/ui/thinking-orbs";
import { STATE_LABEL, fmtElapsed, orbFor, useOctoAssistant } from "./provider";

export function OctoLauncher() {
  const { voice, open, openPanel } = useOctoAssistant();
  if (open) return null;
  const live = voice.state !== "idle" && voice.state !== "error";
  return (
    <button
      onClick={openPanel}
      aria-label={live ? `Abrir Agente Octo, ${STATE_LABEL[voice.state]}` : "Abrir Agente Octo"}
      data-testid="button-octo-launcher"
      className="no-print fixed bottom-4 right-4 z-40 flex items-center gap-2.5 rounded-full border border-white/10 bg-[hsl(222_18%_9%)] py-1.5 pl-1.5 pr-4 text-[hsl(40_20%_96%)] shadow-[0_12px_32px_-12px_hsl(222_40%_5%/.7)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(158_52%_46%)] focus-visible:ring-offset-2 md:bottom-6 md:right-6"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5">
        <ThinkingOrb state={orbFor(voice.state, voice.muted)} size={20} theme="dark" paused={!live} aria-label="" />
      </span>
      <span className="text-[13px] font-medium">Agente Octo</span>
      {live && <span className="num text-[11px] text-[hsl(158_52%_56%)]" data-testid="text-launcher-elapsed">{fmtElapsed(voice.elapsed)}</span>}
    </button>
  );
}
