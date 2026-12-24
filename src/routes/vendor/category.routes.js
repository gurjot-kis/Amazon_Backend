import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { CategoryController } from "../../controllers/vendor/category.controller.js";

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));
router.get("/leaf", CategoryController.getLeafCategories);

export default router;
