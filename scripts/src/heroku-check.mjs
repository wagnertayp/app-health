import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPairSync } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
const requireApi = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
const express = requireApi("express");
import { applyMigrations } from "../../lib/db/scripts/migrate.mjs";
import { databaseConfig } from "../../lib/db/src/connection.ts";
import { externalGcsConfig, verifyExternalGcsAccess } from "../../artifacts/api-server/src/lib/external-gcs.ts";
import { validateProductionConfig } from "../../artifacts/api-server/src/lib/production-config.ts";
import { mountProductionWeb } from "../../artifacts/api-server/src/lib/serve-web.ts";

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const serviceAccount = JSON.stringify({
  type: "service_account", project_id: "octo-test", client_email: "octo-test@octo-test.iam.gserviceaccount.com",
  private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
});
const env = {
  DEPLOYMENT_TARGET: "heroku", SERVE_WEB: "true", AUTH_DRIVER: "local", OBJECT_STORAGE_DRIVER: "gcs",
  AGENT_CREDENTIALS_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  DATABASE_URL: "postgresql://octo:placeholder@ep-example-pooler.us-east-2.aws.neon.tech/octo?sslmode=require",
  MIGRATION_DATABASE_URL: "postgresql://octo:placeholder@ep-example.us-east-2.aws.neon.tech/octo?sslmode=require",
  APP_BASE_URL: "https://octo.example.com", GCS_BUCKET: "octo-test-files", GCS_SERVICE_ACCOUNT_JSON: serviceAccount,
};
test("Neon SSL is enforced and pooled/direct endpoints must refer to one database", () => {
  assert.equal(new URL(databaseConfig(env).connectionString).searchParams.get("sslmode"), "verify-full");
  assert.equal(new URL(databaseConfig(env).migrationConnectionString).searchParams.get("sslmode"), "verify-full");
  assert.throws(() => databaseConfig({ ...env, MIGRATION_DATABASE_URL: "postgresql://other:x@ep-wrong-pooler.us-east-2.aws.neon.tech/octo" }), /mesmo banco/i);
  assert.throws(() => databaseConfig({ ...env, DATABASE_URL: "not-a-connection-string" }), /inválida/i);
  assert.equal("placeholder", new URL(databaseConfig(env).connectionString).password);
});
test("external private bucket path and service-account key are validated", () => {
  assert.equal(externalGcsConfig(env).bucket, "octo-test-files");
  assert.equal(externalGcsConfig(env).prefix, "private");
  assert.throws(() => externalGcsConfig({ ...env, GCS_BUCKET: "gs://not-a-bucket/private" }), /bucket/i);
  assert.throws(() => externalGcsConfig({ ...env, GCS_SERVICE_ACCOUNT_JSON: '{"type":"service_account"}' }), /não é uma credencial/i);
  assert.throws(() => externalGcsConfig({ ...env, GCS_SERVICE_ACCOUNT_JSON: JSON.stringify({ type: "service_account", project_id: "x", client_email: "x@x.gserviceaccount.com", private_key: "invalid" }) }), /chave privada/i);
});
test("GCS access preflight only checks for one existing object and does not mutate the bucket", async () => {
  const checked = [];
  await verifyExternalGcsAccess({
    bucket(name) {
      return { file(path) { return { async exists() { checked.push(`${name}/${path}`); return [false]; } }; } };
    },
  }, env);
  assert.deepEqual(checked, ["octo-test-files/private/.octo-access-check"]);
  await assert.rejects(verifyExternalGcsAccess({
    bucket() { return { file() { return { async exists() { throw new Error("private transport information"); } }; } }; },
  }, env), /não consegue ler o bucket privado/i);
});
test("Heroku preflight rejects Replit-only filesystems, unsafe URLs and weak encryption keys", () => {
  assert.doesNotThrow(() => validateProductionConfig(env));
  assert.throws(() => validateProductionConfig({ ...env, OBJECT_STORAGE_DRIVER: "local" }), /seriam perdidos/i);
  assert.throws(() => validateProductionConfig({ ...env, APP_BASE_URL: "http://octo.example.com" }), /origem HTTPS final/i);
  assert.throws(() => validateProductionConfig({ ...env, EVOLUTION_PUBLIC_BASE_URL: "https://different.example.com" }), /mesma de APP_BASE_URL/i);
  assert.throws(() => validateProductionConfig({ ...env, AGENT_CREDENTIALS_ENCRYPTION_KEY: "too-short" }), /32 bytes Base64/i);
  assert.throws(() => validateProductionConfig({ ...env, DEPLOYMENT_TARGET: undefined, DYNO: "web.1" }), /DEPLOYMENT_TARGET=heroku/i);
  assert.doesNotThrow(() => validateProductionConfig({ NODE_ENV: "development" }));
});
test("Heroku preflight lists all missing deployment variables without exposing their values", () => {
  assert.throws(() => validateProductionConfig({
    DYNO: "release.1",
    DEPLOYMENT_TARGET: undefined,
    AUTH_DRIVER: undefined,
    SERVE_WEB: undefined,
    OBJECT_STORAGE_DRIVER: undefined,
    AGENT_CREDENTIALS_ENCRYPTION_KEY: undefined,
    APP_BASE_URL: undefined,
    DATABASE_URL: undefined,
    GCS_BUCKET: undefined,
    GCS_SERVICE_ACCOUNT_JSON: undefined,
  }), error => {
    const message = error.message;
    for (const name of ["DEPLOYMENT_TARGET", "AUTH_DRIVER", "SERVE_WEB", "OBJECT_STORAGE_DRIVER", "AGENT_CREDENTIALS_ENCRYPTION_KEY", "APP_BASE_URL", "DATABASE_URL", "GCS_BUCKET", "GCS_SERVICE_ACCOUNT_JSON"]) {
      assert.ok(message.includes(name), `missing item: ${name}`);
    }
    assert.doesNotMatch(message, /placeholder|octo-test|private_key/i);
    return true;
  });
});
test("Heroku Procfile sets the platform target in both release and web processes", async () => {
  const procfile = await readFile(new URL("../../Procfile", import.meta.url), "utf8");
  assert.match(procfile, /^release:\s+DEPLOYMENT_TARGET=heroku node scripts\/src\/heroku-release\.mjs$/m);
  assert.match(procfile, /^web:\s+DEPLOYMENT_TARGET=heroku node artifacts\/api-server\/dist\/index\.mjs$/m);
});
test("versioned schema migration is applied atomically, verified by checksum, and refuses unknown populated databases", async () => {
  const journal = JSON.parse(await readFile(new URL("../../lib/db/migrations/meta/_journal.json", import.meta.url), "utf8"));
  const versions = new Map();
  const appliedSql = [];
  let existingDatabase = false;
  const client = { async query(statement, parameters = []) {
    const query = String(statement);
    appliedSql.push(query);
    if (query.startsWith("SELECT checksum FROM octo_schema_migrations")) {
      const checksum = versions.get(parameters[0]);
      return { rowCount: checksum ? 1 : 0, rows: checksum ? [{ checksum }] : [] };
    }
    if (query.startsWith("SELECT count(*)")) return { rows: [{ count: versions.size }] };
    if (query.startsWith("SELECT table_name FROM information_schema.tables")) return { rowCount: existingDatabase ? 1 : 0, rows: existingDatabase ? [{ table_name: "users" }] : [] };
    if (query.startsWith("INSERT INTO octo_schema_migrations")) {
      versions.set(parameters[0], parameters[1]); return { rowCount: 1, rows: [] };
    }
    return { rowCount: 0, rows: [] };
  } };
  await applyMigrations(client);
  assert.equal(versions.size, journal.entries.length);
  const migrationStatements = appliedSql.filter(query => /^\s*CREATE TABLE "healthfy_entities"/.test(query));
  assert.equal(migrationStatements.length, 1);
  const before = appliedSql.length;
  await applyMigrations(client);
  assert.equal(appliedSql.slice(before).some(query => /^\s*CREATE TABLE "healthfy_entities"/.test(query)), false);

  const populated = { ...client, query: async (statement, parameters = []) => {
    const query = String(statement);
    if (query.startsWith("SELECT checksum FROM octo_schema_migrations")) return { rowCount: 0, rows: [] };
    if (query.startsWith("SELECT count(*)")) return { rows: [{ count: 0 }] };
    if (query.startsWith("SELECT table_name FROM information_schema.tables")) return { rowCount: 1, rows: [{ table_name: "octo_meetings" }] };
    if (query.startsWith("INSERT INTO octo_schema_migrations")) return { rowCount: 1, rows: [] };
    return client.query(query, parameters);
  } };
  await assert.rejects(applyMigrations(populated), /banco já contém dados sem histórico/i);
  assert.ok(appliedSql.includes("ROLLBACK"));
  assert.ok(!existingDatabase, "the check does not change the existing database");
});
test("single-process web serves SPA routes and assets, but leaves API paths to Express", async () => {
  const directory = await mkdtemp(join(tmpdir(), "octo-heroku-web-"));
  const app = express();
  const previous = process.env.SERVE_WEB;
  process.env.SERVE_WEB = "true";
  await mkdir(join(directory, "assets"));
  await writeFile(join(directory, "index.html"), "<!doctype html><title>Octo smoke test</title>");
  await writeFile(join(directory, "assets", "app.abc.js"), "window.__octo = true;");
  app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
  mountProductionWeb(app, directory);
  const server = await new Promise(resolve => { const result = app.listen(0, "127.0.0.1", () => resolve(result)); });
  const address = server.address();
  try {
    const base = `http://127.0.0.1:${address.port}`;
    const page = await fetch(`${base}/agentes/arena`);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("cache-control"), /no-store/);
    assert.match(await page.text(), /Octo smoke test/);
    const asset = await fetch(`${base}/assets/app.abc.js`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("cache-control"), /immutable/);
    assert.equal(await (await fetch(`${base}/api/healthz`)).json().then(value => value.status), "ok");
    assert.equal((await fetch(`${base}/assets/missing.js`)).status, 404);
    assert.equal((await fetch(`${base}/clientes`, { method: "POST" })).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
    if (previous === undefined) delete process.env.SERVE_WEB;
    else process.env.SERVE_WEB = previous;
  }
});
