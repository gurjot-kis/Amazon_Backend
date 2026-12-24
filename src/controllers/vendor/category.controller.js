import { CategoryService } from "../../services/category.service.js";
import { sendSuccess } from "../../helpers/response.helper.js";

export const CategoryController = {
  getLeafCategories: async (req, res, next) => {
    try {
      const { search, page, limit } = req.query || {};
      const { data, pagination } =
        await CategoryService.getLeafCategoriesForVendor({
          vendor_id: req.user._id,
          search,
          page,
          limit,
        });

      return sendSuccess(res, {
        message: "Leaf categories fetched successfully",
        data,
        pagination,
      });
    } catch (error) {
      next(error);
    }
  },
};

export default CategoryController;
