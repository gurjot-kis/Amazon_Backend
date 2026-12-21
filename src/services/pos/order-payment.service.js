import Cart from "../../models/cart.model.js";
import Order from "../../models/order.model.js";
import Payment from "../../models/payment.model.js";
import Store from "../../models/store.model.js";
import StoreCustomer from "../../models/pos/store-customer.model.js";
import User from "../../models/user.model.js";
import PosOrderPayment from "../../models/pos/order-payment.model.js";
import PosRazorpaySplit from "../../models/pos/razorpay-split.model.js";
import RazorpayService from "../razorpay.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

const paymentMethod = (value) => {
  const method = String(value || "COD").trim().toUpperCase();
  if (method === "CASH") return "COD";
  if (method !== "COD" && method !== "ONLINE") {
    throw new AppError(400, "method must be COD or ONLINE");
  }
  return method;
};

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

const summaryFrom = (order, ledger) => {
  const total = roundMoney(order.grandTotal);
  if (ledger) {
    return {
      paid_amount: roundMoney(ledger.paid_amount),
      pending_amount: roundMoney(ledger.pending_amount),
      payment_status: ledger.payment_status,
    };
  }
  if (Number(order.paymentReceived) === 1) {
    return { paid_amount: total, pending_amount: 0, payment_status: "paid" };
  }
  return { paid_amount: 0, pending_amount: total, payment_status: "pending" };
};

const ledgersByOrder = async (orderIds) => {
  if (!orderIds.length) return new Map();
  const rows = await PosOrderPayment.find({ order_id: { $in: orderIds } })
    .lean()
    .exec();
  return new Map(rows.map((row) => [String(row.order_id), row]));
};

export const attachOrderPayments = async (orders) => {
  if (!orders?.length) return orders;
  const ledgers = await ledgersByOrder(orders.map((order) => order._id));
  return orders.map((order) => ({
    ...order,
    ...summaryFrom(order, ledgers.get(String(order._id))),
  }));
};

export const pendingAmountByCustomer = async (storeId, userIds) => {
  const totals = new Map();
  if (!userIds.length) return totals;

  const orders = await Order.find({
    store_id: storeId,
    user_id: { $in: userIds },
    status: { $ne: "cancelled" },
  })
    .select("_id user_id grandTotal paymentReceived")
    .lean()
    .exec();
  const ledgers = await ledgersByOrder(orders.map((order) => order._id));

  for (const order of orders) {
    const key = String(order.user_id);
    const pending = summaryFrom(order, ledgers.get(String(order._id))).pending_amount;
    totals.set(key, roundMoney((totals.get(key) || 0) + pending));
  }
  return totals;
};

const resolveCustomerUserId = async (storeId, customerId) => {
  const id = toObjectId(customerId, "customer_id");
  const user = await User.findOne({
    _id: id,
    role: "User",
    isDeleted: { $ne: true },
  })
    .select("_id")
    .lean()
    .exec();
  if (user) return user._id;

  const link = await StoreCustomer.findOne({ _id: id, store_id: storeId })
    .select("user_id")
    .lean()
    .exec();
  if (link?.user_id) return link.user_id;
  throw new AppError(404, "Customer not found");
};

const mapCustomerOrder = (order, ledger) => ({
  _id: order._id,
  order_total: roundMoney(order.grandTotal),
  paymentMethod: order.paymentMethod,
  paymentReceived: Number(order.paymentReceived || 0),
  status: order.status,
  createdAt: order.createdAt,
  ...summaryFrom(order, ledger),
});

const settleOrder = async (order, ledger, amount, method) => {
  const total = roundMoney(order.grandTotal);
  const current = summaryFrom(order, ledger);
  if (current.pending_amount <= 0) {
    throw new AppError(409, "Order is already paid");
  }
  if (amount > current.pending_amount) {
    throw new AppError(400, "Amount is more than the pending amount");
  }

  const paid = roundMoney(current.paid_amount + amount);
  const pending = roundMoney(Math.max(0, total - paid));
  const payment_status = pending === 0 ? "paid" : "partial";
  const saved = await PosOrderPayment.findOneAndUpdate(
    { order_id: order._id },
    {
      $set: {
        store_id: order.store_id,
        user_id: order.user_id,
        order_total: total,
        paid_amount: paid,
        pending_amount: pending,
        payment_status,
      },
      $push: { parts: { amount, method, createdAt: new Date() } },
    },
    { returnDocument: "after", upsert: true },
  )
    .lean()
    .exec();

  if (payment_status === "paid") {
    const nextStatus =
      order.status === "payment_pending" ? "placed" : order.status;
    await Order.updateOne(
      { _id: order._id },
      { $set: { paymentReceived: 1, status: nextStatus } },
    ).exec();
    await Payment.updateMany(
      { order_id: order._id, status: "pending" },
      { $set: { status: "paid", paid_at: new Date() } },
    ).exec();
    if (order.status === "payment_pending") {
      await Cart.updateOne(
        { user_id: order.user_id, store_id: order.store_id },
        { $set: { items: [] } },
      ).exec();
    }
  }

  return mapCustomerOrder(
    { ...order, paymentReceived: payment_status === "paid" ? 1 : order.paymentReceived, status: payment_status === "paid" && order.status === "payment_pending" ? "placed" : order.status },
    saved,
  );
};

export const recordOpeningPayment = async ({ order_id, paid_amount, method }) => {
  const order = await Order.findById(order_id)
    .select("_id store_id user_id grandTotal paymentMethod paymentReceived status")
    .lean()
    .exec();
  if (!order) throw new AppError(404, "Order not found");

  const total = roundMoney(order.grandTotal);
  const paid = roundMoney(paid_amount);
  if (!Number.isFinite(paid) || paid < 0) {
    throw new AppError(400, "paid_amount must be 0 or more");
  }
  if (paid > total) {
    throw new AppError(400, "Amount is more than the order total");
  }

  const pending = roundMoney(Math.max(0, total - paid));
  const payment_status = pending === 0 ? "paid" : paid === 0 ? "pending" : "partial";
  const payMethod = paymentMethod(method || order.paymentMethod);
  const saved = await PosOrderPayment.findOneAndUpdate(
    { order_id: order._id },
    {
      $set: {
        store_id: order.store_id,
        user_id: order.user_id,
        order_total: total,
        paid_amount: paid,
        pending_amount: pending,
        payment_status,
      },
      ...(paid > 0
        ? { $push: { parts: { amount: paid, method: payMethod, createdAt: new Date() } } }
        : {}),
    },
    { returnDocument: "after", upsert: true },
  )
    .lean()
    .exec();

  let status = order.status;
  if (payment_status === "paid") {
    status = order.status === "payment_pending" ? "placed" : order.status;
    await Order.updateOne(
      { _id: order._id },
      { $set: { paymentReceived: 1, status } },
    ).exec();
    await Payment.updateMany(
      { order_id: order._id, status: "pending" },
      { $set: { status: "paid", paid_at: new Date() } },
    ).exec();
    if (order.status === "payment_pending") {
      await Cart.updateOne(
        { user_id: order.user_id, store_id: order.store_id },
        { $set: { items: [] } },
      ).exec();
    }
  } else if (order.status === "payment_pending" && paid > 0) {
    status = "placed";
    await Order.updateOne({ _id: order._id }, { $set: { status } }).exec();
    await Cart.updateOne(
      { user_id: order.user_id, store_id: order.store_id },
      { $set: { items: [] } },
    ).exec();
  }

  return {
    ...summaryFrom(order, saved),
    paymentReceived: payment_status === "paid" ? 1 : Number(order.paymentReceived || 0),
    status,
  };
};

export const PosOrderPaymentService = {
  listCustomerOrders: async ({ vendor_id, store_id, customer_id }) => {
    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const userId = await resolveCustomerUserId(storeId, customer_id);
    const orders = await Order.find({
      store_id: storeId,
      user_id: userId,
      status: { $ne: "cancelled" },
    })
      .select("_id grandTotal paymentMethod paymentReceived status createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();
    const ledgers = await ledgersByOrder(orders.map((order) => order._id));
    const rows = orders.map((order) =>
      mapCustomerOrder(order, ledgers.get(String(order._id))),
    );

    return {
      customer_id: String(userId),
      store_id: String(storeId),
      paid_amount: roundMoney(rows.reduce((sum, row) => sum + row.paid_amount, 0)),
      pending_amount: roundMoney(
        rows.reduce((sum, row) => sum + row.pending_amount, 0),
      ),
      orders: rows,
    };
  },

  applyPayment: async ({
    vendor_id,
    store_id,
    customer_id,
    amount,
    method,
    orders,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const userId = await resolveCustomerUserId(storeId, customer_id);
    const received = roundMoney(amount);
    const payMethod = paymentMethod(method);
    const lines = Array.isArray(orders) ? orders : [];

    if (received <= 0) throw new AppError(400, "amount must be greater than 0");
    if (!lines.length) throw new AppError(400, "orders are required");

    const seen = new Set();
    const allocations = lines.map((line) => {
      const orderId = String(line?.order_id || "").trim();
      const lineAmount = roundMoney(line?.amount);
      if (!orderId) throw new AppError(400, "order_id is required");
      if (seen.has(orderId)) throw new AppError(400, "Duplicate order in payment");
      seen.add(orderId);
      if (lineAmount <= 0) {
        throw new AppError(400, "Each order amount must be greater than 0");
      }
      return { orderId: toObjectId(orderId, "order_id"), amount: lineAmount };
    });

    const allocated = roundMoney(
      allocations.reduce((sum, line) => sum + line.amount, 0),
    );
    if (allocated !== received) {
      throw new AppError(400, "Order amounts must add up to the payment amount");
    }

    const orderDocs = await Order.find({
      _id: { $in: allocations.map((line) => line.orderId) },
      store_id: storeId,
      user_id: userId,
      status: { $ne: "cancelled" },
    })
      .select("_id store_id user_id grandTotal paymentMethod paymentReceived status")
      .lean()
      .exec();
    if (orderDocs.length !== allocations.length) {
      throw new AppError(404, "Order not found");
    }

    const ledgers = await ledgersByOrder(orderDocs.map((order) => order._id));
    const byId = new Map(orderDocs.map((order) => [String(order._id), order]));
    for (const line of allocations) {
      const order = byId.get(String(line.orderId));
      const current = summaryFrom(order, ledgers.get(String(order._id)));
      if (current.pending_amount <= 0) {
        throw new AppError(409, "Order is already paid");
      }
      if (line.amount > current.pending_amount) {
        throw new AppError(400, "Amount is more than the pending amount");
      }
    }

    if (payMethod === "ONLINE") {
      const razorpay = await createOnlineSplitCheckout({
        storeId,
        userId,
        vendorId,
        amount: received,
        allocations,
      });
      const pending = await pendingAmountByCustomer(storeId, [userId]);
      return {
        customer_id: String(userId),
        store_id: String(storeId),
        amount: received,
        method: payMethod,
        pending_amount: pending.get(String(userId)) || 0,
        razorpay,
        orders: orderDocs.map((order) =>
          mapCustomerOrder(order, ledgers.get(String(order._id))),
        ),
      };
    }

    const updated = [];
    for (const line of allocations) {
      const order = byId.get(String(line.orderId));
      updated.push(
        await settleOrder(
          order,
          ledgers.get(String(order._id)),
          line.amount,
          payMethod,
        ),
      );
    }

    const pending = await pendingAmountByCustomer(storeId, [userId]);
    return {
      customer_id: String(userId),
      store_id: String(storeId),
      amount: received,
      method: payMethod,
      pending_amount: pending.get(String(userId)) || 0,
      orders: updated,
    };
  },
};

const checkoutPayload = (razorpayOrderId, amount, currency) => ({
  key_id: RazorpayService.getKeyId(),
  razorpay_order_id: razorpayOrderId,
  amount,
  amount_minor: RazorpayService.toMinorUnit(amount),
  currency,
});

export const createOnlineSplitCheckout = async ({
  storeId,
  userId,
  vendorId,
  amount,
  allocations,
}) => {
  const currency = "INR";
  const rzpOrder = await RazorpayService.createOrder({
    amount,
    currency,
    receipt: `pos${Date.now()}`,
    notes: {
      store_id: String(storeId),
      user_id: String(userId),
      amount: String(amount),
    },
  });

  await PosRazorpaySplit.create({
    store_id: storeId,
    user_id: userId,
    vendor_id: vendorId,
    amount,
    currency,
    allocations: allocations.map((line) => ({
      order_id: line.orderId,
      amount: line.amount,
    })),
    razorpay_order_id: rzpOrder.id,
    status: "pending",
  });

  return checkoutPayload(rzpOrder.id, amount, currency);
};

const splitResult = async (split, orders) => {
  const pending = await pendingAmountByCustomer(split.store_id, [split.user_id]);
  return {
    customer_id: String(split.user_id),
    store_id: String(split.store_id),
    amount: roundMoney(split.amount),
    method: "ONLINE",
    razorpay_order_id: split.razorpay_order_id,
    razorpay_payment_id: split.razorpay_payment_id || "",
    pending_amount: pending.get(String(split.user_id)) || 0,
    orders,
  };
};

export const settleOnlineSplit = async (split) => {
  const orderDocs = await Order.find({
    _id: { $in: split.allocations.map((line) => line.order_id) },
    store_id: split.store_id,
    user_id: split.user_id,
    status: { $ne: "cancelled" },
  })
    .select("_id store_id user_id grandTotal paymentMethod paymentReceived status")
    .lean()
    .exec();
  if (orderDocs.length !== split.allocations.length) {
    throw new AppError(404, "Order not found");
  }

  const ledgers = await ledgersByOrder(orderDocs.map((order) => order._id));
  const byId = new Map(orderDocs.map((order) => [String(order._id), order]));
  for (const line of split.allocations) {
    const order = byId.get(String(line.order_id));
    const current = summaryFrom(order, ledgers.get(String(order._id)));
    if (roundMoney(line.amount) > current.pending_amount) {
      throw new AppError(400, "Amount is more than the pending amount");
    }
  }

  const updated = [];
  for (const line of split.allocations) {
    const order = byId.get(String(line.order_id));
    updated.push(
      await settleOrder(
        order,
        ledgers.get(String(order._id)),
        roundMoney(line.amount),
        "ONLINE",
      ),
    );
  }

  await PosRazorpaySplit.updateOne(
    { _id: split._id },
    { $set: { status: "paid" } },
  ).exec();

  return splitResult({ ...split, status: "paid" }, updated);
};

export const confirmOnlineSplit = async ({
  storeId,
  customerId,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
}) => {
  const split = await PosRazorpaySplit.findOne({
    razorpay_order_id: String(razorpay_order_id).trim(),
  })
    .lean()
    .exec();
  if (!split) return null;
  if (String(split.store_id) !== String(storeId)) {
    throw new AppError(404, "Payment not found");
  }
  if (customerId && String(split.user_id) !== String(customerId)) {
    throw new AppError(404, "Payment not found");
  }

  const valid = RazorpayService.verifyCheckoutSignature({
    orderId: String(razorpay_order_id).trim(),
    paymentId: String(razorpay_payment_id).trim(),
    signature: String(razorpay_signature).trim(),
  });
  if (!valid) throw new AppError(400, "Invalid payment signature");

  if (split.status === "paid") {
    const orders = await Order.find({
      _id: { $in: split.allocations.map((line) => line.order_id) },
    })
      .select("_id grandTotal paymentMethod paymentReceived status createdAt")
      .lean()
      .exec();
    const ledgers = await ledgersByOrder(orders.map((order) => order._id));
    return splitResult(
      split,
      orders.map((order) => mapCustomerOrder(order, ledgers.get(String(order._id)))),
    );
  }

  const rzpPayment = await RazorpayService.fetchPayment(
    String(razorpay_payment_id).trim(),
  );
  if (
    rzpPayment.order_id !== String(razorpay_order_id).trim() ||
    Number(rzpPayment.amount) !== RazorpayService.toMinorUnit(split.amount)
  ) {
    throw new AppError(400, "Payment details do not match the order");
  }
  if (rzpPayment.status !== "captured") {
    throw new AppError(
      409,
      "Payment is still being processed. Your order will update shortly",
    );
  }

  const locked = await PosRazorpaySplit.findOneAndUpdate(
    { _id: split._id, status: "pending" },
    { $set: { razorpay_payment_id: String(razorpay_payment_id).trim() } },
    { returnDocument: "after" },
  )
    .lean()
    .exec();
  if (!locked) {
    const current = await PosRazorpaySplit.findById(split._id).lean().exec();
    if (current?.status === "paid") return splitResult(current, []);
    throw new AppError(409, "Payment is no longer pending");
  }

  try {
    return await settleOnlineSplit(locked);
  } catch (err) {
    await PosRazorpaySplit.updateOne(
      { _id: split._id, status: "pending" },
      { $set: { razorpay_payment_id: "" } },
    ).exec();
    throw err;
  }
};
