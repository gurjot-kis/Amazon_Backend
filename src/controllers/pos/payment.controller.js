import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosPaymentService } from "../../services/pos/payment.service.js";
import { AppError } from "../../utils/AppError.js";

const storeIdFrom = (req) => req.body?.store_id || req.query?.store_id;

export const PosPaymentController = {
  createRazorpayOrder: async (req, res) => {
    try {
      const data = await PosPaymentService.createRazorpayOrder({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        order_id: req.body?.order_id,
        amount: req.body?.amount,
      });

      return sendSuccess(res, {
        message: "Payment order created successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-payment]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to create payment order",
      });
    }
  },

  verifyRazorpayPayment: async (req, res) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
        req.body || {};
      const data = await PosPaymentService.verifyRazorpayPayment({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      });

      return sendSuccess(res, {
        message: "Payment verified successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-payment]", err);
      return sendError(res, { code: 500, message: "Unable to verify payment" });
    }
  },
};
