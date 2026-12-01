import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceState = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";
export type VoiceMessage = { id: string; role: "user" | "assistant"; text: string; final: boolean };
const API = `${import.meta.env.BASE_URL}api/octo/voice`;
const LIVE_STATES: VoiceState[] = ["listening", "thinking", "speaking"];

function pageContext() {
  const page = window.location.pathname.replace(import.meta.env.BASE_URL, "").split("/")[0] || "invoices";
  return ["dashboard", "clientes", "projetos", "crm", "financeiro", "invoices", "contratos", "produtos", "horas", "multi-agenda", "agentes", "configuracoes"].includes(page) ? page : "outro";
}

export function useOctoVoice() {
  const [state, setState] = useState<VoiceState>("idle");
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [configError, setConfigError] = useState("");
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RTCDataChannel | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const connectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const durationTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const generation = useRef(0);
  const stateRef = useRef<VoiceState>("idle");
  const mutedRef = useRef(false);
  const speakingRef = useRef(false);
  const mounted = useRef(true);
  const configVersion = useRef(0);
  const setStatus = useCallback((value: VoiceState) => {
    stateRef.current = value;
    if (mounted.current) setState(value);
  }, []);

  const release = useCallback(() => {
    generation.current++;
    clearInterval(timerRef.current);
    clearTimeout(connectTimer.current);
    clearTimeout(durationTimer.current);
    abortRef.current?.abort();
    abortRef.current = null;
    const channel = channelRef.current;
    const peer = peerRef.current;
    channelRef.current = null;
    peerRef.current = null;
    // Clear callbacks before closing: user ending a call must not become an error.
    if (channel) { channel.onopen = null; channel.onmessage = null; channel.onclose = null; channel.onerror = null; channel.close(); }
    if (peer) { peer.onconnectionstatechange = null; peer.ontrack = null; peer.close(); }
    micRef.current?.getTracks().forEach(track => track.stop());
    micRef.current = null;
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.srcObject = null; }
    speakingRef.current = false;
    mutedRef.current = false;
  }, []);

  const disconnect = useCallback(() => {
    release();
    setStatus("idle");
    if (mounted.current) {
      setMuted(false);
      setMessages(items => items.map(item => ({ ...item, final: true })));
    }
  }, [release, setStatus]);

  const fail = useCallback((message: string) => {
    release();
    setStatus("error");
    if (mounted.current) { setError(message); setMuted(false); }
  }, [release, setStatus]);

  const refreshConfig = useCallback(async () => {
    const request = ++configVersion.current;
    setConfigured(null);
    setConfigError("");
    try {
      const result = await fetch(`${API}/status`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000) });
      if (!result.ok) throw new Error(result.status === 401 || result.status === 403
        ? "Sua sessão expirou ou não tem permissão. Entre novamente."
        : "Não foi possível verificar a configuração.");
      const data: unknown = await result.json();
      if (!data || typeof data !== "object" || !("configured" in data) || typeof data.configured !== "boolean") throw new Error("Resposta de configuração inválida.");
      if (!mounted.current || request !== configVersion.current) return;
      setConfigured(data.configured);
      if (!data.configured) setConfigError("Falta cadastrar OPENAI_API_KEY nos segredos do servidor. O protótipo não simula uma conexão.");
    } catch (cause) {
      if (!mounted.current || request !== configVersion.current) return;
      setConfigured(false);
      setConfigError(cause instanceof Error && cause.name !== "TimeoutError" ? cause.message : "A verificação demorou demais. Tente novamente.");
    }
  }, []);

  const appendMessage = useCallback((id: string, role: VoiceMessage["role"], text: string, final: boolean, replace = false) => {
    if (!mounted.current) return;
    setMessages(items => {
      const existing = items.find(item => item.id === id);
      const message = { id, role, final, text: (replace ? text : `${existing?.text ?? ""}${text}`).slice(-16000) };
      return existing ? items.map(item => item.id === id ? message : item) : [...items.slice(-99), message];
    });
  }, []);

  const connect = useCallback(async () => {
    if (stateRef.current === "connecting" || LIVE_STATES.includes(stateRef.current)) return;
    if (!configured) { setError("Configure a chave da OpenAI e verifique novamente antes de iniciar."); return; }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setError("Use um navegador com WebRTC e acesso ao microfone em uma conexão HTTPS.");
      setStatus("error");
      return;
    }
    release();
    const current = generation.current;
    const isCurrent = () => mounted.current && generation.current === current;
    setError("");
    setMuted(false);
    setElapsed(0);
    setStatus("connecting");
    const abort = new AbortController();
    abortRef.current = abort;
    connectTimer.current = setTimeout(() => { if (isCurrent()) fail("A conexão demorou demais. Confira o microfone e tente novamente."); }, 35_000);
    try {
      const mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!isCurrent()) { mic.getTracks().forEach(track => track.stop()); return; }
      micRef.current = mic;
      const peer = new RTCPeerConnection();
      peerRef.current = peer;
      const audio = audioRef.current;
      if (!audio) throw new Error("Abra o painel de voz antes de iniciar.");
      peer.ontrack = event => {
        if (!isCurrent()) return;
        audio.srcObject = new MediaStream([event.track]);
        void audio.play().catch(() => {
          if (isCurrent()) setError("O navegador bloqueou o áudio automático. Aperte play no reprodutor para ouvir o Octo.");
        });
      };
      mic.getAudioTracks().forEach(track => {
        peer.addTrack(track, mic);
        track.onended = () => { if (isCurrent()) fail("O microfone foi desconectado. Conecte-o e inicie novamente."); };
      });
      const channel = peer.createDataChannel("oai-events");
      channelRef.current = channel;
      let greeted = false;
      channel.onopen = () => {
        if (!isCurrent()) return;
        clearTimeout(connectTimer.current);
        setStatus("listening");
        const startedAt = Date.now();
        timerRef.current = setInterval(() => { if (isCurrent()) setElapsed(Math.floor((Date.now() - startedAt) / 1000)); }, 1000);
        durationTimer.current = setTimeout(() => {
          if (isCurrent()) {
            disconnect();
            setError("Sessão encerrada após 10 minutos para limitar o consumo. Inicie outra conversa se desejar.");
          }
        }, 10 * 60_000);
      };
      channel.onmessage = ({ data }: MessageEvent<string>) => {
        if (!isCurrent()) return;
        let event: Record<string, unknown>;
        try { event = JSON.parse(data); } catch { return; }
        if (!event || typeof event !== "object") return;
        const type = event.type;
        const id = String(event.item_id ?? event.response_id ?? "response");
        switch (type) {
          case "session.created":
            if (!greeted) {
              greeted = true;
              channel.send(JSON.stringify({ type: "response.create", response: { instructions: "Cumprimente brevemente em português: apresente-se como Octo, assistente de voz por IA, e pergunte qual tarefa do painel a pessoa quer realizar. Não use listas." } }));
            }
            break;
          case "input_audio_buffer.speech_started":
            speakingRef.current = false;
            setStatus("listening");
            break;
          case "input_audio_buffer.speech_stopped": setStatus("thinking"); break;
          case "response.created": setStatus("thinking"); break;
          case "output_audio_buffer.started":
            speakingRef.current = true;
            setStatus("speaking");
            break;
          case "output_audio_buffer.stopped":
          case "output_audio_buffer.cleared":
            speakingRef.current = false;
            setStatus("listening");
            break;
          case "response.done": {
            const response = event.response as { status?: string } | undefined;
            if (response?.status === "failed") setError("A OpenAI não concluiu a resposta. Confira os limites da conta ou tente novamente.");
            if (!speakingRef.current) setStatus("listening");
            break;
          }
          case "response.output_audio_transcript.delta":
            if (typeof event.delta === "string") appendMessage(`a-${id}`, "assistant", event.delta, false);
            break;
          case "response.output_audio_transcript.done":
            if (typeof event.transcript === "string") appendMessage(`a-${id}`, "assistant", event.transcript, true, true);
            break;
          case "conversation.item.input_audio_transcription.completed":
            if (typeof event.transcript === "string") appendMessage(`u-${id}`, "user", event.transcript, true, true);
            break;
          case "conversation.item.input_audio_transcription.failed":
            setError("Não foi possível transcrever esta fala. Você pode repetir ou digitar.");
            break;
          case "error":
            // Do not expose raw provider error payloads in the UI.
            setError("O serviço de voz informou um erro. Encerre e tente novamente se a conversa não continuar.");
            if (!speakingRef.current) setStatus("listening");
            break;
        }
      };
      channel.onclose = () => { if (isCurrent()) fail("A conversa foi desconectada. Inicie novamente para continuar."); };
      channel.onerror = () => { if (isCurrent()) fail("Falha no canal da conversa. Confira a conexão."); };
      peer.onconnectionstatechange = () => {
        if (isCurrent() && ["failed", "closed", "disconnected"].includes(peer.connectionState)) {
          fail("A conexão de voz caiu. Confira sua internet e tente novamente.");
        }
      };
      const offer = await peer.createOffer();
      if (!isCurrent()) return;
      await peer.setLocalDescription(offer);
      if (!isCurrent()) return;
      const result = await fetch(`${API}/session`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sdp: offer.sdp, consent: true, page: pageContext() }),
        signal: abort.signal,
      });
      if (!isCurrent()) return;
      const response = await result.json();
      if (!result.ok) {
        if (result.status === 503) { setConfigured(false); setConfigError(response.error ?? "Configuração da OpenAI pendente."); }
        throw new Error(typeof response.error === "string" ? response.error : "Não foi possível iniciar a voz.");
      }
      if (typeof response.sdp !== "string" || !response.sdp.startsWith("v=0")) throw new Error("Resposta de conexão inválida.");
      await peer.setRemoteDescription({ type: "answer", sdp: response.sdp });
    } catch (cause) {
      if (!isCurrent()) return;
      const name = cause instanceof Error ? cause.name : "";
      fail(name === "NotAllowedError"
        ? "Acesso ao microfone negado. Permita o microfone nas configurações do navegador e tente novamente."
        : name === "NotFoundError"
          ? "Nenhum microfone foi encontrado. Conecte um microfone para conversar."
          : cause instanceof Error ? cause.message : "Não foi possível iniciar a conversa.");
    }
  }, [configured, release, setStatus, fail, disconnect, appendMessage]);

  const toggleMute = useCallback(() => {
    if (!LIVE_STATES.includes(stateRef.current)) return;
    const next = !mutedRef.current;
    mutedRef.current = next;
    micRef.current?.getAudioTracks().forEach(track => { track.enabled = !next; });
    setMuted(next);
  }, []);
  const interrupt = useCallback(() => {
    const channel = channelRef.current;
    if (channel?.readyState !== "open" || !["thinking", "speaking"].includes(stateRef.current)) return;
    channel.send(JSON.stringify({ type: "response.cancel" }));
    channel.send(JSON.stringify({ type: "output_audio_buffer.clear" }));
    speakingRef.current = false;
    setStatus("listening");
  }, [setStatus]);
  const sendText = useCallback((value: string) => {
    const channel = channelRef.current;
    const text = value.trim().slice(0, 2000);
    if (!text || channel?.readyState !== "open" || !LIVE_STATES.includes(stateRef.current)) return false;
    if (stateRef.current !== "listening") interrupt();
    channel.send(JSON.stringify({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } }));
    channel.send(JSON.stringify({ type: "response.create" }));
    appendMessage(`text-${crypto.randomUUID()}`, "user", text, true);
    setStatus("thinking");
    return true;
  }, [appendMessage, interrupt, setStatus]);
  const clearTranscript = useCallback(() => {
    if (stateRef.current !== "connecting" && !LIVE_STATES.includes(stateRef.current)) setMessages([]);
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refreshConfig();
    const stop = () => disconnect();
    window.addEventListener("pagehide", stop);
    return () => {
      mounted.current = false;
      configVersion.current++;
      window.removeEventListener("pagehide", stop);
      release();
    };
  }, [refreshConfig, disconnect, release]);

  return { state, configured, configError, error, muted, elapsed, messages, audioRef, refreshConfig, connect, disconnect, toggleMute, interrupt, sendText, clearTranscript };
}
