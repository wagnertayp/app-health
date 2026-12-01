import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eraser, Loader2, Send, Square, Volume2 } from "lucide-react";
import {
  getGetArenaAgentSettingsQueryKey, getGetArenaOverviewQueryKey, getGetArenaOfficeQueryKey, getListArenaEventsQueryKey, getListArenaMessagesQueryKey, getListRecordsQueryKey,
  useClearArenaMessages, useGetArenaAgentSettings, useListArenaMessages, useSendArenaMessage, type ArenaAgent,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Confirm, ErrorState, LoadingRows } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { QUICK, clock, lookFor, shortName } from "./arena-look";
import { useArenaSpeech } from "./use-arena-speech";

export function AgentChat({ agent, engineReady }: { agent: ArenaAgent; engineReady: boolean }) {
  const key = agent.key;
  const look = lookFor(key);
  const first = shortName(agent.name);
  const qc = useQueryClient();
  const { toast } = useToast();
  const messages = useListArenaMessages(key, { query: { queryKey: getListArenaMessagesQueryKey(key), refetchInterval: agent.status === "working" ? 2500 : false } });
  const send = useSendArenaMessage();
  const clear = useClearArenaMessages();
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const settings = useGetArenaAgentSettings(key, { query: { queryKey: getGetArenaAgentSettingsQueryKey(key) } });
  const speech = useArenaSpeech(key, (description) => toast({ title: "Não foi possível tocar o áudio", description, variant: "destructive" }));
  const speechBlocked = engineReady ? "" : "Áudio indisponível: nenhum provedor de IA configurado no servidor.";
  const paused = agent.status === "paused";
  const busy = agent.status === "working" || send.isPending;
  const blocked = busy || !engineReady || paused;

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [messages.data?.length, pending]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: getGetArenaOfficeQueryKey() });
    void qc.invalidateQueries({ queryKey: getListRecordsQueryKey("appointments") });
    void qc.invalidateQueries({ queryKey: getListRecordsQueryKey("leads") });
    void qc.invalidateQueries({ queryKey: getGetArenaOverviewQueryKey() });
    void qc.invalidateQueries({ queryKey: getListArenaEventsQueryKey({ agentKey: key, limit: 60 }) });
    void qc.invalidateQueries({ queryKey: getListArenaMessagesQueryKey(key) });
  };

  const ask = (text: string) => {
    const message = text.trim();
    if (!message || blocked) return;
    setPending(message);
    setDraft("");
    send.mutate({ agentKey: key, data: { message } }, {
      onSuccess: (reply) => { if (settings.data?.autoSpeak && engineReady) void speech.play(reply.id); },
      onError: (e) => { setDraft(message); toast({ title: `${first} não respondeu`, description: errMsg(e), variant: "destructive" }); },
      onSettled: () => { setPending(null); refresh(); },
    });
    // request and lookup events are written right away; show them before the reply arrives
    setTimeout(refresh, 400);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(draft); };

  return (
    <section className="flex min-h-[640px] flex-col rounded-2xl border border-[hsl(var(--border))] bg-card" aria-label={`Conversa com ${agent.name}`}>
      <div className="flex items-center justify-between gap-3 border-b border-[hsl(var(--border))] px-5 py-3.5">
        <h3 className="font-semibold">Conversa com {first}</h3>
        <Button variant="ghost" size="sm" disabled={!messages.data?.length || clear.isPending} onClick={() => setConfirmClear(true)} data-testid="button-arena-clear">
          <Eraser className="mr-1.5 h-4 w-4" />Limpar conversa
        </Button>
      </div>
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-5 py-4" style={{ maxHeight: "min(64vh, 720px)", minHeight: 360 }} data-testid="list-arena-messages">
        {messages.isLoading ? <LoadingRows rows={3} /> : messages.isError ? <ErrorState error={messages.error} onRetry={() => messages.refetch()} /> : (
          <>
            {!messages.data?.length && !pending && (
              <p className="py-10 text-center text-sm text-muted-foreground">
                {paused ? `${first} está pausado. Ative nas configurações para conversar.` : `Faça uma pergunta ou escolha um pedido rápido. ${first} consulta o painel na hora para responder.`}
              </p>
            )}
            {messages.data?.map(m => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-foreground text-background" : "border border-[hsl(var(--border))]"}`}
                  style={m.role === "assistant" ? { background: look.soft } : undefined}
                  data-testid={`msg-arena-${m.role}`}
                >
                  {m.content}
                  <div className={`mt-1.5 flex items-center gap-2 text-[10px] ${m.role === "user" ? "text-background/60" : "text-muted-foreground"}`}>
                    {clock(m.createdAt)}
                    {m.role === "assistant" && <ListenButton
                      state={speech.state?.messageId === m.id ? speech.state.phase : null}
                      disabledReason={speechBlocked}
                      color={look.color}
                      onPlay={() => void speech.play(m.id)}
                      onStop={speech.stop}
                    />}
                  </div>
                </div>
              </div>
            ))}
            {pending && (
              <>
                <div className="flex justify-end"><div className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-foreground px-4 py-2.5 text-sm text-background">{pending}</div></div>
                <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{first} está consultando o painel…</div>
              </>
            )}
          </>
        )}
      </div>
      <div className="border-t border-[hsl(var(--border))] p-4">
        <div className="mb-3 flex flex-wrap gap-2">
          {(QUICK[key] ?? []).map(q => (
            <button key={q} type="button" disabled={blocked} onClick={() => ask(q)}
              className="rounded-full border border-[hsl(var(--border))] px-3 py-1.5 text-left text-xs font-medium transition-colors hover:bg-muted disabled:opacity-50"
              data-testid="button-arena-quick">{q}</button>
          ))}
        </div>
        <form onSubmit={submit} className="flex gap-2">
          <label htmlFor="arena-input" className="sr-only">Mensagem</label>
          <input id="arena-input" className="field flex-1" value={draft} maxLength={2000} onChange={(e) => setDraft(e.target.value)}
            placeholder={paused ? `${first} está pausado` : `Peça algo para ${first}…`} disabled={!engineReady || paused} data-testid="input-arena-message" />
          <Button type="submit" disabled={!draft.trim() || blocked} data-testid="button-arena-send">
            {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="ml-1.5 hidden sm:inline">Enviar</span>
          </Button>
        </form>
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
    </section>
  );
}

/** "Ouvir" control for one reply: idle, generating the audio, or playing (press to stop). */
function ListenButton({ state, disabledReason, color, onPlay, onStop }: {
  state: "loading" | "playing" | null; disabledReason: string; color: string; onPlay: () => void; onStop: () => void;
}) {
  const label = state === "playing" ? "Parar" : state === "loading" ? "Gerando áudio…" : "Ouvir";
  return (
    <button
      type="button"
      onClick={state ? onStop : onPlay}
      disabled={!!disabledReason}
      title={disabledReason || undefined}
      aria-label={disabledReason || label}
      aria-pressed={state === "playing"}
      className="ml-auto inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-[hsl(var(--border))] bg-card px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
      data-testid="button-arena-listen"
    >
      {state === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : state === "playing"
        ? <Square className="h-3 w-3" style={{ color, fill: color }} />
        : <Volume2 className="h-3.5 w-3.5" style={{ color }} />}
      {label}
      {state === "playing" && <span className="arena-eq" aria-hidden style={{ color }}><i /><i /><i /></span>}
    </button>
  );
}
