import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity as ActivityIcon, Brain, Cable, Check, CircleHelp, FileText, Gauge, Info,
  MessageCircle, MessageSquareText, Plus, Send, Settings2, ShieldCheck, Sparkles, Trash2,
  Users, WandSparkles,
} from "lucide-react";
import {
  getGetAgentConfigurationQueryKey, getGetAgentMetricsQueryKey, getGetSharedEvolutionSettingsQueryKey,
  getListAgentConversationsQueryKey, getListAgentKnowledgeQueryKey, getListAgentMessagesQueryKey,
  useConfigureAgentWebhook, useConnectAgentWhatsapp, useCreateAgentKnowledge,
  useDeleteAgentConversation, useDeleteAgentKnowledge, useDisconnectAgentWhatsapp,
  useGetAgentConfiguration, useGetAgentMetrics, useGetSharedEvolutionSettings,
  useListAgentConversations, useListAgentKnowledge, useListAgentMessages,
  useSimulateAgentConversation, useTestAgentEvolutionConnection, useTestAgentOpenAiConnection,
  useUpdateAgentConfiguration, useUpdateAgentConversation, useUpdateAgentCredentials,
  useUpdateSharedEvolutionSettings,
  type AgentConfiguration, type AgentConversation, type AgentCredentialsInput, type AgentKnowledge, type AgentMessage,
  type AgentSimulationResponse, type ModuleRecord, type SharedEvolutionInput,
} from "@workspace/api-client-react";
import { OctoLaunchCard } from "@/components/octo-assistant/launch-card";
import { ArenaLaunchCard } from "@/components/arena-launch-card";
import { OctoWelcomeIntro } from "@/components/octo-assistant/welcome-intro";
import { OctopusIcon } from "@/components/octopus-icon";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Confirm, EmptyState, ErrorState, LoadingRows, Notice, PageHeader, Pill } from "@/components/kit";
import { RecordDialog, toInput, useRecordActions, useRecords, type FieldDef } from "@/components/records";
import { useToast } from "@/hooks/use-toast";
import { errMsg, relative, usePageMeta } from "@/lib/format";

const fields: FieldDef[] = [
  { name: "title", label: "Nome do agente", type: "text", required: true, full: true },
  { name: "role", label: "Função", type: "text", meta: true, placeholder: "Atendimento, qualificação, agendamento..." },
  { name: "channel", label: "Canal", type: "text", meta: true, placeholder: "WhatsApp, site, e-mail..." },
  { name: "status", label: "Situação", type: "select", options: [{ value: "active", label: "Ativo" }, { value: "inactive", label: "Inativo" }] },
  { name: "responsible", label: "Responsável", type: "text" },
  { name: "customerId", label: "Cliente atendido", type: "customer" },
  { name: "tags", label: "Tags", type: "tags" },
  { name: "instructions", label: "Instruções / configuração", type: "textarea", meta: true },
  { name: "description", label: "Observações", type: "textarea" },
];

const NAV = [
  { id: "general", label: "Geral", icon: Settings2 },
  { id: "ai", label: "AI", icon: Sparkles },
  { id: "evolution", label: "Evolution API", icon: Cable },
  { id: "personality", label: "Personalidade e instruções", icon: MessageSquareText },
  { id: "capabilities", label: "Capacidades", icon: Gauge },
  { id: "memory", label: "Memória", icon: Brain },
  { id: "knowledge", label: "Conhecimento", icon: FileText },
  { id: "monitoring", label: "Monitoramento", icon: ActivityIcon },
  { id: "tests", label: "Testes", icon: WandSparkles },
];

const emptyConfig = (): AgentConfiguration => ({
  identity: "", role: "", personality: "", instructions: "", model: "gpt-4o-mini", temperature: 0.7, maxTokens: 1000,
  capabilities: { autoReply: false, transcribeAudio: false, replyWithAudio: false, analyzeImages: false, analyzeDocuments: false, reactToMessages: false, conversationMemory: true, humanHandoff: true, useKnowledgeBase: false, sendFiles: false },
  memoryRetentionDays: 30, instanceMode: "dedicated", evolutionBaseUrl: "", evolutionInstanceName: "", publicBaseUrl: "", inputCostPerMillion: 0, outputCostPerMillion: 0,
});
const money = (n?: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 }).format(n ?? 0);
const dateLabel = (s?: string) => s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" }) : "—";
const statusCaption = (status?: string) => status === "connected" ? "Conectado" : status === "disconnected" ? "Desconectado" : status === "error" ? "Com erro" : "Não configurado";
const capabilityLabels: Record<keyof AgentConfiguration["capabilities"], string> = {
  autoReply: "Responder automaticamente", transcribeAudio: "Transcrever áudio recebido", replyWithAudio: "Responder com áudio",
  analyzeImages: "Analisar imagens", analyzeDocuments: "Analisar documentos", reactToMessages: "Reagir a mensagens",
  conversationMemory: "Manter memória da conversa", humanHandoff: "Permitir transferência humana",
  useKnowledgeBase: "Consultar base de conhecimento", sendFiles: "Enviar arquivos",
};

export default function Agentes() {
  usePageMeta("Agentes Octo", "Configuração e operação dos assistentes conversacionais OCTO.");
  const qc = useQueryClient();
  const { toast } = useToast();
  const agents = useRecords("agents");
  const { save, remove } = useRecordActions("agents");
  const list = agents.data ?? [];
  const [selectedId, setSelectedId] = useState("");
  const selected = list.find((a) => a.id === selectedId) ?? list[0];
  const agentId = selected?.id ?? "";
  const [section, setSection] = useState("general");
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<ModuleRecord | null>(null);
  const [toDel, setToDel] = useState<ModuleRecord | null>(null);
  const [config, setConfig] = useState<AgentConfiguration>(emptyConfig);
  const [savedConfig, setSavedConfig] = useState(false);
  const [localError, setLocalError] = useState("");

  const configQuery = useGetAgentConfiguration(agentId, { query: { enabled: !!agentId, queryKey: getGetAgentConfigurationQueryKey(agentId) } });
  const metricsQuery = useGetAgentMetrics(agentId, { query: { enabled: !!agentId, queryKey: getGetAgentMetricsQueryKey(agentId) } });
  const conversationsQuery = useListAgentConversations(agentId, { query: { enabled: !!agentId, queryKey: getListAgentConversationsQueryKey(agentId) } });
  const knowledgeQuery = useListAgentKnowledge(agentId, { query: { enabled: !!agentId, queryKey: getListAgentKnowledgeQueryKey(agentId) } });
  const sharedQuery = useGetSharedEvolutionSettings({ query: { queryKey: getGetSharedEvolutionSettingsQueryKey() } });
  const [conversationId, setConversationId] = useState("");
  const conversation = (conversationsQuery.data ?? []).find((c) => c.id === conversationId);
  const messagesQuery = useListAgentMessages(agentId, conversationId, { query: { enabled: !!agentId && !!conversationId, queryKey: getListAgentMessagesQueryKey(agentId, conversationId) } });

  const updateConfig = useUpdateAgentConfiguration();
  const credentialsMutation = useUpdateAgentCredentials();
  const testOpenAi = useTestAgentOpenAiConnection();
  const testEvolution = useTestAgentEvolutionConnection();
  const updateShared = useUpdateSharedEvolutionSettings();
  const connectWhatsapp = useConnectAgentWhatsapp();
  const disconnectWhatsapp = useDisconnectAgentWhatsapp();
  const configureWebhook = useConfigureAgentWebhook();
  const updateConversation = useUpdateAgentConversation();
  const deleteConversation = useDeleteAgentConversation();
  const simulate = useSimulateAgentConversation();
  const createKnowledge = useCreateAgentKnowledge();
  const deleteKnowledge = useDeleteAgentKnowledge();
  const isMutating = updateConfig.isPending;
  const configResponse = configQuery.data;

  useEffect(() => {
    if (!agentId) return;
    setSection("general");
    setConversationId("");
    setLocalError("");
    setSavedConfig(false);
    setConfig(emptyConfig());
  }, [agentId]);
  useEffect(() => {
    if (configResponse && configResponse.agentId === agentId) setConfig(configResponse.config);
    // Only initialize when agent/response changes; controlled edits are never reset by unrelated renders.
  }, [configResponse?.agentId]);

  const patch = <K extends keyof AgentConfiguration>(key: K, value: AgentConfiguration[K]) => {
    setSavedConfig(false);
    setConfig((current) => ({ ...current, [key]: value }));
  };
  const invalidateAgent = () => {
    if (!agentId) return;
    void qc.invalidateQueries({ queryKey: getGetAgentConfigurationQueryKey(agentId) });
  };
  const saveConfig = () => {
    if (!agentId) return;
    setLocalError("");
    updateConfig.mutate({ agentId, data: { ...config, capabilities: { ...config.capabilities, sendFiles: false } } }, {
      onSuccess: (result) => {
        setConfig(result.config);
        setSavedConfig(true);
        void qc.invalidateQueries({ queryKey: getGetAgentConfigurationQueryKey(agentId) });
        toast({ title: "Configuração salva", description: "As alterações foram aplicadas ao agente." });
      },
      onError: (e) => setLocalError(errMsg(e)),
    });
  };
  const successful = (title: string) => toast({ title });
  const connectionLabel = (status?: string) => status === "connected" ? "Conectado" : status === "disconnected" ? "Desconectado" : status === "error" ? "Com erro" : "Não configurado";
  const metrics = metricsQuery.data;
  const [openAiResult, setOpenAiResult] = useState<{ connected: boolean; message: string; checkedAt: string } | undefined>();
  const [evolutionResult, setEvolutionResult] = useState<{ connected: boolean; message: string; checkedAt: string } | undefined>();
  const [whatsapp, setWhatsapp] = useState<{ status: string; message: string; qrCodeBase64: string | null } | undefined>();
  const [webhook, setWebhook] = useState<{ configured: boolean; webhookUrl: string; message: string } | undefined>();
  const [simulationResult, setSimulationResult] = useState<AgentSimulationResponse | undefined>();
  const saveShared = (data: SharedEvolutionInput, onSaved?: () => void) => {
    updateShared.mutate({ data }, {
      onSuccess: () => { successful("Conexão compartilhada salva"); onSaved?.(); void qc.invalidateQueries({ queryKey: getGetSharedEvolutionSettingsQueryKey() }); },
      onError: (e) => setLocalError(errMsg(e)),
    });
  };
  const saveConversation = (c: AgentConversation, status: string, summary: string, memoryText: string) => {
    try {
      const memory = JSON.parse(memoryText || "{}") as Record<string, unknown>;
      updateConversation.mutate({ agentId, conversationId: c.id, data: { status: status as AgentConversation["status"], summary, memory } }, {
        onSuccess: () => { void qc.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(agentId) }); successful("Conversa atualizada"); },
        onError: (e) => setLocalError(errMsg(e)),
      });
    } catch { setLocalError("Digite um objeto JSON válido para salvar a conversa."); }
  };
  const deleteOneConversation = (c: AgentConversation) => {
    deleteConversation.mutate({ agentId, conversationId: c.id }, {
      onSuccess: () => { setConversationId(""); void qc.invalidateQueries({ queryKey: getListAgentConversationsQueryKey(agentId) }); successful("Conversa removida"); },
      onError: (e) => setLocalError(errMsg(e)),
    });
  };

  return (
    <div className="space-y-6 pb-10">
      <OctoWelcomeIntro />
      <OctoLaunchCard />
      <ArenaLaunchCard />
      <PageHeader title="Agentes Octo" subtitle="Configure assistentes, acompanhe conversas e gerencie conexões em um só lugar." actions={
        <Button onClick={() => { setEdit(null); setOpen(true); }} data-testid="button-new-agent"><Plus className="mr-1.5 h-4 w-4" />Novo agente</Button>
      } />
      <Notice tone="amber" icon={ShieldCheck} title="Privacidade e processamento de conteúdo">
        Conteúdo elegível das conversas de WhatsApp pode ser encaminhado à OpenAI para o processamento configurado e as mensagens são roteadas pela Evolution API. Não use dados pessoais ou informações de saúde (PHI) sem a aprovação da sua organização.
      </Notice>

      {agents.isLoading ? <LoadingRows rows={3} /> : agents.isError ? <ErrorState error={agents.error} onRetry={() => agents.refetch()} /> : list.length === 0 ? (
        <EmptyState icon={OctopusIcon} title="Seu primeiro agente começa aqui" body="Crie um agente para configurar identidade, comportamento e canais de atendimento." action={<Button onClick={() => { setEdit(null); setOpen(true); }}>Criar agente</Button>} />
      ) : (
        <>
          <div className="rounded-2xl border border-[hsl(var(--border))] bg-[linear-gradient(112deg,hsl(var(--card)),hsl(var(--accent)/.55))] p-4 sm:p-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm"><OctopusIcon className="h-6 w-6" /></div>
                <div><div className="text-xs font-semibold uppercase tracking-[.14em] text-muted-foreground">Workspace · Assistentes</div><h2 className="mt-0.5 text-lg font-semibold">{selected?.title ?? "Selecione um agente"}</h2></div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <label className="sr-only" htmlFor="agent-select">Selecionar agente</label>
                <select id="agent-select" className="field min-w-56" value={agentId} onChange={(e) => setSelectedId(e.target.value)} data-testid="select-agent">
                  {list.map((agent) => <option key={agent.id} value={agent.id}>{agent.title}</option>)}
                </select>
                <Button variant="outline" onClick={() => { setEdit(selected ?? null); setOpen(true); }}><Settings2 className="mr-2 h-4 w-4" />Editar cadastro</Button>
                <div className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                  <span className={`h-2 w-2 rounded-full ${selected?.status === "active" ? "bg-emerald-500" : "bg-muted-foreground/50"}`} />
                  <span>{selected?.status === "active" ? "Ativo" : "Inativo"}</span>
                  <Switch aria-label="Ativar agente" checked={selected?.status === "active"} onCheckedChange={(v) => selected && save(toInput(selected, { status: v ? "active" : "inactive" }), selected.id, v ? "Agente ativado" : "Agente desativado")} data-testid={`switch-${selected?.id}`} />
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-border/70 pt-3">
              <Pill tone={selected?.status === "active" ? "green" : "neutral"}>{selected?.status === "active" ? "Operacional" : "Pausado"}</Pill>
              <Pill tone={configResponse?.credentials.openAiConfigured ? "green" : "amber"}>OpenAI {configResponse?.credentials.openAiConfigured ? "configurado" : "pendente"}</Pill>
              <Pill tone={configResponse?.evolutionStatus === "connected" ? "green" : "neutral"}>Evolution {connectionLabel(configResponse?.evolutionStatus)}</Pill>
              {selected?.metadata?.channel ? <Pill tone="blue">{String(selected.metadata.channel)}</Pill> : null}
              <span className="ml-auto text-xs text-muted-foreground">{selected?.responsible || "Sem responsável definido"}</span>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-[232px_minmax(0,1fr)]">
            <nav aria-label="Configurações do agente" className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1.5 lg:block lg:space-y-0.5 lg:overflow-visible lg:self-start">
              {NAV.map(({ id, label, icon: Icon }) => (
                <button key={id} onClick={() => setSection(id)} aria-current={section === id ? "page" : undefined}
                  className={`flex min-h-10 shrink-0 items-center gap-2.5 rounded-lg px-3 text-left text-sm transition-colors lg:w-full ${section === id ? "bg-accent font-semibold text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                  data-testid={`nav-${id}`}><Icon className="h-4 w-4 shrink-0" /><span>{label}</span>{section === id && <span className="ml-auto hidden h-1.5 w-1.5 rounded-full bg-primary lg:block" />}</button>
              ))}
            </nav>

            <main className="min-w-0 space-y-4">
              {configQuery.isLoading && <LoadingRows rows={4} />}
              {configQuery.isError && <ErrorState error={configQuery.error} onRetry={() => configQuery.refetch()} />}
              {configQuery.isSuccess && (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-primary">Configuração do agente</p><h1 className="mt-1 text-xl font-semibold">{NAV.find((item) => item.id === section)?.label}</h1></div>
                    <Button onClick={saveConfig} disabled={isMutating} data-testid="button-save-config">{isMutating ? "Salvando…" : savedConfig ? <><Check className="mr-2 h-4 w-4" />Salvo</> : "Salvar alterações"}</Button>
                  </div>
                  {localError && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{localError}</div>}
                  {renderSection()}
                </>
              )}
            </main>
          </div>
        </>
      )}
      <RecordDialog kind="agents" open={open} onOpenChange={setOpen} record={edit} fields={fields} defaults={{ status: "inactive" }} title={edit ? "Editar agente" : "Novo agente"} />
      <Confirm open={!!toDel} onOpenChange={(value) => !value && setToDel(null)} title="Excluir agente?" body="A configuração e os dados associados a este agente serão removidos." confirmLabel="Excluir agente" destructive onConfirm={() => toDel && remove(toDel.id, () => { setToDel(null); setSelectedId(""); })} />
    </div>
  );

  function renderSection() {
    if (section === "general") return <General config={config} patch={patch} selected={selected} response={configResponse} onDelete={() => setToDel(selected ?? null)} />;
    if (section === "ai") return <AISection config={config} patch={patch} response={configResponse} pending={credentialsMutation.isPending} onCredentials={(data: AgentCredentialsInput) => {
      credentialsMutation.mutate({ agentId, data }, { onSuccess: () => { successful("Credenciais atualizadas"); invalidateAgent(); }, onError: (e) => setLocalError(errMsg(e)) });
    }} onOpenAiTest={() => testOpenAi.mutate({ agentId }, { onSuccess: (r) => setOpenAiResult(r), onError: (e) => setOpenAiResult({ connected: false, message: errMsg(e), checkedAt: new Date().toISOString() }) })} openAiTest={testOpenAi.data} testingOpenAi={testOpenAi.isPending} />;
    if (section === "evolution") return <EvolutionSection config={config} patch={patch} response={configResponse} shared={sharedQuery.data} sharedLoading={sharedQuery.isLoading} sharedError={sharedQuery.isError} onRetryShared={() => sharedQuery.refetch()} onSaveShared={saveShared} savingShared={updateShared.isPending} onCredentials={(data: AgentCredentialsInput) => credentialsMutation.mutate({ agentId, data }, { onSuccess: () => { successful("Chave Evolution atualizada"); invalidateAgent(); }, onError: (e) => setLocalError(errMsg(e)) })} credentialsPending={credentialsMutation.isPending} onTest={() => testEvolution.mutate({ agentId }, { onSuccess: (result) => { setEvolutionResult(result); invalidateAgent(); }, onError: (e) => setEvolutionResult({ connected: false, message: errMsg(e), checkedAt: new Date().toISOString() }) })} testing={testEvolution.isPending} testResult={evolutionResult} onConnect={() => connectWhatsapp.mutate({ agentId }, { onSuccess: (r) => { setWhatsapp(r); successful(r.message); } })} onDisconnect={() => disconnectWhatsapp.mutate({ agentId }, { onSuccess: (r) => { setWhatsapp(r); successful(r.message); } })} onWebhook={() => configureWebhook.mutate({ agentId }, { onSuccess: (r) => { setWebhook(r); successful(r.message); invalidateAgent(); } })} whatsapp={whatsapp} webhook={webhook} pending={connectWhatsapp.isPending || disconnectWhatsapp.isPending || configureWebhook.isPending} />;
    if (section === "personality") return <Personality config={config} patch={patch} />;
    if (section === "capabilities") return <Capabilities config={config} patch={patch} />;
    if (section === "memory") return <Memory config={config} patch={patch} conversations={conversationsQuery.data ?? []} isLoading={conversationsQuery.isLoading} error={conversationsQuery.error} isError={conversationsQuery.isError} onRetry={() => conversationsQuery.refetch()} selectedConversation={conversation} onSelectConversation={setConversationId} onSaveConversation={saveConversation} onDeleteConversation={deleteOneConversation} pending={updateConversation.isPending || deleteConversation.isPending} messages={messagesQuery.data ?? []} messagesLoading={messagesQuery.isLoading} messagesError={messagesQuery.isError} onRetryMessages={() => messagesQuery.refetch()} />;
    if (section === "knowledge") return <Knowledge agentId={agentId} query={knowledgeQuery} create={createKnowledge} remove={deleteKnowledge} />;
    if (section === "monitoring") return <Monitoring query={metricsQuery} metrics={metrics} conversations={conversationsQuery.data ?? []} conversationsQuery={conversationsQuery} />;
    return <Tests agentId={agentId} simulate={simulate} onResult={setSimulationResult} result={simulationResult} />;
  }

}

function Card({ title, description, children, action }: { title: string; description?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <section className="card-surface overflow-hidden"><header className="flex flex-col gap-2 border-b px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between"><div><h2 className="text-sm font-semibold">{title}</h2>{description && <p className="mt-1 text-xs text-muted-foreground">{description}</p>}</div>{action}</header><div className="space-y-4 p-4">{children}</div></section>;
}
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/80">{label}</span>{children}{hint && <span className="mt-1 block text-[11px] text-muted-foreground">{hint}</span>}</label>;
}
function Input({ value, onChange, type = "text", placeholder, testId, ...props }: { value: string | number; onChange: (v: string) => void; type?: string; placeholder?: string; testId: string; min?: number; max?: number; step?: number }) {
  return <input className="field" value={value} onChange={(e) => onChange(e.target.value)} type={type} placeholder={placeholder} data-testid={testId} {...props} />;
}
function Area({ value, onChange, placeholder, rows = 5, testId }: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; testId: string }) {
  return <textarea rows={rows} className="field min-h-28 resize-y" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} data-testid={testId} />;
}
function General({ config, patch, selected, response, onDelete }: { config: AgentConfiguration; patch: <K extends keyof AgentConfiguration>(key: K, value: AgentConfiguration[K]) => void; selected?: ModuleRecord; response: any; onDelete: () => void }) {
  return <div className="space-y-4">
    <Card title="Identidade do assistente" description="Como este agente se apresenta às pessoas.">
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Nome público"><Input value={config.identity} onChange={(v) => patch("identity", v)} placeholder={selected?.title || "Ex.: Clara"} testId="input-identity" /></Field><Field label="Função"><Input value={config.role} onChange={(v) => patch("role", v)} placeholder="Ex.: recepção e agendamento" testId="input-role" /></Field><Field label="Modo da instância" hint={config.instanceMode === "shared" ? "Reutiliza URL e chave; configure um nome de instância exclusivo na seção Evolution API." : "URL, chave e nome de instância são dedicados a este agente."}><select className="field" value={config.instanceMode} onChange={(e) => patch("instanceMode", e.target.value as AgentConfiguration["instanceMode"])} data-testid="select-instance-mode"><option value="shared">Conexão compartilhada</option><option value="dedicated">Instância dedicada</option></select></Field><Field label="URL pública base" hint="Usada para gerar URLs de webhook e retorno."><Input value={config.publicBaseUrl} onChange={(v) => patch("publicBaseUrl", v)} placeholder="https://..." testId="input-public-base-url" /></Field></div>
    </Card>
    <Card title="Conexões e proteção" description="Segredos nunca são exibidos após o envio."><div className="grid gap-3 sm:grid-cols-3"><StatusLine label="OpenAI" active={response?.credentials.openAiConfigured} detail={response?.credentials.openAiConfigured ? "Credencial protegida" : "Credencial não configurada"} /><StatusLine label="Evolution API" active={response?.credentials.evolutionConfigured} detail={response?.credentials.evolutionConfigured ? "Credencial protegida" : "Use conexão compartilhada ou configure uma dedicada"} /><StatusLine label="Criptografia" active={response?.credentials.encryptionConfigured} detail={response?.credentials.encryptionConfigured ? "Armazenamento protegido disponível" : "Verifique a configuração no servidor"} /></div></Card>
    <Card title="Gestão do cadastro" description="Dados básicos, responsável e situação do agente." action={<Button variant="destructive" size="sm" onClick={onDelete} data-testid="button-delete-agent"><Trash2 className="mr-2 h-4 w-4" />Excluir agente</Button>}>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground"><span>Cadastro criado {selected?.createdAt ? relative(selected.createdAt) : "—"}</span><span>·</span><span>Webhook {response?.webhookUrl ? "disponível" : "ainda não configurado"}</span></div>
    </Card>
  </div>;
}
function StatusLine({ label, active, detail }: { label: string; active?: boolean; detail: string }) {
  return <div className="rounded-lg border bg-muted/30 p-3"><div className="flex items-center justify-between text-sm font-semibold"><span>{label}</span><span className={`h-2 w-2 rounded-full ${active ? "bg-emerald-500" : "bg-amber-500"}`} /></div><p className="mt-1 text-xs text-muted-foreground">{detail}</p></div>;
}
function AISection({ config, patch, response, onCredentials, pending, onOpenAiTest, openAiTest, testingOpenAi }: any) {
  const [openAiKey, setOpenAiKey] = useState("");
  return <div className="space-y-4">
    <Card title="Modelo e parâmetros" description="Ajuste os limites de geração e os valores usados na estimativa de custo.">
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Identificador do modelo" hint="Nome do modelo compatível com sua configuração de API."><Input value={config.model} onChange={(v) => patch("model", v)} placeholder="gpt-4o-mini" testId="input-model" /></Field><Field label="Temperatura" hint="0 = respostas mais previsíveis · 2 = mais variadas"><Input type="number" min={0} max={2} step={0.1} value={config.temperature} onChange={(v) => patch("temperature", Number(v))} testId="input-temperature" /></Field><Field label="Máximo de tokens por resposta"><Input type="number" min={1} max={32768} value={config.maxTokens} onChange={(v) => patch("maxTokens", Number(v))} testId="input-max-tokens" /></Field><div className="rounded-lg bg-accent/70 p-3 text-xs text-accent-foreground"><div className="font-semibold">Tarifas editáveis · BRL (R$) por 1 milhão de tokens</div><div className="mt-2 grid grid-cols-2 gap-2"><Field label="Entrada · R$ / 1M"><Input type="number" min={0} step={0.01} value={config.inputCostPerMillion} onChange={(v) => patch("inputCostPerMillion", Number(v))} testId="input-input-cost" /></Field><Field label="Saída · R$ / 1M"><Input type="number" min={0} step={0.01} value={config.outputCostPerMillion} onChange={(v) => patch("outputCostPerMillion", Number(v))} testId="input-output-cost" /></Field></div></div></div>
    </Card>
    <Card title="Credencial OpenAI" description={response?.credentials.openAiConfigured ? "Há uma credencial armazenada com segurança. Ela não pode ser consultada novamente." : "Insira uma chave uma única vez. O campo será limpo após salvar."}>
      <div className="flex flex-col gap-3 sm:flex-row"><Input value={openAiKey} onChange={setOpenAiKey} type="password" placeholder="Cole a chave da API" testId="input-openai-key" /><Button onClick={() => { if (!openAiKey.trim()) return; onCredentials({ openAiKey }); setOpenAiKey(""); }} disabled={pending || !openAiKey.trim()} data-testid="button-save-openai-key">{pending ? "Salvando…" : "Salvar chave"}</Button></div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3"><Button variant="outline" size="sm" onClick={onOpenAiTest} disabled={testingOpenAi} data-testid="button-test-openai">{testingOpenAi ? "Testando…" : "Testar conexão"}</Button>{openAiTest && <p role="status" className={`text-xs ${openAiTest.connected ? "text-emerald-700" : "text-destructive"}`}>{openAiTest.connected ? "Conexão confirmada" : "Falha no teste"} · {openAiTest.message} · {dateLabel(openAiTest.checkedAt)}</p>}</div>
    </Card>
  </div>;
}
function EvolutionSection({ config, patch, response, shared, sharedLoading, sharedError, onRetryShared, onSaveShared, savingShared, onCredentials, credentialsPending, onTest, testing, testResult, onConnect, onDisconnect, onWebhook, whatsapp, webhook, pending }: any) {
  const [sharedForm, setSharedForm] = useState<SharedEvolutionInput>({ baseUrl: "", instanceName: "", publicBaseUrl: "" });
  const [sharedKey, setSharedKey] = useState("");
  const [dedicatedKey, setDedicatedKey] = useState("");
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (shared && !initialized) {
      setSharedForm({ baseUrl: shared.baseUrl, instanceName: shared.instanceName, publicBaseUrl: shared.publicBaseUrl });
      setInitialized(true);
    }
  }, [shared, initialized]);
  return <div className="space-y-4">
    <Card title="Instância Evolution deste agente" description={config.instanceMode === "shared" ? "A URL e a chave serão reutilizadas da conexão compartilhada; este agente ainda precisa de um nome de instância exclusivo." : "Este agente usa conexão e instância dedicadas. O nome da instância precisa ser exclusivo."}>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Nome exclusivo da instância" hint="Obrigatório em qualquer modo. Use um nome diferente para cada agente conectado à Evolution API."><Input value={config.evolutionInstanceName} onChange={(v) => patch("evolutionInstanceName", v)} placeholder="Ex.: atendimento-clinica-centro" testId="input-evolution-instance" /></Field>{config.instanceMode === "dedicated" ? <Field label="URL base da Evolution"><Input value={config.evolutionBaseUrl} onChange={(v) => patch("evolutionBaseUrl", v)} placeholder="https://evolution.suaempresa.com" testId="input-evolution-url" /></Field> : <div className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground"><strong className="text-foreground">Conexão compartilhada</strong><p className="mt-1">Reutiliza a URL e a chave compartilhadas. Configure um nome de instância diferente para cada agente.</p></div>}{config.instanceMode === "dedicated" && <div className="sm:col-span-2"><Field label="Chave da API dedicada" hint={response?.credentials.evolutionConfigured ? "Chave armazenada; o valor não pode ser recuperado." : "Campo protegido; nunca será mostrado novamente após salvar."}><div className="flex gap-2"><Input value={dedicatedKey} onChange={setDedicatedKey} type="password" placeholder="Cole a chave para esta instância" testId="input-evolution-key" /><Button disabled={!dedicatedKey || credentialsPending} onClick={() => { onCredentials({ evolutionApiKey: dedicatedKey }); setDedicatedKey(""); }} data-testid="button-save-evolution-key">{credentialsPending ? "Salvando…" : "Salvar chave"}</Button></div></Field></div>}</div>
    </Card>
    <Card title="Conexão compartilhada" description="Compartilha URL e chave da Evolution API entre agentes. Cada agente conectado ainda exige um nome de instância exclusivo na configuração acima." action={shared && <Pill tone={shared.status === "connected" ? "green" : shared.status === "error" ? "red" : "neutral"}>{statusCaption(shared.status)}</Pill>}>
      {sharedLoading ? <LoadingRows rows={2} /> : sharedError ? <ErrorState error="Falha ao carregar conexão compartilhada" onRetry={onRetryShared} /> : <div className="grid gap-4 sm:grid-cols-2"><Field label="URL base"><Input value={sharedForm.baseUrl} onChange={(v) => setSharedForm({ ...sharedForm, baseUrl: v })} placeholder="https://..." testId="input-shared-base-url" /></Field><Field label="Instância de referência compartilhada" hint="Não substitui o nome de instância exclusivo definido na configuração de cada agente."><Input value={sharedForm.instanceName} onChange={(v) => setSharedForm({ ...sharedForm, instanceName: v })} testId="input-shared-instance" /></Field><Field label="URL pública base"><Input value={sharedForm.publicBaseUrl} onChange={(v) => setSharedForm({ ...sharedForm, publicBaseUrl: v })} placeholder="https://..." testId="input-shared-public-url" /></Field><Field label="Chave compartilhada" hint={shared?.apiKeyConfigured ? "Chave configurada. Deixe vazio para manter a atual." : "A chave será armazenada protegida."}><Input value={sharedKey} onChange={setSharedKey} type="password" placeholder="Nova chave da API" testId="input-shared-evolution-key" /></Field><div className="sm:col-span-2 flex justify-end"><Button onClick={() => onSaveShared({ ...sharedForm, ...(sharedKey ? { apiKey: sharedKey } : {}) }, () => setSharedKey(""))} disabled={savingShared}>{savingShared ? "Salvando…" : "Salvar conexão compartilhada"}</Button></div></div>}
    </Card>
    <Card title="WhatsApp e webhook" description="A conexão com o WhatsApp é gerenciada pela Evolution API. Nenhuma mensagem é enviada por esta tela.">
      {webhook && <Notice tone={webhook.configured ? "green" : "amber"} icon={Info} title={webhook.configured ? "Webhook configurado" : "Webhook não confirmado"}>{webhook.message}{webhook.webhookUrl ? ` · ${webhook.webhookUrl}` : ""}</Notice>}
      {whatsapp && <div className="rounded-lg border bg-muted/30 p-3 text-sm" role="status"><div className="font-semibold">WhatsApp: {whatsapp.status}</div><div className="mt-1 text-xs text-muted-foreground">{whatsapp.message}</div>{whatsapp.qrCodeBase64 && <img className="mt-3 h-48 w-48 rounded border bg-white p-2" src={`data:image/png;base64,${whatsapp.qrCodeBase64}`} alt="QR code de conexão do WhatsApp" />}</div>}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onTest} disabled={testing}>{testing ? "Verificando…" : "Testar conexão Evolution"}</Button><Button onClick={onConnect} disabled={pending}>Conectar WhatsApp</Button><Button variant="outline" onClick={onDisconnect} disabled={pending}>Desconectar</Button><Button variant="outline" onClick={onWebhook} disabled={pending}>Configurar webhook</Button></div>
      {testResult && <p role="status" className={`text-xs ${testResult.connected ? "text-emerald-700" : "text-destructive"}`}>{testResult.connected ? "Conexão confirmada" : "Falha no teste"} · {testResult.message} · {dateLabel(testResult.checkedAt)}</p>}
      {!webhook && response?.webhookUrl && <p className="break-all text-xs text-muted-foreground">URL informada: {response.webhookUrl}</p>}
    </Card>
  </div>;
}
function Personality({ config, patch }: any) {
  return <div className="space-y-4"><Card title="Voz e postura" description="Defina a forma de conversar com os clientes, sem confundir personalidade com regras operacionais."><Field label="Personalidade" hint="Ex.: acolhedora, objetiva e segura."><Area value={config.personality} onChange={(v) => patch("personality", v)} placeholder="Descreva o tom, a linguagem e a postura do agente." testId="input-personality" /></Field><Field label="Instruções do agente" hint="Contexto, políticas, limites e procedimentos que devem orientar as respostas."><Area rows={10} value={config.instructions} onChange={(v) => patch("instructions", v)} placeholder="Escreva instruções claras para o assistente..." testId="input-instructions" /></Field></Card><Notice tone="blue" icon={CircleHelp} title="Escreva instruções explícitas">Explique o que fazer quando faltar informação e quando encaminhar para uma pessoa.</Notice></div>;
}
function Capabilities({ config, patch }: any) {
  return <div className="space-y-4"><Card title="Capacidades do agente" description="Ative apenas recursos suportados para este assistente."><div className="divide-y">{(Object.keys(capabilityLabels).filter((key) => key !== "sendFiles") as (keyof AgentConfiguration["capabilities"])[]).map((key) => <label key={key} className="flex cursor-pointer items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"><span><span className="block text-sm font-medium">{capabilityLabels[key]}</span><span className="mt-0.5 block text-xs text-muted-foreground">Controla este comportamento para as conversas do agente.</span></span><Switch checked={config.capabilities[key]} onCheckedChange={(v) => patch("capabilities", { ...config.capabilities, [key]: v })} aria-label={capabilityLabels[key]} data-testid={`switch-capability-${key}`} /></label>)}</div><div className="flex items-start justify-between gap-4 border-t py-3"><span><span className="block text-sm font-medium">Enviar arquivos</span><span className="mt-0.5 block text-xs text-muted-foreground">Indisponível: o fluxo de envio e upload ainda não está implementado.</span></span><Switch checked={false} disabled aria-label="Enviar arquivos indisponível" data-testid="switch-capability-sendFiles" /></div></Card></div>;
}
function Memory({ config, patch, conversations, isLoading, error, isError, onRetry, selectedConversation, onSelectConversation, onSaveConversation, onDeleteConversation, pending, messages, messagesLoading, messagesError, onRetryMessages }: any) {
  const [summary, setSummary] = useState("");
  const [status, setStatus] = useState("active");
  const [memoryDraft, setMemoryDraft] = useState("{}");
  const [conversationToDelete, setConversationToDelete] = useState<AgentConversation | null>(null);
  useEffect(() => { if (selectedConversation) { setSummary(selectedConversation.summary ?? ""); setStatus(selectedConversation.status); setMemoryDraft(JSON.stringify(selectedConversation.memory ?? {}, null, 2)); } }, [selectedConversation?.id]);
  return <div className="space-y-4"><Card title="Retenção de conversas" description="Quando a lista de conversas é atualizada ou um novo webhook é processado, conversas antigas e o histórico de mensagens correspondente são excluídos conforme este prazo.">
    <div className="max-w-sm"><Field label="Retenção (dias)" hint={config.memoryRetentionDays === 0 ? "0 significa que conversas antigas e mensagens não expiram automaticamente." : "Após este prazo, conversas antigas e suas mensagens são removidas quando a lista é atualizada ou um novo webhook é processado."}><Input type="number" min={0} max={3650} value={config.memoryRetentionDays} onChange={(v) => patch("memoryRetentionDays", Number(v))} testId="input-memory-retention" /></Field></div><label className="flex items-center justify-between rounded-lg border p-3"><span><span className="block text-sm font-medium">Memória de conversa</span><span className="text-xs text-muted-foreground">Permitir que o agente use contexto anterior.</span></span><Switch checked={config.capabilities.conversationMemory} onCheckedChange={(v) => patch("capabilities", { ...config.capabilities, conversationMemory: v })} data-testid="switch-conversation-memory" /></label></Card>
    <Card title="Memória por contato" description="Revise resumo, memória e status de uma conversa.">
      {isLoading ? <LoadingRows rows={3} /> : isError ? <ErrorState error={error} onRetry={onRetry} /> : conversations.length === 0 ? <EmptyState icon={Users} title="Nenhuma conversa ainda" body="As conversas aparecerão aqui quando este agente começar a receber mensagens." /> : <div className="grid gap-4 xl:grid-cols-[minmax(220px,.8fr)_minmax(0,1.2fr)]"><div className="space-y-1">{conversations.map((c: AgentConversation) => <button key={c.id} onClick={() => onSelectConversation(c.id)} className={`w-full rounded-lg border p-3 text-left ${selectedConversation?.id === c.id ? "border-primary bg-accent/60" : "bg-card hover:bg-muted/60"}`} data-testid={`conversation-${c.id}`}><div className="flex justify-between gap-2"><span className="truncate text-sm font-semibold">{c.contactName || c.contactPhone || "Contato"}</span><Pill tone={c.status === "handoff" ? "amber" : c.status === "active" ? "green" : "neutral"}>{c.status === "handoff" ? "Handoff" : c.status === "active" ? "Ativa" : "Encerrada"}</Pill></div><p className="mt-1 truncate text-xs text-muted-foreground">{c.summary || c.contactPhone || "Sem resumo"}</p></button>)}</div>
      {selectedConversation ? <div className="space-y-3 rounded-lg border bg-muted/20 p-3"><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-semibold">{selectedConversation.contactName || selectedConversation.contactPhone}</h3><p className="text-xs text-muted-foreground">{selectedConversation.contactPhone} · última mensagem {dateLabel(selectedConversation.lastMessageAt)}</p></div><Button size="sm" variant="destructive" onClick={() => setConversationToDelete(selectedConversation)} disabled={pending} data-testid="button-delete-conversation"><Trash2 className="mr-1.5 h-3.5 w-3.5" />Excluir</Button></div><Field label="Status"><select className="field" value={status} onChange={(e) => setStatus(e.target.value)} data-testid="select-conversation-status"><option value="active">Ativa</option><option value="handoff" disabled={!config.capabilities.humanHandoff}>Handoff humano{!config.capabilities.humanHandoff ? " (indisponível)" : ""}</option><option value="closed">Encerrada</option></select></Field>{!config.capabilities.humanHandoff && <p className="text-xs text-muted-foreground">Handoff humano está desativado para este agente. Ative “Permitir transferência humana” em Capacidades para selecionar esse status.</p>}<Field label="Resumo"><Area value={summary} onChange={setSummary} rows={3} testId="input-conversation-summary" /></Field><Field label="Memória estruturada (JSON)"><Area value={memoryDraft} onChange={setMemoryDraft} rows={8} testId="input-conversation-memory" /></Field><div className="flex justify-end"><Button size="sm" onClick={() => onSaveConversation(selectedConversation, status, summary, memoryDraft)} disabled={pending}>Salvar conversa</Button></div><div className="border-t pt-3"><h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Histórico de mensagens</h4>{messagesLoading ? <LoadingRows rows={2} /> : messagesError ? <ErrorState error="Não foi possível carregar as mensagens." onRetry={onRetryMessages} /> : messages.length === 0 ? <p className="text-xs text-muted-foreground">Nenhuma mensagem registrada.</p> : <div className="max-h-72 space-y-2 overflow-y-auto">{messages.map((message: AgentMessage) => <div key={message.id} className={`rounded-lg p-2.5 text-xs ${message.direction === "outbound" ? "ml-5 bg-accent/70" : "mr-5 bg-card"}`} data-testid={`message-${message.id}`}><div className="mb-1 flex justify-between gap-2 font-semibold"><span>{message.direction === "outbound" ? "Agente" : "Contato"} · {message.messageType}</span><span className="font-normal text-muted-foreground">{dateLabel(message.createdAt)}</span></div><p className="whitespace-pre-wrap">{message.content || message.mediaName || "Conteúdo não disponível"}</p>{message.tokens > 0 && <p className="mt-1 text-[10px] text-muted-foreground">{message.tokens} tokens</p>}</div>)}</div>}</div></div> : <div className="flex min-h-52 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">Selecione uma conversa para revisar os dados.</div>}</div>}
    </Card>
    <Confirm open={!!conversationToDelete} onOpenChange={(open) => !open && setConversationToDelete(null)} title="Excluir conversa?" body={<>A conversa de <strong>{conversationToDelete?.contactName || conversationToDelete?.contactPhone || "este contato"}</strong> e todo o histórico de mensagens serão removidos permanentemente. Esta ação não pode ser desfeita.</>} confirmLabel="Excluir conversa" destructive onConfirm={() => { if (conversationToDelete) onDeleteConversation(conversationToDelete); setConversationToDelete(null); }} />
  </div>;
}
function Knowledge({ agentId, query, create, remove }: any) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [knowledgeToDelete, setKnowledgeToDelete] = useState<AgentKnowledge | null>(null);
  const qc = useQueryClient();
  const { toast } = useToast();
  const items: AgentKnowledge[] = query.data ?? [];
  const submit = () => {
    if (!title.trim() || !content.trim()) { setError("Preencha o título e o conteúdo."); return; }
    setError("");
    create.mutate({ agentId, data: { title: title.trim(), content: content.trim() } }, {
      onSuccess: () => { setTitle(""); setContent(""); toast({ title: "Conhecimento adicionado" }); void qc.invalidateQueries({ queryKey: getListAgentKnowledgeQueryKey(agentId) }); },
      onError: (e: unknown) => setError(errMsg(e)),
    });
  };
  const deleteItem = (item: AgentKnowledge) => remove.mutate({ agentId, knowledgeId: item.id }, { onSuccess: () => { toast({ title: "Item removido" }); void qc.invalidateQueries({ queryKey: getListAgentKnowledgeQueryKey(agentId) }); }, onError: (e: unknown) => setError(errMsg(e)) });
  return <div className="space-y-4"><Card title="Base de conhecimento" description="Adicione referências em texto para o agente consultar. Arquivos não podem ser enviados por esta interface."><Field label="Título"><Input value={title} onChange={setTitle} placeholder="Ex.: Política de agendamento" testId="input-knowledge-title" /></Field><Field label="Conteúdo"><Area value={content} onChange={setContent} rows={6} placeholder="Escreva informações úteis e atualizadas para o agente." testId="input-knowledge-content" /></Field>{error && <p role="alert" className="text-xs text-destructive">{error}</p>}<div className="flex justify-end"><Button onClick={submit} disabled={create.isPending} data-testid="button-add-knowledge"><Plus className="mr-2 h-4 w-4" />{create.isPending ? "Adicionando…" : "Adicionar texto"}</Button></div></Card>
    <Card title="Referências adicionadas" description={`${items.length} ${items.length === 1 ? "entrada" : "entradas"}`} >{query.isLoading ? <LoadingRows rows={3} /> : query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : items.length === 0 ? <EmptyState icon={FileText} title="Base ainda vazia" body="Inclua políticas, respostas frequentes ou informações de serviço como texto." /> : <div className="divide-y">{items.map((item) => <article key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0" data-testid={`knowledge-${item.id}`}><div className="min-w-0"><h3 className="text-sm font-semibold">{item.title}</h3><p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-muted-foreground">{item.content}</p><p className="mt-2 text-[11px] text-muted-foreground">Atualizado {relative(item.updatedAt)}</p></div><Button variant="ghost" size="icon" aria-label={`Excluir ${item.title}`} onClick={() => setKnowledgeToDelete(item)} disabled={remove.isPending}><Trash2 className="h-4 w-4 text-destructive" /></Button></article>)}</div>}</Card>
    <Confirm open={!!knowledgeToDelete} onOpenChange={(open) => !open && setKnowledgeToDelete(null)} title="Excluir item de conhecimento?" body={<>O item <strong>{knowledgeToDelete?.title}</strong> será removido permanentemente da base deste agente. Esta ação não pode ser desfeita.</>} confirmLabel="Excluir item" destructive onConfirm={() => { if (knowledgeToDelete) deleteItem(knowledgeToDelete); setKnowledgeToDelete(null); }} />
  </div>;
}
function Monitoring({ query, metrics, conversations, conversationsQuery }: any) {
  return <div className="space-y-4">{query.isLoading ? <LoadingRows rows={4} /> : query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : <>
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[
      ["Mensagens recebidas", metrics?.received ?? 0, MessageCircle], ["Respondidas", metrics?.responded ?? 0, Send], ["Conversas abertas", metrics?.conversationsOpen ?? 0, Users], ["Tokens utilizados", metrics?.tokensUsed ?? 0, Gauge],
    ].map(([label, value, Icon]: any) => <div key={label} className="card-surface p-4"><div className="flex items-center justify-between text-xs text-muted-foreground"><span>{label}</span><Icon className="h-4 w-4" /></div><div className="num mt-2 text-2xl font-semibold">{Number(value).toLocaleString("pt-BR")}</div></div>)}</div>
    <div className="grid gap-4 sm:grid-cols-2"><div className="card-surface p-4"><p className="text-xs text-muted-foreground">Custo estimado · BRL (R$)</p><p className="num mt-1 text-2xl font-semibold">{money(metrics?.estimatedCost)}</p></div><div className="card-surface p-4"><p className="text-xs text-muted-foreground">Erros registrados</p><p className="num mt-1 text-2xl font-semibold">{metrics?.errors ?? 0}</p></div></div>
    <Card title="Execuções recentes" description="Eventos retornados pelo monitoramento do agente.">{(metrics?.executions ?? []).length === 0 ? <EmptyState icon={ActivityIcon} title="Sem execuções registradas" body="As execuções serão listadas aqui quando houver atividade." /> : <div className="divide-y">{metrics.executions.map((e: any) => <div key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"><div><div className="flex items-center gap-2 text-sm font-medium"><Pill tone={e.status === "success" ? "green" : e.status === "error" ? "red" : "amber"}>{e.status}</Pill><span>{dateLabel(e.createdAt)}</span></div>{e.errorMessage && <p className="mt-1 text-xs text-destructive">{e.errorMessage}</p>}</div><div className="text-right text-xs text-muted-foreground">{e.tokensInput + e.tokensOutput} tokens · {money(e.estimatedCost)} · {e.durationMs} ms</div></div>)}</div>}</Card>
  </>}</div>;
}
function Tests({ agentId, simulate, onResult, result }: any) {
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<{ role: "user" | "assistant"; content: string }[]>([]);
  const [simulationError, setSimulationError] = useState("");
  const { toast } = useToast();
  const send = () => {
    if (!message.trim()) return;
    const input = message.trim();
    setSimulationError("");
    simulate.mutate({ agentId, data: { message: input, history } }, {
      onSuccess: (response: AgentSimulationResponse) => { onResult(response); setHistory((old) => [...old, { role: "user" as const, content: input }, { role: "assistant" as const, content: response.reply }].slice(-30)); setMessage(""); },
      onError: (e: unknown) => { const message = errMsg(e); setSimulationError(message); toast({ title: "Não foi possível simular", description: message, variant: "destructive" }); },
    });
  };
  return <div className="space-y-4"><Card title="Simulador de conversa" description="Teste a configuração do agente sem enviar mensagens ao WhatsApp."><Notice tone="blue" icon={ShieldCheck} title="Ambiente de teste separado">A simulação não envia mensagens nem altera conversas reais. O uso e o custo estimado retornados são exibidos abaixo.</Notice>
      {simulationError && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive" role="alert" data-testid="status-simulation-error"><strong>Falha na simulação.</strong> {simulationError}</div>}
      <div className="min-h-52 space-y-3 rounded-xl border bg-muted/30 p-3">{history.length === 0 ? <div className="flex h-44 flex-col items-center justify-center text-center"><WandSparkles className="mb-2 h-5 w-5 text-primary" /><p className="text-sm font-medium">Comece com uma mensagem de exemplo</p><p className="mt-1 text-xs text-muted-foreground">A resposta é gerada pelo endpoint de simulação do agente.</p></div> : history.map((turn, i) => <div key={`${i}-${turn.role}`} className={`max-w-[88%] rounded-xl px-3 py-2 text-sm ${turn.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "bg-card shadow-sm"}`}>{turn.content}</div>)}
        {result && <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs"><div className="font-semibold">Uso desta simulação</div><div className="mt-1 text-muted-foreground">{result.tokensInput} tokens de entrada · {result.tokensOutput} tokens de saída · custo estimado em BRL (R$): {money(result.estimatedCost)}</div></div>}</div>
      <div className="flex flex-col gap-2 sm:flex-row"><Input value={message} onChange={setMessage} placeholder="Digite uma mensagem para testar…" testId="input-simulation-message" /><Button onClick={send} disabled={simulate.isPending || !message.trim()} data-testid="button-run-simulation"><Send className="mr-2 h-4 w-4" />{simulate.isPending ? "Simulando…" : "Simular"}</Button></div>
    </Card></div>;
}
