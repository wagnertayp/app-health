import "./_group.css";
import { Plus, Search, Users2 } from "lucide-react";

const stages = ["Novo", "Contato", "Proposta", "Negociação", "Ganho", "Perdido"];
const leads = [
  { id: "1", title: "Clínica Horizonte", stage: "Novo", source: "Indicação", owner: "Mariana", value: 4800, priority: "Alta" },
  { id: "2", title: "Studio Equilíbrio", stage: "Novo", source: "Instagram", owner: "Rafael", value: 2900, priority: "Média" },
  { id: "3", title: "Instituto Lume", stage: "Contato", source: "Site", owner: "Mariana", value: 6200, priority: "Alta" },
  { id: "4", title: "Clínica São Lucas", stage: "Proposta", source: "Evento", owner: "Rafael", value: 3500, priority: "Média" },
  { id: "5", title: "Vita Movimento", stage: "Negociação", source: "Indicação", owner: "Mariana", value: 5100, priority: "Alta" },
  { id: "6", title: "Centro Pleno", stage: "Ganho", source: "Instagram", owner: "Rafael", value: 2400, priority: "Baixa" },
];

const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);

export function Current() {
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">Comercial</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">CRM</h1>
          <p className="mt-1 text-sm text-muted-foreground">Leads, etapas personalizadas e histórico de interações.</p>
        </div>
        <button className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          <Plus className="h-4 w-4" /> Novo lead
        </button>
      </header>

      <div className="my-5 flex flex-wrap items-center gap-2">
        <label className="relative block w-full max-w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm outline-none" placeholder="Nome, e-mail, tag..." />
        </label>
        <select className="h-10 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground"><option>Todos responsáveis</option></select>
        <select className="h-10 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground"><option>Todas origens</option></select>
      </div>

      <div className="-mx-6 overflow-x-auto px-6 pb-3">
        <div className="flex min-w-max gap-3">
          {stages.map((stage) => {
            const items = leads.filter((lead) => lead.stage === stage);
            return (
              <section key={stage} className="w-[272px] shrink-0 rounded-xl border border-border bg-muted/70 p-2">
                <div className="flex items-center justify-between px-2 py-2">
                  <h2 className="text-sm font-semibold">{stage}</h2>
                  <span className="rounded-md bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground">{items.length}</span>
                </div>
                <div className="px-2 pb-2 text-xs text-muted-foreground">{money(items.reduce((sum, item) => sum + item.value, 0))}</div>
                <div className="space-y-2">
                  {items.map((lead) => (
                    <button key={lead.id} className="w-full rounded-xl border border-border bg-card p-3 text-left shadow-sm transition hover:shadow-md">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold">{lead.title}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">{lead.priority}</span>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">{lead.source} · {lead.owner}</div>
                      <div className="mt-2 font-mono text-sm font-semibold">{money(lead.value)}</div>
                      <select className="mt-3 h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-muted-foreground" defaultValue={stage} aria-label={`Etapa de ${lead.title}`}>
                        {stages.map((option) => <option key={option}>{option}</option>)}
                      </select>
                    </button>
                  ))}
                  {!items.length && <div className="rounded-lg border border-dashed border-border px-3 py-5 text-center text-xs text-muted-foreground">Nenhum lead</div>}
                </div>
              </section>
            );
          })}
          <section className="w-[240px] shrink-0 rounded-xl border border-dashed border-border p-3">
            <h2 className="mb-2 text-sm font-semibold">Nova etapa</h2>
            <input className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm" placeholder="Ex.: Reunião técnica" />
            <button className="mt-2 h-9 w-full rounded-lg border border-border bg-card text-xs font-semibold">Adicionar etapa</button>
          </section>
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Users2 className="h-4 w-4" />
        Referência extraída do CRM atual: seis etapas, criação personalizada e cartões compactos.
      </div>
    </div>
  );
}
