import fs from "fs";
import Order from "../../models/order.model.js";
import Store from "../../models/store.model.js";
import StoreCustomer from "../../models/pos/store-customer.model.js";
import User from "../../models/user.model.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";
import { buildPagination, parsePagination } from "../pagination.service.js";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const contains = (value) =>
  new RegExp(escapeRegex(String(value).trim()), "i");

const EMAIL_RE = /^\S+@\S+\.\S+$/;

const mapCustomer = (user, stats) => ({
  _id: user._id,
  user_id: user.user_id,
  name: user.name || "",
  email: user.email || "",
  phone: user.phone || "",
  countryCode: user.countryCode || "+91",
  profilePicture: user.profilePicture || user.avatar || "",
  order_count: stats?.order_count || 0,
  last_order_at: stats?.last_order_at || null,
});

const customerStats = async (storeId) => {
  const [orderGroups, links] = await Promise.all([
    Order.aggregate([
      {
        $match: {
          store_id: storeId,
          status: { $ne: "payment_pending" },
        },
      },
      {
        $group: {
          _id: "$user_id",
          order_count: { $sum: 1 },
          last_order_at: { $max: "$createdAt" },
        },
      },
    ]),
    StoreCustomer.find({ store_id: storeId })
      .select("user_id createdAt")
      .lean()
      .exec(),
  ]);

  const stats = new Map();
  for (const row of orderGroups) {
    stats.set(String(row._id), {
      order_count: row.order_count,
      last_order_at: row.last_order_at,
      added_at: null,
    });
  }
  for (const link of links) {
    const key = String(link.user_id);
    const current = stats.get(key) || {
      order_count: 0,
      last_order_at: null,
      added_at: null,
    };
    current.added_at = link.createdAt;
    stats.set(key, current);
  }

  return stats;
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

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId };
};

export const PosCustomerService = {
  listCustomers: async ({
    vendor_id,
    store_id,
    page,
    limit,
    search,
    name,
    email,
    phone,
  }) => {
    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const pagination = parsePagination({ page, limit });
    const stats = await customerStats(storeId);
    const filter = {
      _id: { $in: [...stats.keys()] },
      role: "User",
      isDeleted: { $ne: true },
    };
    const term = String(search || "").trim();

    if (term) {
      const regex = contains(term);
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
    }
    if (String(name || "").trim()) filter.name = contains(name);
    if (String(email || "").trim()) filter.email = contains(email);
    if (String(phone || "").trim()) filter.phone = contains(phone);

    const users = await User.find(filter)
      .select(
        "user_id name email phone countryCode profilePicture avatar",
      )
      .lean()
      .exec();

    users.sort((left, right) => {
      const leftStats = stats.get(String(left._id));
      const rightStats = stats.get(String(right._id));
      const leftTime = new Date(
        leftStats?.last_order_at || leftStats?.added_at || 0,
      ).getTime();
      const rightTime = new Date(
        rightStats?.last_order_at || rightStats?.added_at || 0,
      ).getTime();
      return rightTime - leftTime;
    });

    const pageUsers = users.slice(
      pagination.skip,
      pagination.skip + pagination.limit,
    );

    return {
      data: pageUsers.map((user) => mapCustomer(user, stats.get(String(user._id)))),
      pagination: buildPagination(users.length, pagination),
    };
  },

  addCustomer: async ({
    vendor_id,
    store_id,
    name,
    email,
    phone,
    countryCode,
    profilePicture,
    uploadedPath,
  }) => {
    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const customerName = String(name || "").trim();
    const customerEmail = String(email || "").trim().toLowerCase();
    const customerPhone = String(phone || "").trim();
    const customerCountryCode = String(countryCode || "+91").trim() || "+91";

    if (!customerName || !customerEmail || !customerPhone) {
      throw new AppError(400, "name, email, and phone are required");
    }
    if (!EMAIL_RE.test(customerEmail)) {
      throw new AppError(400, "email must be a valid email address");
    }

    let user = await User.findOne({ email: customerEmail }).exec();

    if (user?.isDeleted || (user && user.role !== "User")) {
      throw new AppError(409, "Email already in use");
    }

    const picture = String(profilePicture || "").trim();

    if (!user) {
      user = await User.create({
        name: customerName,
        email: customerEmail,
        phone: customerPhone,
        countryCode: customerCountryCode,
        role: "User",
        passwordHash: "",
        profilePicture: picture,
      });
    } else if (uploadedPath) {
      fs.unlink(uploadedPath, () => {});
    }

    const existingLink = await StoreCustomer.findOne({
      store_id: storeId,
      user_id: user._id,
    })
      .select("_id")
      .lean()
      .exec();

    if (existingLink) {
      throw new AppError(409, "Customer already exists for this store");
    }

    await StoreCustomer.create({
      store_id: storeId,
      user_id: user._id,
    });

    const stats = await customerStats(storeId);
    return mapCustomer(user, stats.get(String(user._id)));
  },
};
