import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useSession } from "@/components/auth-gate";
import { Field, Notice, PageHeader, Panel } from "@/components/kit";
import { DEFAULT_TERMS, getPrefs, setPrefs, usePageMeta, type Prefs } from "@/lib/format";

type PrefsDraft = Omit<Prefs, "dueDays"> & { dueDays: string };

export default function Configuracoes() {
  usePageMeta("Configurações", "Preferências locais do workspace Healthfy.");
  const [p, setP] = useState<PrefsDraft>(() => {
    const prefs = getPrefs();
    return { ...prefs, dueDays: String(prefs.dueDays) };
  });
  const { toast } = useToast();
  const session = useSession();
  const update = <K extends keyof PrefsDraft>(key: K, value: PrefsDraft[K]) => {
    setP((current) => ({ ...current, [key]: value }));
  };
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPrefs({ ...p, dueDays: Math.max(0, Number(p.dueDays) || 0) });
    toast({ title: "Preferências salvas" });
  };

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Configurações" subtitle="Preferências salvas apenas neste navegador." />
      <Notice tone="green" icon={ShieldCheck} title={`Acesso protegido${session ? " · " + session.name : ""}`}>Sessão autenticada. Somente contas autorizadas acessam este painel.</Notice>
      <Panel title="Preferências">
        <form className="space-y-3" onSubmit={save}>
          <Field label="Seu nome (saudação do dashboard)"><input className="field" autoComplete="name" value={p.ownerName} onChange={(e) => update("ownerName", e.target.value)} data-testid="input-owner" /></Field>
          <Field label="Prazo padrão de vencimento (dias)"><input type="number" min={0} step={1} className="field" value={p.dueDays} onChange={(e) => update("dueDays", e.target.value)} data-testid="input-due-days" /></Field>
          <Field label="Termos de pagamento padrão"><textarea className="field" rows={3} value={p.defaultTerms} onChange={(e) => update("defaultTerms", e.target.value)} data-testid="input-terms" /></Field>
          <Field label="Observações padrão da invoice"><textarea className="field" value={p.defaultNotes} onChange={(e) => update("defaultNotes", e.target.value)} data-testid="input-notes" /></Field>
          <Field label="Link para pagamento" hint="Opcional. Informe um link HTTPS de checkout ou pagamento. Ele será exibido como botão na Central de faturas.">
            <input
              className="field"
              type="url"
              inputMode="url"
              value={p.paymentLink}
              onChange={(e) => update("paymentLink", e.target.value)}
              placeholder="https://..."
              data-testid="input-payment-link"
            />
          </Field>
          <div className="flex gap-2"><Button type="submit" data-testid="button-save">Salvar</Button><Button type="button" variant="outline" onClick={() => update("defaultTerms", DEFAULT_TERMS)} data-testid="button-reset-terms">Restaurar termos do contrato</Button></div>
        </form>
      </Panel>
    </div>
  );
}
