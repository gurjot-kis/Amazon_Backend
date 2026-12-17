import { sendError, sendSuccess } from "../../helpers/response.helper.js";
import ProductService from "../../services/product.service.js";
import { AppError } from "../../utils/AppError.js";

const activeStoreId = (req) => {
  const id = req.activeStoreId;
  if (!id) throw new AppError(400, "No active store selected");
  return id;
};

export const ProductController = {
  getProductsByCategoryId: async (req, res, next) => {
    try {
      const { categoryId } = req.params;
      const { page, limit, search } = req.query;

      const { data, pagination } = await ProductService.getProductsByCategoryId(
        {
          category_id: categoryId,
          store_id: activeStoreId(req),
          user_id: req.user._id,
          page,
          limit,
          search,
        },
      );

      return sendSuccess(res, {
        message: "Products fetched successfully for the category",
        data,
        pagination,
      });
    } catch (error) {
      next(error);
    }
  },

  productDetails: async (req, res, next) => {
    try {
      const { id } = req.params;
      const product = await ProductService.getMobileProductById(id, {
        user_id: req.user._id,
      });

      return sendSuccess(res, {
        message: "Product fetched successfully",
        data: product,
      });
    } catch (error) {
      next(error);
    }
  },

  searchByName: async (req, res) => {
    try {
      const { name, page, limit } = req.query || {};
      const { data, pagination } = await ProductService.searchByName({
        store_id: activeStoreId(req),
        name,
        page,
        limit,
      });

      return sendSuccess(res, {
        message: "Products fetched successfully",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[user-product]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to search products",
      });
    }
  },
};

export default ProductController;
