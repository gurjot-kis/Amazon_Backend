import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosProductController } from "../../controllers/pos/product.controller.js";

const router = express.Router();

router.get(
  "/category/:categoryId",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosProductController.listByCategory,
);
router.get(
  "/:productId/details",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosProductController.getDetails,
);

export default router;
