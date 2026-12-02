import type { AuthUser } from "@workspace/api-zod";
import type { NextFunction, Request, Response } from "express";
import * as oidc from "openid-client";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { clearSession, getOidcConfig, getSession, getSessionId, isLocalAuth, updateSession, type SessionData } from "../lib/auth";
import { accountRole, accountUser, operationalRouteAllowed } from "../lib/user-access";

declare global {
  namespace Express {
    interface User extends AuthUser {}
    interface Request {
      isAuthenticated(): this is AuthedRequest;
      user?: User | undefined;
    }
    interface AuthedRequest { user: User }
  }
}
async function refreshIfExpired(sid: string, session: SessionData): Promise<SessionData | null> {
  const now = Math.floor(Date.now() / 1000);
  if (!session.expires_at || now <= session.expires_at) return session;
  if (!session.refresh_token) return null;
  try {
    const tokens = await oidc.refreshTokenGrant(await getOidcConfig(), session.refresh_token);
    session.access_token = tokens.access_token;
    session.refresh_token = tokens.refresh_token ?? session.refresh_token;
    session.expires_at = tokens.expiresIn() ? now + tokens.expiresIn()! : session.expires_at;
    await updateSession(sid, session);
    return session;
  } catch { return null; }
}
export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  req.isAuthenticated = function(this: Request) { return this.user != null; } as Request["isAuthenticated"];
  const sid = getSessionId(req);
  if (!sid) { next(); return; }
  const session = await getSession(sid);
  if (!session?.user?.id) { await clearSession(res, sid); next(); return; }
  const refreshed = isLocalAuth() ? session : await refreshIfExpired(sid, session);
  if (!refreshed) { await clearSession(res, sid); next(); return; }
  const [account] = await db.select().from(usersTable).where(eq(usersTable.id, refreshed.user.id)).limit(1);
  if (!account || account.disabled || !accountRole(account) || refreshed.emailVerified === false
    || (refreshed.credentialVersion ?? 0) !== account.credentialVersion) {
    await clearSession(res, sid); next(); return;
  }
  req.user = accountUser(account);
  res.setHeader("Cache-Control", "private, no-store");
  next();
}
export function requireSignedIn(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Entre para acessar o painel." }); return; }
  next();
}
export function requireAuthenticated(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Entre para acessar o painel." }); return; }
  if (req.user.mustChangePassword) {
    res.status(403).json({ error: "Defina sua senha pessoal antes de continuar.", code: "PASSWORD_CHANGE_REQUIRED" }); return;
  }
  next();
}
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.isAuthenticated()) { res.status(401).json({ error: "Entre para acessar o painel." }); return; }
  if (req.user.mustChangePassword) { res.status(403).json({ error: "Defina sua senha pessoal antes de continuar." }); return; }
  if (!req.user.isAdmin) { res.status(403).json({ error: "Esta conta não tem acesso ao painel administrativo." }); return; }
  next();
}
export function requireOperationalAccess(req: Request, res: Response, next: NextFunction) {
  if (req.user?.isAdmin || operationalRouteAllowed(req.method, req.path)) { next(); return; }
  res.status(403).json({ error: "Este recurso é exclusivo de administradores." });
}
