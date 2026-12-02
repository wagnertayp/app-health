import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import pg from "pg";
import { databaseConfig } from "../src/connection.ts";

export async function bootstrapAdmin(client, env = process.env) {
  const allowed = (env.ADMIN_EMAILS || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('octo:user-administration'))");
    const { rows } = await client.query("SELECT id, email, role, disabled FROM users");
    const admins = rows.filter(row => !row.disabled && (row.role === "admin" || (row.role == null && allowed.includes(row.email?.toLowerCase()))));
    if (admins.length) { await client.query("COMMIT"); return false; }
    const email = (env.ADMIN_EMAIL || (allowed.length === 1 ? allowed[0] : "") || "").trim().toLowerCase();
    if (!email || !allowed.includes(email)) throw new Error("Defina ADMIN_EMAIL dentro de ADMIN_EMAILS para criar o primeiro administrador.");
    if (rows.some(row => row.email?.toLowerCase() === email)) throw new Error("A conta inicial já existe sem acesso administrativo ativo. Nenhuma permissão ou senha será restaurada automaticamente.");
    if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12 || env.ADMIN_PASSWORD.length > 128) throw new Error("ADMIN_PASSWORD precisa ter entre 12 e 128 caracteres para o primeiro acesso.");
    const salt = randomBytes(16);
    const key = await promisify(scryptCallback)(env.ADMIN_PASSWORD, salt, 64);
    const hash = `scrypt$${salt.toString("hex")}$${Buffer.from(key).toString("hex")}`;
    await client.query(`INSERT INTO users(email, first_name, last_name, password_hash, role, must_change_password)
      VALUES ($1, 'Administrador', '', $2, 'admin', true)`, [email, hash]);
    await client.query("COMMIT");
    return true;
  } catch (error) { await client.query("ROLLBACK"); throw error; }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = databaseConfig();
  const client = new pg.Client({ connectionString: config.migrationConnectionString, connectionTimeoutMillis: 15_000 });
  try {
    await client.connect();
    const created = await bootstrapAdmin(client);
    process.stdout.write(created ? "Administrador inicial criado; troca de senha obrigatória no primeiro acesso.\n" : "Administrador existente preservado, sem alteração de senha ou permissões.\n");
  } catch (error) {
    const safe = error instanceof Error && /ADMIN_|conta inicial/.test(error.message);
    process.stderr.write(safe ? `${error.message}\n` : "Falha ao preparar o administrador inicial. Confira conexão e configuração.\n");
    process.exitCode = 1;
  } finally { await client.end(); }
}
