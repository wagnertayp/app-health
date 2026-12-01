import { useEffect, useRef, useState } from "react";
import { useGetPublicMeeting, useJoinPublicMeeting, type PublicMeeting } from "@workspace/api-client-react";
import { MeetingLobby, MeetingRoom, WINDOW_RULE, type RoomSession } from "@/components/meetings/meeting-room";
import logo from "../assets/octo-logo.png";

const fmt = (s: string) => new Date(s).toLocaleString("pt-BR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export default function PublicMeetingPage({ token }: { token: string }) {
  const getMeeting = useGetPublicMeeting();
  const join = useJoinPublicMeeting();
  const [meeting, setMeeting] = useState<PublicMeeting | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [joinErr, setJoinErr] = useState("");
  const [room, setRoom] = useState<{ session: RoomSession; audio: boolean; video: boolean } | null>(null);
  const [ended, setEnded] = useState("");
  const loadRef = useRef(getMeeting.mutateAsync);
  loadRef.current = getMeeting.mutateAsync;
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);

  useEffect(() => {
    const tags = [["robots", "noindex,nofollow"], ["referrer", "no-referrer"]].map(([name, content]) => {
      const tag = document.createElement("meta");
      tag.name = name!;
      tag.content = content!;
      document.head.appendChild(tag);
      return tag;
    });
    return () => tags.forEach(tag => tag.remove());
  }, []);

  const load = () => {
    setLoadErr(false);
    loadRef.current({ data: { inviteToken: token } }).then(setMeeting).catch(() => setLoadErr(true));
  };
  useEffect(() => {
    if (!valid || room) return;
    let active = true;
    const refresh = () => {
      loadRef.current({ data: { inviteToken: token } })
        .then(value => { if (active) { setMeeting(value); setLoadErr(false); } })
        .catch(() => { if (active) setLoadErr(true); });
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [token, valid, room]);

  if (room) return <MeetingRoom session={room.session} audio={room.audio} video={room.video} onLeft={(m) => { setRoom(null); setEnded(m ?? "Você saiu da reunião."); }} />;

  return (
    <main className="flex min-h-[100dvh] flex-col bg-background">
      <header className="flex h-14 items-center bg-[hsl(222_16%_10%)] px-5"><img src={logo} alt="OCTO" className="h-6 w-auto" /></header>
      <div className="mx-auto w-full max-w-lg flex-1 px-5 py-10">
        <div className="card-surface p-6 fade-up">
          {!valid || loadErr ? (
            <div className="space-y-3 text-center" data-testid="state-invalid-invite">
              <h1 className="text-xl font-semibold">Convite indisponível</h1>
              <p className="text-sm text-muted-foreground">Este link é inválido, foi substituído ou revogado. Solicite um novo convite a quem organizou a reunião.</p>
              {valid && <button className="text-sm font-medium underline" onClick={load} data-testid="button-retry-invite">Tentar novamente</button>}
            </div>
          ) : !meeting ? (
            <div className="space-y-3" data-testid="state-loading"><div className="h-6 w-2/3 animate-pulse rounded bg-muted" /><div className="h-4 w-1/2 animate-pulse rounded bg-muted" /><div className="h-11 animate-pulse rounded bg-muted" /></div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]" data-testid="text-meeting-time">
                <span className="capitalize">{fmt(meeting.startAt)}</span> até {new Date(meeting.endAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </div>
              {ended && <p role="status" className="text-[13px] font-medium" data-testid="text-left-message">{ended}</p>}
              {!meeting.canJoin && <p className="rounded-lg border border-[hsl(40_70%_80%)] bg-[hsl(42_90%_96%)] px-3 py-2.5 text-[13px]" data-testid="text-not-open">A sala não está aberta agora. {WINDOW_RULE}</p>}
              <MeetingLobby
                title={meeting.title}
                disabled={!meeting.canJoin}
                busy={join.isPending}
                error={joinErr}
                onJoin={async ({ name, audio, video }) => {
                  setJoinErr(""); setEnded("");
                  try {
                    const session = await join.mutateAsync({ data: { inviteToken: token, name } });
                    setRoom({ session, audio, video });
                  } catch {
                    setJoinErr("Não foi possível entrar. A sala pode estar fora do horário, cheia ou o convite foi revogado.");
                  }
                }}
              />
              <p className="text-[12px] text-muted-foreground">{WINDOW_RULE}</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
