import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { OrderController } from "../../controllers/vendor/index.js";
import { PosStoreController } from "../../controllers/pos/store.controller.js";

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));

router.get("/orders", OrderController.listOrders);
router.get("/store", PosStoreController.getStores);

export default router;
