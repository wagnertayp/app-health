import app from "./app";
import { logger } from "./lib/logger";
import { startDemoSweeper, stopDemoSweeper } from "./lib/arena-demos";
import { startOffice, stopOffice } from "./lib/arena-office";
import { pool } from "@workspace/db";
import { validateProductionConfig } from "./lib/production-config";

validateProductionConfig();

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error("PORT precisa ser um número inteiro de porta válido.");
}

const server = app.listen(port, "0.0.0.0", (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  if (process.env.BACKGROUND_JOBS_ENABLED !== "false") {
    startDemoSweeper();
    startOffice();
  }
});

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  logger.info("Encerrando servidor e conexões com segurança");
  stopDemoSweeper();
  stopOffice();
  const deadline = setTimeout(() => process.exit(1), 25_000);
  deadline.unref();
  server.close(() => {
    void pool.end().then(() => {
      clearTimeout(deadline);
      process.exit(0);
    }).catch(() => process.exit(1));
  });
  server.closeIdleConnections();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
