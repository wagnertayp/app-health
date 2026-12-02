import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Power, ShieldCheck, UserPlus, Users2 } from "lucide-react";
import {
  getListUserAccountsQueryKey, useCreateUserAccount, useListUserAccounts, useResetUserPassword, useUpdateUserAccount,
  type UserAccount, type UserRole,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Confirm, EmptyState, ErrorState, Field, LoadingRows, Notice, PageHeader, Panel, Pill, SearchBox, Segmented, Stat, TableWrap, Td, Th } from "@/components/kit";
import { useSession } from "@/components/auth-gate";
import { useToast } from "@/hooks/use-toast";
import { errMsg, fmtDate, initials, usePageMeta } from "@/lib/format";
import { PASSWORD_MAX, PASSWORD_MIN, ROLE_HINT, ROLE_LABEL, VALID_ROLES } from "@/lib/roles";

type Form = { email: string; firstName: string; lastName: string; role: UserRole; active: boolean };
const EMPTY: Form = { email: "", firstName: "", lastName: "", role: "collaborator", active: true };
const roleTone = { admin: "ink", collaborator: "blue", intern: "amber" } as const;
const SECURE_NOTE = "O OCTO não envia e-mails. Compartilhe o e-mail e a senha temporária com a pessoa por um canal seguro (pessoalmente ou mensagem privada). No primeiro acesso ela será obrigada a criar uma senha própria.";

const fullName = (u: UserAccount) => [u.firstName, u.lastName].filter(Boolean).join(" ") || u.email || "Sem nome";

function PasswordPair({ pw, setPw, confirm, setConfirm }: { pw: string; setPw: (v: string) => void; confirm: string; setConfirm: (v: string) => void }) {
  return (
    <>
      <Field label="Senha temporária *" hint={<span className="num">{pw.length}/{PASSWORD_MIN} caracteres mínimos</span>}>
        <input className="field" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={pw} onChange={(e) => setPw(e.target.value)} data-testid="input-temp-password" />
      </Field>
      <Field label="Confirmar senha *" hint={confirm && confirm !== pw ? <span className="text-destructive">As senhas não conferem.</span> : undefined}>
        <input className="field" type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={confirm} onChange={(e) => setConfirm(e.target.value)} data-testid="input-temp-password-confirm" />
      </Field>
    </>
  );
}

function checkPw(pw: string, confirm: string) {
  if (pw.length < PASSWORD_MIN) return `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`;
  if (pw.length > PASSWORD_MAX) return `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`;
  if (pw !== confirm) return "A confirmação não confere com a senha.";
  return "";
}

function UserDialog({ open, onOpenChange, user, selfId }: { open: boolean; onOpenChange: (o: boolean) => void; user: UserAccount | null; selfId: string }) {
  const [f, setF] = useState<Form>(EMPTY);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const create = useCreateUserAccount();
  const update = useUpdateUserAccount();
  const qc = useQueryClient();
  const { toast } = useToast();
  const isSelf = !!user && user.id === selfId;
  useEffect(() => {
    if (!open) { setPw(""); setConfirm(""); return; }
    setErr("");
    setF(user ? { email: user.email ?? "", firstName: user.firstName ?? "", lastName: user.lastName ?? "", role: user.role ?? "collaborator", active: user.active } : EMPTY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id]);
  const pending = create.isPending || update.isPending;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    const data = { ...f, email: f.email.trim(), firstName: f.firstName.trim(), lastName: f.lastName.trim() };
    if (!data.firstName) return setErr("Informe o nome.");
    if (!/^\S+@\S+\.\S+$/.test(data.email)) return setErr("Informe um e-mail válido.");
    const done = () => { void qc.invalidateQueries({ queryKey: getListUserAccountsQueryKey() }); };
    if (user) {
      update.mutate({ userId: user.id, data }, {
        onSuccess: () => { done(); toast({ title: "Conta atualizada", description: `${data.firstName} · ${ROLE_LABEL[data.role]}${data.active ? "" : " · desativada"}` }); onOpenChange(false); },
        onError: (x) => setErr(errMsg(x)),
      });
    } else {
      const p = checkPw(pw, confirm);
      if (p) return setErr(p);
      create.mutate({ data: { ...data, password: pw } }, {
        onSuccess: () => { setPw(""); setConfirm(""); done(); toast({ title: "Conta criada", description: "Entregue as credenciais por um canal seguro. A troca de senha será exigida no primeiro acesso." }); onOpenChange(false); },
        onError: (x) => { setErr(errMsg(x)); },
      });
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{user ? "Editar conta" : "Nova conta"}</DialogTitle>
          {isSelf && <DialogDescription>Esta é a sua conta: e-mail, perfil e status não podem ser alterados por você.</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2" data-testid="form-user" noValidate>
          <Field label="Nome *"><input className="field" maxLength={100} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} data-testid="input-user-first-name" /></Field>
          <Field label="Sobrenome"><input className="field" maxLength={100} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} data-testid="input-user-last-name" /></Field>
          <Field label="E-mail de acesso *" className="sm:col-span-2"><input className="field" type="email" autoComplete="off" maxLength={254} disabled={isSelf} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="input-user-email" /></Field>
          <fieldset className="sm:col-span-2" disabled={isSelf}>
            <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Perfil de acesso</legend>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup">
              {VALID_ROLES.map((r) => (
                <button key={r} type="button" role="radio" aria-checked={f.role === r} onClick={() => setF({ ...f, role: r })}
                  className={`rounded-lg border p-3 text-left transition-colors disabled:opacity-60 ${f.role === r ? "border-[hsl(var(--ring))] bg-accent" : "bg-card hover:bg-muted"}`} data-testid={`radio-role-${r}`}>
                  <div className="text-sm font-semibold">{ROLE_LABEL[r]}</div>
                  <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{ROLE_HINT[r]}</p>
                </button>
              ))}
            </div>
          </fieldset>
          {user && (
            <label className={`flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2 ${isSelf ? "opacity-60" : ""}`}>
              <span><span className="block text-sm font-medium">Conta ativa</span><span className="font-description text-xs text-muted-foreground">Contas desativadas não conseguem entrar. Nada é excluído.</span></span>
              <input type="checkbox" className="h-5 w-5 accent-[hsl(var(--ring))]" disabled={isSelf} checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} data-testid="checkbox-user-active" />
            </label>
          )}
          {!user && <PasswordPair pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />}
          {!user && <div className="sm:col-span-2"><Notice icon={KeyRound} title="Sem envio automático">{SECURE_NOTE}</Notice></div>}
          {err && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive sm:col-span-2" data-testid="text-user-error">{err}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={pending} data-testid="button-save-user">{pending ? "Salvando..." : user ? "Salvar alterações" : "Criar conta"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetDialog({ user, onClose }: { user: UserAccount | null; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState("");
  const reset = useResetUserPassword();
  const qc = useQueryClient();
  const { toast } = useToast();
  useEffect(() => { setPw(""); setConfirm(""); setErr(""); }, [user?.id]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const p = checkPw(pw, confirm);
    if (p) return setErr(p);
    reset.mutate({ userId: user.id, data: { password: pw } }, {
      onSuccess: () => { setPw(""); setConfirm(""); void qc.invalidateQueries({ queryKey: getListUserAccountsQueryKey() }); toast({ title: "Senha redefinida", description: `${fullName(user)} precisará criar uma nova senha ao entrar.` }); onClose(); },
      onError: (x) => setErr(errMsg(x)),
    });
  };
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && !reset.isPending && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Redefinir senha</DialogTitle>
          <DialogDescription>{user ? `${fullName(user)} · ${user.email ?? ""}` : ""}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3" data-testid="form-reset-password" noValidate>
          <PasswordPair pw={pw} setPw={setPw} confirm={confirm} setConfirm={setConfirm} />
          <Notice icon={KeyRound} title="Compartilhe com segurança">{SECURE_NOTE}</Notice>
          {err && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive" data-testid="text-reset-error">{err}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={reset.isPending} onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={reset.isPending} data-testid="button-confirm-reset">{reset.isPending ? "Redefinindo..." : "Redefinir senha"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Usuarios() {
  usePageMeta("Usuários", "Contas e perfis de acesso.");
  const session = useSession();
  const selfId = session?.id ?? "";
  const users = useListUserAccounts({ query: { queryKey: getListUserAccountsQueryKey(), refetchInterval: 45_000, refetchOnWindowFocus: true } });
  const update = useUpdateUserAccount();
  const qc = useQueryClient();
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive" | "pending">("all");
  const [edit, setEdit] = useState<UserAccount | null>(null);
  const [open, setOpen] = useState(false);
  const [resetFor, setResetFor] = useState<UserAccount | null>(null);
  const [toggle, setToggle] = useState<UserAccount | null>(null);

  const all = useMemo(() => [...(users.data ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || fullName(a).localeCompare(fullName(b))), [users.data]);
  const rows = all.filter((u) => (filter === "all" || (filter === "active" ? u.active : filter === "inactive" ? !u.active : u.mustChangePassword && u.active))
    && (!q || `${fullName(u)} ${u.email ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  const activeAdmins = all.filter((u) => u.active && u.role === "admin").length;

  const doToggle = () => {
    const u = toggle;
    if (!u || !u.role) return;
    update.mutate({ userId: u.id, data: { email: u.email ?? "", firstName: u.firstName ?? "", lastName: u.lastName ?? "", role: u.role, active: !u.active } }, {
      onSuccess: () => { void qc.invalidateQueries({ queryKey: getListUserAccountsQueryKey() }); toast({ title: u.active ? "Conta desativada" : "Conta reativada", description: fullName(u) }); setToggle(null); },
      onError: (x) => { toast({ title: "Não foi possível alterar o status", description: errMsg(x), variant: "destructive" }); setToggle(null); },
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Usuários" actions={<Button onClick={() => { setEdit(null); setOpen(true); }} data-testid="button-new-user"><UserPlus className="mr-1.5 h-4 w-4" />Nova conta</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Contas ativas" icon={Users2} value={users.isLoading ? "—" : all.filter((u) => u.active).length} testId="stat-users-active" />
        <Stat label="Administradores" icon={ShieldCheck} value={users.isLoading ? "—" : activeAdmins} testId="stat-users-admins" />
        <Stat label="Aguardando 1º acesso" icon={KeyRound} value={users.isLoading ? "—" : all.filter((u) => u.active && u.mustChangePassword).length} testId="stat-users-pending" />
        <Stat label="Desativadas" icon={Power} value={users.isLoading ? "—" : all.filter((u) => !u.active).length} testId="stat-users-inactive" />
      </div>
      <Panel title={<Segmented testId="filter-users" value={filter} onChange={setFilter} options={[{ value: "all", label: "Todas" }, { value: "active", label: "Ativas" }, { value: "pending", label: "1º acesso" }, { value: "inactive", label: "Desativadas" }]} />} actions={<div className="w-56"><SearchBox value={q} onChange={setQ} placeholder="Nome ou e-mail..." /></div>}>
        {users.isLoading ? <LoadingRows rows={5} /> : users.isError ? <ErrorState error={users.error} onRetry={() => users.refetch()} /> : rows.length === 0 ? (
          <EmptyState icon={Users2} title={all.length ? "Nenhuma conta encontrada" : "Nenhuma conta cadastrada"} body={all.length ? "Ajuste a busca ou o filtro." : "Crie contas para colaboradores e estagiários. Não há cadastro público."}
            action={!all.length ? <Button size="sm" onClick={() => { setEdit(null); setOpen(true); }}>Criar conta</Button> : undefined} />
        ) : (
          <TableWrap>
            <thead className="border-b bg-muted/40"><tr><Th>Pessoa</Th><Th>Perfil</Th><Th>Status</Th><Th>Criada em</Th><Th className="text-right">Ações</Th></tr></thead>
            <tbody>{rows.map((u) => {
              const self = u.id === selfId;
              return (
                <tr key={u.id} className={`border-b last:border-0 ${u.active ? "" : "bg-muted/30 text-muted-foreground"}`} data-testid={`row-user-${u.id}`}>
                  <Td><div className="flex items-center gap-3">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${u.active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{initials(fullName(u))}</div>
                    <div className="min-w-0"><div className="truncate font-medium text-foreground" data-testid={`text-user-name-${u.id}`}>{fullName(u)}{self && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(você)</span>}</div><div className="font-description truncate text-xs text-muted-foreground">{u.email ?? "—"}</div></div>
                  </div></Td>
                  <Td>{u.role ? <Pill tone={roleTone[u.role]}>{ROLE_LABEL[u.role]}</Pill> : <Pill tone="red">Sem perfil</Pill>}</Td>
                  <Td><div className="flex flex-wrap gap-1" data-testid={`status-user-${u.id}`}>
                    <Pill tone={u.active ? "green" : "neutral"}>{u.active ? "Ativa" : "Desativada"}</Pill>
                    {u.active && u.mustChangePassword && <Pill tone="amber">Troca de senha pendente</Pill>}
                  </div></Td>
                  <Td className="num text-xs">{fmtDate(u.createdAt)}</Td>
                  <Td className="text-right"><span className="inline-flex gap-1">
                    <Button size="sm" variant="ghost" onClick={() => { setEdit(u); setOpen(true); }} aria-label={`Editar ${fullName(u)}`} data-testid={`button-edit-user-${u.id}`}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" disabled={self} title={self ? "Use Minha conta para trocar sua senha" : undefined} onClick={() => setResetFor(u)} aria-label={`Redefinir senha de ${fullName(u)}`} data-testid={`button-reset-user-${u.id}`}><KeyRound className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" disabled={self || !u.role} className={u.active ? "text-destructive" : ""} onClick={() => setToggle(u)} data-testid={`button-toggle-user-${u.id}`}><Power className="mr-1 h-3.5 w-3.5" />{u.active ? "Desativar" : "Reativar"}</Button>
                  </span></Td>
                </tr>
              );
            })}</tbody>
          </TableWrap>
        )}
      </Panel>
      <UserDialog open={open} onOpenChange={setOpen} user={edit} selfId={selfId} />
      <ResetDialog user={resetFor} onClose={() => setResetFor(null)} />
      <Confirm open={!!toggle} onOpenChange={(o) => !o && setToggle(null)}
        title={toggle?.active ? "Desativar conta?" : "Reativar conta?"}
        body={toggle?.active ? `${toggle ? fullName(toggle) : ""} perderá o acesso imediatamente. Registros criados pela pessoa são mantidos.` : `${toggle ? fullName(toggle) : ""} voltará a entrar com a senha atual.`}
        confirmLabel={update.isPending ? "Salvando..." : toggle?.active ? "Desativar" : "Reativar"} destructive={!!toggle?.active} onConfirm={doToggle} />
    </div>
  );
}
