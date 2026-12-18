import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosPaymentController } from "../../controllers/pos/payment.controller.js";

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));

router.post("/razorpay/order", PosPaymentController.createRazorpayOrder);
router.post("/razorpay/verify", PosPaymentController.verifyRazorpayPayment);

export default router;
