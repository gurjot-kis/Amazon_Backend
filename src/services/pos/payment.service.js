import Order from "../../models/order.model.js";
import Payment from "../../models/payment.model.js";
import Store from "../../models/store.model.js";
import PaymentService from "../payment.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";

const assertVendorStore = async (vendor_id, store_id) => {
  if (!store_id || !String(store_id).trim()) {
    throw new AppError(400, "store_id is required");
  }

  const vendorId = toObjectId(vendor_id, "vendor_id");
  const storeId = toObjectId(store_id, "store_id");
  const store = await Store.findOne({ _id: storeId, vendor_id: vendorId })
    .select("_id")
    .lean()
    .exec();

  if (!store) throw new AppError(404, "Store not found");
  return { vendorId, storeId };
};

const assertStoreOrder = async (vendorId, storeId, orderId) => {
  const order = await Order.findOne({
    _id: orderId,
    store_id: storeId,
    user_id: vendorId,
  })
    .select("_id")
    .lean()
    .exec();

  if (!order) throw new AppError(404, "Order not found");
};

export const PosPaymentService = {
  createRazorpayOrder: async ({ vendor_id, store_id, order_id }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    if (!order_id || !String(order_id).trim()) {
      throw new AppError(400, "order_id is required");
    }

    const orderId = toObjectId(order_id, "order_id");
    await assertStoreOrder(vendorId, storeId, orderId);

    return PaymentService.createRazorpayOrder({
      user_id: vendorId,
      order_id: orderId,
    });
  },

  verifyRazorpayPayment: async ({
    vendor_id,
    store_id,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    if (
      !String(razorpay_order_id || "").trim() ||
      !String(razorpay_payment_id || "").trim() ||
      !String(razorpay_signature || "").trim()
    ) {
      throw new AppError(
        400,
        "razorpay_order_id, razorpay_payment_id, and razorpay_signature are required",
      );
    }

    const payment = await Payment.findOne({
      "gateway.order_ref": String(razorpay_order_id).trim(),
      user_id: vendorId,
    })
      .select("order_id")
      .lean()
      .exec();
    if (!payment) throw new AppError(404, "Payment not found");

    await assertStoreOrder(vendorId, storeId, payment.order_id);

    return PaymentService.verifyRazorpayPayment({
      user_id: vendorId,
      razorpay_order_id: String(razorpay_order_id).trim(),
      razorpay_payment_id: String(razorpay_payment_id).trim(),
      razorpay_signature: String(razorpay_signature).trim(),
    });
  },
};
