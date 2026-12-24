import express from "express";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { PosDeviceTokenController } from "../../controllers/pos/deviceToken.controller.js";

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));

router
  .route("/")
  .post(PosDeviceTokenController.saveDeviceToken)
  .delete(PosDeviceTokenController.removeDeviceToken);

export default router;
