import { useMemo, useState } from "react";
import { useIsAdmin } from "@/components/auth-gate";
import { Plus } from "lucide-react";
import { getListCustomersQueryKey, useListCustomers, type Customer, type ModuleRecord } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Confirm, ErrorState, PageHeader } from "@/components/kit";
import { toInput, useRecordActions, useRecords } from "@/components/records";
import { AgendaTabs } from "@/components/agenda/agenda-tabs";
import { AgendaFilterBar } from "@/components/agenda/filters";
import { EventCard, type CardActions } from "@/components/agenda/event-card";
import { AppointmentEditor } from "@/components/agenda/appointment-editor";
import { statusStyle } from "@/components/agenda/person";
import { apptInterval, deriveOptions, emptyFilters, filterAppointments, type AgendaFilters } from "@/lib/agenda";
import { usePageMeta } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function AgendaKanban() {
  const isAdmin = useIsAdmin();
  usePageMeta("Agenda · Kanban", "Compromissos agrupados por status.");
  const appts = useRecords("appointments");
  const customersQ = useListCustomers({ query: { queryKey: getListCustomersQueryKey() } });
  const { save, remove, pending } = useRecordActions("appointments");
  const [filters, setFilters] = useState<AgendaFilters>(emptyFilters);
  const [editorOpen, setEditorOpen] = useState(false);
  const [edit, setEdit] = useState<ModuleRecord | null>(null);
  const [toDel, setToDel] = useState<ModuleRecord | null>(null);
  const [toCancel, setToCancel] = useState<ModuleRecord | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  const customers = useMemo(() => customersQ.data ?? [], [customersQ.data]);
  const custMap = useMemo(() => new Map<string, Customer>(customers.map((c) => [c.id, c])), [customers]);
  const all = useMemo(() => appts.data ?? [], [appts.data]);
  const options = useMemo(() => deriveOptions(all), [all]);
  const filtered = useMemo(() => filterAppointments(all, filters, (id) => custMap.get(id)?.name), [all, filters, custMap]);
  const columns = useMemo(() => options.statuses.map((s) => ({
    status: s,
    items: filtered.filter((a) => a.status === s).sort((x, y) => (apptInterval(x)?.start.getTime() ?? 0) - (apptInterval(y)?.start.getTime() ?? 0)),
  })), [options.statuses, filtered]);

  const move = async (a: ModuleRecord, status: string) => {
    if (a.status === status) return;
    if (status === "Cancelado") { setToCancel(a); return; }
    setMovingId(a.id);
    await save(toInput(a, { status }), a.id, `Movido para ${status}`);
    setMovingId(null);
  };
  const actions: CardActions = {
    onEdit: (a) => { setEdit(a); setEditorOpen(true); },
    onCancel: (a) => setToCancel(a),
    onDelete: isAdmin ? (a) => setToDel(a) : undefined,
  };

  return (
    <div className="min-w-0">
      <PageHeader title="Agenda" actions={<Button onClick={() => { setEdit(null); setEditorOpen(true); }} data-testid="button-new-appointment"><Plus className="mr-1.5 h-4 w-4" />Compromisso</Button>} />
      <AgendaTabs />
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[272px_minmax(0,1fr)]">
        <AgendaFilterBar f={filters} set={(p) => setFilters((s) => ({ ...s, ...p }))} options={options} customers={customers} matchCount={filtered.length} />
        <div className="min-w-0 overflow-x-auto pb-2">
          {appts.isLoading ? (
            <div className="flex gap-3">{Array.from({ length: 4 }, (_, i) => <div key={i} className="w-[280px] shrink-0 space-y-2 rounded-2xl border bg-card p-3"><Skeleton className="h-5 w-24" /><Skeleton className="h-24 w-full" /><Skeleton className="h-24 w-full" /></div>)}</div>
          ) : appts.isError ? (
            <ErrorState error={appts.error} onRetry={() => appts.refetch()} />
          ) : (
            <div className="flex gap-3" data-testid="kanban-board">
              {columns.map((col) => (
                <section
                  key={col.status}
                  data-testid={`kanban-col-${col.status}`}
                  onDragOver={(e) => { e.preventDefault(); setOverCol(col.status); }}
                  onDragLeave={() => setOverCol((c) => (c === col.status ? null : c))}
                  onDrop={(e) => {
                    e.preventDefault(); setOverCol(null);
                    const a = all.find((x) => x.id === dragId); setDragId(null);
                    if (a) void move(a, col.status);
                  }}
                  className={cn("flex w-[280px] shrink-0 flex-col rounded-2xl border bg-card/60 transition-colors", overCol === col.status && "border-[hsl(158_52%_46%)] bg-[hsl(158_40%_96%)]")}
                >
                  <header className="flex items-center gap-2 border-b px-3 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: statusStyle(col.status).bar }} />
                    <h3 className="text-[13px] font-semibold">{col.status}</h3>
                    <span className="num ml-auto text-[12px] text-muted-foreground">{col.items.length}</span>
                  </header>
                  <div className="flex min-h-[160px] flex-col gap-2 p-2">
                    {col.items.length === 0 && <p className="m-auto py-6 text-center text-[12px] text-muted-foreground">Arraste compromissos para cá</p>}
                    {col.items.map((a) => (
                      <div key={a.id} draggable onDragStart={() => setDragId(a.id)} onDragEnd={() => setDragId(null)} className={cn("cursor-grab active:cursor-grabbing", (dragId === a.id || movingId === a.id) && "opacity-50")}>
                        <EventCard a={a} customer={a.customerId ? custMap.get(a.customerId) : undefined} actions={actions} density="compact" />
                        <label className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
                          Mover para
                          <select className="field h-7 flex-1 px-1.5 text-[12px]" value={a.status} disabled={pending} onChange={(e) => void move(a, e.target.value)} data-testid={`select-status-${a.id}`}>
                            {options.statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </label>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
      <AppointmentEditor open={editorOpen} onOpenChange={setEditorOpen} record={edit} customers={customers} knownTags={options.tags} />
      <Confirm open={!!toCancel} onOpenChange={(o) => !o && setToCancel(null)} title="Cancelar compromisso?" body="O compromisso permanece na agenda marcado como cancelado." confirmLabel="Cancelar compromisso" destructive
        onConfirm={async () => { const a = toCancel; setToCancel(null); if (a) { setMovingId(a.id); await save(toInput(a, { status: "Cancelado" }), a.id, "Compromisso cancelado"); setMovingId(null); } }} />
      <Confirm open={!!toDel} onOpenChange={(o) => !o && setToDel(null)} title="Excluir compromisso?" body="Esta ação não pode ser desfeita." confirmLabel="Excluir" destructive onConfirm={() => toDel && remove(toDel.id, () => setToDel(null))} />
    </div>
  );
}
