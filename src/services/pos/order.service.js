import Address from "../../models/address.model.js";
import Order from "../../models/order.model.js";
import Store from "../../models/store.model.js";
import User from "../../models/user.model.js";
import { OrderService } from "../../services/order.service.js";
import { AppError } from "../../utils/AppError.js";
import { isObjectIdLike, toObjectId } from "../../utils/object-id.js";
import { buildPagination, parsePagination } from "../pagination.service.js";
import { resolveDateRange, shiftDate, startOfIstDay } from "./date-range.js";
import { findStoreCustomerUser } from "./customer-account.service.js";
import {
  attachOrderPayments,
  createOnlineSplitCheckout,
  recordOpeningPayment,
} from "./order-payment.service.js";

const addressText = (value, fallback) => String(value || "").trim() || fallback;

const PICKUP_DELIVER_PATH = ["confirmed", "packed", "delivered"];
const DELIVERY_DELIVER_PATH = ["confirmed", "packed", "shipped", "delivered"];

const shouldMarkDelivered = (statusType) =>
  String(statusType ?? "").trim() === "1";

const deliverPlacedOrder = async (vendor_id, orderId) => {
  const order = await Order.findById(orderId)
    .select("status order_type")
    .lean()
    .exec();
  if (!order) throw new AppError(404, "Order not found");
  if (order.status === "payment_pending") {
    throw new AppError(400, "Order cannot be delivered until payment is completed");
  }
  if (order.status === "delivered" || order.status === "cancelled") {
    return OrderService.getVendorOrderById({
      vendor_id,
      order_id: orderId,
    });
  }

  const path =
    order.order_type === "pickup" ? PICKUP_DELIVER_PATH : DELIVERY_DELIVER_PATH;
  const currentIndex = path.indexOf(order.status);
  const steps = currentIndex >= 0 ? path.slice(currentIndex + 1) : path;

  let updated = null;
  for (const status of steps) {
    updated = await OrderService.updateVendorOrderStatus({
      vendor_id,
      order_id: orderId,
      status,
    });
  }
  return updated;
};

const withDeliveredStatus = async (vendor_id, placed, statusType) => {
  if (!shouldMarkDelivered(statusType)) return placed;
  const delivered = await deliverPlacedOrder(vendor_id, placed._id);
  return {
    ...placed,
    status: delivered.status,
    paymentReceived: delivered.paymentReceived,
  };
};

const orderAddressReady = (address) =>
  Boolean(
    address &&
      String(address.fullName || "").trim() &&
      String(address.phone || "").trim() &&
      String(address.addressLine1 || "").trim() &&
      String(address.city || "").trim() &&
      String(address.state || "").trim() &&
      String(address.country || "").trim() &&
      String(address.pincode || "").trim(),
  );

const prepareOrderAddress = async (orderUserId, addressId) => {
  const address = addressId
    ? await Address.findOne({ _id: addressId, user_id: orderUserId }).lean().exec()
    : null;
  if (addressId && !address) throw new AppError(404, "Address not found");
  if (orderAddressReady(address)) {
    return { addressId: String(address._id), temporaryAddressId: "" };
  }

  const owner = await User.findById(orderUserId)
    .select("name phone countryCode")
    .lean()
    .exec();
  const created = await Address.create({
    user_id: orderUserId,
    fullName: addressText(address?.fullName, owner?.name || "POS"),
    countryCode: address?.countryCode || owner?.countryCode || "+91",
    phone: addressText(address?.phone, owner?.phone || "0000000000"),
    addressLine1: addressText(address?.addressLine1, "POS"),
    addressLine2: address?.addressLine2 || "",
    label: address?.label || "others",
    landmark: address?.landmark || "",
    city: addressText(address?.city, "NA"),
    state: addressText(address?.state, "NA"),
    country: addressText(address?.country, "NA"),
    pincode: addressText(address?.pincode, "000000"),
    isDefault: false,
    latitude: address?.latitude ?? null,
    longitude: address?.longitude ?? null,
  });

  return {
    addressId: String(created._id),
    temporaryAddressId: String(created._id),
  };
};

const ORDER_STATUSES = [
  "payment_pending",
  "placed",
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];
const VENDOR_ALLOWED_STATUSES = [
  "confirmed",
  "packed",
  "shipped",
  "delivered",
  "cancelled",
];
const STATUS_TRANSITIONS = {
  payment_pending: ["cancelled"],
  placed: ["confirmed", "cancelled"],
  confirmed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};
const LIST_FIELDS =
  "store_id user_id status grandTotal paymentMethod paymentReceived createdAt " +
  "shippingAddress.fullName shippingAddress.phone shippingAddress.city " +
  "items.name items.mainImage items.quantity items.itemTotal";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const nextStatuses = (status) =>
  (STATUS_TRANSITIONS[status] || []).filter((item) =>
    VENDOR_ALLOWED_STATUSES.includes(item),
  );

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

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId };
};

const userImage = (user) => user?.profilePicture || user?.avatar || "";

const vendorStores = async (vendor_id, store_id) => {
  const vendorId = toObjectId(vendor_id, "vendor_id");
  const stores = await Store.find({ vendor_id: vendorId })
    .select("_id store_name store_logo")
    .lean()
    .exec();

  if (!String(store_id || "").trim()) return stores;

  const requested = String(toObjectId(store_id, "store_id"));
  const match = stores.filter((store) => String(store._id) === requested);
  if (!match.length) throw new AppError(404, "Store not found");
  return match;
};

const mapOrder = (order, store) => {
  const items = order.items || [];
  return {
    _id: String(order._id),
    store: store
      ? {
          _id: String(store._id),
          name: store.store_name,
          logo: store.store_logo || "",
        }
      : null,
    customerName: order.shippingAddress?.fullName || "",
    phone: order.shippingAddress?.phone || "",
    city: order.shippingAddress?.city || "",
    totalItems: items.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    vendorTotal: items.reduce((sum, item) => sum + Number(item.itemTotal || 0), 0),
    grandTotal: Number(order.grandTotal || 0),
    paymentMethod: order.paymentMethod,
    paymentReceived: Number(order.paymentReceived || 0),
    status: order.status,
    nextStatuses: nextStatuses(order.status),
    createdAt: order.createdAt,
    itemNames: items.slice(0, 2).map((item) => item.name),
    previewImage: items[0]?.mainImage || "",
    moreItems: Math.max(0, items.length - 2),
    user_id: order.user_id ? String(order.user_id) : "",
  };
};

const withUserImages = async (orders, userIds) => {
  if (!orders.length) return orders;

  const ids =
    userIds ||
    (
      await Order.find({ _id: { $in: orders.map((order) => order._id) } })
        .select("user_id")
        .lean()
        .exec()
    ).map((order) => ({
      orderId: String(order._id),
      userId: order.user_id ? String(order.user_id) : "",
    }));

  const lookup = Array.isArray(ids)
    ? new Map(ids.map((item) => [item.orderId, item.userId]))
    : ids;
  const uniqueUserIds = [...new Set([...lookup.values()].filter(Boolean))];
  const users = await User.find({ _id: { $in: uniqueUserIds } })
    .select("profilePicture avatar")
    .lean()
    .exec();
  const imageByUserId = new Map(
    users.map((user) => [String(user._id), userImage(user)]),
  );

  return orders.map((order) => {
    const { user_id, ...rest } = order;
    return {
      ...rest,
      user_image:
        imageByUserId.get(lookup.get(String(order._id)) || user_id) || "",
    };
  });
};

const listOrdersInRange = async ({
  vendor_id,
  store_id,
  status,
  search,
  page,
  limit,
  range,
}) => {
  const stores = await vendorStores(vendor_id, store_id);
  const pagination = parsePagination({ page, limit });
  const storeById = new Map(stores.map((store) => [String(store._id), store]));
  const filter = {
    store_id: { $in: stores.map((store) => store._id) },
    status: { $ne: "payment_pending" },
    createdAt: {
      $gte: startOfIstDay(range.start),
      $lt: startOfIstDay(shiftDate(range.end, 1)),
    },
  };

  if (status) {
    const normalized = String(status).trim().toLowerCase();
    if (!ORDER_STATUSES.includes(normalized) || normalized === "payment_pending") {
      throw new AppError(400, "Invalid order status");
    }
    filter.status = normalized;
  }

  const term = String(search || "").trim();
  if (term) {
    const regex = new RegExp(escapeRegex(term), "i");
    const or = [
      { "shippingAddress.fullName": regex },
      { "shippingAddress.city": regex },
      { "items.name": regex },
    ];
    if (isObjectIdLike(term)) {
      or.push({ _id: toObjectId(term, "order_id") });
    } else if (/^[a-f0-9]{4,23}$/i.test(term)) {
      or.push({
        $expr: {
          $regexMatch: {
            input: { $toString: "$_id" },
            regex: `${escapeRegex(term)}$`,
            options: "i",
          },
        },
      });
    }
    filter.$or = or;
  }

  const [rows, total] = await Promise.all([
    Order.find(filter)
      .select(LIST_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .lean()
      .exec(),
    Order.countDocuments(filter).exec(),
  ]);
  const orders = rows.map((order) =>
    mapOrder(order, storeById.get(String(order.store_id))),
  );

  return {
    orders: await attachOrderPayments(
      await withUserImages(
        orders,
        new Map(orders.map((order) => [order._id, order.user_id || ""])),
      ),
    ),
    pagination: buildPagination(total, pagination),
  };
};

export const PosOrderService = {
  listOrders: async ({
    vendor_id,
    store_id,
    status,
    search,
    page,
    limit,
    filter,
    start_date,
    end_date,
  }) => {
    const range = resolveDateRange({ filter, start_date, end_date });
    if (!range.start || !range.end) {
      const { orders, pagination } = await OrderService.listVendorOrders({
        vendor_id,
        store_id,
        status,
        search,
        page,
        limit,
      });
      return {
        orders: await attachOrderPayments(await withUserImages(orders)),
        pagination,
      };
    }

    return listOrdersInRange({
      vendor_id,
      store_id,
      status,
      search,
      page,
      limit,
      range,
    });
  },

  defaultStoreId: async (vendor_id) => {
    const vendorId = toObjectId(vendor_id, "vendor_id");
    const store = await Store.findOne({ vendor_id: vendorId })
      .select("_id")
      .sort({ is_default: -1, createdAt: 1 })
      .lean()
      .exec();
    if (!store) throw new AppError(404, "Store not found");
    return String(store._id);
  },

  placeOrder: async ({
    vendor_id,
    store_id,
    address_id,
    paymentMethod,
    coupon_code,
    paid_amount,
    user_id,
    order_type,
    pickup_at,
    statusType,
  }) => {
    const paidAmountProvided =
      paid_amount !== undefined &&
      paid_amount !== null &&
      String(paid_amount).trim() !== "";
    let openingPaid = null;
    if (paidAmountProvided) {
      const numeric = Number(paid_amount);
      if (!Number.isFinite(numeric) || numeric < 0) {
        throw new AppError(400, "paid_amount must be 0 or more");
      }
      if (String(paymentMethod || "COD").trim().toUpperCase() === "WALLET") {
        throw new AppError(400, "Partial payment is not available for wallet");
      }
      openingPaid = Math.round(numeric * 100) / 100;
    }

    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const isPickup = String(order_type || "").trim().toLowerCase() === "pickup";
    const requestedMethod = String(paymentMethod || "").trim().toUpperCase();
    const placePaymentMethod =
      isPickup && requestedMethod === "COD" ? "PAY_AT_STORE" : paymentMethod;
    const requestedUserId = String(user_id || "").trim();
    let orderUserId = vendorId;
    if (requestedUserId) {
      const customer = await findStoreCustomerUser(
        storeId,
        toObjectId(requestedUserId, "user_id"),
      );
      if (!customer) throw new AppError(404, "Customer not found");
      orderUserId = customer._id;
    }

    let resolvedAddressId = String(address_id || "").trim();
    let temporaryAddressId = "";

    try {
      if (!resolvedAddressId && String(orderUserId) !== String(vendorId)) {
        const customerAddress = await Address.findOne({ user_id: orderUserId })
          .sort({ isDefault: -1, createdAt: -1 })
          .select("_id")
          .lean()
          .exec();
        if (customerAddress) resolvedAddressId = String(customerAddress._id);
      }

      const preparedAddress = await prepareOrderAddress(
        orderUserId,
        resolvedAddressId,
      );
      resolvedAddressId = preparedAddress.addressId;
      temporaryAddressId = preparedAddress.temporaryAddressId;

      const placed = await OrderService.placeOrder({
        user_id: orderUserId,
        store_id: String(storeId),
        address_id: resolvedAddressId,
        paymentMethod: placePaymentMethod,
        coupon_code,
        order_type,
        pickup_at,
      });
      let result = placed;
      if (openingPaid !== null) {
        try {
          const method = String(placed.paymentMethod || "COD").trim().toUpperCase();
          if (method === "ONLINE" && openingPaid > 0) {
            if (openingPaid > Math.round(Number(placed.grandTotal || 0) * 100) / 100) {
              throw new AppError(400, "Amount is more than the order total");
            }
            const razorpay = await createOnlineSplitCheckout({
              storeId,
              userId: orderUserId,
              vendorId,
              amount: openingPaid,
              allocations: [{ orderId: placed._id, amount: openingPaid }],
            });
            const orderTotal = Math.round(Number(placed.grandTotal || 0) * 100) / 100;
            const pendingAmount = Math.round(Math.max(0, orderTotal - openingPaid) * 100) / 100;
            result = {
              ...placed,
              paid_amount: openingPaid,
              pending_amount: pendingAmount,
              payment_status: pendingAmount === 0 ? "paid" : "partial",
              razorpay,
            };
          } else {
            const payment = await recordOpeningPayment({
              order_id: placed._id,
              paid_amount: openingPaid,
              method:
                String(placed.paymentMethod || "").trim().toUpperCase() ===
                "PAY_AT_STORE"
                  ? "COD"
                  : placed.paymentMethod,
            });
            result = {
              ...placed,
              paid_amount: payment.paid_amount,
              pending_amount: payment.pending_amount,
              payment_status: payment.payment_status,
              paymentReceived: payment.paymentReceived,
              status: payment.status,
            };
          }
        } catch (err) {
          try {
            await OrderService.cancelUserOrder({
              user_id: orderUserId,
              order_id: placed._id,
            });
          } catch (rollbackErr) {
            console.error("[pos-order] unable to roll back order", rollbackErr);
          }
          throw err;
        }
      }

      return withDeliveredStatus(vendorId, result, statusType);
    } finally {
      if (temporaryAddressId) {
        await Address.deleteOne({
          _id: temporaryAddressId,
          user_id: orderUserId,
        }).exec();
      }
    }
  },
};
