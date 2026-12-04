import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosReportController } from "../../controllers/pos/report.controller.js";

const router = express.Router();

router.get(
  "/report",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosReportController.getReport,
);

export default router;
