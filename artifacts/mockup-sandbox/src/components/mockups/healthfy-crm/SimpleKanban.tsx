import "./_group.css";
import { useMemo, useState, type FormEvent } from "react";
import { ArrowUpRight, Check, ChevronDown, Plus, Search, SlidersHorizontal, UserRound, X } from "lucide-react";

type Stage = "Novo" | "Em negociação" | "Ganho" | "Perda";
type Lead = { id: number; title: string; stage: Stage; source: string; owner: string; value: number; initials: string; note: string };

const stages: Stage[] = ["Novo", "Em negociação", "Ganho", "Perda"];
const initialLeads: Lead[] = [
  { id: 1, title: "Clínica Horizonte", stage: "Novo", source: "Indicação", owner: "Mariana Costa", value: 4800, initials: "MC", note: "Busca organizar a agenda e reduzir faltas nas consultas." },
  { id: 2, title: "Studio Equilíbrio", stage: "Novo", source: "Instagram", owner: "Rafael Lima", value: 2900, initials: "RL", note: "Primeiro contato feito pelo perfil da Healthfy." },
  { id: 3, title: "Instituto Lume", stage: "Em negociação", source: "Site", owner: "Mariana Costa", value: 6200, initials: "MC", note: "Aguardando validação da proposta pela direção." },
  { id: 4, title: "Clínica São Lucas", stage: "Em negociação", source: "Evento", owner: "Rafael Lima", value: 3500, initials: "RL", note: "Retorno combinado para esta semana." },
  { id: 5, title: "Vita Movimento", stage: "Em negociação", source: "Indicação", owner: "Mariana Costa", value: 5100, initials: "MC", note: "Demonstração concluída; alinhando próximos passos." },
  { id: 6, title: "Centro Pleno", stage: "Ganho", source: "Instagram", owner: "Rafael Lima", value: 2400, initials: "RL", note: "Implantação prevista para o próximo mês." },
  { id: 7, title: "Espaço Cuidar", stage: "Perda", source: "Site", owner: "Mariana Costa", value: 3900, initials: "MC", note: "Optou por manter o sistema atual neste momento." },
];

const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);
const stageTone: Record<Stage, string> = { "Novo": "new", "Em negociação": "talk", "Ganho": "won", "Perda": "lost" };

export function SimpleKanban() {
  const [leads, setLeads] = useState(initialLeads);
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("");
  const [source, setSource] = useState("");
  const [selected, setSelected] = useState<Lead | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [draftOwner, setDraftOwner] = useState("Mariana Costa");
  const [draftSource, setDraftSource] = useState("Indicação");
  const [draftValue, setDraftValue] = useState("");

  const owners = useMemo(() => Array.from(new Set(leads.map((lead) => lead.owner))), [leads]);
  const sources = useMemo(() => Array.from(new Set(leads.map((lead) => lead.source))), [leads]);
  const filtered = leads.filter((lead) =>
    (!query || `${lead.title} ${lead.owner} ${lead.source}`.toLowerCase().includes(query.toLowerCase())) &&
    (!owner || lead.owner === owner) && (!source || lead.source === source)
  );

  const moveLead = (id: number, stage: Stage) => {
    setLeads((current) => current.map((lead) => lead.id === id ? { ...lead, stage } : lead));
    setSelected((current) => current?.id === id ? { ...current, stage } : current);
  };
  const addLead = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draftName.trim()) return;
    const initials = draftOwner.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase();
    setLeads((current) => [...current, { id: Date.now(), title: draftName.trim(), stage: "Novo", source: draftSource, owner: draftOwner, value: Number(draftValue) || 0, initials, note: "Novo contato aguardando primeiro retorno." }]);
    setDraftName("");
    setDraftValue("");
    setFormOpen(false);
  };

  return (
    <main className="crm-board min-h-screen bg-background text-foreground">
      <style>{`
        .crm-board { --ink: #24343a; --quiet: #778487; --line: #e2e8e5; --paper: #f6f8f5; --card: #fffefa; --mint: #e7f2ec; --deep: #284d43; color: var(--ink); font-family: var(--app-font-sans); }
        .crm-board * { box-sizing: border-box; }
        .crm-topline { height: 5px; background: linear-gradient(90deg,#315f50 0%,#315f50 31%,#8eb8a4 31%,#8eb8a4 67%,#d9e6de 67%); }
        .crm-select { appearance: none; background: var(--card); border: 1px solid var(--line); color: #536267; border-radius: 7px; padding: 0 34px 0 12px; height: 40px; font: inherit; font-size: 12px; cursor: pointer; }
        .crm-select-wrap { position: relative; }
        .crm-select-wrap svg { position: absolute; pointer-events: none; right: 11px; top: 13px; color: #7a898b; }
        .crm-column { border: 1px solid #e5ebe7; background: #edf1ed; border-radius: 10px; padding: 12px; min-height: 350px; }
        .crm-lead { border: 1px solid #e5e9e5; border-left: 4px solid #b8c9bf; border-radius: 8px; background: var(--card); box-shadow: 0 2px 4px rgba(29,53,45,.035); transition: transform .18s ease, box-shadow .18s ease; }
        .crm-lead:hover { transform: translateY(-2px); box-shadow: 0 7px 16px rgba(29,53,45,.09); }
        .crm-lead.new { border-left-color: #90a9b2; } .crm-lead.talk { border-left-color: #d2a45e; } .crm-lead.won { border-left-color: #4e9b73; } .crm-lead.lost { border-left-color: #c87873; }
        .crm-stage.new .stage-dot { background:#7d9ba6; } .crm-stage.talk .stage-dot { background:#d39d4c; } .crm-stage.won .stage-dot { background:#4b9b71; } .crm-stage.lost .stage-dot { background:#c76d68; }
        .crm-avatar { display:flex; align-items:center; justify-content:center; width:30px; height:30px; border-radius:7px; background:#e9f0eb; color:#49675a; font-size:10px; font-weight:700; }
        .crm-board button, .crm-board select, .crm-board input { font-family: inherit; }
        .crm-modal-backdrop { position:fixed; inset:0; z-index:20; background:rgba(31,46,43,.35); display:flex; justify-content:center; align-items:center; padding:18px; }
        .crm-modal { width:min(100%,440px); background:#fffefa; border:1px solid #e3e9e4; border-radius:12px; box-shadow:0 20px 60px rgba(25,45,38,.2); }
        .crm-field { width:100%; height:42px; border:1px solid #dfe6e1; border-radius:7px; padding:0 12px; color:#24343a; background:#fffefa; outline:none; font-size:13px; }
        .crm-field:focus { border-color:#719684; box-shadow:0 0 0 3px rgba(89,137,110,.12); }
        @media (max-width: 760px) { .crm-board-inner { padding:20px 16px !important; } .crm-columns { grid-template-columns:1fr !important; } .crm-column { min-height:180px; } .crm-heading { align-items:flex-start !important; flex-direction:column; } .crm-toolbar { width:100%; } .crm-search { width:100% !important; } }
      `}</style>
      <div className="crm-topline" />
      <div className="crm-board-inner mx-auto max-w-[1440px] px-8 py-7">
        <header className="crm-heading flex items-end justify-between gap-5">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-[#73827f]">
              <span className="inline-block h-2 w-2 rounded-full bg-[#5e9278]" /> Comercial <span className="text-[#bdc7c2]">/</span> Pipeline
            </div>
            <h1 className="text-[32px] font-bold leading-none tracking-[-.04em] text-[#25363a]">CRM</h1>
            <p className="mt-2 text-[13px] text-[#758386]">Acompanhe cada oportunidade, do primeiro contato ao resultado.</p>
          </div>
          <button onClick={() => setFormOpen(true)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-[7px] bg-[#315f50] px-4 text-[13px] font-semibold text-white transition hover:bg-[#244c3e]">
            <Plus size={16} strokeWidth={2.4} /> Novo lead
          </button>
        </header>

        <section className="mt-7 flex flex-wrap items-center justify-between gap-3 border-y border-[#e2e8e4] py-3.5">
          <div className="crm-toolbar flex flex-wrap items-center gap-2.5">
            <label className="crm-search relative block w-[270px]">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#82908d]" />
              <input className="h-10 w-full rounded-[7px] border border-[#e1e7e3] bg-[#fffefa] pl-9 pr-3 text-[12px] outline-none transition focus:border-[#84a493]" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar leads..." />
            </label>
            <div className="crm-select-wrap">
              <select className="crm-select" value={owner} onChange={(event) => setOwner(event.target.value)} aria-label="Filtrar por responsável">
                <option value="">Todos responsáveis</option>{owners.map((item) => <option key={item}>{item}</option>)}
              </select><ChevronDown size={14} />
            </div>
            <div className="crm-select-wrap">
              <select className="crm-select" value={source} onChange={(event) => setSource(event.target.value)} aria-label="Filtrar por origem">
                <option value="">Todas origens</option>{sources.map((item) => <option key={item}>{item}</option>)}
              </select><ChevronDown size={14} />
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-medium text-[#7e8b88]"><SlidersHorizontal size={14} /> {filtered.length} oportunidades</div>
        </section>

        <div className="crm-columns mt-5 grid grid-cols-4 gap-3">
          {stages.map((stage) => {
            const items = filtered.filter((lead) => lead.stage === stage);
            const total = items.reduce((sum, lead) => sum + lead.value, 0);
            return (
              <section key={stage} className={`crm-column crm-stage ${stageTone[stage]}`}>
                <div className="flex items-center justify-between px-1 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="stage-dot h-[9px] w-[9px] rounded-full" />
                    <h2 className="text-[13px] font-bold text-[#334248]">{stage}</h2>
                    <span className="rounded-[5px] bg-[#e1e8e3] px-1.5 py-[2px] text-[10px] font-semibold text-[#71807b]">{items.length}</span>
                  </div>
                  <span className="text-[11px] font-medium text-[#84918d]">{money(total)}</span>
                </div>
                <div className="space-y-2.5">
                  {items.map((lead) => (
                    <article className={`crm-lead ${stageTone[stage]}`} key={lead.id}>
                      <button onClick={() => setSelected(lead)} className="block w-full cursor-pointer p-3.5 text-left" aria-label={`Ver detalhes de ${lead.title}`}>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-[14px] font-bold leading-[1.25] tracking-[-.015em] text-[#293a3d]">{lead.title}</h3>
                          <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-[#98a49f]" />
                        </div>
                        <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[#788683]">
                          <span className="rounded-[4px] bg-[#f0f3ef] px-1.5 py-1 font-medium text-[#63736d]">{lead.source}</span>
                          <span className="text-[#c3cbc6]">/</span><span>Potencial</span>
                        </div>
                        <div className="mt-1.5 font-mono text-[17px] font-bold tracking-[-.03em] text-[#2c4940]">{money(lead.value)}</div>
                        <div className="mt-3 flex items-center gap-2 border-t border-[#edf0ed] pt-3">
                          <span className="crm-avatar">{lead.initials}</span>
                          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[#596a68]">{lead.owner}</span>
                          <span className="text-[10px] text-[#9aa5a0]">Abrir</span>
                        </div>
                      </button>
                      <div className="px-3.5 pb-3">
                        <div className="crm-select-wrap">
                          <select className="crm-select !h-[32px] !w-full !rounded-[5px] !bg-[#f9faf7] !text-[11px]" value={lead.stage} onChange={(event) => moveLead(lead.id, event.target.value as Stage)} aria-label={`Mover ${lead.title} para outra etapa`}>
                            {stages.map((option) => <option key={option}>{option}</option>)}
                          </select><ChevronDown size={13} />
                        </div>
                      </div>
                    </article>
                  ))}
                  {!items.length && <div className="rounded-[7px] border border-dashed border-[#d7dfd9] px-3 py-5 text-center text-[11px] text-[#8b9892]">{query || owner || source ? "Nenhum lead encontrado" : "Sem oportunidades nesta etapa"}</div>}
                </div>
              </section>
            );
          })}
        </div>
        <footer className="mt-5 flex items-center gap-2 text-[11px] text-[#899590]">
          <UserRound size={14} /> Pipeline comercial Healthfy <span className="text-[#c2cbc5]">·</span> valores potenciais em reais
        </footer>
      </div>

      {(formOpen || selected) && <div className="crm-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setFormOpen(false); setSelected(null); } }}>
        {formOpen ? <section className="crm-modal p-5" role="dialog" aria-modal="true" aria-labelledby="new-lead-title">
          <div className="flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7b8c83]">Pipeline comercial</p><h2 id="new-lead-title" className="mt-1 text-[21px] font-bold tracking-[-.03em]">Adicionar lead</h2></div><button onClick={() => setFormOpen(false)} className="rounded-md p-1.5 text-[#788783] hover:bg-[#eff3ef]" aria-label="Fechar"><X size={17} /></button></div>
          <form onSubmit={addLead} className="mt-5 space-y-3.5">
            <label className="block text-[11px] font-semibold text-[#53645f]">Nome da clínica<input autoFocus required value={draftName} onChange={(event) => setDraftName(event.target.value)} className="crm-field mt-1.5" placeholder="Ex.: Clínica Bem Viver" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-[11px] font-semibold text-[#53645f]">Responsável<select className="crm-field mt-1.5" value={draftOwner} onChange={(event) => setDraftOwner(event.target.value)}>{owners.map((item) => <option key={item}>{item}</option>)}</select></label>
              <label className="block text-[11px] font-semibold text-[#53645f]">Origem<select className="crm-field mt-1.5" value={draftSource} onChange={(event) => setDraftSource(event.target.value)}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label>
            </div>
            <label className="block text-[11px] font-semibold text-[#53645f]">Valor potencial (R$)<input type="number" min="0" value={draftValue} onChange={(event) => setDraftValue(event.target.value)} className="crm-field mt-1.5" placeholder="0" /></label>
            <div className="flex justify-end gap-2 border-t border-[#edf0ed] pt-4"><button type="button" onClick={() => setFormOpen(false)} className="h-10 rounded-[6px] px-4 text-[12px] font-semibold text-[#65746e] hover:bg-[#f0f3ef]">Cancelar</button><button type="submit" className="inline-flex h-10 items-center gap-2 rounded-[6px] bg-[#315f50] px-4 text-[12px] font-semibold text-white hover:bg-[#244c3e]"><Plus size={14} /> Criar lead</button></div>
          </form>
        </section> : selected && <section className="crm-modal p-5" role="dialog" aria-modal="true" aria-labelledby="lead-title">
          <div className="flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.14em] text-[#7b8c83]">{selected.stage} <span className="px-1">/</span> {selected.source}</p><h2 id="lead-title" className="mt-1 text-[22px] font-bold tracking-[-.03em]">{selected.title}</h2></div><button onClick={() => setSelected(null)} className="rounded-md p-1.5 text-[#788783] hover:bg-[#eff3ef]" aria-label="Fechar"><X size={17} /></button></div>
          <div className="mt-5 rounded-[8px] border border-[#e8ede8] bg-[#f7f9f6] p-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#82908a]">Valor potencial</p><p className="mt-1 font-mono text-[25px] font-bold tracking-[-.04em] text-[#2b4d41]">{money(selected.value)}</p></div>
          <div className="mt-4 flex items-center gap-3"><span className="crm-avatar">{selected.initials}</span><div><p className="text-[10px] text-[#86928e]">Responsável</p><p className="text-[12px] font-semibold">{selected.owner}</p></div></div>
          <div className="mt-4 border-t border-[#edf0ed] pt-4"><p className="text-[10px] font-bold uppercase tracking-[.1em] text-[#82908a]">Observação</p><p className="mt-1.5 text-[13px] leading-relaxed text-[#586965]">{selected.note}</p></div>
          <div className="mt-5 flex items-center justify-between border-t border-[#edf0ed] pt-4"><label className="text-[11px] font-semibold text-[#65746e]">Etapa<div className="crm-select-wrap mt-1.5"><select className="crm-select" value={selected.stage} onChange={(event) => moveLead(selected.id, event.target.value as Stage)}>{stages.map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={14} /></div></label><button onClick={() => setSelected(null)} className="inline-flex h-9 items-center gap-1.5 rounded-[6px] px-3 text-[11px] font-semibold text-[#315f50] hover:bg-[#edf4ef]"><Check size={14} /> Concluído</button></div>
        </section>}
      </div>}
    </main>
  );
}
