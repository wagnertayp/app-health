import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Bot, MessageSquare, Pause, Pencil, Play, Sparkles, Trash2, ExternalLink } from "lucide-react";
import {
  getGetArenaDemoQueryKey, getListArenaDemosQueryKey, useDeleteArenaDemo, useGetArenaDemo, useListArenaDemos,
  useSetArenaDemoStatus, type ArenaDemo, type ArenaDemoSummary,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Confirm, EmptyState, ErrorState, LoadingRows, Pill, SearchBox, Segmented } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmtDate } from "@/lib/format";
import { DEMO_STATUS } from "./demo-status";
import { DemoEditor } from "./demo-editor";
import { DemoWizard } from "./demo-wizard";
import { DemoDetail, type DemoTab } from "./demo-detail";

type Filter = "all" | ArenaDemoSummary["status"];

/** Nico's demonstration agents: generated per prospect, isolated from panel data. */
export function DemoAgents() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const list = useListArenaDemos({ query: { queryKey: getListArenaDemosQueryKey(), refetchInterval: 15000 } });
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ id: string; tab: DemoTab } | null>(null);
  const [removing, setRemoving] = useState<ArenaDemoSummary | null>(null);
  const setStatus = useSetArenaDemoStatus();
  const del = useDeleteArenaDemo();

  const rows = useMemo(() => (list.data ?? []).filter(d =>
    (filter === "all" || d.status === filter) && d.companyName.toLowerCase().includes(search.trim().toLowerCase())), [list.data, filter, search]);

  const changeStatus = (demo: ArenaDemoSummary, status: "active" | "paused") => setStatus.mutate({ demoId: demo.id, data: { status } }, {
    onSuccess: saved => {
      qc.setQueryData(getGetArenaDemoQueryKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: getListArenaDemosQueryKey() });
      toast({ title: status === "active" ? "Teste ativado" : "Teste pausado", description: status === "active" ? "O agente já responde pelo WhatsApp conectado." : "O agente para de responder no WhatsApp." });
    },
    onError: e => toast({ title: "Não foi possível alterar", description: errMsg(e), variant: "destructive" }),
  });

  const confirmDelete = () => {
    if (!removing) return;
    del.mutate({ demoId: removing.id }, {
      onSuccess: () => { void qc.invalidateQueries({ queryKey: getListArenaDemosQueryKey() }); toast({ title: "Agente excluído", description: "WhatsApp desconectado e conversas apagadas." }); },
      onError: e => toast({ title: "Não foi possível excluir", description: errMsg(e), variant: "destructive" }),
    });
  };

  return (
    <section className="min-w-0 space-y-4 rounded-2xl border border-[hsl(var(--border))] bg-card p-5" aria-label="Agentes demonstrativos" data-testid="section-demo-agents">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold"><Bot className="h-5 w-5" />Agentes demonstrativos</h2>
        <Button onClick={() => setCreating(true)} data-testid="button-demo-new"><Sparkles className="mr-1.5 h-4 w-4" />Gerar agente demonstrativo</Button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Buscar empresa…" />
        <div className="min-w-0 max-w-full overflow-x-auto pb-1">
        <Segmented value={filter} onChange={(v: Filter) => setFilter(v)} testId="filter-demo-status" options={[
          { value: "all", label: "Todos" }, { value: "draft", label: "Rascunho" }, { value: "active", label: "Ativo" },
          { value: "connected", label: "Conectado" }, { value: "paused", label: "Pausado" }, { value: "expired", label: "Expirado" },
        ]} />
        </div>
      </div>

      {list.isLoading ? <LoadingRows rows={3} /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon={Bot} title={(list.data ?? []).length ? "Nenhum agente neste filtro" : "Nenhum agente demonstrativo"}
          body="Preencha os dados de um prospect e o Nico monta um atendente de WhatsApp para ele testar." />
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]" data-testid="list-demo-agents">
          {rows.map(d => {
            const st = DEMO_STATUS[d.status];
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-3" data-testid={`row-demo-${d.id}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold">{d.companyName}</span>
                    <Pill tone={st.tone}>{st.label}</Pill>
                  </div>
                  <div className="font-description mt-0.5 text-xs text-muted-foreground">
                    {d.segment} · criado em {fmtDate(d.createdAt)} · {d.status === "expired" ? "expirou" : "expira"} em {fmtDate(d.expiresAt)} · {d.conversations} {d.conversations === 1 ? "conversa" : "conversas"}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => setDetail({ id: d.id, tab: "whatsapp" })} data-testid={`button-demo-open-${d.id}`}><ExternalLink className="mr-1 h-3.5 w-3.5" />Abrir</Button>
                  <Button size="sm" variant="outline" onClick={() => setDetail({ id: d.id, tab: "simulator" })} data-testid={`button-demo-test-${d.id}`}><MessageSquare className="mr-1 h-3.5 w-3.5" />Testar</Button>
                  <Button size="sm" variant="outline" onClick={() => setEditingId(d.id)} data-testid={`button-demo-edit-${d.id}`}><Pencil className="mr-1 h-3.5 w-3.5" />Editar</Button>
                  {d.status === "active" || d.status === "connected" ? (
                    <Button size="sm" variant="outline" onClick={() => changeStatus(d, "paused")} data-testid={`button-demo-pause-${d.id}`}><Pause className="mr-1 h-3.5 w-3.5" />Pausar</Button>
                  ) : d.status !== "expired" && (
                    <Button size="sm" variant="outline" onClick={() => changeStatus(d, "active")} data-testid={`button-demo-activate-${d.id}`}><Play className="mr-1 h-3.5 w-3.5" />Ativar</Button>
                  )}
                  <Button size="sm" variant="ghost" aria-label={`Excluir ${d.companyName}`} onClick={() => setRemoving(d)} data-testid={`button-demo-delete-${d.id}`}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {creating && <DemoWizard open onOpenChange={setCreating} />}
      {editingId && <EditLoader id={editingId} onClose={() => setEditingId(null)} />}
      {detail && <DemoDetail demoId={detail.id} tab={detail.tab} onTabChange={tab => setDetail({ ...detail, tab })} open onOpenChange={o => !o && setDetail(null)} />}
      <Confirm open={!!removing} onOpenChange={o => !o && setRemoving(null)} title={`Excluir ${removing?.companyName ?? "agente"}?`}
        body="O WhatsApp conectado é desconectado, a instância é removida e todas as conversas deste teste são apagadas." confirmLabel="Excluir" destructive onConfirm={confirmDelete} />
    </section>
  );
}

function EditLoader({ id, onClose }: { id: string; onClose: () => void }) {
  const demo = useGetArenaDemo(id, { query: { queryKey: getGetArenaDemoQueryKey(id) } });
  if (!demo.data) return null;
  return <DemoEditor demo={demo.data as ArenaDemo} open onOpenChange={o => !o && onClose()} onSaved={onClose} />;
}
