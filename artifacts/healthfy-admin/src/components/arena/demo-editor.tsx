import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import {
  getGetArenaDemoQueryKey, getListArenaDemosQueryKey, useCreateArenaDemo, useGenerateArenaDemo, useUpdateArenaDemo,
  type ArenaDemo, type ArenaDemoInput,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Field, Notice } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { errMsg } from "@/lib/format";
import { AlertTriangle } from "lucide-react";

const empty: ArenaDemoInput = {
  companyName: "", segment: "", offering: "", audience: "", location: "", tone: "", faqs: [], website: "",
  persona: "", instructions: "", greeting: "", validityDays: 7,
};

function fromDemo(demo: ArenaDemo): ArenaDemoInput {
  const days = Math.max(1, Math.min(60, Math.ceil((new Date(demo.expiresAt).getTime() - Date.now()) / 86_400_000)));
  return {
    companyName: demo.companyName, segment: demo.segment, offering: demo.offering, audience: demo.audience,
    location: demo.location, tone: demo.tone, faqs: demo.faqs, website: demo.website, persona: demo.persona,
    instructions: demo.instructions, greeting: demo.greeting, validityDays: days,
  };
}

/** Company form → Nico writes persona/instructions/greeting → admin reviews and saves. */
export function DemoEditor({ demo, open, onOpenChange, onSaved }: {
  demo?: ArenaDemo; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (demo: ArenaDemo) => void;
}) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [form, setForm] = useState<ArenaDemoInput>(() => demo ? fromDemo(demo) : empty);
  const [error, setError] = useState("");
  const generate = useGenerateArenaDemo();
  const create = useCreateArenaDemo();
  const update = useUpdateArenaDemo();
  const saving = create.isPending || update.isPending;
  const set = <K extends keyof ArenaDemoInput>(key: K, value: ArenaDemoInput[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const companyReady = form.companyName.trim() && form.segment.trim() && form.offering.trim();
  const generated = form.persona.trim() && form.instructions.trim() && form.greeting.trim();
  const faqsValid = form.faqs.every(faq => faq.question.trim() && faq.answer.trim());

  const runGenerate = () => {
    setError("");
    const { persona: _p, instructions: _i, greeting: _g, validityDays: _v, ...company } = form;
    generate.mutate({ data: company }, {
      onSuccess: draft => setForm(prev => ({ ...prev, ...draft })),
      onError: e => setError(errMsg(e)),
    });
  };

  const save = () => {
    setError("");
    const done = (saved: ArenaDemo) => {
      qc.setQueryData(getGetArenaDemoQueryKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: getListArenaDemosQueryKey() });
      toast({ title: demo ? "Agente atualizado" : "Agente demonstrativo salvo", description: `${saved.companyName} está como ${demo ? "antes" : "rascunho"}.` });
      onSaved(saved);
    };
    if (demo) update.mutate({ demoId: demo.id, data: form }, { onSuccess: done, onError: e => setError(errMsg(e)) });
    else create.mutate({ data: form }, { onSuccess: done, onError: e => setError(errMsg(e)) });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto" data-testid="dialog-demo-editor">
        <DialogHeader>
          <DialogTitle>{demo ? `Editar ${demo.companyName}` : "Gerar agente demonstrativo"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-6">
          <section className="space-y-4">
            <h3 className="text-sm font-semibold">Dados da empresa</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Empresa *"><input className="field" value={form.companyName} maxLength={120} onChange={e => set("companyName", e.target.value)} data-testid="input-demo-company" /></Field>
              <Field label="Segmento *"><input className="field" value={form.segment} maxLength={120} placeholder="Ex.: clínica odontológica" onChange={e => set("segment", e.target.value)} data-testid="input-demo-segment" /></Field>
            </div>
            <Field label="O que vende ou oferece *">
              <Textarea value={form.offering} maxLength={1500} rows={3} onChange={e => set("offering", e.target.value)} data-testid="input-demo-offering" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Público"><input className="field" value={form.audience} maxLength={600} onChange={e => set("audience", e.target.value)} data-testid="input-demo-audience" /></Field>
              <Field label="Cidade e horário"><input className="field" value={form.location} maxLength={300} placeholder="Ex.: Belém, seg a sex 8h–18h" onChange={e => set("location", e.target.value)} data-testid="input-demo-location" /></Field>
              <Field label="Tom de voz"><input className="field" value={form.tone} maxLength={200} placeholder="Ex.: próximo e profissional" onChange={e => set("tone", e.target.value)} data-testid="input-demo-tone" /></Field>
              <Field label="Site" hint="Apenas referência. O site não é acessado.">
                <input className="field" value={form.website} maxLength={300} onChange={e => set("website", e.target.value)} data-testid="input-demo-website" />
              </Field>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground/80">Perguntas frequentes</span>
                <Button type="button" size="sm" variant="outline" disabled={form.faqs.length >= 15} onClick={() => set("faqs", [...form.faqs, { question: "", answer: "" }])} data-testid="button-demo-add-faq">
                  <Plus className="mr-1 h-3.5 w-3.5" />Adicionar pergunta
                </Button>
              </div>
              {form.faqs.map((faq, i) => (
                <div key={i} className="grid gap-2 rounded-xl border border-[hsl(var(--border))] p-3 sm:grid-cols-[1fr_1.4fr_auto]">
                  <input className="field" placeholder="Pergunta" value={faq.question} maxLength={300} aria-label={`Pergunta ${i + 1}`}
                    onChange={e => set("faqs", form.faqs.map((f, j) => j === i ? { ...f, question: e.target.value } : f))} data-testid={`input-demo-faq-question-${i}`} />
                  <input className="field" placeholder="Resposta" value={faq.answer} maxLength={1000} aria-label={`Resposta ${i + 1}`}
                    onChange={e => set("faqs", form.faqs.map((f, j) => j === i ? { ...f, answer: e.target.value } : f))} data-testid={`input-demo-faq-answer-${i}`} />
                  <Button type="button" size="icon" variant="ghost" aria-label="Remover pergunta" onClick={() => set("faqs", form.faqs.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button type="button" onClick={runGenerate} disabled={!companyReady || !faqsValid || generate.isPending} data-testid="button-demo-generate">
              {generate.isPending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}
              {generated ? "Gerar novamente com o Nico" : "Gerar com o Nico"}
            </Button>
          </section>

          {generated || demo ? (
            <section className="space-y-4 border-t border-[hsl(var(--border))] pt-5">
              <h3 className="text-sm font-semibold">Revise antes de salvar</h3>
              <Field label="Persona"><Textarea rows={3} maxLength={3000} value={form.persona} onChange={e => set("persona", e.target.value)} data-testid="input-demo-persona" /></Field>
              <Field label="Instruções"><Textarea rows={7} maxLength={6000} value={form.instructions} onChange={e => set("instructions", e.target.value)} data-testid="input-demo-instructions" /></Field>
              <Field label="Saudação"><Textarea rows={2} maxLength={1000} value={form.greeting} onChange={e => set("greeting", e.target.value)} data-testid="input-demo-greeting" /></Field>
              <Field label="Validade do teste (dias)" hint="Ao expirar, o WhatsApp é desconectado e o link público para de funcionar.">
                <input type="number" min={1} max={60} className="field w-32" value={form.validityDays}
                  onChange={e => set("validityDays", Math.max(1, Math.min(60, Number(e.target.value) || 1)))} data-testid="input-demo-validity" />
              </Field>
            </section>
          ) : null}

          {error && <Notice tone="red" icon={AlertTriangle} title="Não foi possível concluir">{error}</Notice>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button onClick={save} disabled={!companyReady || !generated || !faqsValid || saving} data-testid="button-demo-save">
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Salvar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
