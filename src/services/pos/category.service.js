import Store from "../../models/store.model.js";
import CategoryService from "../../services/category.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";

export const PosCategoryService = {
  listCategories: async ({ vendor_id, store_id, page, limit }) => {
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

    return CategoryService.getAllCategoriesForUser({
      store_id: String(storeId),
      page,
      limit,
    });
  },
};
