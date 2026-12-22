import crypto from "crypto";
import Address from "../../models/address.model.js";
import Order from "../../models/order.model.js";
import StoreCustomer from "../../models/pos/store-customer.model.js";
import User from "../../models/user.model.js";

const PLACEHOLDER_EMAIL_RE = /@pos\.local$/i;

export const publicCustomerEmail = (email) => {
  const value = String(email || "").trim().toLowerCase();
  return PLACEHOLDER_EMAIL_RE.test(value) ? "" : value;
};

const placeholderEmail = async (storeId, phone) => {
  const digits = String(phone || "").replace(/\D/g, "") || "customer";
  let email = `pos_${storeId}_${digits}@pos.local`;
  const taken = await User.findOne({ email }).select("_id").lean().exec();
  if (taken) {
    email = `pos_${storeId}_${digits}_${crypto.randomBytes(4).toString("hex")}@pos.local`;
  }
  return email;
};

export const createPosUser = async ({
  storeId,
  name,
  email,
  phone,
  countryCode,
  profilePicture,
}) => {
  const accountEmail = email || (await placeholderEmail(storeId, phone));
  return User.create({
    name,
    email: accountEmail,
    phone,
    countryCode,
    role: "User",
    passwordHash: "",
    profilePicture: profilePicture || "",
  });
};

const saveWalkInAddress = async (user, address) => {
  if (!address?.addressLine1) return;

  const existing = await Address.exists({ user_id: user._id });
  if (existing) return;

  const record = new Address({
    user_id: user._id,
    fullName: address.fullName || user.name || "",
    countryCode: address.countryCode || user.countryCode || "+91",
    phone: address.phone || user.phone || "",
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2 || "",
    label: address.label || "home",
    landmark: address.landmark || "",
    city: address.city || "",
    state: address.state || "",
    country: address.country || "",
    pincode: address.pincode || "",
    isDefault: Boolean(address.isDefault),
    latitude: address.latitude ?? null,
    longitude: address.longitude ?? null,
  });
  await record.save({ validateBeforeSave: false });
};

export const ensureCustomerUser = async (link) => {
  if (!link) return null;

  if (link.user_id) {
    const linked = await User.findOne({
      _id: link.user_id,
      role: "User",
      isDeleted: { $ne: true },
    }).exec();
    if (linked) return linked;
  }

  const email = String(link.email || "").trim().toLowerCase();
  let user = null;

  if (email) {
    const existing = await User.findOne({ email }).exec();
    if (existing && !existing.isDeleted && existing.role === "User") {
      const alreadyLinked = await StoreCustomer.findOne({
        store_id: link.store_id,
        user_id: existing._id,
        _id: { $ne: link._id },
      })
        .select("_id")
        .lean()
        .exec();
      if (!alreadyLinked) user = existing;
    }
  }

  if (!user) {
    const name =
      String(link.name || "").trim() ||
      String(link.address?.fullName || "").trim() ||
      String(link.phone || "").trim() ||
      "Customer";
    user = await createPosUser({
      storeId: link.store_id,
      name,
      email: "",
      phone: link.phone || "",
      countryCode: link.countryCode || "+91",
      profilePicture: link.profilePicture || "",
    });
  }

  await saveWalkInAddress(user, link.address);
  link.user_id = user._id;
  await link.save();
  await StoreCustomer.updateOne({ _id: link._id }, { $unset: { address: 1 } }).exec();
  return user;
};

export const rememberStoreCustomer = async (
  userId,
  storeId,
  addedAt = new Date(),
) => {
  const storeKey = String(storeId);
  await User.collection.updateOne(
    { _id: userId },
    { $addToSet: { pos_store_ids: storeId } },
  );
  await User.collection.updateOne(
    {
      _id: userId,
      [`pos_store_added_at.${storeKey}`]: { $exists: false },
    },
    { $set: { [`pos_store_added_at.${storeKey}`]: addedAt } },
  );
};

export const listStoreCustomerMembers = async (storeId) =>
  User.collection
    .find({
      pos_store_ids: storeId,
      role: "User",
      isDeleted: { $ne: true },
    })
    .project({ _id: 1, pos_store_added_at: 1 })
    .toArray();

export const findStoreCustomerUser = async (
  storeId,
  customerId,
  { placedOrdersOnly = false } = {},
) => {
  const user = await User.findOne({
    _id: customerId,
    role: "User",
    isDeleted: { $ne: true },
  }).exec();
  if (!user) return null;

  const member = await User.collection.findOne({
    _id: user._id,
    pos_store_ids: storeId,
  });
  if (member) return user;

  const orderFilter = { store_id: storeId, user_id: user._id };
  if (placedOrdersOnly) orderFilter.status = { $ne: "payment_pending" };
  const ordered = await Order.exists(orderFilter);
  return ordered ? user : null;
};

export const promoteStoreWalkIns = async (storeId) => {
  const links = await StoreCustomer.find({
    store_id: storeId,
    $or: [{ user_id: null }, { user_id: { $exists: false } }],
  }).exec();

  for (const link of links) {
    await ensureCustomerUser(link);
  }
};
