import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Order from "../../models/order.model.js";
import Store from "../../models/store.model.js";
import Address from "../../models/address.model.js";
import StoreCustomer from "../../models/pos/store-customer.model.js";
import User from "../../models/user.model.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";
import { buildPagination, parsePagination } from "../pagination.service.js";
import { pendingAmountByCustomer } from "./order-payment.service.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const removeStoredPicture = (picturePath) => {
  if (!String(picturePath || "").startsWith("/uploads/profiles/")) return;
  const relative = picturePath.replace(/^\/uploads\//, "");
  fs.unlink(path.join(__dirname, "../../uploads", relative), () => {});
};

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const contains = (value) =>
  new RegExp(escapeRegex(String(value).trim()), "i");

const EMAIL_RE = /^\S+@\S+\.\S+$/;
const ADDRESS_LABELS = new Set(["home", "work", "others"]);

const text = (value) => String(value ?? "").trim();

const parseFlag = (value) => {
  if (typeof value === "boolean") return value;
  const normalized = text(value).toLowerCase();
  if (!normalized || normalized === "false" || normalized === "0") return false;
  if (normalized === "true" || normalized === "1") return true;
  throw new AppError(400, "isDefault must be true or false");
};

const buildAddressInput = (fields, { name, phone, countryCode }) => {
  const addressLine1 = text(fields.addressLine1);
  if (!addressLine1) return null;

  const label = text(fields.label).toLowerCase();
  if (label && !ADDRESS_LABELS.has(label)) {
    throw new AppError(400, "label must be home, work, or others");
  }

  return {
    fullName: text(fields.fullName) || name,
    countryCode,
    phone,
    addressLine1,
    addressLine2: text(fields.addressLine2),
    label: label || "home",
    landmark: text(fields.landmark),
    city: text(fields.city),
    state: text(fields.state),
    country: text(fields.country),
    pincode: text(fields.pincode),
    isDefault: parseFlag(fields.isDefault),
    latitude: optionalNumber(fields.latitude, "latitude", -90, 90),
    longitude: optionalNumber(fields.longitude, "longitude", -180, 180),
  };
};

const optionalNumber = (value, field, min, max) => {
  if (value === undefined || value === null || value === "") return null;
  const number = typeof value === "number" ? value : parseFloat(text(value));
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new AppError(400, `${field} must be a number between ${min} and ${max}`);
  }
  return number;
};

const mapAddress = (address) => ({
  _id: address._id,
  user_id: address.user_id || null,
  fullName: address.fullName || "",
  countryCode: address.countryCode || "",
  phone: address.phone || "",
  addressLine1: address.addressLine1 || "",
  addressLine2: address.addressLine2 || "",
  label: address.label || "home",
  landmark: address.landmark || "",
  city: address.city || "",
  state: address.state || "",
  country: address.country || "",
  pincode: address.pincode || "",
  isDefault: Boolean(address.isDefault),
  latitude:
    address.latitude != null && Number.isFinite(address.latitude)
      ? address.latitude
      : null,
  longitude:
    address.longitude != null && Number.isFinite(address.longitude)
      ? address.longitude
      : null,
});

const saveCustomerAddress = async (user, addressInput) => {
  if (!user) return mapAddress(addressInput);

  const address = new Address({
    user_id: user._id,
    fullName: addressInput.fullName || "",
    countryCode: addressInput.countryCode || "+91",
    phone: addressInput.phone || "",
    addressLine1: addressInput.addressLine1,
    addressLine2: addressInput.addressLine2 || "",
    label: addressInput.label || "home",
    landmark: addressInput.landmark || "",
    city: addressInput.city || "",
    state: addressInput.state || "",
    country: addressInput.country || "",
    pincode: addressInput.pincode || "",
    isDefault: Boolean(addressInput.isDefault),
    latitude: addressInput.latitude,
    longitude: addressInput.longitude,
  });
  await address.save({ validateBeforeSave: false });

  if (address.isDefault) {
    await Address.updateMany(
      { user_id: user._id, _id: { $ne: address._id }, isDefault: true },
      { $set: { isDefault: false } },
    ).exec();
  }

  return mapAddress(address);
};

const customerAddresses = async (userIds) => {
  const addresses = new Map();
  if (!userIds.length) return addresses;

  const rows = await Address.find({ user_id: { $in: userIds } })
    .sort({ isDefault: -1, createdAt: -1 })
    .lean()
    .exec();

  for (const row of rows) {
    const key = String(row.user_id);
    if (!addresses.has(key)) addresses.set(key, mapAddress(row));
  }

  return addresses;
};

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
    if (!link.user_id) continue;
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

const resolveStoreForAdd = async (vendor_id, store_id) => {
  if (String(store_id || "").trim()) {
    return assertVendorStore(vendor_id, store_id);
  }

  const vendorId = toObjectId(vendor_id, "vendor_id");
  const store = await Store.findOne({ vendor_id: vendorId })
    .select("_id")
    .sort({ is_default: -1, createdAt: 1 })
    .lean()
    .exec();

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId: store._id };
};

let walkInIndexReady = false;

const ensureWalkInIndex = async () => {
  if (walkInIndexReady) return;

  try {
    const indexes = await StoreCustomer.collection.indexes();
    const current = indexes.find((index) => index.name === "store_id_1_user_id_1");
    if (current && !current.partialFilterExpression) {
      await StoreCustomer.collection.dropIndex("store_id_1_user_id_1");
    }
  } catch (err) {
    if (err?.codeName !== "NamespaceNotFound") throw err;
  }

  await StoreCustomer.syncIndexes();
  walkInIndexReady = true;
};

const matchesText = (row, { search, name, email, phone }) => {
  const term = String(search || "").trim();
  if (
    term &&
    ![row.name, row.email, row.phone].some((value) =>
      contains(term).test(value || ""),
    )
  ) {
    return false;
  }
  if (String(name || "").trim() && !contains(name).test(row.name || "")) {
    return false;
  }
  if (String(email || "").trim() && !contains(email).test(row.email || "")) {
    return false;
  }
  if (String(phone || "").trim() && !contains(phone).test(row.phone || "")) {
    return false;
  }
  return true;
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

    const walkIns = await StoreCustomer.find({
      store_id: storeId,
      $or: [{ user_id: null }, { user_id: { $exists: false } }],
    })
      .lean()
      .exec();

    const rows = [
      ...users.map((user) => ({
        ...mapCustomer(user, stats.get(String(user._id))),
        sortAt: new Date(
          stats.get(String(user._id))?.last_order_at ||
            stats.get(String(user._id))?.added_at ||
            0,
        ).getTime(),
      })),
      ...walkIns.filter((row) => matchesText(row, { search, name, email, phone })).map(
        (row) => ({
          _id: row._id,
          user_id: "",
          name: row.name || "",
          email: row.email || "",
          phone: row.phone || "",
          countryCode: row.countryCode || "",
          profilePicture: row.profilePicture || "",
          order_count: 0,
          last_order_at: null,
          address: row.address?.addressLine1 ? mapAddress(row.address) : null,
          sortAt: new Date(row.createdAt || 0).getTime(),
        }),
      ),
    ].sort((left, right) => right.sortAt - left.sortAt);

    const pageRows = rows.slice(
      pagination.skip,
      pagination.skip + pagination.limit,
    );
    const addressByUserId = await customerAddresses(
      pageRows.filter((row) => row.user_id).map((row) => row._id),
    );
    const pendingByCustomer = await pendingAmountByCustomer(
      storeId,
      pageRows.filter((row) => row.user_id).map((row) => row._id),
    );

    return {
      data: pageRows.map(({ sortAt, ...customer }) => ({
        ...customer,
        pending_amount: customer.user_id
          ? pendingByCustomer.get(String(customer._id)) || 0
          : 0,
        address: customer.user_id
          ? addressByUserId.get(String(customer._id)) || null
          : customer.address || null,
      })),
      pagination: buildPagination(rows.length, pagination),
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
    address = {},
  }) => {
    const { storeId } = await resolveStoreForAdd(vendor_id, store_id);
    const customerName = String(name || "").trim();
    const customerEmail = String(email || "").trim().toLowerCase();
    const customerPhone = String(phone || "").trim();
    const customerCountryCode = String(countryCode || "").trim();
    const picture = String(profilePicture || "").trim();
    const addressInput = buildAddressInput(address, {
      name: customerName,
      phone: customerPhone,
      countryCode: customerCountryCode,
    });

    if (!customerPhone || !customerCountryCode) {
      throw new AppError(400, "countryCode and phone are required");
    }
    if (customerEmail && !EMAIL_RE.test(customerEmail)) {
      throw new AppError(400, "email must be a valid email address");
    }

    await ensureWalkInIndex();

    const stats = await customerStats(storeId);
    const linkedUserIds = [...stats.keys()].filter((id) => id && id !== "null");
    const [samePhoneLink, samePhoneUser] = await Promise.all([
      StoreCustomer.findOne({
        store_id: storeId,
        phone: customerPhone,
        countryCode: customerCountryCode,
      })
        .select("_id")
        .lean()
        .exec(),
      linkedUserIds.length
        ? User.findOne({
            _id: { $in: linkedUserIds },
            phone: customerPhone,
            countryCode: customerCountryCode,
            role: "User",
            isDeleted: { $ne: true },
          })
            .select("_id")
            .lean()
            .exec()
        : null,
    ]);

    if (samePhoneLink || samePhoneUser) {
      if (uploadedPath) fs.unlink(uploadedPath, () => {});
      throw new AppError(409, "Customer already exists for this store");
    }

    let user = null;
    if (customerEmail) {
      user = await User.findOne({ email: customerEmail }).exec();
      if (user?.isDeleted || (user && user.role !== "User")) {
        if (uploadedPath) fs.unlink(uploadedPath, () => {});
        throw new AppError(409, "Email already in use");
      }
    }

    const accountName = customerName || addressInput?.fullName || "";
    let createdUser = false;
    if (customerEmail && accountName && !user) {
      user = await User.create({
        name: accountName,
        email: customerEmail,
        phone: customerPhone,
        countryCode: customerCountryCode,
        role: "User",
        passwordHash: "",
        profilePicture: picture,
      });
      createdUser = true;
    } else if (user && uploadedPath) {
      fs.unlink(uploadedPath, () => {});
    }

    if (user) {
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
    }

    const link = await StoreCustomer.create({
      store_id: storeId,
      user_id: user?._id || null,
      name: customerName || accountName,
      email: customerEmail,
      phone: customerPhone,
      countryCode: customerCountryCode,
      profilePicture: user ? "" : picture,
    });

    let addressRecord = null;
    if (addressInput) {
      try {
        addressRecord = await saveCustomerAddress(user, addressInput);
        if (!user) {
          link.set("address", addressRecord);
          await link.save();
        }
      } catch (err) {
        await StoreCustomer.deleteOne({ _id: link._id });
        if (createdUser) await User.deleteOne({ _id: user._id });
        if (err instanceof AppError) throw err;
        throw new AppError(400, err.message || "Unable to save address");
      }
    }

    const customer = user
      ? mapCustomer(user, (await customerStats(storeId)).get(String(user._id)))
      : {
          _id: link._id,
          user_id: "",
          name: customerName,
          email: customerEmail,
          phone: customerPhone,
          countryCode: customerCountryCode,
          profilePicture: picture,
          order_count: 0,
          last_order_at: null,
        };

    if (addressRecord) customer.address = addressRecord;
    return customer;
  },

  updateCustomer: async ({
    vendor_id,
    store_id,
    customer_id,
    name,
    email,
    phone,
    countryCode,
    profilePicture,
    uploadedPath,
    address = {},
  }) => {
    if (!customer_id || !String(customer_id).trim()) {
      throw new AppError(400, "customer_id is required");
    }

    const { storeId } = await assertVendorStore(vendor_id, store_id);
    const customerId = toObjectId(customer_id, "customer_id");
    let link = await StoreCustomer.findOne({
      _id: customerId,
      store_id: storeId,
    }).exec();
    let user = null;

    if (link?.user_id) {
      user = await User.findOne({
        _id: link.user_id,
        role: "User",
        isDeleted: { $ne: true },
      }).exec();
    }

    if (!link) {
      user = await User.findOne({
        _id: customerId,
        role: "User",
        isDeleted: { $ne: true },
      }).exec();
      link = await StoreCustomer.findOne({
        user_id: customerId,
        store_id: storeId,
      }).exec();
      const ordered = user
        ? await Order.exists({
            store_id: storeId,
            user_id: user._id,
            status: { $ne: "payment_pending" },
          }).exec()
        : null;
      if (!user || (!link && !ordered)) {
        throw new AppError(404, "Customer not found");
      }
    }

    const currentPhone = user?.phone || link?.phone || "";
    const currentCode = user?.countryCode || link?.countryCode || "";
    const currentEmail = user?.email || link?.email || "";
    const currentName = user?.name || link?.name || "";
    const nextPhone = phone !== undefined ? String(phone).trim() : currentPhone;
    const nextCode =
      countryCode !== undefined ? String(countryCode).trim() : currentCode;
    const nextEmail =
      email !== undefined ? String(email).trim().toLowerCase() : currentEmail;
    const nextName = name !== undefined ? String(name).trim() : currentName;
    const picture = String(profilePicture || "").trim();

    if (!nextPhone || !nextCode) {
      if (uploadedPath) fs.unlink(uploadedPath, () => {});
      throw new AppError(400, "countryCode and phone are required");
    }
    if (nextEmail && !EMAIL_RE.test(nextEmail)) {
      if (uploadedPath) fs.unlink(uploadedPath, () => {});
      throw new AppError(400, "email must be a valid email address");
    }

    const stats = await customerStats(storeId);
    const linkedUserIds = [...stats.keys()].filter(
      (id) => id && id !== "null" && id !== String(user?._id || ""),
    );
    const [samePhoneLink, samePhoneUser, sameEmailUser] = await Promise.all([
      StoreCustomer.findOne({
        store_id: storeId,
        phone: nextPhone,
        countryCode: nextCode,
        ...(link ? { _id: { $ne: link._id } } : {}),
      })
        .select("_id")
        .lean()
        .exec(),
      linkedUserIds.length
        ? User.findOne({
            _id: { $in: linkedUserIds },
            phone: nextPhone,
            countryCode: nextCode,
            role: "User",
            isDeleted: { $ne: true },
          })
            .select("_id")
            .lean()
            .exec()
        : null,
      user && nextEmail && nextEmail !== currentEmail
        ? User.findOne({ email: nextEmail, _id: { $ne: user._id } })
            .select("_id")
            .lean()
            .exec()
        : null,
    ]);

    if (samePhoneLink || samePhoneUser) {
      if (uploadedPath) fs.unlink(uploadedPath, () => {});
      throw new AppError(409, "Customer already exists for this store");
    }
    if (sameEmailUser) {
      if (uploadedPath) fs.unlink(uploadedPath, () => {});
      throw new AppError(409, "Email already in use");
    }

    const addressInput = buildAddressInput(address, {
      name: nextName,
      phone: nextPhone,
      countryCode: nextCode,
    });
    const previousPicture = user?.profilePicture || link?.profilePicture || "";
    const nextPicture = uploadedPath || picture ? picture : previousPicture;

    if (user) {
      if (nextName) user.name = nextName;
      if (nextEmail) user.email = nextEmail;
      user.phone = nextPhone;
      user.countryCode = nextCode;
      if (nextPicture && nextPicture !== previousPicture) {
        user.profilePicture = nextPicture;
      }
      await user.save();
    }

    if (link) {
      link.name = user ? nextName || link.name : nextName;
      link.email = user ? nextEmail || link.email : nextEmail;
      link.phone = nextPhone;
      link.countryCode = nextCode;
      if (!user && nextPicture !== previousPicture) {
        link.profilePicture = nextPicture;
      }
      await link.save();
    }

    const addressRecord = await upsertCustomerAddress(user, link, addressInput);
    if (nextPicture && nextPicture !== previousPicture) {
      removeStoredPicture(previousPicture);
    }
    const customer = user
      ? mapCustomer(user, stats.get(String(user._id)))
      : {
          _id: link._id,
          user_id: "",
          name: link.name || "",
          email: link.email || "",
          phone: link.phone || "",
          countryCode: link.countryCode || "",
          profilePicture: link.profilePicture || "",
          order_count: 0,
          last_order_at: null,
        };

    if (addressRecord) customer.address = addressRecord;
    return customer;
  },
};

const upsertCustomerAddress = async (user, link, addressInput) => {
  if (!addressInput) {
    if (!user) {
      return link?.address?.addressLine1 ? mapAddress(link.address) : null;
    }
    const existing = await Address.findOne({ user_id: user._id })
      .sort({ isDefault: -1, createdAt: -1 })
      .lean()
      .exec();
    return existing ? mapAddress(existing) : null;
  }

  if (!user) {
    link.address = {
      fullName: addressInput.fullName || "",
      countryCode: addressInput.countryCode || "",
      phone: addressInput.phone || "",
      addressLine1: addressInput.addressLine1,
      addressLine2: addressInput.addressLine2 || "",
      label: addressInput.label || "home",
      landmark: addressInput.landmark || "",
      city: addressInput.city || "",
      state: addressInput.state || "",
      country: addressInput.country || "",
      pincode: addressInput.pincode || "",
      isDefault: Boolean(addressInput.isDefault),
      latitude: addressInput.latitude,
      longitude: addressInput.longitude,
    };
    await link.save();
    return mapAddress(link.address);
  }

  let address = await Address.findOne({ user_id: user._id })
    .sort({ isDefault: -1, createdAt: -1 })
    .exec();
  if (!address) return saveCustomerAddress(user, addressInput);

  address.fullName = addressInput.fullName || "";
  address.countryCode = addressInput.countryCode || "+91";
  address.phone = addressInput.phone || "";
  address.addressLine1 = addressInput.addressLine1;
  address.addressLine2 = addressInput.addressLine2 || "";
  address.label = addressInput.label || "home";
  address.landmark = addressInput.landmark || "";
  address.city = addressInput.city || "";
  address.state = addressInput.state || "";
  address.country = addressInput.country || "";
  address.pincode = addressInput.pincode || "";
  address.isDefault = Boolean(addressInput.isDefault);
  address.latitude = addressInput.latitude;
  address.longitude = addressInput.longitude;
  await address.save({ validateBeforeSave: false });

  if (address.isDefault) {
    await Address.updateMany(
      { user_id: user._id, _id: { $ne: address._id }, isDefault: true },
      { $set: { isDefault: false } },
    ).exec();
  }

  return mapAddress(address);
};
