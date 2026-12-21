import Address from "../../models/address.model.js";
import Order from "../../models/order.model.js";
import Store from "../../models/store.model.js";
import User from "../../models/user.model.js";
import { OrderService } from "../../services/order.service.js";
import { AppError } from "../../utils/AppError.js";
import { isObjectIdLike, toObjectId } from "../../utils/object-id.js";
import { buildPagination, parsePagination } from "../pagination.service.js";
import { resolveDateRange, shiftDate, startOfIstDay } from "./date-range.js";
import {
  attachOrderPayments,
  createOnlineSplitCheckout,
  recordOpeningPayment,
} from "./order-payment.service.js";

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
    const providedAddressId = String(address_id || "").trim();
    let temporaryAddressId = "";

    try {
      if (!providedAddressId) {
        const vendor = await User.findById(vendorId)
          .select("name phone countryCode")
          .lean()
          .exec();
        const address = await Address.create({
          user_id: vendorId,
          fullName: vendor?.name || "POS",
          countryCode: vendor?.countryCode || "+91",
          phone: vendor?.phone || "0000000000",
          addressLine1: "POS",
          city: "NA",
          state: "NA",
          country: "NA",
          pincode: "000000",
          label: "others",
          isDefault: false,
        });
        temporaryAddressId = String(address._id);
      }

      const placed = await OrderService.placeOrder({
        user_id: vendorId,
        store_id: String(storeId),
        address_id: providedAddressId || temporaryAddressId,
        paymentMethod,
        coupon_code,
      });
      if (openingPaid === null) return placed;

      try {
        const method = String(placed.paymentMethod || "COD").trim().toUpperCase();
        if (method === "ONLINE" && openingPaid > 0) {
          if (openingPaid > Math.round(Number(placed.grandTotal || 0) * 100) / 100) {
            throw new AppError(400, "Amount is more than the order total");
          }
          const razorpay = await createOnlineSplitCheckout({
            storeId,
            userId: vendorId,
            vendorId,
            amount: openingPaid,
            allocations: [{ orderId: placed._id, amount: openingPaid }],
          });
          return {
            ...placed,
            paid_amount: 0,
            pending_amount: Math.round(Number(placed.grandTotal || 0) * 100) / 100,
            payment_status: "pending",
            razorpay,
          };
        }

        const payment = await recordOpeningPayment({
          order_id: placed._id,
          paid_amount: openingPaid,
          method: placed.paymentMethod,
        });
        return {
          ...placed,
          paid_amount: payment.paid_amount,
          pending_amount: payment.pending_amount,
          payment_status: payment.payment_status,
          paymentReceived: payment.paymentReceived,
          status: payment.status,
        };
      } catch (err) {
        try {
          await OrderService.cancelUserOrder({
            user_id: vendorId,
            order_id: placed._id,
          });
        } catch (rollbackErr) {
          console.error("[pos-order] unable to roll back order", rollbackErr);
        }
        throw err;
      }
    } finally {
      if (temporaryAddressId) {
        await Address.deleteOne({
          _id: temporaryAddressId,
          user_id: vendorId,
        }).exec();
      }
    }
  },
};
