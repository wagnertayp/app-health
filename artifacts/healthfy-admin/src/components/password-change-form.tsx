import { useState, type FormEvent } from "react";
import { KeyRound } from "lucide-react";
import { useChangeOwnPassword } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { errMsg } from "@/lib/format";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/roles";

/** Own-password change. Values live only in component state and are cleared after submit. */
export function PasswordChangeForm({ tone = "light", onDone, submitLabel = "Alterar senha" }: { tone?: "light" | "dark"; onDone: () => void; submitLabel?: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const change = useChangeOwnPassword();
  const dark = tone === "dark";
  const input = dark
    ? "h-11 w-full rounded-lg border border-sidebar-border bg-black/10 px-3 text-sm outline-none focus:ring-2 focus:ring-sidebar-primary"
    : "field h-11";
  const tooShort = next.length > 0 && next.length < PASSWORD_MIN;
  const mismatch = confirm.length > 0 && confirm !== next;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!current) return setError("Informe a senha atual.");
    if (next.length < PASSWORD_MIN) return setError(`A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`);
    if (next.length > PASSWORD_MAX) return setError(`A nova senha pode ter no máximo ${PASSWORD_MAX} caracteres.`);
    if (next !== confirm) return setError("A confirmação não confere com a nova senha.");
    if (next === current) return setError("A nova senha precisa ser diferente da atual.");
    change.mutate({ data: { currentPassword: current, newPassword: next } }, {
      onSuccess: () => { setCurrent(""); setNext(""); setConfirm(""); onDone(); },
      onError: (err) => { setCurrent(""); setError(errMsg(err) || "Não foi possível alterar a senha."); },
    });
  };

  const hint = cn("mt-1 text-xs", dark ? "text-sidebar-foreground/70" : "text-muted-foreground");
  return (
    <form onSubmit={submit} className="space-y-4" data-testid="form-change-password" noValidate>
      <label className="block space-y-2 text-sm font-medium">
        <span>Senha atual</span>
        <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={input} data-testid="input-current-password" />
      </label>
      <label className="block space-y-2 text-sm font-medium">
        <span>Nova senha</span>
        <input type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={next} onChange={(e) => setNext(e.target.value)} className={input} aria-invalid={tooShort} data-testid="input-new-password" />
        <span className={cn(hint, "block num", tooShort && (dark ? "text-[hsl(12_72%_66%)]" : "text-destructive"))}>{next.length}/{PASSWORD_MIN} caracteres mínimos</span>
      </label>
      <label className="block space-y-2 text-sm font-medium">
        <span>Confirmar nova senha</span>
        <input type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} aria-invalid={mismatch} data-testid="input-confirm-password" />
        {mismatch && <span className={cn(hint, "block", dark ? "text-[hsl(12_72%_66%)]" : "text-destructive")}>As senhas não conferem.</span>}
      </label>
      {error && <p role="alert" className={cn("rounded-md px-3 py-2 text-sm", dark ? "bg-[hsl(12_72%_56%/0.12)] text-[hsl(12_72%_70%)]" : "bg-destructive/10 text-destructive")} data-testid="text-password-error">{error}</p>}
      <Button type="submit" disabled={change.isPending} className={cn("h-11 w-full", dark && "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90")} data-testid="button-submit-password">
        <KeyRound className="mr-2 h-4 w-4" />{change.isPending ? "Salvando..." : submitLabel}
      </Button>
    </form>
  );
}
