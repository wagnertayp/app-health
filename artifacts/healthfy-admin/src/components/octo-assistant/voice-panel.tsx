import { useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, ChevronDown, Hand, Mic, MicOff, PhoneOff, RefreshCw, Send, Trash2, X } from "lucide-react";
import { ThinkingOrb } from "@/components/ui/thinking-orbs";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { STATE_LABEL, fmtElapsed, orbFor, useOctoAssistant } from "./provider";

const SOLVE_HINT: Record<string, string> = {
  idle: "Pronto quando você estiver.",
  connecting: "Abrindo canal de áudio seguro…",
  listening: "Pode falar. Estou ouvindo.",
  thinking: "Resolvendo sua pergunta…",
  speaking: "Respondendo em voz.",
  error: "A sessão foi interrompida.",
};

export function OctoVoicePanel() {
  const { voice, open, closePanel, minimizePanel } = useOctoAssistant();
  const isMobile = useIsMobile();
  const panelRef = useRef<HTMLElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const [consent, setConsent] = useState(false);
  const [text, setText] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const { state, configured, configError, error, muted, elapsed, messages, audioRef } = voice;
  const live = state !== "idle" && state !== "error";
  const connected = state === "listening" || state === "thinking" || state === "speaking";
  const closeRef = useRef(closePanel);
  closeRef.current = closePanel;

  const minRef = useRef(minimizePanel);
  minRef.current = minimizePanel;
  // Nova autorização a cada nova sessão: ao conectar, o consentimento é consumido.
  useEffect(() => { if (live) setConsent(false); }, [live]);
  useEffect(() => {
    if (open) {
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      closeBtn.current?.focus();
      return;
    }
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && el.isConnected) el.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { minRef.current(); return; }
      if (e.key !== "Tab" || !isMobile || !panelRef.current) return;
      const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), audio[controls], [tabindex]:not([tabindex="-1"])'));
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !inside)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isMobile]);
  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight }); }, [messages, live, open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !connected) return;
    if (voice.sendText(text.trim())) setText("");
  };

  return (
    <div className={cn("no-print pointer-events-none fixed inset-0 z-50", !open && "invisible")} aria-hidden={!open} inert={!open}>
      {isMobile && <div className={cn("absolute inset-0 bg-[hsl(222_30%_4%/.45)] transition-opacity", open ? "pointer-events-auto opacity-100" : "opacity-0")} onClick={minimizePanel} aria-hidden="true" />}
      <section
        ref={panelRef}
        role="dialog"
        aria-modal={isMobile && open ? "true" : undefined}
        aria-labelledby="octo-panel-title"
        data-testid="panel-octo-voice"
        className={cn(
          "pointer-events-auto absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-[hsl(222_18%_8%)] text-[hsl(40_20%_96%)] shadow-[0_30px_80px_-20px_hsl(222_50%_3%/.8)] transition-[transform,opacity] duration-300 ease-out md:inset-x-auto md:bottom-6 md:right-6 md:h-[min(680px,calc(100dvh-48px))] md:w-[400px] md:rounded-3xl",
          open ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0",
        )}
      >
        <header className="flex items-center gap-3 border-b border-white/[.07] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="octo-panel-title" className="text-sm font-semibold">Agente Octo</h2>
            <p className="text-[11px] text-white/45">Voz gerada por IA · protótipo</p>
          </div>
          <span role="status" aria-live="polite" className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium", connected ? "bg-[hsl(158_52%_46%/.14)] text-[hsl(158_52%_62%)]" : state === "error" ? "bg-[hsl(2_64%_48%/.16)] text-[hsl(2_80%_72%)]" : "bg-white/5 text-white/60")} data-testid="status-octo-state">
            <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "bg-[hsl(158_52%_52%)]" : state === "error" ? "bg-[hsl(2_70%_60%)]" : "bg-white/40")} />
            {STATE_LABEL[state]}{live && <span className="num">· {fmtElapsed(elapsed)}</span>}
          </span>
          <button onClick={minimizePanel} aria-label="Minimizar e manter a conversa" title="Minimizar" data-testid="button-minimize-octo" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(158_52%_46%)]">
            <ChevronDown className="h-4 w-4" />
          </button>
          <button ref={closeBtn} onClick={closePanel} title="Fechar e desconectar" aria-label="Fechar e desconectar" data-testid="button-close-octo" className="rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(158_52%_46%)]">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex flex-col items-center gap-3 px-5 pb-4 pt-5">
          <div className="flex items-center gap-3 rounded-full border border-white/10 bg-[hsl(222_20%_5%)] py-2 pl-2 pr-5" data-testid="pill-octo-orb">
            <ThinkingOrb state={orbFor(state, muted)} size={64} theme="dark" paused={!live} aria-label={`Estado: ${STATE_LABEL[state]}`} />
            <div>
              <div className="text-[13px] font-medium">{muted && connected ? "Microfone silenciado" : SOLVE_HINT[state]}</div>
              <div className="num text-[11px] text-white/40">{live ? fmtElapsed(elapsed) : "00:00"}</div>
            </div>
          </div>
        </div>

        <div ref={scrollRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pb-3" aria-live="polite" aria-label="Transcrição" data-testid="list-octo-transcript">
          {configured === null && <p className="text-center text-xs text-white/45">Verificando configuração…</p>}
          {configured === false && (
            <div className="rounded-xl border border-[hsl(38_88%_52%/.3)] bg-[hsl(38_88%_52%/.08)] p-3 text-xs text-[hsl(38_90%_75%)]" role="alert" data-testid="status-octo-config">
              <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-3.5 w-3.5" />Voz não configurada</div>
              <p className="mt-1 text-white/60">{configError || "A chave da OpenAI para voz não está disponível no servidor."}</p>
              <button onClick={() => void voice.refreshConfig()} className="mt-2 flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1 text-white/80 hover:bg-white/10" data-testid="button-retry-config"><RefreshCw className="h-3 w-3" />Verificar novamente</button>
            </div>
          )}
          {error && <div role="alert" className="rounded-xl border border-[hsl(2_64%_48%/.35)] bg-[hsl(2_64%_48%/.1)] p-3 text-xs text-[hsl(2_80%_78%)]" data-testid="text-octo-error">{error}</div>}
          {messages.map((m) => (
            <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")} data-testid={`msg-octo-${m.id}`}>
              <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed", m.role === "user" ? "rounded-br-md bg-[hsl(158_52%_46%/.16)] text-[hsl(158_40%_88%)]" : "rounded-bl-md bg-white/[.06] text-white/85", !m.final && live && "opacity-60")}>
                <span className="sr-only">{m.role === "user" ? "Você: " : "Octo: "}</span>{m.text}
              </div>
            </div>
          ))}
          {!live && configured && (
            <div className="rounded-xl border border-white/10 bg-white/[.03] p-3.5 text-xs leading-relaxed text-white/65">
              <p className="mb-2 font-semibold text-white/85">Antes de começar</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>Você conversará com uma voz gerada por IA, não com uma pessoa.</li>
                <li>Seu áudio e texto são processados pela OpenAI e geram custos de uso.</li>
                <li>A transcrição fica apenas nesta aba e some ao fechá-la.</li>
                <li>O Octo não altera clientes, horas, invoices ou contratos automaticamente.</li>
              </ul>
              <label className="mt-3 flex cursor-pointer items-start gap-2 text-white/80">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-[hsl(158_52%_46%)]" data-testid="checkbox-octo-consent" />
                Entendi e autorizo o uso do microfone nesta sessão.
              </label>
            </div>
          )}
        </div>

        <div className="border-t border-white/[.07] px-4 pb-4 pt-3">
          <audio ref={audioRef} controls autoPlay className="mb-2 h-8 w-full opacity-70 [color-scheme:dark]" aria-label="Áudio do Agente Octo" data-testid="audio-octo" />
          {connected && (
            <form onSubmit={submit} className="mb-3 flex gap-2">
              <label htmlFor="octo-text" className="sr-only">Mensagem para o Octo</label>
              <input id="octo-text" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ou digite uma pergunta…" className="h-9 min-w-0 flex-1 rounded-full border border-white/10 bg-white/5 px-3.5 text-[13px] text-white placeholder:text-white/35 focus:border-[hsl(158_52%_46%)] focus:outline-none" data-testid="input-octo-text" />
              <button type="submit" disabled={!text.trim()} aria-label="Enviar mensagem" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/15 disabled:opacity-40" data-testid="button-octo-send"><Send className="h-3.5 w-3.5" /></button>
            </form>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!live ? (
              <>
                <button onClick={() => void voice.connect()} disabled={!configured || !consent} className="flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[hsl(158_52%_46%)] px-5 text-sm font-semibold text-[hsl(222_20%_8%)] disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70" data-testid="button-octo-start">
                  <Mic className="h-4 w-4" />{state === "error" ? "Tentar novamente" : "Iniciar conversa"}
                </button>
                {messages.length > 0 && (
                  <button onClick={voice.clearTranscript} aria-label="Limpar transcrição" className="flex h-11 items-center gap-1.5 rounded-full border border-white/15 px-4 text-xs text-white/75 hover:bg-white/10" data-testid="button-octo-clear"><Trash2 className="h-3.5 w-3.5" />Limpar</button>
                )}
              </>
            ) : (
              <>
                <button onClick={voice.toggleMute} disabled={!connected} aria-pressed={muted} aria-label={muted ? "Reativar microfone" : "Silenciar microfone"} className={cn("flex h-11 w-11 items-center justify-center rounded-full border border-white/15 hover:bg-white/10 disabled:opacity-40", muted && "bg-white/90 text-[hsl(222_20%_8%)] hover:bg-white")} data-testid="button-octo-mute">
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <button onClick={voice.interrupt} disabled={state !== "thinking" && state !== "speaking"} aria-label="Interromper resposta" className="flex h-11 items-center gap-1.5 rounded-full border border-white/15 px-4 text-xs hover:bg-white/10 disabled:opacity-40" data-testid="button-octo-interrupt"><Hand className="h-3.5 w-3.5" />Interromper</button>
                <button onClick={voice.disconnect} aria-label="Encerrar conversa" className="flex h-11 items-center gap-1.5 rounded-full bg-[hsl(2_64%_48%)] px-4 text-xs font-semibold text-white hover:bg-[hsl(2_64%_44%)]" data-testid="button-octo-end"><PhoneOff className="h-3.5 w-3.5" />Encerrar</button>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
