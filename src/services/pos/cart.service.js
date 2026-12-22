import Store from "../../models/store.model.js";
import CartService from "../../services/cart.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";
import { findStoreCustomerUser } from "./customer-account.service.js";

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

const resolveCartUserId = async (storeId, user_id, vendorId) => {
  const raw = String(user_id || "").trim();
  if (!raw) return vendorId;

  const id = toObjectId(raw, "user_id");
  const user = await findStoreCustomerUser(storeId, id);
  if (!user) throw new AppError(404, "Customer not found");
  return user._id;
};

const withCartUser = (data, userId) => ({
  ...data,
  user_id: String(userId),
});

export const PosCartService = {
  addItem: async ({
    vendor_id,
    store_id,
    user_id,
    productId,
    variantId = null,
    quantity = 1,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const cartUserId = await resolveCartUserId(storeId, user_id, vendorId);

    const data = await CartService.addToCart({
      userId: cartUserId,
      storeId: String(storeId),
      productId,
      variantId: variantId || null,
      quantity,
    });
    return withCartUser(data, cartUserId);
  },

  getCart: async ({ vendor_id, store_id, user_id }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const cartUserId = await resolveCartUserId(storeId, user_id, vendorId);
    const data = await CartService.getCart(cartUserId, String(storeId));
    return withCartUser(data, cartUserId);
  },

  decrementItem: async ({
    vendor_id,
    store_id,
    user_id,
    productId,
    variantId = null,
    quantity = 1,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const cartUserId = await resolveCartUserId(storeId, user_id, vendorId);

    const data = await CartService.decrementCartItem({
      userId: cartUserId,
      storeId: String(storeId),
      productId,
      variantId: variantId || null,
      quantity,
    });
    return withCartUser(data, cartUserId);
  },

  removeItem: async ({ vendor_id, store_id, user_id, productId, variantId }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const cartUserId = await resolveCartUserId(storeId, user_id, vendorId);

    const data = await CartService.removeCartItem({
      userId: cartUserId,
      storeId: String(storeId),
      productId,
      variantId,
    });
    return withCartUser(data, cartUserId);
  },

  clearCart: async ({ vendor_id, store_id, user_id }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const cartUserId = await resolveCartUserId(storeId, user_id, vendorId);
    const storeIdValue = String(storeId);
    await CartService.clearCart(cartUserId, storeIdValue);
    return { storeId: storeIdValue, user_id: String(cartUserId), totalItems: 0 };
  },
};
