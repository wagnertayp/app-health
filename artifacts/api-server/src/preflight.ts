import { validateProductionConfig } from "./lib/production-config";
import { verifyExternalGcsAccess } from "./lib/external-gcs";

try {
  if (process.env.DEPLOYMENT_TARGET !== "heroku" && !process.env.DYNO && !process.env.HEROKU_APP_NAME) {
    throw new Error("O preflight da release só pode ser executado dentro da Heroku.");
  }
  validateProductionConfig();
  await verifyExternalGcsAccess();
  process.stdout.write("Configuração de produção validada; segredos não foram exibidos.\n");
} catch (error) {
  process.stderr.write(error instanceof Error ? `${error.message}\n` : "Configuração de produção inválida.\n");
  process.exitCode = 1;
}
