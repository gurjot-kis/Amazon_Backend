import express from "express";
import authRoutes from "./auth.routes.js";
import vendorRoutes from "./vendor.routes.js";
import reportRoutes from "./report.routes.js";
import categoryRoutes from "./category.routes.js";
import productRoutes from "./product.routes.js";
import cartRoutes from "./cart.routes.js";
import orderRoutes from "./order.routes.js";
import ordersRoutes from "./orders.routes.js";
import mobileOrderRoutes from "./mobile-order.routes.js";
import mobilePaymentRoutes from "./mobile-payment.routes.js";
import customerRoutes from "./customer.routes.js";
import deviceTokenRoutes from "./device-token.routes.js";

const router = express.Router();

router.use(authRoutes);
router.use("/vendor", vendorRoutes);
router.use(reportRoutes);
router.use("/category", categoryRoutes);
router.use("/product", productRoutes);
router.use("/cart", cartRoutes);
router.use("/order", orderRoutes);
router.use("/orders", ordersRoutes);
router.use("/mobile/order", mobileOrderRoutes);
router.use("/mobile/payment", mobilePaymentRoutes);
router.use("/customer", customerRoutes);
router.use("/device-token", deviceTokenRoutes);

export default router;
