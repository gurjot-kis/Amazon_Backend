import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosCategoryService } from "../../services/pos/category.service.js";
import { AppError } from "../../utils/AppError.js";

export const PosCategoryController = {
  listCategories: async (req, res) => {
    try {
      const { store_id, page, limit } = req.query || {};
      const { data, pagination } = await PosCategoryService.listCategories({
        vendor_id: req.user._id,
        store_id,
        page,
        limit,
      });

      return sendSuccess(res, {
        message: "Categories fetched successfully",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-category]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to fetch categories",
      });
    }
  },
};
