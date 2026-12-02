import { Router, type IRouter } from "express";
import healthRouter from "./health";
import catalogRouter from "./catalog";
import invoiceRouter from "./invoices";
import recordsRouter from "./records";
import overviewRouter from "./overview";
import authRouter from "./auth";
import storageRouter from "./storage";
import customerEntriesRouter from "./customer-entries";
import agentsRouter from "./agents";
import bookingRouter from "./booking";
import octoVoiceRouter from "./octo-voice";
import arenaRouter from "./arena";
import arenaOfficeRouter from "./arena-office";
import arenaDemosRouter from "./arena-demos";
import publicDemosRouter from "./public-demos";
import { meetingsRouter, publicMeetingsRouter } from "./meetings";
import usersRouter from "./users";
import { requireAuthenticated, requireOperationalAccess } from "../middlewares/authMiddleware";

const router: IRouter = Router();

router.use(healthRouter);
router.all(/^\/checkout(?:\/.*)?$/, (_req, res) => {
  res.status(410).json({ error: "Este endereço de compra não está mais disponível." });
});
router.use(authRouter);
router.use(storageRouter);
router.use(bookingRouter);
router.use(publicDemosRouter);
router.use(publicMeetingsRouter);
router.use(requireAuthenticated);
router.use(requireOperationalAccess);
router.use(usersRouter);
router.use(customerEntriesRouter);
router.use(catalogRouter);
router.use(invoiceRouter);
router.use(recordsRouter);
router.use(overviewRouter);
router.use(agentsRouter);
router.use(octoVoiceRouter);
router.use(arenaRouter);
router.use(arenaOfficeRouter);
router.use(arenaDemosRouter);
router.use(meetingsRouter);

export default router;
