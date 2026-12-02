import type { UserRole } from "@workspace/api-client-react";

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: "Administrador",
  collaborator: "Colaborador",
  intern: "Estagiário",
};

export const ROLE_HINT: Record<UserRole, string> = {
  admin: "Acesso total: financeiro, usuários, configurações e agentes.",
  collaborator: "Opera CRM, clientes, projetos, agenda, reuniões e horas. Sem financeiro e sem exclusões.",
  intern: "Mesmo acesso operacional do colaborador. Sem financeiro e sem exclusões.",
};

export const VALID_ROLES: UserRole[] = ["admin", "collaborator", "intern"];

export const isValidRole = (r: unknown): r is UserRole => typeof r === "string" && (VALID_ROLES as string[]).includes(r);

/** Paths staff (non-admin) may open. Everything else inside the shell is admin-only. */
export function staffAllowed(path: string) {
  if (path === "/" || path === "/dashboard" || path === "/crm" || path === "/horas" || path === "/minha-conta") return true;
  if (path === "/clientes" || path.startsWith("/clientes/")) return true;
  if (path === "/multi-agenda/links" || path.startsWith("/multi-agenda/links/")) return false;
  if (path === "/agenda" || path.startsWith("/agenda/") || path === "/multi-agenda") return true;
  return false;
}

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;
