import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@workspace/replit-auth-web";
import type { UserRole } from "@workspace/api-client-react";
import { KeyRound, LogIn, LogOut, ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PasswordChangeForm } from "@/components/password-change-form";
import { ROLE_LABEL, isValidRole } from "@/lib/roles";
import logo from "../assets/octo-logo.png";

export type Session = {
  id: string;
  role: UserRole;
  roleLabel: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
  name: string;
  email: string;
  initials: string;
  signOut: () => void;
};
const SessionCtx = createContext<Session | null>(null);
export const useSession = () => useContext(SessionCtx);
export const useIsAdmin = () => useContext(SessionCtx)?.isAdmin === true;

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-[100dvh] items-center justify-center overflow-hidden bg-sidebar px-5">
      <div className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(hsl(40_20%_97%)_1px,transparent_1px)] [background-size:18px_18px]" />
      <div className="pointer-events-none absolute -bottom-40 left-1/2 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-[hsl(158_52%_46%/0.18)] blur-3xl" />
      <div className="fade-up relative w-full max-w-sm rounded-2xl border border-sidebar-border bg-[hsl(222_16%_13%)] p-8 text-sidebar-accent-foreground shadow-2xl">
        <img src={logo} alt="OCTO" className="h-10 w-auto max-w-[200px] object-contain" data-testid="img-login-logo" />
        {children}
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { user, isLoading, isAuthenticated, login, logout } = useAuth();
  const qc = useQueryClient();
  const localAuth = import.meta.env.VITE_AUTH_MODE === "local";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reloading, setReloading] = useState(false);
  const lastKey = useRef<string | null | undefined>(undefined);
  const u = user as (typeof user & { isAdmin?: boolean; role?: UserRole; mustChangePassword?: boolean }) | null;
  const role = u?.role ?? (u?.isAdmin ? "admin" : undefined);
  const identityKey = isAuthenticated && u ? `${u.id}:${role ?? "none"}:${u.isAdmin ? 1 : 0}` : null;

  // Identity or role change (including logout) drops every cached response from the previous permission set.
  useEffect(() => {
    if (isLoading) return;
    if (lastKey.current !== undefined && lastKey.current !== identityKey) qc.clear();
    lastKey.current = identityKey;
  }, [identityKey, isLoading, qc]);

  const signOut = () => { qc.clear(); logout(); };
  const reset = () => {
    setReloading(true);
    qc.clear();
    // A new staff account may have opened an admin-only deep link before signing in.
    // Complete first access on a page every valid role can actually open.
    const base = import.meta.env.BASE_URL.replace(/\/+$/, "");
    window.location.replace(`${base}/dashboard`);
  };
  const submitLocalLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginError("");
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        setPassword("");
        setLoginError(result?.error || "Não foi possível entrar. Confira seus dados e tente novamente.");
        return;
      }
      setPassword("");
      qc.clear();
      window.location.reload();
    } catch {
      setLoginError("Não foi possível conectar ao servidor. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading || reloading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-sidebar" data-testid="status-auth-loading" aria-busy="true">
        <div className="h-12 w-12 animate-pulse rounded-xl bg-sidebar-accent" />
      </div>
    );
  }

  if (!isAuthenticated || !u) {
    return (
      <Frame>
        <h1 className="mt-8 text-3xl font-semibold tracking-tight" data-testid="text-login-title">OCTO Admin</h1>
        {localAuth ? (
          <form onSubmit={submitLocalLogin} className="mt-8 space-y-4">
            <label className="block space-y-2 text-sm font-medium">
              <span>E-mail</span>
              <input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)}
                className="h-11 w-full rounded-lg border border-sidebar-border bg-black/10 px-3 text-sm outline-none focus:ring-2 focus:ring-sidebar-primary" data-testid="input-login-email" />
            </label>
            <label className="block space-y-2 text-sm font-medium">
              <span>Senha</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}
                className="h-11 w-full rounded-lg border border-sidebar-border bg-black/10 px-3 text-sm outline-none focus:ring-2 focus:ring-sidebar-primary" data-testid="input-login-password" />
            </label>
            {loginError && <p role="alert" className="text-sm text-[hsl(12_72%_66%)]">{loginError}</p>}
            <Button type="submit" disabled={isSubmitting} className="h-11 w-full bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90" data-testid="button-login">
              <LogIn className="mr-2 h-4 w-4" />{isSubmitting ? "Entrando..." : "Entrar"}
            </Button>
            <p className="text-xs leading-relaxed text-sidebar-foreground/70">Contas são criadas pelo administrador. Esqueceu a senha? Peça a redefinição a um administrador.</p>
          </form>
        ) : (
          <Button onClick={login} className="mt-8 h-11 w-full bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary/90" data-testid="button-login">
            <LogIn className="mr-2 h-4 w-4" />Entrar
          </Button>
        )}
      </Frame>
    );
  }

  if (!isValidRole(role)) {
    return (
      <Frame>
        <div className="mt-8 flex items-center gap-2 text-[hsl(12_72%_66%)]"><ShieldX className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-[0.16em]">Acesso negado</span></div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight" data-testid="text-access-denied">Esta conta não tem acesso ao painel.</h1>
        <p className="mt-2 text-sm text-sidebar-foreground/80">A conta pode estar desativada ou sem perfil atribuído. Fale com um administrador.</p>
        <Button onClick={signOut} variant="outline" className="mt-8 h-11 w-full border-sidebar-border bg-transparent text-sidebar-accent-foreground hover:bg-sidebar-accent" data-testid="button-logout-denied">
          <LogOut className="mr-2 h-4 w-4" />Sair
        </Button>
      </Frame>
    );
  }

  const name = [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || ROLE_LABEL[role];

  if (u.mustChangePassword) {
    return (
      <Frame>
        <div className="mt-8 flex items-center gap-2 text-sidebar-primary"><KeyRound className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-[0.16em]">Primeiro acesso</span></div>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight" data-testid="text-force-password">Defina sua senha pessoal</h1>
        <p className="mt-2 text-sm text-sidebar-foreground/80">{name}, sua senha atual é temporária. Escolha uma nova senha com no mínimo 12 caracteres para continuar.</p>
        <div className="mt-6"><PasswordChangeForm tone="dark" onDone={reset} submitLabel="Salvar e entrar" /></div>
        <button type="button" onClick={signOut} className="mt-4 flex w-full items-center justify-center gap-1.5 text-xs text-sidebar-foreground/70 hover:text-sidebar-accent-foreground" data-testid="button-logout-force">
          <LogOut className="h-3.5 w-3.5" />Sair
        </button>
      </Frame>
    );
  }

  const ini = name.split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  const session: Session = { id: u.id, role, roleLabel: ROLE_LABEL[role], isAdmin: role === "admin", mustChangePassword: false, name, email: u.email ?? "", initials: ini, signOut };
  return <SessionCtx.Provider value={session}>{children}</SessionCtx.Provider>;
}
