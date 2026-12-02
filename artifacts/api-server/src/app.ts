import express, { type Express, type ErrorRequestHandler } from "express";
import pinoHttp from "pino-http";
import router from "./routes";
import cookieParser from "cookie-parser";
import { authMiddleware } from "./middlewares/authMiddleware";
import { logger } from "./lib/logger";
import evolutionWebhookRouter from "./routes/evolution-webhook";
import demoWebhookRouter from "./routes/demo-webhook";
import { redactWebhookTokenFromUrl } from "./lib/agent-security";
import { mountProductionWeb } from "./lib/serve-web";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url ? redactWebhookTokenFromUrl(req.url) : undefined,
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.disable("x-powered-by");
app.set("trust proxy", process.env.DEPLOYMENT_TARGET === "heroku" ? 1 : false);
mountProductionWeb(app);
app.use(cookieParser());
app.use("/api/webhooks/evolution", express.json({ limit: "18mb" }), evolutionWebhookRouter);
app.use("/api/webhooks/demo", express.json({ limit: "18mb" }), demoWebhookRouter);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(authMiddleware);
app.use((req, res, next) => {
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers.origin) {
    const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0]!.trim();
    if (req.headers.origin !== `https://${host}` && req.headers.origin !== `http://${host}`) {
      res.status(403).json({ error: "Origem da solicitação não autorizada." }); return;
    }
  }
  next();
});

app.use("/api", router);
const handleError: ErrorRequestHandler = (err, req, res, _next) => {
  req.log.error({ err }, "Request failed");
  if (res.headersSent) return;
  if (err instanceof SyntaxError) {
    res.status(400).json({ error: "O conteúdo da solicitação é inválido." });
    return;
  }
  res.status(500).json({ error: "Não foi possível concluir a operação. Tente novamente." });
};
app.use(handleError);

export default app;
