import express, { type Express } from "express";
import { existsSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Production is bundled into api-server/dist/index.mjs; keep the sibling web path relative to that entry point.
export function mountProductionWeb(app: Express, directory = fileURLToPath(new URL("../../healthfy-admin/dist/public/", import.meta.url))) {
  if (process.env.SERVE_WEB !== "true") return;
  const index = join(directory, "index.html");
  if (!existsSync(index)) throw new Error("Interface de produção não encontrada. Execute o build antes de iniciar a aplicação.");
  const serve = express.static(directory, {
    index: false,
    setHeaders(res, file) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", file.includes("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
    },
  });
  app.use((req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/") || !["GET", "HEAD"].includes(req.method)) { next(); return; }
    serve(req, res, error => {
      if (error) { next(error); return; }
      if (extname(req.path) || req.path.startsWith("/assets/") || !req.accepts("html")) {
        res.sendStatus(404); return;
      }
      res.setHeader("Cache-Control", "no-store");
      res.sendFile(index);
    });
  });
}
