import { Link } from "wouter";
import { AlertCircle, CalendarClock, Contact, FolderKanban, Timer, Users } from "lucide-react";
import { useListCustomers } from "@workspace/api-client-react";
import { EmptyState, ErrorState, LoadingRows, PageHeader, Panel, Stat } from "@/components/kit";
import { useRecords } from "@/components/records";
import { useSession } from "@/components/auth-gate";
import { fmtDate, fmtTime, localISO, num, usePageMeta } from "@/lib/format";
import { isHourCredit } from "@/lib/hour-balances";

export default function StaffDashboard() {
  usePageMeta("Dashboard", "Visão operacional.");
  const s = useSession();
  const customers = useListCustomers();
  const leads = useRecords("leads");
  const projects = useRecords("projects");
  const appts = useRecords("appointments");
  const hours = useRecords("hours");
  const today = localISO();
  const month = today.slice(0, 7);
  const h = new Date().getHours();
  const greet = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const first = s?.name.split(" ")[0] ?? "";

  const activeProjects = (projects.data ?? []).filter((p) => p.status !== "Concluído" && p.status !== "Cancelado");
  const late = activeProjects.filter((p) => p.endDate && p.endDate.slice(0, 10) < today);
  const upcoming = (appts.data ?? []).filter((a) => a.date && a.date.slice(0, 10) >= today && a.status !== "Cancelado").sort((a, b) => a.date.localeCompare(b.date)).slice(0, 6);
  const todayCount = (appts.data ?? []).filter((a) => a.date.slice(0, 10) === today && a.status !== "Cancelado").length;
  const newLeads = (leads.data ?? []).filter((l) => l.status === "Novo").length;
  const monthHours = (hours.data ?? []).filter((x) => !isHourCredit(x) && x.date.slice(0, 7) === month).reduce((t, x) => t + x.value, 0);
  const custName = new Map((customers.data ?? []).map((c) => [c.id, c.name]));
  const dash = (q: { isLoading: boolean }, v: number) => (q.isLoading ? "—" : v);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })} title={`${greet}${first ? `, ${first}` : ""}.`} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Clientes" icon={Contact} value={dash(customers, customers.data?.length ?? 0)} testId="stat-staff-customers" />
        <Stat label="Projetos ativos" icon={FolderKanban} value={dash(projects, activeProjects.length)} testId="stat-staff-projects" />
        <Stat label="Leads novos" icon={Users} value={dash(leads, newLeads)} testId="stat-staff-leads" />
        <Stat label="Compromissos hoje" icon={CalendarClock} value={dash(appts, todayCount)} testId="stat-staff-today" />
        <Stat label="Horas no mês" icon={Timer} value={hours.isLoading ? "—" : `${num(monthHours)}h`} testId="stat-staff-hours" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Próximos compromissos" actions={<Link href="/agenda" className="text-xs font-medium text-muted-foreground hover:text-foreground" data-testid="link-staff-agenda">Abrir agenda</Link>}>
          {appts.isLoading ? <LoadingRows /> : appts.isError ? <ErrorState error={appts.error} onRetry={() => appts.refetch()} /> : !upcoming.length ? <EmptyState icon={CalendarClock} title="Agenda livre" body="Nenhum compromisso futuro registrado." /> : (
            <ul className="divide-y">{upcoming.map((a) => (
              <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm" data-testid={`row-staff-appt-${a.id}`}>
                <div className="num w-20 shrink-0 text-xs text-muted-foreground">{fmtDate(a.date)}<br />{a.date.length > 10 ? fmtTime(a.date) : ""}</div>
                <div className="min-w-0 flex-1"><div className="truncate font-medium">{a.title}</div><div className="truncate text-xs text-muted-foreground">{[a.customerId ? custName.get(a.customerId) : "", a.responsible].filter(Boolean).join(" · ") || "—"}</div></div>
              </li>))}</ul>
          )}
        </Panel>
        <Panel title="Atenção">
          {projects.isLoading || leads.isLoading ? <LoadingRows rows={2} /> : (late.length || newLeads) ? (
            <ul className="space-y-2">
              {late.length > 0 && <li><Link href="/clientes/projetos" className="flex items-start gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"><AlertCircle className="mt-0.5 h-4 w-4 text-[hsl(var(--chart-2))]" />{late.length} projeto(s) com prazo vencido</Link></li>}
              {newLeads > 0 && <li><Link href="/crm" className="flex items-start gap-2 rounded-lg border p-3 text-sm hover:bg-muted/50"><AlertCircle className="mt-0.5 h-4 w-4 text-[hsl(var(--chart-2))]" />{newLeads} lead(s) novo(s) aguardando contato</Link></li>}
            </ul>
          ) : <p className="text-sm text-muted-foreground">Tudo em dia.</p>}
        </Panel>
      </div>
    </div>
  );
}
