import { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CalendarPlus, Copy, Link2, Plus, Trash2, UserRound } from "lucide-react";
import {
  getListBookingProfilesQueryKey,
  getListBookingSlotsQueryKey,
  useCreateBookingProfile,
  useCreateBookingSlot,
  useDeleteBookingProfile,
  useDeleteBookingSlot,
  useListBookingProfiles,
  useListBookingSlots,
  useUpdateBookingProfile,
  useCreatePublicBooking,
  useGetPublicBookingPage,
  type BookingProfile,
  type BookingProfileInput,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Field, PageHeader, Panel, EmptyState, ErrorState } from "@/components/kit";
import { LogoUpload } from "@/components/customer-logo";
import { errMsg } from "@/lib/format";
import { usePageMeta } from "@/lib/format";

type ProfileForm = BookingProfileInput;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const emptyForm: ProfileForm = { responsible: "", specialty: "", slug: "", photoPath: null, bannerPath: null, published: false };
const slugify = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const localInputToIso = (value: string) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
};
const displayDate = (value: string) => new Date(value).toLocaleString("pt-BR", {
  weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
});

export default function BookingProfiles() {
  usePageMeta("Links de agenda", "Configure páginas públicas de agendamento por responsável.");
  const qc = useQueryClient();
  const profilesQ = useListBookingProfiles({ query: { queryKey: getListBookingProfilesQueryKey() } });
  const profiles = profilesQ.data ?? [];
  const [selectedId, setSelectedId] = useState("");
  const selected = profiles.find(profile => profile.id === selectedId) ?? null;
  const slotsQ = useListBookingSlots({ profileId: selected?.id ?? ZERO_UUID }, {
    query: { queryKey: getListBookingSlotsQueryKey({ profileId: selected?.id ?? ZERO_UUID }), enabled: !!selected },
  });
  const slots = useMemo(() => [...(slotsQ.data ?? [])].sort((a, b) => a.startAt.localeCompare(b.startAt)), [slotsQ.data]);
  const createProfile = useCreateBookingProfile();
  const updateProfile = useUpdateBookingProfile();
  const deleteProfile = useDeleteBookingProfile();
  const createSlot = useCreateBookingSlot();
  const deleteSlot = useDeleteBookingSlot();
  const [form, setForm] = useState<ProfileForm>(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [slotStart, setSlotStart] = useState("");
  const [slotEnd, setSlotEnd] = useState("");
  const [uploading, setUploading] = useState({ photo: false, banner: false });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = createProfile.isPending || updateProfile.isPending || deleteProfile.isPending || createSlot.isPending || deleteSlot.isPending || uploading.photo || uploading.banner;

  useEffect(() => {
    if (!editingId) { setForm(emptyForm); return; }
    const profile = profiles.find(item => item.id === editingId);
    if (profile) {
      const { id: _id, createdAt: _createdAt, ...values } = profile;
      setForm(values);
    }
  }, [editingId, profiles]);

  const invalidateProfiles = async () => qc.invalidateQueries({ queryKey: getListBookingProfilesQueryKey() });
  const invalidateSlots = async (profileId: string) => qc.invalidateQueries({ queryKey: getListBookingSlotsQueryKey({ profileId }) });
  const set = (patch: Partial<ProfileForm>) => setForm(current => ({ ...current, ...patch }));

  const startNew = () => {
    setEditingId("");
    setSelectedId("");
    setForm(emptyForm);
    setError("");
    setNotice("");
  };
  const editProfile = (profile: BookingProfile) => {
    setSelectedId(profile.id);
    setEditingId(profile.id);
    setError("");
    setNotice("");
  };
  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (uploading.photo || uploading.banner) { setError("Aguarde o envio das imagens terminar."); return; }
    const data: ProfileForm = {
      ...form,
      responsible: form.responsible.trim(),
      specialty: form.specialty.trim(),
      slug: slugify(form.slug || form.responsible),
    };
    if (!data.responsible || !data.specialty || data.slug.length < 2) { setError("Preencha o responsável, a especialidade e um link válido."); return; }
    try {
      const saved = editingId
        ? await updateProfile.mutateAsync({ id: editingId, data })
        : await createProfile.mutateAsync({ data });
      await invalidateProfiles();
      setSelectedId(saved.id);
      setEditingId(saved.id);
      setNotice(data.published ? "Perfil e link publicados." : "Perfil salvo. Ative a publicação para liberar o link.");
    } catch (e) { setError(errMsg(e)); }
  };

  const togglePublished = async (profile: BookingProfile, published: boolean) => {
    setError("");
    try {
      const { id: _id, createdAt: _createdAt, ...data } = profile;
      await updateProfile.mutateAsync({ id: profile.id, data: { ...data, published } });
      await invalidateProfiles();
      setNotice(published ? "Link publicado e disponível para agendamento." : "Link pausado; novos agendamentos foram bloqueados.");
    } catch (e) { setError(errMsg(e)); }
  };

  const deleteProfileById = async (profile: BookingProfile) => {
    if (!window.confirm(`Excluir o perfil de agenda de ${profile.responsible}? Os horários livres também serão excluídos.`)) return;
    setError("");
    try {
      await deleteProfile.mutateAsync({ id: profile.id });
      await invalidateProfiles();
      if (selectedId === profile.id) { setSelectedId(""); setEditingId(""); setForm(emptyForm); }
    } catch (e) { setError(errMsg(e)); }
  };

  const addSlot = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!selected) { setError("Salve primeiro o perfil do responsável."); return; }
    const startAt = localInputToIso(slotStart);
    const endAt = localInputToIso(slotEnd);
    if (!startAt || !endAt || new Date(endAt) <= new Date(startAt)) { setError("Informe início e fim válidos."); return; }
    try {
      await createSlot.mutateAsync({ data: { profileId: selected.id, startAt, endAt } });
      await invalidateSlots(selected.id);
      setSlotStart("");
      setSlotEnd("");
      setNotice("Horário liberado no link público.");
    } catch (e) { setError(errMsg(e)); }
  };

  const removeSlot = async (id: string) => {
    if (!selected) return;
    setError("");
    try {
      await deleteSlot.mutateAsync({ id });
      await invalidateSlots(selected.id);
    } catch (e) { setError(errMsg(e)); }
  };

  const shareLink = async (profile: BookingProfile) => {
    const url = `${window.location.origin}/agendar/${profile.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`Link copiado: ${url}`);
    } catch {
      window.prompt("Copie o link público da agenda:", url);
    }
  };

  return (
    <div className="min-w-0">
      <PageHeader
        title="Links de agenda"
        back={{ href: "/multi-agenda", label: "Voltar à Multi-agenda" }}
        actions={<Button onClick={startNew} data-testid="button-new-booking-profile"><Plus className="mr-1.5 h-4 w-4" />Novo responsável</Button>}
      />
      <p className="mb-5 max-w-3xl text-sm text-muted-foreground">Monte uma página pública para cada responsável com foto, banner, especialidade e horários liberados manualmente.</p>
      {(error || notice) && <div className={`mb-4 rounded-lg border px-3 py-2 text-sm ${error ? "border-destructive/30 bg-destructive/5 text-destructive" : "border-emerald-600/20 bg-emerald-600/5 text-emerald-700"}`} role={error ? "alert" : "status"}>{error || notice}</div>}
      {profilesQ.isError ? <ErrorState error={profilesQ.error} onRetry={() => profilesQ.refetch()} /> : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,0.75fr)_minmax(0,1.5fr)]">
          <Panel title={`Responsáveis (${profiles.length})`} bodyClassName="space-y-2">
            {profilesQ.isLoading ? <div className="h-16 animate-pulse rounded-lg bg-muted" /> : profiles.length === 0 ? (
              <EmptyState icon={UserRound} title="Nenhum responsável cadastrado" body="Crie o primeiro perfil para gerar um link de agendamento." />
            ) : profiles.map(profile => (
              <div key={profile.id} className={`rounded-xl border p-3 ${selectedId === profile.id ? "border-primary bg-primary/5" : "bg-card"}`} data-testid={`booking-profile-${profile.id}`}>
                <div className="flex items-start justify-between gap-3">
                  <button type="button" onClick={() => editProfile(profile)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-semibold">{profile.responsible}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{profile.specialty}</span>
                  </button>
                  <Switch checked={profile.published} onCheckedChange={value => void togglePublished(profile, value)} disabled={busy} aria-label={`${profile.published ? "Pausar" : "Publicar"} link de ${profile.responsible}`} data-testid={`switch-booking-published-${profile.id}`} />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${profile.published ? "bg-emerald-100 text-emerald-800" : "bg-muted text-muted-foreground"}`}>{profile.published ? "Publicado" : "Rascunho"}</span>
                  {profile.published && <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => void shareLink(profile)}><Copy className="mr-1.5 h-3.5 w-3.5" />Copiar link</Button>}
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => void deleteProfileById(profile)} aria-label={`Excluir perfil ${profile.responsible}`} disabled={busy}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </Panel>

          <div className="space-y-5">
            <Panel title={editingId ? "Perfil do responsável" : "Novo perfil"}>
              <form onSubmit={submitProfile} className="space-y-4" data-testid="form-booking-profile">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Responsável *"><input className="field" maxLength={200} value={form.responsible} onChange={event => {
                    const responsible = event.target.value;
                    setForm(current => ({ ...current, responsible, ...(current.slug === slugify(current.responsible) || !current.slug ? { slug: slugify(responsible) } : {}) }));
                  }} placeholder="Wagner Luís" data-testid="input-booking-responsible" /></Field>
                  <Field label="Especialidade *"><input className="field" maxLength={200} value={form.specialty} onChange={event => set({ specialty: event.target.value })} placeholder="Especialistas de IA" data-testid="input-booking-specialty" /></Field>
                </div>
                <Field label="Final do link público" hint={`Será publicado como ${window.location.origin}/agendar/${slugify(form.slug || form.responsible) || "seu-nome"}`}>
                  <div className="flex h-10 items-center rounded-lg border bg-muted/30 px-3 text-sm">
                    <span className="shrink-0 text-muted-foreground">/agendar/</span>
                    <input className="min-w-0 flex-1 bg-transparent outline-none" maxLength={80} value={form.slug} onChange={event => set({ slug: slugify(event.target.value) })} placeholder="wagner-luis" data-testid="input-booking-slug" />
                  </div>
                </Field>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Field label="Foto de perfil"><LogoUpload noun="foto" testIdSuffix="-booking-profile" name={form.responsible || "Responsável"} value={form.photoPath ?? undefined} onChange={path => set({ photoPath: path || null })} onBusy={value => setUploading(current => ({ ...current, photo: value }))} /></Field>
                  <Field label="Banner da página"><LogoUpload noun="banner" testIdSuffix="-booking-banner" name={form.responsible || "Agenda"} value={form.bannerPath ?? undefined} onChange={path => set({ bannerPath: path || null })} onBusy={value => setUploading(current => ({ ...current, banner: value }))} /></Field>
                </div>
                <label className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <span><span className="block text-sm font-medium">Publicar link</span><span className="block text-xs text-muted-foreground">A página ficará visível para qualquer pessoa com o link.</span></span>
                  <Switch checked={form.published} onCheckedChange={published => set({ published })} aria-label="Publicar link de agenda" data-testid="switch-publish-booking-form" />
                </label>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {editingId && <Button type="button" variant="outline" onClick={startNew} disabled={busy}>Novo perfil</Button>}
                  <Button type="submit" disabled={busy} data-testid="button-save-booking-profile">{busy ? "Salvando..." : editingId ? "Salvar perfil" : "Criar perfil"}</Button>
                </div>
              </form>
            </Panel>

            <Panel title={selected ? `Horários · ${selected.responsible}` : "Horários liberados"} bodyClassName="space-y-4">
              {!selected ? <p className="text-sm text-muted-foreground">Selecione um perfil já salvo para liberar horários manualmente.</p> : (
                <>
                  <form onSubmit={addSlot} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" data-testid="form-booking-slot">
                    <Field label="Início *"><input type="datetime-local" className="field" value={slotStart} onChange={event => setSlotStart(event.target.value)} data-testid="input-booking-slot-start" /></Field>
                    <Field label="Fim *"><input type="datetime-local" className="field" value={slotEnd} onChange={event => setSlotEnd(event.target.value)} data-testid="input-booking-slot-end" /></Field>
                    <Button type="submit" disabled={busy} className="h-10"><CalendarPlus className="mr-1.5 h-4 w-4" />Liberar horário</Button>
                  </form>
                  <p className="text-xs text-muted-foreground">Os horários são exibidos no fuso do dispositivo de quem acessa o link. Horários reservados não podem ser removidos por aqui.</p>
                  {slotsQ.isError ? <ErrorState error={slotsQ.error} onRetry={() => slotsQ.refetch()} /> : slotsQ.isLoading ? (
                    <div className="h-12 animate-pulse rounded-lg bg-muted" />
                  ) : slots.length === 0 ? (
                    <EmptyState icon={CalendarPlus} title="Nenhum horário liberado" body="Adicione horários futuros para que apareçam na página pública." />
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {slots.map(slot => (
                        <li key={slot.id} className="flex items-center justify-between gap-3 px-3 py-2.5" data-testid={`booking-slot-${slot.id}`}>
                          <span className="text-sm font-medium">{displayDate(slot.startAt)} <span className="text-muted-foreground">—</span> {new Date(slot.endAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                          <span className="flex items-center gap-2">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] ${slot.status === "available" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}`}>{slot.status === "available" ? "Livre" : "Reservado"}</span>
                            {slot.status === "available" && <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => void removeSlot(slot.id)} disabled={busy} aria-label="Remover horário" data-testid={`button-delete-slot-${slot.id}`}><Trash2 className="h-4 w-4" /></Button>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </Panel>
          </div>
        </div>
      )}
      <div className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><Link2 className="h-3.5 w-3.5" />Cada perfil pode ser publicado ou pausado sem perder horários.</div>
    </div>
  );
}

export function PublicBookingPage({ slug }: { slug: string }) {
  usePageMeta("Agende um horário", "Escolha um horário disponível para conversar com a equipe Healthfy.");
  const query = useGetPublicBookingPage(slug, { query: { refetchOnWindowFocus: true, staleTime: 0, retry: false } });
  const createBooking = useCreatePublicBooking();
  const qc = useQueryClient();
  const [selectedSlot, setSelectedSlot] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{ responsible: string; startAt: string; endAt: string } | null>(null);
  const page = query.data;
  const slots = page?.slots ?? [];
  const selectedAvailableSlot = slots.find(slot => slot.id === selectedSlot);
  const groups = useMemo(() => {
    const map = new Map<string, typeof slots>();
    for (const slot of slots) {
      const date = new Date(slot.startAt).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
      map.set(date, [...(map.get(date) ?? []), slot]);
    }
    return [...map.entries()];
  }, [slots]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!selectedSlot) { setError("Escolha um horário antes de continuar."); return; }
    try {
      const result = await createBooking.mutateAsync({ slug, data: { slotId: selectedSlot, customerName: customerName.trim(), phone: phone.trim(), ...(note.trim() ? { note: note.trim() } : {}) } });
      setConfirmation(result);
      setSelectedSlot("");
      setCustomerName("");
      setPhone("");
      setNote("");
      await qc.invalidateQueries({ queryKey: query.queryKey });
    } catch (e) { setError(errMsg(e)); setSelectedSlot(""); await qc.invalidateQueries({ queryKey: query.queryKey }); }
  };

  if (query.isLoading) return <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6"><div className="h-10 w-10 animate-pulse rounded-full bg-slate-200" /></div>;
  if (query.isError || !page) return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <section className="max-w-md rounded-2xl border bg-white p-8 text-center shadow-sm"><Link2 className="mx-auto h-8 w-8 text-slate-400" /><h1 className="mt-4 text-xl font-semibold">Agenda não encontrada</h1><p className="mt-2 text-sm text-slate-600">Este link pode estar pausado ou ter sido removido. Confirme o endereço com a pessoa responsável.</p></section>
    </main>
  );

  const { profile } = page;
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="mx-auto max-w-5xl px-4 pt-5 sm:px-6">
        <a href="/" className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-700"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-white">H</span>Healthfy</a>
      </header>
      <div className="mx-auto max-w-5xl px-4 pb-12 pt-5 sm:px-6">
        <section className="relative overflow-hidden rounded-3xl border bg-white shadow-sm">
          <div className="h-40 bg-gradient-to-r from-emerald-900 via-teal-800 to-slate-800 sm:h-56">
            {profile.bannerUrl && <img src={profile.bannerUrl} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="relative px-5 pb-6 sm:px-8">
            <div className="-mt-12 flex flex-col gap-4 sm:-mt-14 sm:flex-row sm:items-end">
              <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-emerald-50 text-2xl font-semibold text-emerald-900 shadow-sm sm:h-28 sm:w-28">
                {profile.photoUrl ? <img src={profile.photoUrl} alt={profile.responsible} className="h-full w-full object-cover" /> : profile.responsible.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase()}
              </div>
              <div className="pb-1">
                <p className="text-xs font-semibold uppercase tracking-[0.15em] text-emerald-800">Agendamento online</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{profile.responsible}</h1>
                <p className="mt-1 text-sm text-slate-600 sm:text-base">{profile.specialty}</p>
              </div>
            </div>
          </div>
        </section>

        {confirmation && (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5" role="status" data-testid="booking-confirmation">
            <h2 className="font-semibold text-emerald-950">Horário reservado</h2>
            <p className="mt-1 text-sm text-emerald-900">{displayDate(confirmation.startAt)} com {confirmation.responsible}.</p>
            <p className="mt-1 text-xs text-emerald-800">A equipe entrará em contato para confirmar os detalhes.</p>
          </div>
        )}

        <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">Horários disponíveis</h2><p className="mt-1 text-sm text-slate-600">Selecione um horário liberado por {profile.responsible}.</p></div>
              <CalendarPlus className="mt-1 h-5 w-5 shrink-0 text-emerald-800" />
            </div>
            {slots.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed bg-slate-50 px-4 py-10 text-center"><p className="font-medium">Nenhum horário livre no momento</p><p className="mt-1 text-sm text-slate-600">Volte mais tarde para conferir novas disponibilidades.</p></div>
            ) : (
              <div className="mt-5 space-y-5">
                {groups.map(([date, daySlots]) => (
                  <div key={date}>
                    <h3 className="mb-2 text-sm font-semibold capitalize text-slate-700">{date}</h3>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {daySlots.map(slot => {
                        const active = selectedSlot === slot.id;
                        return <button key={slot.id} type="button" onClick={() => { setSelectedSlot(slot.id); setError(""); }} className={`min-h-12 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 ${active ? "border-emerald-800 bg-emerald-800 text-white" : "border-slate-200 bg-white text-slate-800 hover:border-emerald-700 hover:bg-emerald-50"}`} aria-pressed={active} data-testid={`button-public-slot-${slot.id}`}>
                          {new Date(slot.startAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} – {new Date(slot.endAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </button>;
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-semibold">Seus dados</h2>
            <p className="mt-1 text-sm text-slate-600">Preencha os dados para solicitar a reserva do horário.</p>
            <form onSubmit={submit} className="mt-5 space-y-4" data-testid="form-public-booking">
              <Field label="Nome completo *"><input className="field" autoComplete="name" maxLength={200} required value={customerName} onChange={event => setCustomerName(event.target.value)} data-testid="input-public-booking-name" /></Field>
              <Field label="Telefone / WhatsApp *"><input className="field" autoComplete="tel" inputMode="tel" maxLength={40} required value={phone} onChange={event => setPhone(event.target.value)} placeholder="(00) 00000-0000" data-testid="input-public-booking-phone" /></Field>
              <Field label="O que gostaria de conversar?"><textarea className="field min-h-24" maxLength={1000} value={note} onChange={event => setNote(event.target.value)} data-testid="input-public-booking-note" /></Field>
              {selectedAvailableSlot && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Selecionado: {displayDate(selectedAvailableSlot.startAt)}</p>}
              {error && <p role="alert" className="text-sm font-medium text-destructive" data-testid="text-public-booking-error">{error}</p>}
              <Button type="submit" className="h-11 w-full bg-emerald-800 text-white hover:bg-emerald-900" disabled={createBooking.isPending || slots.length === 0} data-testid="button-submit-public-booking">
                {createBooking.isPending ? "Reservando..." : "Solicitar agendamento"}<ArrowUpRight className="ml-1.5 h-4 w-4" />
              </Button>
              <p className="text-center text-xs text-slate-500">O horário só será bloqueado após a confirmação da reserva.</p>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
