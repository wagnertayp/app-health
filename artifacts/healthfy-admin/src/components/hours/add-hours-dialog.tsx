import { useEffect, useState } from "react";
import type { Customer, RecordInput } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/kit";
import { useRecordActions } from "@/components/records";
import { HOUR_CREDIT_STATUS } from "@/lib/hour-balances";
import { errMsg, localISO } from "@/lib/format";

type Draft = {
  customerId: string;
  title: string;
  value: string;
  date: string;
  responsible: string;
  description: string;
};

function emptyDraft(): Draft {
  return { customerId: "", title: "", value: "1", date: localISO(), responsible: "", description: "" };
}

export function AddHoursDialog({
  open,
  onOpenChange,
  customers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customers: Customer[];
}) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [error, setError] = useState("");
  const { save, pending } = useRecordActions("hours");

  useEffect(() => {
    if (open) {
      setDraft(emptyDraft());
      setError("");
    }
  }, [open]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setError("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!draft.customerId) return setError("Selecione um cliente.");
    if (!draft.title.trim()) return setError("Informe o motivo das horas adicionadas.");
    const value = Number(draft.value);
    if (!Number.isFinite(value) || value <= 0) return setError("Informe uma quantidade de horas maior que zero.");

    const record: RecordInput = {
      title: draft.title.trim(),
      status: HOUR_CREDIT_STATUS,
      description: draft.description.trim(),
      responsible: draft.responsible.trim(),
      customerId: draft.customerId,
      value,
      date: draft.date || localISO(),
      endDate: "",
      priority: "medium",
      tags: [],
      metadata: {},
    };

    try {
      const saved = await save(record, undefined, "Horas adicionadas ao cliente");
      if (saved) {
        setDraft(emptyDraft());
        onOpenChange(false);
      } else {
        setError("Não foi possível salvar. Confira os dados e tente novamente.");
      }
    } catch (saveError) {
      setError(errMsg(saveError));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Adicionar horas ao cliente</DialogTitle>
          <DialogDescription>O crédito será somado ao saldo de horas do cliente.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" data-testid="form-add-hours-credit">
          <Field label="Cliente *">
            <select
              className="field min-h-11 w-full"
              value={draft.customerId}
              onChange={(event) => set("customerId", event.target.value)}
              disabled={!customers.length}
              data-testid="select-credit-customer"
            >
              <option value="">{customers.length ? "Selecione um cliente" : "Nenhum cliente cadastrado"}</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>{customer.name}</option>
              ))}
            </select>
          </Field>
          <Field label="Motivo *">
            <input
              className="field min-h-11 w-full"
              type="text"
              autoComplete="off"
              value={draft.title}
              onChange={(event) => set("title", event.target.value)}
              placeholder="Ex.: crédito de horas adicional"
              data-testid="input-credit-reason"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Horas adicionadas *">
              <input
                className="field min-h-11 w-full"
                type="number"
                min="0"
                step="any"
                value={draft.value}
                onChange={(event) => set("value", event.target.value)}
                data-testid="input-credit-hours"
              />
            </Field>
            <Field label="Data">
              <input
                className="field min-h-11 w-full"
                type="date"
                value={draft.date}
                onChange={(event) => set("date", event.target.value)}
                data-testid="input-credit-date"
              />
            </Field>
          </div>
          <Field label="Responsável">
            <input
              className="field min-h-11 w-full"
              type="text"
              autoComplete="off"
              value={draft.responsible}
              onChange={(event) => set("responsible", event.target.value)}
              placeholder="Nome de quem autorizou"
              data-testid="input-credit-responsible"
            />
          </Field>
          <Field label="Detalhes">
            <textarea
              className="field min-h-24 w-full"
              value={draft.description}
              onChange={(event) => set("description", event.target.value)}
              placeholder="Informações adicionais sobre o crédito"
              data-testid="input-credit-details"
            />
          </Field>
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive" role="alert" data-testid="text-credit-error">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} data-testid="button-cancel-credit">Cancelar</Button>
            <Button type="submit" disabled={pending || !customers.length} data-testid="button-save-credit">{pending ? "Salvando..." : "Adicionar horas"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
