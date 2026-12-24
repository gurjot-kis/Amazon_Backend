import express from "express";
import VendorProfileRoutes from "./vendor.routes.js";
import StoreRoutes from "./store.routes.js";
import ProductRoutes from "./product.routes.js";
import CouponRoutes from "./coupon.routes.js";
import OrderRoutes from "./order.routes.js";
import BannerRoutes from "./banner.routes.js";
import CategoryRoutes from "./category.routes.js";

const router = express.Router();
router.use(VendorProfileRoutes);
router.use("/store", StoreRoutes);
router.use("/product", ProductRoutes);
router.use("/coupon", CouponRoutes);
router.use(OrderRoutes);
router.use("/banner", BannerRoutes);
router.use("/category", CategoryRoutes);

export default router;
