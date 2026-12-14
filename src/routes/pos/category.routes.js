import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosCategoryController } from "../../controllers/pos/category.controller.js";

const router = express.Router();

router.get(
  "/list",
  authMiddleware,
  authorizeRoles(ROLES.VENDOR),
  PosCategoryController.listCategories,
);

export default router;
