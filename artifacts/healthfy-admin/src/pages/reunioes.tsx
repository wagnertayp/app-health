import { useMemo, useState } from "react";
import { useIsAdmin } from "@/components/auth-gate";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Ban, Copy, Link2, Link2Off, Pencil, Plus, Square, Trash2, Video } from "lucide-react";
import {
  getGetMeetingConfigQueryKey, getListMeetingsQueryKey, useCancelMeeting, useCreateMeeting, useCreateMeetingInvite, useDeleteMeeting,
  useEndMeeting, useGetMeetingConfig, useJoinMeeting, useListMeetings, useRevokeMeetingInvite, useUpdateMeeting, type Meeting,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Confirm, EmptyState, ErrorState, Notice, PageHeader, Pill, type Tone } from "@/components/kit";
import { AgendaTabs } from "@/components/agenda/agenda-tabs";
import { MeetingLobby, MeetingRoom, WINDOW_RULE, meetingWindowOpen, type RoomSession } from "@/components/meetings/meeting-room";
import { useSession } from "@/components/auth-gate";
import { useToast } from "@/hooks/use-toast";
import { toLocalInput, toLocalInputFromString } from "@/lib/agenda";
import { usePageMeta } from "@/lib/format";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  scheduled: { label: "Agendada", tone: "blue" },
  ended: { label: "Encerrada", tone: "neutral" },
  cancelled: { label: "Cancelada", tone: "red" },
};
const inviteUrl = (token: string) => `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, "")}/reuniao/${token}`;
const fmtRange = (m: Meeting) => {
  const s = new Date(m.startAt), e = new Date(m.endAt);
  return `${s.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" })} · ${s.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} – ${e.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
};

export default function Reunioes() {
  const isAdmin = useIsAdmin();
  usePageMeta("Agenda · Reuniões online", "Reuniões por vídeo com convite externo.");
  const qc = useQueryClient();
  const { toast } = useToast();
  const session = useSession();
  const config = useGetMeetingConfig({ query: { queryKey: getGetMeetingConfigQueryKey() } });
  const list = useListMeetings({ query: { queryKey: getListMeetingsQueryKey() } });
  const create = useCreateMeeting();
  const update = useUpdateMeeting();
  const del = useDeleteMeeting();
  const joinM = useJoinMeeting();
  const endM = useEndMeeting();
  const cancelM = useCancelMeeting();
  const invite = useCreateMeetingInvite();
  const revoke = useRevokeMeetingInvite();

  const [form, setForm] = useState<{ id?: string; title: string; description: string; startAt: string; endAt: string } | null>(null);
  const [formErr, setFormErr] = useState("");
  const [links, setLinks] = useState<Record<string, { url: string; expiresAt: string }>>({});
  const [confirm, setConfirm] = useState<{ kind: "invite" | "revoke" | "end" | "cancel" | "delete"; m: Meeting } | null>(null);
  const [lobby, setLobby] = useState<Meeting | null>(null);
  const [joinErr, setJoinErr] = useState("");
  const [room, setRoom] = useState<{ m: Meeting; session: RoomSession; audio: boolean; video: boolean } | null>(null);

  const configured = config.data?.configured === true;
  const meetings = useMemo(() => [...(list.data ?? [])].sort((a, b) => {
    const ra = a.status === "scheduled" ? 0 : 1, rb = b.status === "scheduled" ? 0 : 1;
    return ra - rb || new Date(a.startAt).getTime() - new Date(b.startAt).getTime();
  }), [list.data]);
  const refresh = () => qc.invalidateQueries({ queryKey: getListMeetingsQueryKey() });
  const fail = (title: string) => toast({ title, variant: "destructive" });

  const openNew = () => {
    const s = new Date(); s.setSeconds(0, 0); s.setMinutes(Math.ceil(s.getMinutes() / 15) * 15);
    setFormErr(""); setForm({ title: "", description: "", startAt: toLocalInput(s), endAt: toLocalInput(new Date(s.getTime() + 60 * 60_000)) });
  };
  const submit = async () => {
    if (!form) return;
    const s = new Date(form.startAt), e = new Date(form.endAt);
    if (!form.title.trim()) return setFormErr("Informe um título.");
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || e <= s) return setFormErr("O término deve ser depois do início.");
    const data = { title: form.title.trim(), description: form.description, startAt: s.toISOString(), endAt: e.toISOString() };
    try {
      if (form.id) await update.mutateAsync({ meetingId: form.id, data }); else await create.mutateAsync({ data });
      toast({ title: form.id ? "Reunião atualizada" : "Reunião agendada" });
      setForm(null); refresh();
    } catch { setFormErr("Não foi possível salvar a reunião."); }
  };

  const runConfirm = async () => {
    if (!confirm) return;
    const { kind, m } = confirm; setConfirm(null);
    try {
      if (kind === "invite") {
        const r = await invite.mutateAsync({ meetingId: m.id });
        setLinks((l) => ({ ...l, [m.id]: { url: inviteUrl(r.token), expiresAt: r.expiresAt } }));
        toast({ title: "Novo link de convite gerado" });
      } else if (kind === "revoke") {
        await revoke.mutateAsync({ meetingId: m.id });
        setLinks((l) => { const n = { ...l }; delete n[m.id]; return n; });
        toast({ title: "Convite revogado" });
      } else if (kind === "end") { await endM.mutateAsync({ meetingId: m.id }); toast({ title: "Reunião encerrada" }); }
      else if (kind === "cancel") { await cancelM.mutateAsync({ meetingId: m.id }); toast({ title: "Reunião cancelada" }); }
      else { await del.mutateAsync({ meetingId: m.id }); setLinks((l) => { const n = { ...l }; delete n[m.id]; return n; }); toast({ title: "Reunião excluída" }); }
      refresh();
    } catch { fail("Não foi possível concluir a ação."); }
  };

  if (room) {
    return (
      <div className="fixed inset-0 z-[60]">
        <MeetingRoom session={room.session} audio={room.audio} video={room.video}
          onLeft={(msg) => { setRoom(null); if (msg) toast({ title: msg }); refresh(); }}
          hostEnd={{ pending: endM.isPending, run: async () => { try { await endM.mutateAsync({ meetingId: room.m.id }); refresh(); return true; } catch { fail("Não foi possível encerrar a reunião."); return false; } } }} />
      </div>
    );
  }

  const confirmText: Record<string, { t: string; b: string; l: string }> = {
    invite: { t: "Gerar novo link de convite?", b: "Qualquer link gerado antes deixa de funcionar. O novo link aparece somente agora; copie-o antes de sair da página.", l: "Gerar link" },
    revoke: { t: "Revogar convite?", b: "Novas entradas pelo link ficam bloqueadas. Quem já está na sala continua conectado.", l: "Revogar" },
    end: { t: "Encerrar para todos?", b: "Todos os participantes conectados serão desconectados.", l: "Encerrar" },
    cancel: { t: "Cancelar reunião?", b: "A reunião fica marcada como cancelada e ninguém poderá entrar.", l: "Cancelar reunião" },
    delete: { t: "Excluir reunião?", b: "Esta ação não pode ser desfeita.", l: "Excluir" },
  };
  const ct = confirm ? confirmText[confirm.kind] : null;

  return (
    <div className="min-w-0">
      <PageHeader title="Agenda" actions={<Button onClick={openNew} data-testid="button-new-meeting"><Plus className="mr-1.5 h-4 w-4" />Reunião</Button>} />
      <AgendaTabs />
      {config.isSuccess && !configured && (
        <div className="mb-4"><Notice tone="amber" icon={AlertTriangle} title="Servidor de vídeo não configurado">O agendamento continua disponível, mas ninguém pode entrar nas salas até a configuração ser concluída.</Notice></div>
      )}
      <p className="mb-4 text-[13px] text-muted-foreground" data-testid="text-window-rule">{WINDOW_RULE}</p>

      {list.isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-xl border bg-card" />)}</div>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => list.refetch()} />
      ) : meetings.length === 0 ? (
        <EmptyState icon={Video} title="Nenhuma reunião" body="Agende uma reunião e gere um link para o cliente entrar sem acesso ao painel." action={<Button onClick={openNew}><Plus className="mr-1.5 h-4 w-4" />Agendar reunião</Button>} />
      ) : (
        <ul className="space-y-3" data-testid="list-meetings">
          {meetings.map((m) => {
            const st = STATUS[m.status] ?? STATUS.scheduled;
            const active = m.status === "scheduled";
            const open = active && meetingWindowOpen(m.startAt, m.endAt);
            const link = links[m.id];
            return (
              <li key={m.id} className="card-surface p-4" data-testid={`card-meeting-${m.id}`}>
                <div className="flex flex-col gap-3 md:flex-row md:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[15px] font-semibold" data-testid={`text-meeting-title-${m.id}`}>{m.title}</h3>
                      <Pill tone={st.tone}>{st.label}</Pill>
                      {active && <Pill tone={open ? "green" : "neutral"}>{open ? "Sala aberta para entrada" : "Fora da janela de entrada"}</Pill>}
                      {active && <Pill tone={m.inviteEnabled ? "amber" : "neutral"}>{m.inviteEnabled ? "Convite ativo" : "Sem convite ativo"}</Pill>}
                    </div>
                    <div className="num mt-1 text-[13px] capitalize text-foreground/75">{fmtRange(m)}</div>
                    {m.description && <p className="mt-1.5 line-clamp-2 text-[13px] text-muted-foreground">{m.description}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5 md:justify-end">
                    {active && <Button size="sm" disabled={!configured || !open} onClick={() => { setJoinErr(""); setLobby(m); }} data-testid={`button-join-${m.id}`}><Video className="mr-1.5 h-4 w-4" />Entrar</Button>}
                    {active && <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: "invite", m })} data-testid={`button-invite-${m.id}`}><Link2 className="mr-1.5 h-4 w-4" />{m.inviteEnabled ? "Novo link" : "Gerar link"}</Button>}
                    {active && m.inviteEnabled && <Button size="sm" variant="outline" onClick={() => setConfirm({ kind: "revoke", m })} data-testid={`button-revoke-${m.id}`}><Link2Off className="mr-1.5 h-4 w-4" />Revogar</Button>}
                    {active && <Button size="sm" variant="ghost" onClick={() => { setFormErr(""); setForm({ id: m.id, title: m.title, description: m.description, startAt: toLocalInputFromString(m.startAt), endAt: toLocalInputFromString(m.endAt) }); }} data-testid={`button-edit-${m.id}`}><Pencil className="h-4 w-4" /></Button>}
                    {active && <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: "end", m })} data-testid={`button-end-${m.id}`}><Square className="mr-1 h-3.5 w-3.5" />Encerrar</Button>}
                    {active && <Button size="sm" variant="ghost" onClick={() => setConfirm({ kind: "cancel", m })} data-testid={`button-cancel-${m.id}`}><Ban className="mr-1 h-3.5 w-3.5" />Cancelar</Button>}
                    {isAdmin && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm({ kind: "delete", m })} data-testid={`button-delete-${m.id}`}><Trash2 className="h-4 w-4" /></Button>}
                  </div>
                </div>
                {link && m.inviteEnabled && (
                  <div className="mt-3 rounded-lg border border-[hsl(158_40%_82%)] bg-[hsl(158_45%_96%)] p-3">
                    <div className="flex gap-2">
                      <input readOnly className="field h-9 flex-1 font-mono text-[12px]" value={link.url} onFocus={(e) => e.target.select()} data-testid={`input-invite-${m.id}`} />
                      <Button size="sm" className="h-9" onClick={() => navigator.clipboard.writeText(link.url).then(() => toast({ title: "Link copiado" }), () => fail("Não foi possível copiar."))} data-testid={`button-copy-${m.id}`}><Copy className="mr-1.5 h-4 w-4" />Copiar</Button>
                    </div>
                    <p className="mt-2 text-[12px] text-foreground/70">Este link é exibido somente nesta sessão. Válido até {new Date(link.expiresAt).toLocaleString("pt-BR")}.</p>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!form} onOpenChange={(o) => { if (!o && !create.isPending && !update.isPending) setForm(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Editar reunião" : "Nova reunião"}</DialogTitle></DialogHeader>
          {form && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
              <label className="block space-y-1.5"><span className="text-[13px] font-medium">Título</span><input className="field" maxLength={160} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} data-testid="input-meeting-title" /></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1.5"><span className="text-[13px] font-medium">Início</span><input type="datetime-local" className="field" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} data-testid="input-meeting-start" /></label>
                <label className="block space-y-1.5"><span className="text-[13px] font-medium">Término</span><input type="datetime-local" className="field" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} data-testid="input-meeting-end" /></label>
              </div>
              <label className="block space-y-1.5"><span className="text-[13px] font-medium">Descrição interna</span><textarea className="field" maxLength={4000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} data-testid="input-meeting-description" /></label>
              <p className="text-[12px] text-muted-foreground">O convidado vê apenas título e horário.</p>
              {formErr && <p role="alert" className="text-[13px] font-medium text-destructive">{formErr}</p>}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>Voltar</Button>
                <Button type="submit" disabled={create.isPending || update.isPending} data-testid="button-save-meeting">{create.isPending || update.isPending ? "Salvando..." : "Salvar"}</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!lobby} onOpenChange={(o) => { if (!o && !joinM.isPending) setLobby(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle className="sr-only">Entrar na reunião</DialogTitle></DialogHeader>
          {lobby && (
            <MeetingLobby title={lobby.title} defaultName={session?.name ?? ""} busy={joinM.isPending} error={joinErr} disabled={!configured} onCancel={() => setLobby(null)}
              onJoin={async ({ name, audio, video }) => {
                setJoinErr("");
                try {
                  const s = await joinM.mutateAsync({ meetingId: lobby.id, data: { name } });
                  setRoom({ m: lobby, session: s, audio, video }); setLobby(null);
                } catch { setJoinErr("Não foi possível entrar. Verifique o horário da reunião e a configuração do servidor."); }
              }} />
          )}
        </DialogContent>
      </Dialog>

      <Confirm open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)} title={ct?.t ?? ""} body={ct?.b ?? ""} confirmLabel={ct?.l} destructive={confirm?.kind !== "invite"} onConfirm={() => void runConfirm()} />
    </div>
  );
}
