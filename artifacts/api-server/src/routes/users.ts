import { Router, type IRouter } from "express";
import { eq, sql } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { CreateUserAccountBody, UpdateUserAccountBody, ResetUserPasswordBody } from "@workspace/api-zod";
import { hashPassword } from "../lib/auth";
import { accountRole, publicAccount } from "../lib/user-access";
import { requireAdmin } from "../middlewares/authMiddleware";
import { activity } from "../lib/healthfy-store";

const router: IRouter = Router();
router.use("/users", requireAdmin);
const lock = sql`SELECT pg_advisory_xact_lock(hashtext('octo:user-administration'))`;
const duplicate = (error: unknown): boolean => !!error && typeof error === "object"
  && (("code" in error && error.code === "23505") || ("cause" in error && duplicate(error.cause)));

router.get("/users", async (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  const users = await db.select().from(usersTable).orderBy(usersTable.createdAt);
  res.json(users.map(publicAccount));
});
router.post("/users", async (req, res): Promise<void> => {
  const parsed = CreateUserAccountBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.firstName.trim()) { res.status(400).json({ error: "Confira os dados e informe uma senha de 12 a 128 caracteres." }); return; }
  const { password, active, ...input } = parsed.data;
  const passwordHash = await hashPassword(password);
  try {
    const user = await db.transaction(async tx => {
      await tx.execute(lock);
      const [created] = await tx.insert(usersTable).values({
        ...input, firstName: input.firstName.trim(), lastName: input.lastName.trim(),
        email: input.email.trim().toLowerCase(), passwordHash, disabled: !active, mustChangePassword: true,
      }).returning();
      await activity("Conta de usuário criada", "Acesso cadastrado pela administração.", "users", created!.id, tx);
      return created!;
    });
    res.status(201).json(publicAccount(user));
  } catch (error) {
    if (duplicate(error)) { res.status(409).json({ error: "Já existe uma conta com este e-mail." }); return; }
    throw error;
  }
});
router.put("/users/:userId", async (req, res): Promise<void> => {
  const parsed = UpdateUserAccountBody.safeParse(req.body);
  if (!parsed.success || !parsed.data.firstName.trim()) { res.status(400).json({ error: "Confira nome, e-mail, perfil e situação da conta." }); return; }
  const input = parsed.data;
  const email = input.email.trim().toLowerCase();
  try {
    const outcome = await db.transaction(async tx => {
      await tx.execute(lock);
      const [old] = await tx.select().from(usersTable).where(eq(usersTable.id, req.params.userId)).limit(1);
      if (!old) return { status: 404, error: "Usuário não encontrado." } as const;
      if (old.id === req.user!.id && (!input.active || input.role !== accountRole(old) || email !== old.email)) {
        return { status: 409, error: "Você não pode desativar sua conta nem alterar seu próprio perfil ou e-mail." } as const;
      }
      if (accountRole(old) === "admin" && !old.disabled && (!input.active || input.role !== "admin")) {
        const all = await tx.select().from(usersTable);
        if (!all.some(other => other.id !== old.id && !other.disabled && accountRole(other) === "admin")) {
          return { status: 409, error: "Mantenha pelo menos um administrador ativo." } as const;
        }
      }
      const changedAccess = input.role !== accountRole(old) || email !== old.email || input.active === old.disabled;
      const [user] = await tx.update(usersTable).set({
        email, firstName: input.firstName.trim(), lastName: input.lastName.trim(), role: input.role,
        disabled: !input.active, credentialVersion: old.credentialVersion + (changedAccess ? 1 : 0), updatedAt: new Date(),
      }).where(eq(usersTable.id, old.id)).returning();
      await activity("Conta de usuário atualizada", "Dados e permissões revisados pela administração.", "users", old.id, tx);
      return { user: user! };
    });
    if (outcome.status !== undefined) { res.status(outcome.status).json({ error: outcome.error }); return; }
    res.json(publicAccount(outcome.user));
  } catch (error) {
    if (duplicate(error)) { res.status(409).json({ error: "Já existe uma conta com este e-mail." }); return; }
    throw error;
  }
});
router.post("/users/:userId/password", async (req, res): Promise<void> => {
  const parsed = ResetUserPasswordBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "A senha temporária precisa ter entre 12 e 128 caracteres." }); return; }
  if (req.params.userId === req.user!.id) {
    res.status(409).json({ error: "Para sua própria conta, use a opção Alterar minha senha." }); return;
  }
  const passwordHash = await hashPassword(parsed.data.password);
  const user = await db.transaction(async tx => {
    await tx.execute(lock);
    const [updated] = await tx.update(usersTable).set({
      passwordHash, mustChangePassword: true, credentialVersion: sql`${usersTable.credentialVersion} + 1`, updatedAt: new Date(),
    }).where(eq(usersTable.id, req.params.userId)).returning();
    if (updated) await activity("Senha de usuário redefinida", "Sessões anteriores encerradas. Troca obrigatória no próximo acesso.", "users", updated.id, tx);
    return updated;
  });
  if (!user) { res.status(404).json({ error: "Usuário não encontrado." }); return; }
  res.json(publicAccount(user));
});
export default router;
