import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosOrderController } from "../../controllers/pos/order.controller.js";

const router = express.Router();

router.patch(
  "/:order_id/status",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosOrderController.updateOrderStatus,
);

export default router;
