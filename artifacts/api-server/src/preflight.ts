import { validateProductionConfig } from "./lib/production-config";

try {
  if (process.env.DEPLOYMENT_TARGET !== "heroku") throw new Error("Configure DEPLOYMENT_TARGET=heroku antes de preparar a release.");
  validateProductionConfig();
  process.stdout.write("Configuração de produção validada; segredos não foram exibidos.\n");
} catch (error) {
  process.stderr.write(error instanceof Error ? `${error.message}\n` : "Configuração de produção inválida.\n");
  process.exitCode = 1;
}
