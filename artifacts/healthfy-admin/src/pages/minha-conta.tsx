import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { PageHeader, Panel, Pill } from "@/components/kit";
import { PasswordChangeForm } from "@/components/password-change-form";
import { useSession } from "@/components/auth-gate";
import { usePageMeta } from "@/lib/format";
import { ROLE_HINT } from "@/lib/roles";

export default function MinhaConta() {
  usePageMeta("Minha conta", "Dados de acesso e senha.");
  const s = useSession();
  const qc = useQueryClient();
  const [done, setDone] = useState(false);
  if (!s) return null;
  return (
    <div className="space-y-6">
      <PageHeader title="Minha conta" />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Panel title="Acesso">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{s.initials}</div>
            <div className="min-w-0"><div className="truncate font-semibold" data-testid="text-account-name">{s.name}</div><div className="font-description truncate text-sm text-muted-foreground" data-testid="text-account-email">{s.email}</div></div>
          </div>
          <div className="mt-4 flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[hsl(var(--chart-1))]" /><Pill tone={s.isAdmin ? "ink" : "blue"}>{s.roleLabel}</Pill></div>
          <p className="mt-2 text-xs text-muted-foreground">{ROLE_HINT[s.role]}</p>
          <p className="mt-4 text-xs text-muted-foreground">Nome, e-mail e perfil são gerenciados por um administrador.</p>
        </Panel>
        <Panel title="Alterar senha">
          {done && <p role="status" className="mb-4 rounded-md bg-accent px-3 py-2 text-sm text-accent-foreground" data-testid="text-password-changed">Senha alterada. Use a nova senha no próximo acesso.</p>}
          <div className="max-w-md"><PasswordChangeForm onDone={() => { setDone(true); void qc.invalidateQueries(); }} /></div>
        </Panel>
      </div>
    </div>
  );
}
