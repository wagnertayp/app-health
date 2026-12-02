import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const workspaceRoot = fileURLToPath(new URL("../../", import.meta.url));
const probe = createServer();
probe.listen(0, "127.0.0.1");
await once(probe, "listening");
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));

const child = spawn(process.execPath, [resolve(workspaceRoot, "artifacts/api-server/dist/index.mjs")], {
  cwd: workspaceRoot,
  env: {
    PATH: process.env.PATH || "",
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://octo-smoke:local-only@127.0.0.1:9/octo",
    PORT: String(port),
    SERVE_WEB: "true",
    BACKGROUND_JOBS_ENABLED: "false",
    AUTH_DRIVER: "local",
  },
  stdio: ["ignore", "pipe", "pipe"],
});
let output = "";
child.stdout.setEncoding("utf8").on("data", chunk => { output += chunk; });
child.stderr.setEncoding("utf8").on("data", chunk => { output += chunk; });
const base = `http://127.0.0.1:${port}`;
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error(`Production server exited before opening its port. ${output.slice(-1500)}`);
    try {
      const response = await fetch(`${base}/api/healthz`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(100);
  }
  assert.equal(ready, true, `Production API did not start. ${output.slice(-1500)}`);
  const page = await fetch(`${base}/agentes/arena`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<div id="root">/);
  const missingAsset = await fetch(`${base}/assets/file-that-does-not-exist.js`);
  assert.equal(missingAsset.status, 404);
  process.stdout.write("Smoke de produção: API saudável, rota SPA e ativos ausentes verificados.\n");
} finally {
  const exited = child.exitCode !== null || child.signalCode !== null;
  if (!exited) {
    const onExit = once(child, "exit");
    child.kill("SIGTERM");
    const stopped = await Promise.race([onExit.then(() => true), delay(5000).then(() => false)]);
    if (!stopped) child.kill("SIGKILL");
  }
}
