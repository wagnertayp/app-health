import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "@livekit/components-styles";
import {
  LiveKitRoom,
  GridLayout,
  ParticipantTile,
  RoomAudioRenderer,
  TrackToggle,
  useTracks,
  useConnectionState,
  useParticipants,
  useRoomContext,
} from "@livekit/components-react";
import { ConnectionState, DisconnectReason, Track } from "livekit-client";
import { Camera, LogOut, Mic, MonitorUp, PhoneOff, Users, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/kit";

export type RoomSession = { serverUrl: string; participantToken: string; title: string };

export function meetingWindowOpen(startAt: string, endAt: string, now = Date.now()) {
  const s = new Date(startAt).getTime() - 30 * 60_000;
  const e = new Date(endAt).getTime() + 30 * 60_000;
  return now >= s && now <= e;
}

export const WINDOW_RULE = "A entrada é liberada de 30 minutos antes do início até 30 minutos após o término. Limite de 20 participantes por sala.";

/** Lobby: asks a name and explicit consent. No device permission is requested here. */
export function MeetingLobby({ title, defaultName = "", busy, error, onJoin, onCancel, disabled }: {
  title: string; defaultName?: string; busy?: boolean; error?: string; disabled?: boolean;
  onJoin: (v: { name: string; audio: boolean; video: boolean }) => void; onCancel?: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [audio, setAudio] = useState(false);
  const [video, setVideo] = useState(false);
  const [consent, setConsent] = useState(false);
  const needConsent = audio || video;
  const valid = name.trim().length > 0 && name.trim().length <= 80 && (!needConsent || consent);
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => { e.preventDefault(); if (valid && !disabled) onJoin({ name: name.trim(), audio, video }); }}
    >
      <h2 className="text-xl font-semibold" data-testid="text-lobby-title">{title}</h2>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-medium">Seu nome</span>
        <input className="field h-11" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required data-testid="input-lobby-name" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 py-3 text-[13px] font-medium">
          <input type="checkbox" checked={audio} onChange={(e) => setAudio(e.target.checked)} data-testid="checkbox-lobby-mic" />
          <Mic className="h-4 w-4" /> Entrar com microfone
        </label>
        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 py-3 text-[13px] font-medium">
          <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} data-testid="checkbox-lobby-camera" />
          <Camera className="h-4 w-4" /> Entrar com câmera
        </label>
      </div>
      {needConsent && (
        <label className="flex items-start gap-2.5 rounded-lg border border-[hsl(40_70%_80%)] bg-[hsl(42_90%_96%)] px-3 py-3 text-[13px]">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="checkbox-lobby-consent" />
          <p>Autorizo o navegador a acessar os dispositivos selecionados para transmitir áudio e vídeo aos participantes desta reunião. Não há gravação.</p>
        </label>
      )}
      <p className="text-[12px] text-muted-foreground">Você pode entrar com câmera e microfone desligados e ativá-los depois.</p>
      {error && <p role="alert" className="text-[13px] font-medium text-destructive" data-testid="text-lobby-error">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} data-testid="button-lobby-cancel">Voltar</Button>}
        <Button type="submit" disabled={!valid || busy || disabled} className="h-10" data-testid="button-lobby-join">{busy ? "Entrando..." : "Entrar na reunião"}</Button>
      </div>
    </form>
  );
}

/** Real LiveKit room for host and guests. Leaving disconnects and stops local tracks only. */
export function MeetingRoom({ session, audio, video, onLeft, hostEnd }: {
  session: RoomSession; audio: boolean; video: boolean;
  onLeft: (message?: string) => void;
  hostEnd?: { run: () => Promise<boolean>; pending: boolean };
}) {
  const [error, setError] = useState("");
  const leaving = useRef(false);
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, []);
  // Shell entrance animations create a containing block for fixed descendants.
  // A body portal keeps room controls inside the real viewport on every route.
  return createPortal(
    <div data-lk-theme="default" className="fixed inset-0 z-[60] flex h-[100dvh] w-full flex-col bg-[hsl(222_16%_10%)] text-[hsl(40_20%_97%)]">
      <LiveKitRoom
        serverUrl={session.serverUrl}
        token={session.participantToken}
        connect
        audio={audio}
        video={video}
        onError={() => setError("Falha de conexão com a sala. Verifique sua rede e tente novamente.")}
        onMediaDeviceFailure={() => setError("Não foi possível acessar câmera ou microfone. Verifique as permissões do navegador.")}
        onDisconnected={(reason) => {
          if (leaving.current) return;
          if (reason === DisconnectReason.ROOM_DELETED) return onLeft("A reunião foi encerrada pelo anfitrião.");
          if (reason === DisconnectReason.PARTICIPANT_REMOVED) return onLeft("Você foi removido da reunião.");
          if (reason === DisconnectReason.DUPLICATE_IDENTITY) return onLeft("Esta sessão foi aberta em outra janela.");
          onLeft("A conexão com a reunião foi encerrada.");
        }}
        className="flex min-h-0 flex-1 flex-col"
      >
        <RoomBody title={session.title} error={error} onError={setError} leaving={leaving} hostEnd={hostEnd} onLeave={() => onLeft()} />
      </LiveKitRoom>
    </div>,
    document.body,
  );
}

function RoomBody({ title, error, onError, leaving, hostEnd, onLeave }: {
  title: string; error: string; onError: (s: string) => void; leaving: { current: boolean };
  hostEnd?: { run: () => Promise<boolean>; pending: boolean };
  onLeave: () => void;
}) {
  const room = useRoomContext();
  const state = useConnectionState();
  const participants = useParticipants();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }], { onlySubscribed: false });
  const [confirmEnd, setConfirmEnd] = useState(false);
  const stateLabel: Record<string, string> = {
    [ConnectionState.Connecting]: "Conectando",
    [ConnectionState.Connected]: "Conectado",
    [ConnectionState.Reconnecting]: "Reconectando",
    [ConnectionState.SignalReconnecting]: "Reconectando",
    [ConnectionState.Disconnected]: "Desconectado",
  };
  const leave = () => { leaving.current = true; void room.disconnect(true).then(onLeave, onLeave); };
  const devErr = () => onError("Não foi possível acessar o dispositivo. Verifique as permissões do navegador.");
  return (
    <>
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <h1 className="min-w-0 flex-1 truncate text-[15px] font-semibold" data-testid="text-room-title">{title}</h1>
        <span className="flex items-center gap-1.5 text-[12px] text-white/70" data-testid="text-participant-count"><Users className="h-3.5 w-3.5" />{participants.length}/20</span>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${state === ConnectionState.Connected ? "bg-[hsl(158_52%_46%/0.2)] text-[hsl(158_52%_66%)]" : "bg-white/10 text-white/70"}`} data-testid="status-connection">
          {stateLabel[state] ?? state}
        </span>
      </header>
      {error && <div role="alert" className="flex items-center gap-2 bg-[hsl(2_64%_48%/0.2)] px-4 py-2 text-[13px]" data-testid="text-room-error"><WifiOff className="h-4 w-4" />{error}<button className="ml-auto underline" onClick={() => onError("")}>Fechar</button></div>}
      <div className="min-h-0 flex-1 p-3">
        {state === ConnectionState.Connected || tracks.length > 0 ? (
          <GridLayout tracks={tracks} style={{ height: "100%" }}><ParticipantTile /></GridLayout>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-white/70">{stateLabel[state] ?? "Conectando"}...</div>
        )}
      </div>
      <RoomAudioRenderer />
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
        <TrackToggle source={Track.Source.Microphone} onDeviceError={devErr} data-testid="button-toggle-mic">Microfone</TrackToggle>
        <TrackToggle source={Track.Source.Camera} onDeviceError={devErr} data-testid="button-toggle-camera">Câmera</TrackToggle>
        <TrackToggle source={Track.Source.ScreenShare} captureOptions={{ audio: true }} onDeviceError={() => onError("Compartilhamento de tela não disponível ou recusado.")} data-testid="button-toggle-screen">
          <MonitorUp className="h-4 w-4" />Compartilhar tela
        </TrackToggle>
        <button className="lk-button" onClick={leave} data-testid="button-leave-room"><LogOut className="h-4 w-4" />Sair</button>
        {hostEnd && (
          <button className="lk-button lk-disconnect-button" disabled={hostEnd.pending} onClick={() => setConfirmEnd(true)} data-testid="button-end-for-all">
            <PhoneOff className="h-4 w-4" />Encerrar para todos
          </button>
        )}
      </footer>
      {hostEnd && (
        <Confirm open={confirmEnd} onOpenChange={setConfirmEnd} title="Encerrar a reunião para todos?" body="Todos os participantes serão desconectados e a reunião será marcada como encerrada." confirmLabel="Encerrar para todos" destructive
          onConfirm={async () => { const ok = await hostEnd.run(); setConfirmEnd(false); if (ok) leave(); }} />
      )}
    </>
  );
}
