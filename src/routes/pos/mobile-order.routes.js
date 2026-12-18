import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosOrderController } from "../../controllers/pos/order.controller.js";

const router = express.Router();

router.post(
  "/place",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosOrderController.placeMobileOrder,
);

export default router;
