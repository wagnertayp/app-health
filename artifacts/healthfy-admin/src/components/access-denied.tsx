import { Link } from "wouter";
import { ShieldX } from "lucide-react";

export function AccessDenied() {
  return (
    <div className="mx-auto mt-10 max-w-md text-center" data-testid="status-access-denied">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[hsl(4_80%_95%)] text-destructive"><ShieldX className="h-6 w-6" /></div>
      <h1 className="mt-4 text-2xl font-semibold">Acesso restrito</h1>
      <p className="mt-2 text-sm text-muted-foreground">Esta área é exclusiva de administradores. Se precisar dela, fale com um administrador.</p>
      <Link href="/dashboard" className="mt-6 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90" data-testid="link-denied-dashboard">Ir para o Dashboard</Link>
    </div>
  );
}
