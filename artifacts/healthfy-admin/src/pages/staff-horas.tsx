import { useMemo, useState } from "react";
import { Pencil, Plus, Timer } from "lucide-react";
import type { ModuleRecord } from "@workspace/api-client-react";
import { useListCustomers } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingRows, PageHeader, Panel, SearchBox, Stat, TableWrap, Td, Th } from "@/components/kit";
import { RecordDialog, useRecords, type FieldDef } from "@/components/records";
import { fmtDate, localISO, num, usePageMeta } from "@/lib/format";
import { isHourCredit } from "@/lib/hour-balances";

const fields: FieldDef[] = [
  { name: "title", label: "Atividade", type: "text", required: true, full: true },
  { name: "customerId", label: "Cliente (conta)", type: "customer" },
  { name: "value", label: "Horas consumidas", type: "number", required: true },
  { name: "date", label: "Data", type: "date" },
  { name: "responsible", label: "Executado por", type: "text" },
  { name: "description", label: "Detalhes", type: "textarea" },
];

const isConsumption = (h: ModuleRecord) => !isHourCredit(h) && !/cr[eé]dito/i.test(h.status);

/** Operational hours view for collaborators and interns: consumed logs only, no packages, credits or limits. */
export default function StaffHoras() {
  usePageMeta("Horas", "Registro de horas consumidas.");
  const hours = useRecords("hours");
  const customers = useListCustomers();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<ModuleRecord | null>(null);
  const [q, setQ] = useState("");
  const [cust, setCust] = useState("");
  const custName = useMemo(() => new Map((customers.data ?? []).map((c) => [c.id, c.name])), [customers.data]);
  const logs = useMemo(() => (hours.data ?? []).filter(isConsumption).sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt)), [hours.data]);
  const rows = logs.filter((h) => (!cust || h.customerId === cust) && (!q || `${h.title} ${h.responsible} ${h.description}`.toLowerCase().includes(q.toLowerCase())));
  const month = localISO().slice(0, 7);
  const monthTotal = logs.filter((h) => h.date.slice(0, 7) === month).reduce((t, h) => t + h.value, 0);
  const filteredTotal = rows.reduce((t, h) => t + h.value, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Horas" actions={<Button onClick={() => { setEdit(null); setOpen(true); }} data-testid="button-new-hours"><Plus className="mr-1.5 h-4 w-4" />Registrar horas</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Horas no mês" icon={Timer} value={hours.isLoading ? "—" : `${num(monthTotal)}h`} testId="stat-hours-month" />
        <Stat label="Total na seleção" value={hours.isLoading ? "—" : `${num(filteredTotal)}h`} testId="stat-hours-filtered" />
        <Stat label="Registros" value={hours.isLoading ? "—" : rows.length} testId="stat-hours-count" />
      </div>
      <Panel title="Horas consumidas" actions={<div className="flex items-center gap-2">
        <select className="field h-9 w-44" value={cust} onChange={(e) => setCust(e.target.value)} aria-label="Filtrar por cliente" data-testid="filter-hours-customer"><option value="">Todos os clientes</option>{(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <div className="hidden w-48 sm:block"><SearchBox value={q} onChange={setQ} /></div>
      </div>}>
        {hours.isLoading ? <LoadingRows /> : hours.isError ? <ErrorState error={hours.error} onRetry={() => hours.refetch()} /> : rows.length === 0 ? (
          <EmptyState icon={Timer} title={logs.length ? "Nenhum resultado" : "Nenhuma hora registrada"} body="Registre o tempo dedicado a cada cliente." action={!logs.length ? <Button size="sm" onClick={() => { setEdit(null); setOpen(true); }}>Registrar horas</Button> : undefined} />
        ) : (
          <TableWrap>
            <thead className="border-b bg-muted/40"><tr><Th>Data</Th><Th>Atividade</Th><Th>Cliente</Th><Th>Executado por</Th><Th className="text-right">Horas</Th><Th className="text-right">Ações</Th></tr></thead>
            <tbody>{rows.map((h) => (
              <tr key={h.id} className="border-b last:border-0" data-testid={`row-hours-${h.id}`}>
                <Td className="num text-xs">{fmtDate(h.date)}</Td>
                <Td><div className="font-medium">{h.title}</div>{h.description && <div className="font-description line-clamp-1 text-xs text-muted-foreground">{h.description}</div>}</Td>
                <Td>{(h.customerId && custName.get(h.customerId)) || "—"}</Td>
                <Td>{h.responsible || "—"}</Td>
                <Td className="num text-right font-semibold">{num(h.value)}h</Td>
                <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => { setEdit(h); setOpen(true); }} aria-label={`Editar ${h.title}`} data-testid={`button-edit-hours-${h.id}`}><Pencil className="h-3.5 w-3.5" /></Button></Td>
              </tr>))}</tbody>
          </TableWrap>
        )}
      </Panel>
      <RecordDialog kind="hours" open={open} onOpenChange={setOpen} record={edit} fields={fields} defaults={{ date: localISO(), value: 1 }} fixed={{ status: "registrado" }} title={edit ? "Editar horas" : "Registrar horas"} />
    </div>
  );
}
