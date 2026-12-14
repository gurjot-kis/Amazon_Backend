import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosCartController } from "../../controllers/pos/cart.controller.js";

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));

router.get("/", PosCartController.getCart);
router.post("/items", PosCartController.addItem);
router.patch("/items/decrement", PosCartController.decrementItem);
router.delete("/items", PosCartController.removeItem);
router.delete("/", PosCartController.clearCart);

export default router;
