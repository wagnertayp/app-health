import { useMemo, useState } from "react";
import { useIsAdmin } from "@/components/auth-gate";
import { ArrowUpRight, MessageSquarePlus, Pencil, Plus, Trash2, UserCheck } from "lucide-react";
import type { ModuleRecord } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Confirm, ErrorState, LoadingRows, PageHeader, Pill, SearchBox } from "@/components/kit";
import { RecordDialog, priorityLabel, priorityTone, toInput, useRecordActions, useRecords, type FieldDef } from "@/components/records";
import { CustomerDialog } from "@/pages/clientes";
import { brl, fmtDateTime, usePageMeta } from "@/lib/format";

const STAGES = ["Novo", "Em negociação", "Ganho", "Perda"] as const;
type CrmStage = (typeof STAGES)[number];
const normalizeStage = (status: string): CrmStage => {
  const normalized = status.trim().toLocaleLowerCase("pt-BR");
  if (normalized === "ganho" || normalized === "won") return "Ganho";
  if (normalized === "perda" || normalized === "perdido" || normalized === "lost") return "Perda";
  if (normalized === "novo" || normalized === "new") return "Novo";
  return "Em negociação";
};
const stageStyle: Record<CrmStage, { column: string; card: string; titleColor: string; dark?: boolean }> = {
  "Novo": { column: "border-black bg-black text-white", card: "border-sky-200 border-l-4 border-l-sky-500 bg-sky-100/70 text-slate-900 hover:bg-sky-100", titleColor: "text-sky-300", dark: true },
  "Em negociação": { column: "border-black bg-black text-white", card: "border-amber-200 border-l-4 border-l-amber-500 bg-amber-100/70 text-slate-900 hover:bg-amber-100", titleColor: "text-amber-400", dark: true },
  "Ganho": { column: "border-emerald-200 bg-emerald-50/80", card: "border-emerald-200 border-l-4 border-l-emerald-500 bg-emerald-100/70 hover:bg-emerald-100", titleColor: "text-emerald-700" },
  "Perda": { column: "border-rose-200 bg-rose-50/80", card: "border-rose-200 border-l-4 border-l-rose-500 bg-rose-100/70 hover:bg-rose-100", titleColor: "text-rose-700" },
};
type Interaction = { at: string; text: string; kind: string };

export default function Crm() {
  const isAdmin = useIsAdmin();
  usePageMeta("CRM", "Pipeline comercial e leads da OCTO.");
  const leads = useRecords("leads");
  const { save, remove } = useRecordActions("leads");
  const [q, setQ] = useState("");
  const [resp, setResp] = useState("");
  const [src, setSrc] = useState("");
  const [newLeadStatus, setNewLeadStatus] = useState<CrmStage>("Novo");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<ModuleRecord | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [toDel, setToDel] = useState<ModuleRecord | null>(null);
  const [convert, setConvert] = useState<ModuleRecord | null>(null);
  const [note, setNote] = useState("");

  const fields: FieldDef[] = [
    { name: "title", label: "Nome do lead", type: "text", required: true, full: true },
    { name: "email", label: "E-mail", type: "text", meta: true },
    { name: "phone", label: "Telefone", type: "text", meta: true },
    { name: "status", label: "Etapa", type: "select", options: STAGES.map((s) => ({ value: s, label: s })) },
    { name: "source", label: "Origem", type: "text", meta: true, placeholder: "Indicação, Instagram, Site..." },
    { name: "responsible", label: "Responsável", type: "text" },
    { name: "value", label: "Valor potencial (R$)", type: "number" },
    { name: "priority", label: "Prioridade", type: "priority" },
    { name: "tags", label: "Tags", type: "tags" },
    { name: "description", label: "Observações internas", type: "textarea" },
  ];

  const list = (leads.data ?? []).filter((l) => (!q || `${l.title} ${l.description} ${l.tags.join(" ")} ${String(l.metadata?.email ?? "")}`.toLowerCase().includes(q.toLowerCase())) && (!resp || l.responsible === resp) && (!src || String(l.metadata?.source ?? "") === src));
  const resps = Array.from(new Set((leads.data ?? []).map((l) => l.responsible).filter(Boolean)));
  const srcs = Array.from(new Set((leads.data ?? []).map((l) => String(l.metadata?.source ?? "")).filter(Boolean)));
  const detail = (leads.data ?? []).find((l) => l.id === detailId) ?? null;
  const interactions = (detail?.metadata?.interactions as Interaction[] | undefined) ?? [];

  const move = (l: ModuleRecord, status: CrmStage) => {
    const log = [...((l.metadata?.interactions as Interaction[]) ?? []), { at: new Date().toISOString(), text: `Movido de ${normalizeStage(l.status)} para ${status}`, kind: "move" }];
    save(toInput(l, { status, metadata: { ...l.metadata, interactions: log } }), l.id, `Movido para ${status}`);
  };
  const addNote = () => {
    if (!detail || !note.trim()) return;
    save(toInput(detail, { metadata: { ...detail.metadata, interactions: [...interactions, { at: new Date().toISOString(), text: note.trim(), kind: "note" }] } }), detail.id, "Interação registrada").then((r) => r && setNote(""));
  };

  return (
    <div>
      <PageHeader title="CRM" subtitle="Acompanhe cada oportunidade em quatro etapas." actions={<Button onClick={() => { setEdit(null); setNewLeadStatus("Novo"); setOpen(true); }} data-testid="button-new-lead"><Plus className="mr-1.5 h-4 w-4" />Novo lead</Button>} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchBox value={q} onChange={setQ} placeholder="Nome, e-mail, tag..." />
        <select className="field sm:w-48" value={resp} onChange={(e) => setResp(e.target.value)} data-testid="filter-responsible"><option value="">Todos responsáveis</option>{resps.map((r) => <option key={r}>{r}</option>)}</select>
        <select className="field sm:w-48" value={src} onChange={(e) => setSrc(e.target.value)} data-testid="filter-source"><option value="">Todas origens</option>{srcs.map((r) => <option key={r}>{r}</option>)}</select>
      </div>
      {leads.isLoading ? <LoadingRows /> : leads.isError ? <ErrorState error={leads.error} onRetry={() => leads.refetch()} /> : (
        <div className="-mx-4 overflow-x-auto px-4 pb-3" data-testid="crm-kanban">
          <div className="grid min-w-[980px] grid-cols-4 items-start gap-3">
            {STAGES.map((stage) => {
              const col = list.filter((l) => normalizeStage(l.status) === stage);
              const colors = stageStyle[stage];
              return (
                <section key={stage} className={`min-h-[300px] rounded-lg border p-3 ${colors.column}`} data-testid={`column-${stage}`}>
                  <header className="mb-3 border-b border-current/10 pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className={`text-base font-extrabold uppercase tracking-wide ${colors.titleColor}`}>{stage}</h2>
                      <span className="rounded-md bg-white/80 px-2.5 py-1 text-xs font-bold text-foreground">{col.length}</span>
                    </div>
                    {isAdmin && <div className="num mt-2 text-sm font-semibold">{brl(col.reduce((sum, lead) => sum + lead.value, 0))}</div>}
                  </header>
                  <div className="space-y-3">
                    {col.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        className={`group w-full rounded-md p-4 text-left shadow-sm transition duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${colors.card}`}
                        onClick={() => setDetailId(l.id)}
                        data-testid={`card-lead-${l.id}`}
                        aria-label={`Abrir detalhes de ${l.title}, etapa ${stage}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-base font-semibold leading-snug">{l.title}</span>
                          <Pill tone={priorityTone[l.priority]}>{priorityLabel[l.priority]}</Pill>
                        </div>
                        <div className="mt-3 text-sm text-muted-foreground">{String(l.metadata?.source ?? "") || "Sem origem"}</div>
                        {isAdmin && l.value > 0 && <div className="num mt-2 text-lg font-bold">{brl(l.value)}</div>}
                        <div className="mt-4 flex items-center justify-between border-t border-current/10 pt-3 text-xs">
                          <span className="truncate text-muted-foreground">{l.responsible || "Sem responsável"}</span>
                          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-foreground group-hover:underline">Detalhes <ArrowUpRight className="h-3.5 w-3.5" /></span>
                        </div>
                      </button>
                    ))}
                    {col.length === 0 && (
                      <div className={`rounded-md border border-dashed px-3 py-6 text-center text-sm ${colors.dark ? "border-white/25 bg-white/5 text-white/70" : "border-current/20 bg-white/40 text-muted-foreground"}`}>Nenhum lead nesta etapa</div>
                    )}
                    <Button size="sm" variant="outline" className={`h-10 w-full border-dashed ${colors.dark ? "border-white/40 bg-white/5 text-white hover:bg-white/10 hover:text-white" : "bg-white/55"}`} onClick={() => { setEdit(null); setNewLeadStatus(stage); setOpen(true); }} data-testid={`button-add-lead-${stage}`}>
                      <Plus className="mr-1 h-4 w-4" />Adicionar lead
                    </Button>
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      <RecordDialog kind="leads" stepByStep open={open} onOpenChange={setOpen} record={edit} fields={isAdmin ? fields : fields.filter((x) => x.name !== "value")} defaults={{ status: newLeadStatus }} title={edit ? "Editar lead" : "Novo lead"} />
      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetailId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {detail && (<>
            <SheetHeader><SheetTitle>{detail.title}</SheetTitle><SheetDescription>{normalizeStage(detail.status)} · {String(detail.metadata?.source ?? "") || "sem origem"}</SheetDescription></SheetHeader>
            <div className="mt-5">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Mover para etapa</h4>
              <div className="grid grid-cols-2 gap-2">
                {STAGES.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    disabled={normalizeStage(detail.status) === stage}
                    onClick={() => move(detail, stage)}
                    className={`min-h-11 rounded-md border px-3 text-sm font-semibold transition hover:brightness-95 disabled:cursor-default disabled:opacity-60 ${stageStyle[stage].column}`}
                    data-testid={`button-stage-${stage}`}
                  >
                    {stage}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => { setEdit({ ...detail, status: normalizeStage(detail.status) }); setOpen(true); }} data-testid="button-edit-lead"><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
              <Button size="sm" variant="outline" onClick={() => setConvert(detail)} data-testid="button-convert"><UserCheck className="mr-1 h-3.5 w-3.5" />Converter em cliente</Button>
              {isAdmin && <Button size="sm" variant="outline" className="text-destructive" onClick={() => setToDel(detail)} data-testid="button-delete-lead"><Trash2 className="h-3.5 w-3.5" /></Button>}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 rounded-lg border p-4 text-sm">
              <div><dt className="text-[11px] text-muted-foreground">E-mail</dt><dd className="truncate">{String(detail.metadata?.email ?? "") || "—"}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">Telefone</dt><dd>{String(detail.metadata?.phone ?? "") || "—"}</dd></div>
              <div><dt className="text-[11px] text-muted-foreground">Responsável</dt><dd>{detail.responsible || "—"}</dd></div>
              {isAdmin && <div><dt className="text-[11px] text-muted-foreground">Valor potencial</dt><dd className="num">{brl(detail.value)}</dd></div>}
            </dl>
            {detail.description && <p className="mt-3 whitespace-pre-line rounded-lg bg-muted/50 p-3 text-xs">{detail.description}</p>}
            <h4 className="mt-6 mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Histórico de interações</h4>
            <div className="flex gap-2"><input className="field" placeholder="Registrar ligação, reunião, mensagem..." value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNote()} data-testid="input-interaction" /><Button size="icon" onClick={addNote} data-testid="button-add-interaction"><MessageSquarePlus className="h-4 w-4" /></Button></div>
            <ol className="mt-4 space-y-3 border-l pl-4">
              {[...interactions].reverse().map((it, i) => <li key={i} className="text-sm"><div className={it.kind === "move" ? "text-muted-foreground" : ""}>{it.text}</div><div className="text-[11px] text-muted-foreground">{fmtDateTime(it.at)}</div></li>)}
              <li className="text-[11px] text-muted-foreground">Lead criado em {fmtDateTime(detail.createdAt)}</li>
            </ol>
          </>)}
        </SheetContent>
      </Sheet>
      <CustomerDialog open={!!convert} onOpenChange={(o) => !o && setConvert(null)} initialData={convert ? { name: convert.title, email: String(convert.metadata?.email ?? ""), phone: String(convert.metadata?.phone ?? ""), document: String(convert.metadata?.document ?? ""), responsible: convert.responsible, notes: convert.description, status: "active" } : undefined}
        onSaved={() => { if (convert) move(convert, "Ganho"); setConvert(null); }} />
      <Confirm open={!!toDel} onOpenChange={(o) => !o && setToDel(null)} title="Excluir lead?" body="O histórico de interações também será removido." confirmLabel="Excluir" destructive onConfirm={() => toDel && remove(toDel.id, () => { setDetailId(null); setToDel(null); })} />
    </div>
  );
}
