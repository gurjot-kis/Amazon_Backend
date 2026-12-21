import express from "express";
import multer from "multer";
import { sendError } from "../../helpers/response.helper.js";
import { authMiddleware } from "../../middlewares/auth.middleware.js";
import { authorizeRoles, ROLES } from "../../middlewares/role.middleware.js";
import { uploadProfileImage } from "../../middlewares/upload.middleware.js";
import { PosCustomerController } from "../../controllers/pos/customer.controller.js";

const optionalProfilePicture = (req, res, next) => {
  uploadProfileImage(req, res, (err) => {
    if (!err) return next();
    const tooLarge =
      err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE";
    return sendError(res, {
      code: 400,
      message: tooLarge
        ? "Profile picture must be 5 MB or smaller"
        : err.message || "Unable to upload profile picture",
    });
  });
};

const router = express.Router();

router.use(authMiddleware, authorizeRoles(ROLES.VENDOR));

router.get("/list", PosCustomerController.listCustomers);
router.get("/:customerId/orders", PosCustomerController.listOrders);
router.post("/:customerId/payment", PosCustomerController.applyPayment);
router.post(
  "/:customerId/payment/verify",
  PosCustomerController.verifyPayment,
);
router.post("/", optionalProfilePicture, PosCustomerController.addCustomer);
router.put(
  "/:customerId",
  optionalProfilePicture,
  PosCustomerController.editCustomer,
);

export default router;
