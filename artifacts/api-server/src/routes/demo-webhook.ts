import { Router, type IRouter } from "express";
import { processDemoWebhook } from "../lib/arena-demos";
import { isUuid } from "../lib/healthfy-store";

/** Evolution delivers messages for demo instances here. The path token is checked against a stored hash. */
const router: IRouter = Router();

router.post("/:demoId/:token", async (req, res): Promise<void> => {
  const { demoId, token } = req.params;
  if (!isUuid(demoId) || !token || token.length > 100) { res.sendStatus(404); return; }
  try {
    const result = await processDemoWebhook(demoId, token, req.body);
    if (result.code === 401) { res.sendStatus(401); return; }
    res.status(result.code).json({ accepted: true, status: result.status });
  } catch (error) {
    req.log.error({ demoId, error: error instanceof Error ? error.message.slice(0, 300) : "unknown" }, "demo webhook failed");
    res.status(500).json({ error: "Falha ao processar a mensagem. A Evolution API pode tentar novamente." });
  }
});

export default router;
