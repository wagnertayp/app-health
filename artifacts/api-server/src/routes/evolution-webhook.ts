import { Router, type IRouter } from "express";
import { getAgent, getProviderConfig, agentScopeKey } from "../lib/agent-config";
import { matchesWebhookToken } from "../lib/agent-security";
import { normalizeEvolutionEvent, processEvolutionMessage } from "../lib/agent-messaging";
import { isUuid } from "../lib/healthfy-store";

const router: IRouter = Router();

router.post("/:agentId/:token", async (req, res): Promise<void> => {
  const { agentId, token } = req.params;
  if (!isUuid(agentId) || !token || token.length > 100) {
    res.sendStatus(404);
    return;
  }
  const provider = await getProviderConfig(agentScopeKey(agentId), "evolution");
  const expectedHash = typeof provider.webhookTokenHash === "string" ? provider.webhookTokenHash : "";
  if (!expectedHash || !matchesWebhookToken(token, expectedHash)) {
    res.sendStatus(401);
    return;
  }
  if (!await getAgent(agentId)) {
    res.sendStatus(404);
    return;
  }
  try {
    const event = normalizeEvolutionEvent(req.body);
    if (!event || event.fromMe || event.contactId.endsWith("@g.us")) {
      res.status(202).json({ accepted: true, status: "ignored" });
      return;
    }
    const status = await processEvolutionMessage(agentId, req.body);
    res.status(202).json({ accepted: true, status });
  } catch (error) {
    req.log.error(
      { agentId, error: error instanceof Error ? error.message.slice(0, 300) : "unknown" },
      "Evolution webhook processing failed",
    );
    res.status(500).json({ error: "Falha ao processar a mensagem. A Evolution API pode tentar novamente." });
  }
});

export default router;
