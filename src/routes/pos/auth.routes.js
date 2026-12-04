import express from "express";
import { AuthController } from "../../controllers/auth.controller.js";
import { PosAuthController } from "../../controllers/pos/auth.controller.js";
import { authMiddleware } from "../../middlewares/auth.middleware.js";

const router = express.Router();

router.post("/login", PosAuthController.login);
router.post("/logout", authMiddleware, AuthController.logout);
router.post("/change-password", authMiddleware, AuthController.changePassword);
router.post("/forgot-password", AuthController.forgotPassword);
router.post("/verify-otp", AuthController.verifyOtp);
router.post("/reset-password", AuthController.resetPassword);

export default router;
