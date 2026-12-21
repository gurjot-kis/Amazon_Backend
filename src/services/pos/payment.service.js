import Order from "../../models/order.model.js";
import Payment from "../../models/payment.model.js";
import Store from "../../models/store.model.js";
import PaymentService from "../payment.service.js";
import {
  confirmOnlineSplit,
  createOnlineSplitCheckout,
} from "./order-payment.service.js";
import PosOrderPayment from "../../models/pos/order-payment.model.js";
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

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

export const PosPaymentService = {
  createRazorpayOrder: async ({ vendor_id, store_id, order_id, amount }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    if (!order_id || !String(order_id).trim()) {
      throw new AppError(400, "order_id is required");
    }

    const orderId = toObjectId(order_id, "order_id");
    const amountProvided =
      amount !== undefined && amount !== null && String(amount).trim() !== "";
    if (!amountProvided) {
      await assertStoreOrder(vendorId, storeId, orderId);
      return PaymentService.createRazorpayOrder({
        user_id: vendorId,
        order_id: orderId,
      });
    }

    const requested = roundMoney(amount);
    if (!Number.isFinite(Number(amount)) || requested <= 0) {
      throw new AppError(400, "amount must be greater than 0");
    }

    const order = await Order.findOne({
      _id: orderId,
      store_id: storeId,
      status: { $ne: "cancelled" },
    })
      .select("_id user_id grandTotal paymentReceived")
      .lean()
      .exec();
    if (!order) throw new AppError(404, "Order not found");

    const ledger = await PosOrderPayment.findOne({ order_id: order._id })
      .lean()
      .exec();
    const total = roundMoney(order.grandTotal);
    const pending = ledger
      ? roundMoney(ledger.pending_amount)
      : Number(order.paymentReceived) === 1
        ? 0
        : total;
    if (requested > pending) {
      throw new AppError(400, "Amount is more than the pending amount");
    }

    const razorpay = await createOnlineSplitCheckout({
      storeId,
      userId: order.user_id,
      vendorId,
      amount: requested,
      allocations: [{ orderId: order._id, amount: requested }],
    });
    return { order_id: String(order._id), ...razorpay };
  },

  verifyRazorpayPayment: async ({
    vendor_id,
    store_id,
    customer_id,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const split = await confirmOnlineSplit({
      storeId,
      customerId: customer_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    });
    if (split) return split;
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
