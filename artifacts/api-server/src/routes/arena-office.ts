import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { arenaOfficeTasksTable, arenaEventsTable, db } from "@workspace/db";
import { GetArenaOfficeResponse, UpdateArenaOfficeBody, UpdateArenaOfficeTaskBody, UpdateArenaOfficeTaskParams, UpdateArenaOfficeTaskResponse } from "@workspace/api-zod";
import { ArenaError } from "../lib/arena";
import { getOffice, runOffice, setOfficeAutonomy } from "../lib/arena-office";

const router: IRouter = Router();
router.get("/arena/office", async (_req, res): Promise<void> => { res.json(GetArenaOfficeResponse.parse(await getOffice())); });
router.put("/arena/office", async (req, res): Promise<void> => {
  const body = UpdateArenaOfficeBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Informe se o escritório pode agir automaticamente." }); return; }
  res.json(GetArenaOfficeResponse.parse(await setOfficeAutonomy(body.data.autonomous)));
});
router.post("/arena/office/run", async (_req, res): Promise<void> => {
  try { res.json(GetArenaOfficeResponse.parse(await runOffice(true))); }
  catch (error) { res.status(502).json({ error: error instanceof ArenaError ? error.message : "Não foi possível conferir o escritório." }); }
});
router.put("/arena/office/tasks/:taskId", async (req, res): Promise<void> => {
  const params = UpdateArenaOfficeTaskParams.safeParse(req.params);
  const body = UpdateArenaOfficeTaskBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Tarefa ou estado inválido." }); return; }
  const task = await db.transaction(async tx => {
    const [row] = await tx.update(arenaOfficeTasksTable).set({ status: body.data.status }).where(eq(arenaOfficeTasksTable.id, params.data.taskId)).returning();
    if (row) await tx.insert(arenaEventsTable).values({ agentKey: row.agentKey, type: "action", title: body.data.status === "done" ? "Tarefa concluída pela equipe" : "Tarefa reaberta pela equipe", detail: row.title });
    return row;
  });
  if (!task) { res.status(404).json({ error: "Tarefa não encontrada." }); return; }
  res.json(UpdateArenaOfficeTaskResponse.parse({ ...task, createdAt: task.createdAt.toISOString() }));
});
export default router;
