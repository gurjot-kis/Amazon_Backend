import Store from "../../models/store.model.js";
import CartService from "../../services/cart.service.js";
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

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId };
};

export const PosCartService = {
  addItem: async ({
    vendor_id,
    store_id,
    productId,
    variantId = null,
    quantity = 1,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);

    return CartService.addToCart({
      userId: vendorId,
      storeId: String(storeId),
      productId,
      variantId: variantId || null,
      quantity,
    });
  },

  getCart: async ({ vendor_id, store_id }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    return CartService.getCart(vendorId, String(storeId));
  },

  decrementItem: async ({
    vendor_id,
    store_id,
    productId,
    variantId = null,
    quantity = 1,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);

    return CartService.decrementCartItem({
      userId: vendorId,
      storeId: String(storeId),
      productId,
      variantId: variantId || null,
      quantity,
    });
  },

  removeItem: async ({ vendor_id, store_id, productId, variantId }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);

    return CartService.removeCartItem({
      userId: vendorId,
      storeId: String(storeId),
      productId,
      variantId,
    });
  },

  clearCart: async ({ vendor_id, store_id }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const storeIdValue = String(storeId);
    await CartService.clearCart(vendorId, storeIdValue);
    return { storeId: storeIdValue, totalItems: 0 };
  },
};
