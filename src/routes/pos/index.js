import express from "express";
import authRoutes from "./auth.routes.js";
import vendorRoutes from "./vendor.routes.js";
import reportRoutes from "./report.routes.js";

const router = express.Router();

router.use(authRoutes);
router.use("/vendor", vendorRoutes);
router.use(reportRoutes);

export default router;
