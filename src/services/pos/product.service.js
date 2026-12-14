import Store from "../../models/store.model.js";
import Product from "../../models/product.model.js";
import ProductService from "../../services/product.service.js";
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

export const PosProductService = {
  listByCategory: async ({
    vendor_id,
    store_id,
    category_id,
    page,
    limit,
    search,
  }) => {
    if (!category_id || !String(category_id).trim()) {
      throw new AppError(400, "category_id is required");
    }

    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    toObjectId(category_id, "category_id");

    return ProductService.getProductsByCategoryId({
      category_id: String(category_id).trim(),
      store_id: String(storeId),
      user_id: vendorId,
      page,
      limit,
      search,
    });
  },

  getDetails: async ({ vendor_id, store_id, product_id }) => {
    if (!product_id || !String(product_id).trim()) {
      throw new AppError(400, "product_id is required");
    }

    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);
    const productId = toObjectId(product_id, "product_id");

    const product = await Product.findOne({
      _id: productId,
      store_id: storeId,
    })
      .select("_id")
      .lean()
      .exec();

    if (!product) {
      throw new AppError(404, "Product not found");
    }

    return ProductService.getMobileProductById(String(productId), {
      user_id: vendorId,
    });
  },
};
