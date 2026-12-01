import { Mic } from "lucide-react";
import { ThinkingOrb } from "@/components/ui/thinking-orbs";
import { STATE_LABEL, fmtElapsed, orbFor, useOctoAssistant } from "./provider";

export function OctoLaunchCard() {
  const { voice, openPanel } = useOctoAssistant();
  const live = voice.state !== "idle" && voice.state !== "error";
  return (
    <section aria-labelledby="octo-card-title" className="relative overflow-hidden rounded-2xl bg-[hsl(222_18%_9%)] p-5 text-[hsl(40_20%_96%)] sm:p-6" data-testid="card-octo-voice">
      <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,hsl(158_52%_46%/.18),transparent_70%)]" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[.03]">
          <ThinkingOrb state={orbFor(voice.state, voice.muted)} size={64} theme="dark" paused={!live} aria-label="" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[.18em] text-[hsl(158_52%_56%)]">Protótipo de voz · tempo real</div>
          <h2 id="octo-card-title" className="mt-1 text-xl font-semibold">Agente Octo</h2>
          <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/60">Converse por voz sobre clientes, horas, invoices, contratos e agentes. O Octo orienta; nenhuma alteração é feita nos dados automaticamente.</p>
        </div>
        <div className="flex items-center gap-3">
          {live && <span className="num text-sm text-white/70" data-testid="text-card-status">{STATE_LABEL[voice.state]} · {fmtElapsed(voice.elapsed)}</span>}
          <button onClick={openPanel} data-testid="button-open-octo-voice" className="flex h-10 items-center gap-2 rounded-full bg-[hsl(158_52%_46%)] px-5 text-sm font-semibold text-[hsl(222_20%_8%)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70">
            <Mic className="h-4 w-4" />{live ? "Abrir conversa" : "Falar com o Octo"}
          </button>
        </div>
      </div>
    </section>
  );
}
