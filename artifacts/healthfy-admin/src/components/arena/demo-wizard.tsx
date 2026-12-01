import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Loader2, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  getGetArenaDemoQueryKey, getListArenaDemosQueryKey, useCreateArenaDemo, useGenerateArenaDemo, useGetArenaDemo,
  useSetArenaDemoStatus, useUpdateArenaDemo, type ArenaDemo, type ArenaDemoInput,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState, Field, LoadingRows, Notice, Pill } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { Simulator, WhatsappPanel } from "./demo-detail";
import { DEMO_STATUS } from "./demo-status";

const STEPS = ["Empresa", "Oferta", "FAQ e site", "Gerar e revisar", "Salvar", "Testar", "Ativar e QR"] as const;

const empty: ArenaDemoInput = {
  companyName: "", segment: "", offering: "", audience: "", location: "", tone: "", faqs: [], website: "",
  persona: "", instructions: "", greeting: "", validityDays: 7,
};

/** Guided creation: data → Nico draft → save once (id kept) → panel test → explicit activation and real Evolution QR. */
export function DemoWizard({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<ArenaDemoInput>(empty);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const generate = useGenerateArenaDemo();
  const create = useCreateArenaDemo();
  const update = useUpdateArenaDemo();
  const setStatus = useSetArenaDemoStatus();
  const saved = useGetArenaDemo(savedId ?? "", { query: { queryKey: getGetArenaDemoQueryKey(savedId ?? ""), enabled: !!savedId } });
  const set = <K extends keyof ArenaDemoInput>(key: K, value: ArenaDemoInput[K]) => { setForm(prev => ({ ...prev, [key]: value })); setDirty(true); };

  const generated = !!(form.persona.trim() && form.instructions.trim() && form.greeting.trim());
  const faqsValid = form.faqs.every(f => f.question.trim() && f.answer.trim());
  const valid = [
    !!(form.companyName.trim() && form.segment.trim()),
    !!form.offering.trim(),
    faqsValid,
    generated,
    !!savedId && !dirty,
    !!savedId,
    true,
  ];

  const runGenerate = () => {
    setError("");
    const { persona: _p, instructions: _i, greeting: _g, validityDays: _v, ...company } = form;
    generate.mutate({ data: company }, {
      onSuccess: draft => { setForm(prev => ({ ...prev, ...draft })); setDirty(true); },
      onError: e => setError(errMsg(e)),
    });
  };

  const save = () => {
    setError("");
    const done = (demo: ArenaDemo) => {
      setSavedId(demo.id); setDirty(false);
      qc.setQueryData(getGetArenaDemoQueryKey(demo.id), demo);
      void qc.invalidateQueries({ queryKey: getListArenaDemosQueryKey() });
      toast({ title: "Rascunho salvo", description: `${demo.companyName} pronto para o teste no painel.` });
      setStep(5);
    };
    if (savedId) update.mutate({ demoId: savedId, data: form }, { onSuccess: done, onError: e => setError(errMsg(e)) });
    else create.mutate({ data: form }, { onSuccess: done, onError: e => setError(errMsg(e)) });
  };

  const activate = () => {
    if (!savedId) return;
    setError("");
    setStatus.mutate({ demoId: savedId, data: { status: "active" } }, {
      onSuccess: demo => {
        qc.setQueryData(getGetArenaDemoQueryKey(demo.id), demo);
        void qc.invalidateQueries({ queryKey: getListArenaDemosQueryKey() });
        toast({ title: "Teste ativado", description: demo.evolutionReady ? "Agora gere o QR code da Evolution." : "Configure a conexão Evolution para gerar o QR code real e conectar o WhatsApp." });
      },
      onError: e => setError(errMsg(e)),
    });
  };

  const next = () => { setError(""); if (valid[step]) setStep(s => Math.min(STEPS.length - 1, s + 1)); };
  const back = () => { setError(""); setStep(s => Math.max(0, s - 1)); };
  const saving = create.isPending || update.isPending;
  const demo = saved.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto" data-testid="dialog-demo-wizard">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {form.companyName.trim() || "Novo agente demonstrativo"}
            {demo && <Pill tone={DEMO_STATUS[demo.status].tone}>{DEMO_STATUS[demo.status].label}</Pill>}
          </DialogTitle>
        </DialogHeader>

        <ol className="grid grid-cols-7 gap-1" aria-label="Progresso" data-testid="progress-demo-wizard">
          {STEPS.map((label, i) => {
            const reachable = i <= step || valid.slice(0, i).every(Boolean);
            const lockedBySave = i >= 5 && (!savedId || dirty);
            return (
              <li key={label}>
                <button
                  type="button"
                  disabled={!reachable || lockedBySave || saving || generate.isPending}
                  onClick={() => { setError(""); setStep(i); }}
                  className="group w-full text-left disabled:cursor-not-allowed"
                  aria-current={i === step ? "step" : undefined}
                  data-testid={`step-demo-${i}`}
                >
                  <span className={`block h-1 rounded-full transition-colors duration-300 ${i < step ? "bg-[#12a8c9]" : i === step ? "bg-foreground" : "bg-muted"}`} />
                  <span className={`mt-1.5 hidden truncate text-[11px] font-semibold sm:block ${i === step ? "text-foreground" : "text-muted-foreground"}`}>{i + 1}. {label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="text-xs font-semibold text-muted-foreground sm:hidden">Passo {step + 1} de {STEPS.length} · {STEPS[step]}</div>

        <div key={step} className="fade-up min-h-[16rem] space-y-4">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Empresa *"><input autoFocus className="field" value={form.companyName} maxLength={120} onChange={e => set("companyName", e.target.value)} data-testid="input-demo-company" /></Field>
              <Field label="Segmento *"><input className="field" value={form.segment} maxLength={120} placeholder="Ex.: clínica odontológica" onChange={e => set("segment", e.target.value)} data-testid="input-demo-segment" /></Field>
            </div>
          )}
          {step === 1 && (
            <>
              <Field label="O que vende ou oferece *"><Textarea autoFocus value={form.offering} maxLength={1500} rows={3} onChange={e => set("offering", e.target.value)} data-testid="input-demo-offering" /></Field>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Público"><input className="field" value={form.audience} maxLength={600} onChange={e => set("audience", e.target.value)} data-testid="input-demo-audience" /></Field>
                <Field label="Cidade e horário"><input className="field" value={form.location} maxLength={300} placeholder="Ex.: Lisboa, 9h–18h" onChange={e => set("location", e.target.value)} data-testid="input-demo-location" /></Field>
                <Field label="Tom de voz"><input className="field" value={form.tone} maxLength={200} placeholder="Ex.: próximo e profissional" onChange={e => set("tone", e.target.value)} data-testid="input-demo-tone" /></Field>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <Field label="Site" hint="Apenas referência. O site não é acessado.">
                <input className="field" value={form.website} maxLength={300} onChange={e => set("website", e.target.value)} data-testid="input-demo-website" />
              </Field>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground/80">Perguntas frequentes ({form.faqs.length}/15)</span>
                <Button type="button" size="sm" variant="outline" disabled={form.faqs.length >= 15} onClick={() => set("faqs", [...form.faqs, { question: "", answer: "" }])} data-testid="button-demo-add-faq">
                  <Plus className="mr-1 h-3.5 w-3.5" />Adicionar
                </Button>
              </div>
              {form.faqs.length === 0 && <p className="rounded-xl border border-dashed border-[hsl(var(--border))] p-4 text-center text-sm text-muted-foreground">Opcional. Sem perguntas, o Nico usa só os dados da oferta.</p>}
              {form.faqs.map((faq, i) => (
                <div key={i} className="fade-up grid gap-2 rounded-xl border border-[hsl(var(--border))] p-3 sm:grid-cols-[1fr_1.4fr_auto]">
                  <input className="field" placeholder="Pergunta" value={faq.question} maxLength={300} aria-label={`Pergunta ${i + 1}`} onChange={e => set("faqs", form.faqs.map((f, j) => j === i ? { ...f, question: e.target.value } : f))} data-testid={`input-demo-faq-question-${i}`} />
                  <input className="field" placeholder="Resposta" value={faq.answer} maxLength={1000} aria-label={`Resposta ${i + 1}`} onChange={e => set("faqs", form.faqs.map((f, j) => j === i ? { ...f, answer: e.target.value } : f))} data-testid={`input-demo-faq-answer-${i}`} />
                  <Button type="button" size="icon" variant="ghost" aria-label="Remover pergunta" onClick={() => set("faqs", form.faqs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              {!faqsValid && <p className="text-xs text-destructive">Preencha pergunta e resposta, ou remova a linha vazia.</p>}
            </>
          )}
          {step === 3 && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" onClick={runGenerate} disabled={generate.isPending} data-testid="button-demo-generate">
                  {generate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
                  {generated ? "Gerar novamente" : "Gerar com o Nico"}
                </Button>
                {generate.isPending && <span className="text-xs text-muted-foreground">Nico está escrevendo persona, instruções e saudação…</span>}
              </div>
              {generate.isPending && !generated && <LoadingRows rows={3} />}
              {generated && (
                <>
                  <Field label="Persona"><Textarea rows={3} maxLength={3000} value={form.persona} onChange={e => set("persona", e.target.value)} data-testid="input-demo-persona" /></Field>
                  <Field label="Instruções"><Textarea rows={6} maxLength={6000} value={form.instructions} onChange={e => set("instructions", e.target.value)} data-testid="input-demo-instructions" /></Field>
                  <Field label="Saudação"><Textarea rows={2} maxLength={1000} value={form.greeting} onChange={e => set("greeting", e.target.value)} data-testid="input-demo-greeting" /></Field>
                </>
              )}
            </>
          )}
          {step === 4 && (
            <div className="space-y-4">
              <Field label="Validade do teste (dias)" hint="Ao expirar, o WhatsApp é desconectado e o link público para de funcionar.">
                <input type="number" min={1} max={60} className="field w-32" value={form.validityDays} onChange={e => set("validityDays", Math.max(1, Math.min(60, Number(e.target.value) || 1)))} data-testid="input-demo-validity" />
              </Field>
              <div className="rounded-xl bg-muted/60 p-4 text-sm">
                <div className="font-semibold">{form.companyName} · {form.segment}</div>
                <p className="mt-1 line-clamp-2 text-muted-foreground">{form.greeting}</p>
              </div>
              {savedId && !dirty ? (
                <Notice tone="green" icon={Check} title="Salvo como rascunho">Siga para o teste no painel.</Notice>
              ) : (
                <Button onClick={save} disabled={saving} data-testid="button-demo-save">
                  {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{savedId ? "Salvar alterações" : "Salvar rascunho"}
                </Button>
              )}
            </div>
          )}
          {step >= 5 && savedId && (
            saved.isLoading ? <LoadingRows rows={3} /> : saved.isError || !demo ? <ErrorState error={saved.error} onRetry={() => saved.refetch()} /> : step === 5 ? (
              <Simulator demo={demo} />
            ) : (
              <div className="space-y-4">
                {demo.status === "draft" || demo.status === "paused" ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[hsl(var(--border))] p-4">
                    <div className="text-sm"><div className="font-semibold">Ativar o teste</div><p className="text-muted-foreground">Ao ativar, o agente passa a responder pelo WhatsApp conectado.</p></div>
                    <Button onClick={activate} disabled={setStatus.isPending} data-testid="button-demo-wizard-activate">
                      {setStatus.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Play className="mr-1.5 h-4 w-4" />}Ativar teste
                    </Button>
                  </div>
                ) : null}
                <WhatsappPanel demo={demo} />
              </div>
            )
          )}
        </div>

        {error && <Notice tone="red" icon={AlertTriangle} title="Não foi possível concluir">{error}</Notice>}
        <div className="flex items-center justify-between gap-2 border-t border-[hsl(var(--border))] pt-4">
          <Button variant="ghost" onClick={back} disabled={step === 0 || saving || generate.isPending} data-testid="button-demo-wizard-back"><ArrowLeft className="mr-1.5 h-4 w-4" />Voltar</Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={next} disabled={!valid[step] || saving || generate.isPending} data-testid="button-demo-wizard-next">Avançar<ArrowRight className="ml-1.5 h-4 w-4" /></Button>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-demo-wizard-finish">Concluir</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
