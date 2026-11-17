import { useMemo, useState } from "react";
import {
  BadgeCheck,
  CalendarDays,
  ChevronRight,
  CircleAlert,
  Clock3,
  FileCheck2,
  FilePlus2,
  FileText,
  Pencil,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useListCustomers, type Customer, type ModuleRecord, type RecordInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Confirm, EmptyState, ErrorState, Field, LoadingRows, Notice, PageHeader, Panel, Pill } from "@/components/kit";
import { useRecordActions, useRecords } from "@/components/records";
import { brl, fmtDate, usePageMeta } from "@/lib/format";

type ContractForm = {
  title: string;
  customerId: string;
  customerName: string;
  cnpj: string;
  address: string;
  responsible: string;
  contractDate: string;
  hours: string;
  hourlyRate: string;
  installmentOne: string;
  installmentTwo: string;
  pixKey: string;
  clauses: string[];
};

const clauseTitles = [
  "Identificação das partes",
  "Objeto",
  "Escopo e consumo de horas",
  "Limite e alterações de escopo",
  "Trabalho e entregáveis",
  "Obrigações da prestadora",
  "Obrigações da contratante",
  "Cronograma e dependências",
  "Investimento e pagamento",
  "Propriedade, acessos e materiais",
  "Confidencialidade e proteção de dados",
  "Aceite e comunicações",
  "Rescisão e disposições gerais",
  "Foro",
  "Assinaturas",
];

const templateClauses = [
  "De um lado, Healthfy IA, inscrita no CNPJ 58.484.325/0001-77, com endereço na Rua da Mooca, 1350 — São Paulo/SP — CEP 3104010, doravante PRESTADORA; e, de outro, a pessoa jurídica identificada neste instrumento como CONTRATANTE, representada pela pessoa responsável indicada ao final. As partes celebram este contrato de prestação de serviços técnicos, conforme as condições abaixo.",
  "Este contrato tem por objeto a disponibilização de um banco de horas de análise e desenvolvimento de sistema personalizado, para atividades técnicas e estratégicas relacionadas às necessidades da CONTRATANTE.",
  "O banco contratado compreende 10 (dez) horas técnicas, ao valor unitário de R$ 200,00 (duzentos reais) por hora, totalizando R$ 2.000,00 (dois mil reais). As horas poderão ser usadas para levantamento e análise de necessidades, entendimento de processos e requisitos, planejamento de soluções, desenvolvimento, configuração ou adaptação de funcionalidades, automações, integrações, regras de negócio, correções, melhorias, testes, reuniões, orientações e documentação. Cada atividade será registrada pela PRESTADORA; o consumo ocorrerá somente em atividades relacionadas ao objeto e poderá ser acompanhado pela CONTRATANTE mediante solicitação ou atualização de status.",
  "O banco de horas está limitado a 10 (dez) horas. A PRESTADORA comunicará quando o saldo estiver próximo do término ou quando uma atividade puder consumir parcela relevante das horas disponíveis. Atividades acima do limite, novos módulos, integrações adicionais, alterações relevantes de escopo ou horas extras dependem de aprovação prévia da CONTRATANTE e poderão ser objeto de contratação complementar. A PRESTADORA não garante que cada pedido será concluído dentro das horas contratadas; as prioridades dependem da relevância, complexidade e disponibilidade de informações e acessos.",
  "O trabalho será conduzido de forma colaborativa, com alinhamento inicial, execução técnica, apresentação dos resultados e registro do consumo das horas. A ordem das atividades poderá ser ajustada de comum acordo, conforme as prioridades do negócio. As etapas possíveis incluem diagnóstico e priorização do escopo, análise e planejamento técnico, desenvolvimento/configuração/integração/automação e validação com testes, correções e refinamentos.",
  "São obrigações da PRESTADORA: executar as atividades com diligência técnica e dentro das horas contratadas; manter registro das horas e das principais atividades; comunicar riscos, impedimentos, dependências e decisões necessárias; utilizar informações e acessos da CONTRATANTE exclusivamente na execução; entregar resultados compatíveis com o escopo priorizado e as informações disponibilizadas; e informar previamente quando o banco de horas não for suficiente.",
  "São obrigações da CONTRATANTE: fornecer informações, acessos, materiais, credenciais e decisões necessários; indicar uma pessoa responsável pelo alinhamento e validação; responder às solicitações em prazo razoável; revisar e validar os resultados; não compartilhar credenciais ou acessos da PRESTADORA com terceiros não autorizados; e efetuar os pagamentos previstos neste contrato.",
  "O serviço será iniciado após a confirmação do pagamento da entrada e o recebimento das informações mínimas necessárias. O prazo depende da complexidade das demandas priorizadas, da disponibilidade de acessos e da velocidade de validação pela CONTRATANTE. O banco de horas não implica dedicação exclusiva, plantão ou disponibilidade integral; as atividades serão agendadas conforme a capacidade operacional e os alinhamentos entre as partes.",
  "O valor total é de R$ 2.000,00 (dois mil reais), correspondente a 10 (dez) horas técnicas ao valor de R$ 200,00 por hora. A entrada de R$ 1.000,00 será paga via PIX antes do início das atividades. A parcela final de R$ 1.000,00 será paga via PIX ao finalizar o serviço ou ao consumir todas as horas, conforme o que ocorrer primeiro. Chave PIX: 58.484.325/0001-77. A finalização será comunicada pela PRESTADORA e poderá ser acompanhada pelo registro das atividades e horas.",
  "Cada parte permanece responsável pelos materiais, marcas, dados, credenciais, informações e conteúdos que já possuía antes deste contrato. Os acessos fornecidos pela CONTRATANTE serão usados apenas nas atividades contratadas. A entrega de código, arquivos, configurações, documentação ou outros materiais depende do que tiver sido produzido dentro do banco de horas e das condições técnicas de cada ambiente. Ferramentas, serviços de terceiros, APIs, licenças, hospedagem, infraestrutura e assinaturas não estão incluídos, salvo acordo escrito.",
  "As partes tratarão como confidenciais as informações comerciais, técnicas, operacionais, financeiras, estratégicas, credenciais e dados acessados em razão deste contrato, usando-os exclusivamente na execução do objeto. A obrigação não se aplica a informações públicas, legitimamente conhecidas antes, obtidas regularmente de terceiros ou cuja divulgação seja exigida por lei ou autoridade competente.",
  "Comunicações sobre escopo, prioridades, validações e aprovações poderão ocorrer por e-mail, mensagens ou outro canal definido pelas partes. A aprovação de uma etapa, entrega ou prioridade poderá ser registrada por mensagem escrita. A assinatura física ou eletrônica deste instrumento representa concordância com o objeto, limite de horas, valor e condições descritas.",
  "O contrato poderá ser encerrado por qualquer parte mediante comunicação escrita. Se o encerramento ocorrer após o início das atividades, serão devidos os valores correspondentes às horas já utilizadas e às parcelas vencidas, considerando os pagamentos realizados e o saldo efetivamente executado. A tolerância quanto a descumprimento não implica renúncia, novação ou alteração contratual. Alterações relevantes serão formalizadas por escrito.",
  "Fica eleito o foro da comarca de São Paulo/SP para dirimir questões decorrentes deste contrato, salvo se as partes acordarem por escrito outro foro competente.",
  "E, por estarem de acordo, as partes assinam o presente instrumento física ou eletronicamente, após conferência dos dados e condições. Este documento é uma minuta sem assinatura.",
];

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const blankForm = (): ContractForm => ({
  title: contractTitle(SAMPLE.customerName),
  customerId: "",
  customerName: SAMPLE.customerName,
  cnpj: SAMPLE.cnpj,
  address: SAMPLE.address,
  responsible: "",
  contractDate: todayLocal(),
  hours: "10",
  hourlyRate: "200",
  installmentOne: "1000",
  installmentTwo: "1000",
  pixKey: "58.484.325/0001-77",
  clauses: [...templateClauses],
});

const SAMPLE = {
  customerName: "A LEAL DE ARAUJO EVENTOS LOCACOES",
  cnpj: "51.577.188/0001-76",
  address: "Avenida das Américas, 19221 — Casa 8 — Recreio dos Bandeirantes/RJ — CEP 22.790-703",
};
const contractTitle = (customerName: string) => `Contrato de prestação de serviços — ${customerName}`;

function formFromRecord(record: ModuleRecord): ContractForm {
  const meta = record.metadata ?? {};
  const savedClauses = Array.isArray(meta.clauses) ? meta.clauses.map(String) : templateClauses;
  return {
    title: record.title || "Contrato de prestação de serviços técnicos",
    customerId: record.customerId || "",
    customerName: String(meta.customerLegalName ?? ""),
    cnpj: String(meta.customerCnpj ?? ""),
    address: String(meta.customerAddress ?? ""),
    responsible: record.responsible || String(meta.customerResponsible ?? ""),
    contractDate: String(meta.contractDate ?? record.date ?? todayLocal()).slice(0, 10),
    hours: String(meta.includedHours ?? "10"),
    hourlyRate: String(meta.hourlyRate ?? "200"),
    installmentOne: String(meta.installmentOne ?? "1000"),
    installmentTwo: String(meta.installmentTwo ?? "1000"),
    pixKey: String(meta.pixKey ?? "58.484.325/0001-77"),
    clauses: savedClauses.length === clauseTitles.length ? savedClauses : [...templateClauses],
  };
}

function dateLong(value: string) {
  if (!value) return "________________";
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
}

export default function Contratos() {
  usePageMeta("Contratos", "Minutas de prestação de serviços técnicos e histórico de contratos.");
  const records = useRecords("contracts");
  const customers = useListCustomers();
  const actions = useRecordActions("contracts");
  const [form, setForm] = useState<ContractForm>(blankForm);
  const [activeId, setActiveId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "draft">("all");
  const [deleteTarget, setDeleteTarget] = useState<ModuleRecord | null>(null);
  const [formError, setFormError] = useState("");
  const [savedAt, setSavedAt] = useState("");
  const total = Math.max(0, Number(form.hours) || 0) * Math.max(0, Number(form.hourlyRate) || 0);
  const installmentTotal = (Math.max(0, Number(form.installmentOne) || 0) + Math.max(0, Number(form.installmentTwo) || 0)).toFixed(2);
  const contractAmount = total.toFixed(2);

  const rows = useMemo(() => (records.data ?? [])
    .filter((r) => filter === "all" || r.status === "draft")
    .filter((r) => !query || `${r.title} ${r.metadata?.customerLegalName ?? ""} ${r.responsible}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [records.data, filter, query]);
  const set = (key: keyof ContractForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError("");
  };

  function startNew() {
    setActiveId("");
    setForm(blankForm());
    setFormError("");
    setSavedAt("");
  }

  function selectRecord(record: ModuleRecord) {
    setActiveId(record.id);
    setForm(formFromRecord(record));
    setFormError("");
    setSavedAt("");
  }

  function fillFromCustomer(customerId: string) {
    const customer = (customers.data ?? []).find((c) => c.id === customerId);
    setForm((current) => ({
      ...current,
      customerId,
      title: customer && current.title.startsWith("Contrato de prestação de serviços")
        ? contractTitle(customer.name)
        : current.title,
      ...(customer ? {
        customerName: customer.name,
        cnpj: customer.document ?? "",
        address: customer.address ?? "",
        responsible: customer.responsible ?? "",
      } : { customerName: "", cnpj: "", address: "", responsible: "" }),
    }));
    setFormError("");
  }

  function fillExample() {
    setForm((current) => ({ ...current, customerId: "", title: contractTitle(SAMPLE.customerName), ...SAMPLE, responsible: "" }));
    setFormError("");
  }

  function clauseText(index: number) {
    const hours = Number(form.hours) || 0;
    const hourPhrase = hours === 10 ? "10 (dez)" : String(hours);
    const rate = brl(Number(form.hourlyRate) || 0);
    if (index === 2 && form.clauses[index] === templateClauses[index]) {
      return `O banco contratado compreende ${hourPhrase} horas técnicas, ao valor unitário de ${rate} por hora, totalizando ${brl(total)}. As horas poderão ser usadas para levantamento e análise de necessidades, entendimento de processos e requisitos, planejamento de soluções, desenvolvimento, configuração ou adaptação de funcionalidades, automações, integrações, regras de negócio, correções, melhorias, testes, reuniões, orientações e documentação. Cada atividade será registrada pela PRESTADORA; o consumo ocorrerá somente em atividades relacionadas ao objeto e poderá ser acompanhado pela CONTRATANTE mediante solicitação ou atualização de status.`;
    }
    if (index === 3 && form.clauses[index] === templateClauses[index]) {
      return `O banco de horas está limitado a ${hourPhrase} horas. A PRESTADORA comunicará quando o saldo estiver próximo do término ou quando uma atividade puder consumir parcela relevante das horas disponíveis. Atividades acima do limite, novos módulos, integrações adicionais, alterações relevantes de escopo ou horas extras dependem de aprovação prévia da CONTRATANTE e poderão ser objeto de contratação complementar. A PRESTADORA não garante que cada pedido será concluído dentro das horas contratadas; as prioridades dependem da relevância, complexidade e disponibilidade de informações e acessos.`;
    }
    if (index === 8 && form.clauses[index] === templateClauses[index]) {
      return `O valor total é de ${brl(total)}, correspondente a ${hourPhrase} horas técnicas ao valor de ${rate} por hora. A entrada de ${brl(Number(form.installmentOne) || 0)} será paga via PIX antes do início das atividades. A parcela final de ${brl(Number(form.installmentTwo) || 0)} será paga via PIX ao finalizar o serviço ou ao consumir todas as horas, conforme o que ocorrer primeiro. Chave PIX: ${form.pixKey || "________________"}. A finalização será comunicada pela PRESTADORA e poderá ser acompanhada pelo registro das atividades e horas.`;
    }
    return form.clauses[index] ?? "";
  }

  function buildInput(): RecordInput {
    const description = `Minuta de prestação de serviços técnicos para ${form.customerName || "cliente a definir"} · ${form.hours || "0"} horas`;
    return {
      title: form.title.trim() || "Contrato de prestação de serviços técnicos",
      status: "draft",
      description,
      responsible: form.responsible.trim(),
      customerId: form.customerId,
      value: total,
      date: form.contractDate,
      endDate: "",
      priority: "medium",
      tags: ["contrato", "minuta"],
      metadata: {
        customerLegalName: form.customerName,
        customerCnpj: form.cnpj,
        customerAddress: form.address,
        customerResponsible: form.responsible,
        contractDate: form.contractDate,
        includedHours: Number(form.hours) || 0,
        hourlyRate: Number(form.hourlyRate) || 0,
        total,
        installmentOne: Number(form.installmentOne) || 0,
        installmentTwo: Number(form.installmentTwo) || 0,
        pixKey: form.pixKey,
        providerLegalName: "Healthfy IA",
        providerCnpj: "58.484.325/0001-77",
        providerAddress: "Rua da Mooca, 1350 — São Paulo/SP — CEP 3104010",
        forum: "São Paulo/SP",
        clauses: form.clauses,
        documentType: "unsigned-service-agreement-draft",
      },
    };
  }

  async function saveDraft() {
    if (!form.title.trim()) {
      setFormError("Informe um título para identificar esta minuta.");
      return null;
    }
    const result = await actions.save(buildInput(), activeId || undefined, activeId ? "Alterações salvas" : "Minuta salva no histórico");
    if (result) {
      setActiveId(result.id);
      setSavedAt(new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }));
    }
    return result;
  }

  async function printContract() {
    const missing = [
      !form.customerName.trim() && "razão social",
      !form.cnpj.trim() && "CNPJ",
      !form.address.trim() && "endereço completo",
      !form.responsible.trim() && "nome da pessoa responsável",
    ].filter(Boolean);
    if (missing.length) {
      setFormError(`Para gerar a minuta, preencha: ${missing.join(", ")}.`);
      return;
    }
    if (!Number.isFinite(Date.parse(`${form.contractDate}T12:00:00`))) {
      setFormError("Informe uma data válida para o contrato.");
      return;
    }
    if (!(Number(form.hours) > 0) || !(Number(form.hourlyRate) >= 0) || Number(form.installmentOne) < 0 || Number(form.installmentTwo) < 0) {
      setFormError("Confira as horas, o valor por hora e as parcelas.");
      return;
    }
    if (installmentTotal !== contractAmount) {
      setFormError(`As parcelas precisam somar o total do contrato (${brl(total)}).`);
      return;
    }
    const saved = await saveDraft();
    if (saved) {
      const oldTitle = document.title;
      document.title = form.title.trim().replace(/[\\/:*?"<>|]+/g, "-") || "Contrato Healthfy";
      window.setTimeout(() => {
        window.print();
        window.setTimeout(() => { document.title = oldTitle; }, 1000);
      }, 120);
    }
  }

  const customerMatch = (customers.data ?? []).find((c: Customer) => c.id === form.customerId);

  return (
    <div className="min-h-[100dvh]" data-testid="page-contracts">
      <div className="no-print">
        <PageHeader
          title="Contratos"
          actions={
            <>
              <Button variant="outline" onClick={startNew} data-testid="button-new-contract"><FilePlus2 className="mr-1.5 h-4 w-4" />Nova minuta</Button>
              <Button onClick={printContract} disabled={actions.pending} data-testid="button-print-contract" title="Abre a impressão do navegador. Escolha “Salvar como PDF”.">
                <Printer className="mr-1.5 h-4 w-4" />Salvar como PDF
              </Button>
            </>
          }
        />
        <p className="-mt-4 mb-5 text-sm text-muted-foreground">Relacionamento · Documentos — Prepare, revise e mantenha o histórico das minutas de serviços técnicos.</p>
        <div className="mb-5 grid gap-3 sm:grid-cols-3">
          <div className="card-surface flex items-center gap-3 border-l-4 border-l-[hsl(var(--chart-1))] px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-accent-foreground"><FileText className="h-4 w-4" /></span>
            <div><div className="num text-xl font-semibold" data-testid="text-contract-count">{records.data?.length ?? 0}</div><div className="text-xs text-muted-foreground">Minutas no histórico</div></div>
          </div>
          <div className="card-surface flex items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[hsl(42_90%_93%)] text-[hsl(30_70%_30%)]"><Clock3 className="h-4 w-4" /></span>
            <div><div className="text-sm font-semibold">Documento sem assinatura</div><div className="text-xs text-muted-foreground">Revise antes de compartilhar</div></div>
          </div>
          <div className="card-surface flex items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground/70"><ShieldCheck className="h-4 w-4" /></span>
            <div><div className="text-sm font-semibold">Dados em snapshot</div><div className="text-xs text-muted-foreground">Cada minuta preserva seus termos</div></div>
          </div>
        </div>
      </div>

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <main className="min-w-0 space-y-4">
          <section className="no-print card-surface overflow-hidden" data-testid="contract-editor">
            <div className="flex flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><FileCheck2 className="h-5 w-5" /></span>
                <div><div className="text-sm font-semibold">{activeId ? "Editar minuta" : "Nova minuta"}</div><div className="text-xs text-muted-foreground">Rascunho revisável · sem assinatura</div></div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={saveDraft} disabled={actions.pending} data-testid="button-save-contract">{actions.pending ? "Salvando…" : "Salvar rascunho"}</Button>
                <Button size="sm" onClick={printContract} disabled={actions.pending} data-testid="button-generate-contract"><Printer className="mr-1.5 h-3.5 w-3.5" />Gerar documento</Button>
              </div>
            </div>
            <div className="grid gap-5 p-4 sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nome interno da minuta">
                  <input className="field" value={form.title} onChange={(e) => set("title", e.target.value)} data-testid="input-contract-title" />
                </Field>
                <Field label="Data do contrato" hint="Data local de hoje por padrão; pode ser alterada.">
                  <input className="field" type="date" value={form.contractDate} onChange={(e) => set("contractDate", e.target.value)} data-testid="input-contract-date" />
                </Field>
              </div>

              <div className="rounded-xl border bg-muted/25 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div><div className="text-sm font-semibold">Contratante</div><div className="text-xs text-muted-foreground">Os dados são copiados para esta minuta e podem ser ajustados.</div></div>
                  <Button variant="outline" size="sm" onClick={fillExample} data-testid="button-fill-example">Usar dados do contrato de referência</Button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Cliente salvo">
                    <select className="field" value={form.customerId} onChange={(e) => fillFromCustomer(e.target.value)} data-testid="select-contract-customer">
                      <option value="">Sem vínculo com cliente salvo</option>
                      {(customers.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Razão social *">
                    <input className="field" value={form.customerName} onChange={(e) => set("customerName", e.target.value)} data-testid="input-customer-legal-name" />
                  </Field>
                  <Field label="CNPJ *">
                    <input className="field" value={form.cnpj} onChange={(e) => set("cnpj", e.target.value)} data-testid="input-contract-cnpj" />
                  </Field>
                  <Field label="Pessoa responsável *" hint="Obrigatório para gerar o documento. O nome não consta no contrato de referência.">
                    <input className="field" value={form.responsible} onChange={(e) => set("responsible", e.target.value)} data-testid="input-contract-responsible" />
                  </Field>
                  <Field label="Endereço completo *" className="sm:col-span-2">
                    <textarea className="field min-h-[4.5rem]" value={form.address} onChange={(e) => set("address", e.target.value)} data-testid="input-contract-address" />
                  </Field>
                </div>
                {customerMatch && <div className="mt-2 text-[11px] text-muted-foreground" data-testid="text-linked-customer">Snapshot de {customerMatch.name}; alterações nesta minuta não modificam o cadastro do cliente.</div>}
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between gap-2"><div><div className="text-sm font-semibold">Escopo e investimento</div><div className="text-xs text-muted-foreground">Os valores são calculados e registrados com a minuta.</div></div><Pill tone="blue">{form.hours || 0} horas</Pill></div>
                <div className="grid gap-3 sm:grid-cols-4">
                  <Field label="Horas incluídas"><input className="field" type="number" min="0" step="0.5" value={form.hours} onChange={(e) => set("hours", e.target.value)} data-testid="input-contract-hours" /></Field>
                  <Field label="Valor por hora (R$)"><input className="field" type="number" min="0" step="0.01" value={form.hourlyRate} onChange={(e) => set("hourlyRate", e.target.value)} data-testid="input-contract-hourly-rate" /></Field>
                  <Field label="Entrada PIX (R$)"><input className="field" type="number" min="0" step="0.01" value={form.installmentOne} onChange={(e) => set("installmentOne", e.target.value)} data-testid="input-contract-installment-one" /></Field>
                  <Field label="Saldo PIX (R$)"><input className="field" type="number" min="0" step="0.01" value={form.installmentTwo} onChange={(e) => set("installmentTwo", e.target.value)} data-testid="input-contract-installment-two" /></Field>
                  <Field label="Chave PIX" className="sm:col-span-2"><input className="field" value={form.pixKey} onChange={(e) => set("pixKey", e.target.value)} data-testid="input-contract-pix" /></Field>
                  <div className="flex items-end sm:col-span-2">
                    <div className="flex min-h-9 w-full items-center justify-between rounded-lg bg-accent/70 px-3 text-sm">
                      <span className="text-muted-foreground">Total do contrato</span><strong className="num" data-testid="text-contract-total">{brl(total)}</strong>
                    </div>
                  </div>
                </div>
              </div>

              <details className="rounded-xl border" data-testid="contract-clauses-editor">
                <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold">
                  <span className="inline-flex items-center gap-2"><ChevronRight className="h-4 w-4 transition-transform" />Revisar as 15 cláusulas do modelo</span>
                  <span className="ml-2 text-xs font-normal text-muted-foreground">Editáveis e preservadas no registro</span>
                </summary>
                <div className="space-y-3 border-t p-4">
                  {clauseTitles.map((title, index) => (
                    <Field key={title} label={`${String(index + 1).padStart(2, "0")} · ${title}`}>
                      <textarea className="field min-h-[6rem] text-xs leading-relaxed" value={clauseText(index)} onChange={(e) => setForm((current) => ({ ...current, clauses: current.clauses.map((clause, i) => i === index ? e.target.value : clause) }))} data-testid={`input-clause-${index + 1}`} />
                    </Field>
                  ))}
                </div>
              </details>

              {formError && <div role="alert" className="flex gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="text-contract-error"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />{formError}</div>}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                <div className="text-xs text-muted-foreground" data-testid="text-save-status">{savedAt ? `Salvo às ${savedAt}` : activeId ? "Alterações ainda não salvas" : "Ainda não salvo no histórico"}</div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={saveDraft} disabled={actions.pending} data-testid="button-save-contract-bottom">Salvar no histórico</Button>
                  <Button onClick={printContract} disabled={actions.pending} data-testid="button-print-bottom"><Printer className="mr-1.5 h-4 w-4" />Imprimir / PDF</Button>
                </div>
              </div>
            </div>
          </section>

          <Panel title={<span className="flex items-center gap-2"><FileText className="h-4 w-4" />Saída em PDF</span>} actions={<span className="text-[11px] text-muted-foreground">Somente o contrato será impresso</span>} className="no-print">
            <div className="rounded-lg border border-dashed bg-muted/20 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <div className="mb-1 flex items-center gap-1.5 font-semibold text-foreground"><BadgeCheck className="h-3.5 w-3.5" />Minuta para revisão</div>
              Complete os dados obrigatórios, revise as condições e use “Salvar como PDF”. Na janela de impressão do navegador, escolha a opção <strong>Salvar como PDF</strong>.
            </div>
          </Panel>
        </main>

        <aside className="no-print min-w-0">
          <section className="card-surface sticky top-4 overflow-hidden" data-testid="contracts-history">
            <div className="border-b p-4">
              <div className="flex items-center justify-between gap-2">
                <div><h2 className="text-sm font-semibold">Histórico</h2><p className="mt-0.5 text-xs text-muted-foreground">Minutas salvas para consulta e edição</p></div>
                <Pill>{records.data?.length ?? 0}</Pill>
              </div>
              <label className="relative mt-3 block">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <input className="field has-leading-icon" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por título ou cliente" data-testid="input-contract-search" />
              </label>
              <div className="mt-2 inline-flex rounded-lg border bg-muted/50 p-0.5" role="group" aria-label="Filtrar contratos">
                <button type="button" onClick={() => setFilter("all")} className={`rounded-md px-3 py-1 text-xs ${filter === "all" ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`} data-testid="filter-contract-all">Todas</button>
                <button type="button" onClick={() => setFilter("draft")} className={`rounded-md px-3 py-1 text-xs ${filter === "draft" ? "bg-card font-semibold shadow-sm" : "text-muted-foreground"}`} data-testid="filter-contract-draft">Rascunhos</button>
              </div>
            </div>
            <div className="max-h-[calc(100dvh-260px)] overflow-y-auto p-2">
              {records.isLoading ? <LoadingRows rows={4} /> : records.isError ? <ErrorState error={records.error} onRetry={() => records.refetch()} /> : rows.length ? (
                <div className="space-y-1" data-testid="list-contracts">
                  {rows.map((record) => {
                    const selected = activeId === record.id;
                    const customer = String(record.metadata?.customerLegalName ?? "Cliente não informado");
                    return (
                      <div key={record.id} className={`group rounded-lg border p-3 transition-colors ${selected ? "border-primary/30 bg-accent/60" : "border-transparent hover:border-border hover:bg-muted/35"}`} data-testid={`row-contract-${record.id}`}>
                        <button type="button" className="block w-full min-w-0 text-left" onClick={() => selectRecord(record)} data-testid={`button-open-contract-${record.id}`}>
                          <div className="flex items-start justify-between gap-2">
                            <span className="truncate text-sm font-semibold">{record.title}</span><Pill tone="amber">Rascunho</Pill>
                          </div>
                          <div className="mt-1 truncate text-xs text-muted-foreground">{customer}</div>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{fmtDate(record.date)}</span>
                            <span className="num font-medium text-foreground">{brl(record.value)}</span>
                          </div>
                        </button>
                        <div className="mt-2 flex justify-end gap-1 border-t pt-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => selectRecord(record)} data-testid={`button-edit-contract-${record.id}`}><Pencil className="mr-1 h-3 w-3" />Editar</Button>
                          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-destructive hover:text-destructive" onClick={() => setDeleteTarget(record)} data-testid={`button-delete-contract-${record.id}`}><Trash2 className="mr-1 h-3 w-3" />Excluir</Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState icon={FileText} title={records.data?.length ? "Nenhum resultado" : "Histórico vazio"} body={records.data?.length ? "Tente outra busca ou filtro." : "Salve uma minuta para manter um registro consultável."} action={!records.data?.length ? <Button size="sm" variant="outline" onClick={startNew}>Criar minuta</Button> : undefined} />
              )}
            </div>
          </section>
        </aside>
      </div>

      <Confirm
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Excluir esta minuta?"
        body={<span>A minuta “{deleteTarget?.title}” será removida do histórico. Esta ação não pode ser desfeita.</span>}
        confirmLabel="Excluir minuta"
        destructive
        onConfirm={() => {
          if (!deleteTarget) return;
          const deletingActive = deleteTarget.id === activeId;
          actions.remove(deleteTarget.id, () => {
            setDeleteTarget(null);
            if (deletingActive) startNew();
          });
        }}
      />

      <article className="print-area contract-paper mx-auto hidden max-w-[820px] bg-white px-12 py-10 text-slate-900 print:block" data-testid="contract-document">
        <div className="mb-8 flex items-start justify-between border-b border-slate-300 pb-5">
          <div>
            <div className="text-xl font-bold tracking-tight">Healthfy IA</div>
            <div className="mt-1 text-xs text-slate-600">Prestação de serviços técnicos</div>
          </div>
          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Minuta de contrato</div>
            <div className="mt-1 text-sm font-semibold">{dateLong(form.contractDate)}</div>
          </div>
        </div>
        <h1 className="mb-6 text-center text-xl font-bold uppercase tracking-wide">{form.title}</h1>
        <p className="mb-5 text-justify text-[11px] leading-[1.75]">
          Pelo presente instrumento, de um lado <strong>Healthfy IA</strong>, CNPJ 58.484.325/0001-77, com sede na Rua da Mooca, 1350 — São Paulo/SP — CEP 3104010, doravante denominada <strong>PRESTADORA</strong>; e, de outro, <strong>{form.customerName || "________________________________"}</strong>, CNPJ <strong>{form.cnpj || "________________________"}</strong>, com endereço em <strong>{form.address || "________________________________"}</strong>, neste ato representada por <strong>{form.responsible || "________________________________"}</strong>, doravante denominada <strong>CONTRATANTE</strong>, resolvem celebrar o presente contrato de prestação de serviços técnicos, regido pelas cláusulas seguintes.
        </p>
        <div className="mb-6 grid grid-cols-3 gap-2 border-y border-slate-300 py-3 text-[10px]">
          <div><div className="uppercase tracking-wider text-slate-500">Horas técnicas</div><strong>{form.hours || 0} horas</strong></div>
          <div><div className="uppercase tracking-wider text-slate-500">Valor por hora</div><strong>{brl(Number(form.hourlyRate) || 0)}</strong></div>
          <div><div className="uppercase tracking-wider text-slate-500">Investimento total</div><strong>{brl(total)}</strong></div>
        </div>
        <div className="space-y-4">
              {clauseTitles.map((title, index) => (
            <section key={title} className="break-inside-avoid">
              <h2 className="mb-1 text-[11px] font-bold uppercase tracking-wide">{index + 1}. {title}</h2>
                  <p className="whitespace-pre-line text-justify text-[10px] leading-[1.7]">{clauseText(index)}</p>
            </section>
          ))}
        </div>
        <p className="mt-7 text-right text-[10px]">São Paulo/SP, {dateLong(form.contractDate)}.</p>
        <div className="mt-14 grid grid-cols-2 gap-12 text-center text-[10px]">
          <div className="pt-2"><div className="border-t border-slate-500 pt-2 font-semibold">Healthfy IA</div><div>PRESTADORA · CNPJ 58.484.325/0001-77</div><div className="mt-1 text-slate-500">Assinatura</div></div>
          <div className="pt-2"><div className="border-t border-slate-500 pt-2 font-semibold">{form.responsible || "Responsável pela contratante"}</div><div>{form.customerName || "CONTRATANTE"} · CNPJ {form.cnpj || "________________"}</div><div className="mt-1 text-slate-500">Assinatura da pessoa responsável</div></div>
        </div>
        <footer className="mt-10 border-t border-slate-200 pt-3 text-center text-[8px] leading-relaxed text-slate-500">
          Minuta sem assinatura, preparada para revisão das partes. Modelo administrativo; não constitui aconselhamento jurídico.
        </footer>
      </article>
      <div className="no-print mt-4">
        <Notice tone="amber" icon={CircleAlert} title="Minuta para revisão, não aconselhamento jurídico">
          Confirme os dados, condições e cláusulas com as partes antes de formalizar. A pessoa responsável pelo cliente não foi preenchida automaticamente quando ausente do cadastro.
        </Notice>
      </div>
    </div>
  );
}
