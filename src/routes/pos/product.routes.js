import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosProductController } from "../../controllers/pos/product.controller.js";

const router = express.Router();

router.get(
  "/low-stock",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosProductController.listLowStock,
);
router.get(
  "/top-selling",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosProductController.listTopSelling,
);
router.get(
  "/search",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosProductController.searchByName,
);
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
