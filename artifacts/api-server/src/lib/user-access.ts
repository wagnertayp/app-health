import type { AuthUser, UserAccount } from "@workspace/api-zod";
import type { User } from "@workspace/db";
import { isAllowedAdmin } from "./auth";

export type UserRole = "admin" | "collaborator" | "intern";
export function accountRole(account: Pick<User, "role" | "email">): UserRole | null {
  if (account.role === "admin" || account.role === "collaborator" || account.role === "intern") return account.role;
  // Only pre-existing, explicitly allowlisted accounts inherit the bootstrap role.
  return account.role == null && isAllowedAdmin(account.email) ? "admin" : null;
}
export function accountUser(account: User): AuthUser {
  const role = accountRole(account);
  return {
    id: account.id, email: account.email, firstName: account.firstName, lastName: account.lastName,
    profileImageUrl: account.profileImageUrl, isAdmin: role === "admin",
    ...(role ? { role } : {}), mustChangePassword: account.mustChangePassword,
  };
}
export function publicAccount(account: User): UserAccount {
  return {
    id: account.id, email: account.email, firstName: account.firstName, lastName: account.lastName,
    role: accountRole(account), active: !account.disabled, mustChangePassword: account.mustChangePassword,
    createdAt: account.createdAt.toISOString(),
  };
}

const operationalKinds = new Set(["leads", "projects", "appointments", "hours"]);
export function isOperationalKind(kind: string) { return operationalKinds.has(kind); }

/** Deny by default: newly added APIs do not silently become available to staff. */
export function operationalRouteAllowed(method: string, path: string): boolean {
  if (!["GET", "HEAD", "POST", "PUT"].includes(method)) return false;
  if ((method === "GET" || method === "HEAD") && path === "/activity") return true;
  if (/^\/customers(?:\/[^/]+)?$/.test(path)) return true;
  if (/^\/customers\/[^/]+\/entries(?:\/[^/]+)?$/.test(path)) return true;
  if (method === "POST" && /^\/customers\/[^/]+\/attachment-uploads$/.test(path)) return true;
  if (["GET", "HEAD"].includes(method) && /^\/customers\/[^/]+\/entries\/[^/]+\/files\/[^/]+(?:\/download)?$/.test(path)) return true;
  const record = /^\/records\/([^/]+)(?:\/[^/]+)?$/.exec(path);
  if (record) return isOperationalKind(record[1]!);
  if (/^\/meetings(?:\/[^/]+)?$/.test(path)) return true;
  return method === "POST" && /^\/meetings\/[^/]+\/(?:join|end|cancel|invite)$/.test(path);
}
