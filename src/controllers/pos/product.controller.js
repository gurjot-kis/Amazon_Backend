import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosProductService } from "../../services/pos/product.service.js";
import { AppError } from "../../utils/AppError.js";

const clientErrorStatus = {
  "Valid category ID is required": 400,
  "Valid store ID is required": 400,
  "Store is not available": 404,
  "Product not found": 404,
};

export const PosProductController = {
  listByCategory: async (req, res) => {
    try {
      const { store_id, page, limit, search } = req.query || {};
      const { data, pagination } = await PosProductService.listByCategory({
        vendor_id: req.user._id,
        store_id,
        category_id: req.params?.categoryId,
        page,
        limit,
        search,
      });

      return sendSuccess(res, {
        message: "Products fetched successfully for the category",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (clientErrorStatus[err?.message]) {
        return sendError(res, {
          code: clientErrorStatus[err.message],
          message: err.message,
        });
      }
      console.error("[pos-product]", err);
      return sendError(res, { code: 500, message: "Unable to fetch products" });
    }
  },

  listLowStock: async (req, res) => {
    try {
      const { store_id, page, limit } = req.query || {};
      const { data, pagination } = await PosProductService.listLowStock({
        vendor_id: req.user._id,
        store_id,
        page,
        limit,
      });

      return sendSuccess(res, {
        message: "Low stock products fetched successfully",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-product]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to fetch low stock products",
      });
    }
  },

  listTopSelling: async (req, res) => {
    try {
      const { store_id, page, limit } = req.query || {};
      const { data, pagination } = await PosProductService.listTopSelling({
        vendor_id: req.user._id,
        store_id,
        page,
        limit,
      });

      return sendSuccess(res, {
        message: "Top selling products fetched successfully",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-product]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to fetch top selling products",
      });
    }
  },

  searchByName: async (req, res) => {
    try {
      const { store_id, name, page, limit } = req.query || {};
      const { data, pagination } = await PosProductService.searchByName({
        vendor_id: req.user._id,
        store_id,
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
      console.error("[pos-product]", err);
      return sendError(res, { code: 500, message: "Unable to search products" });
    }
  },

  getDetails: async (req, res) => {
    try {
      const data = await PosProductService.getDetails({
        vendor_id: req.user._id,
        store_id: req.query?.store_id,
        product_id: req.params?.productId,
      });

      return sendSuccess(res, {
        message: "Product fetched successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (clientErrorStatus[err?.message]) {
        return sendError(res, {
          code: clientErrorStatus[err.message],
          message: err.message,
        });
      }
      console.error("[pos-product]", err);
      return sendError(res, { code: 500, message: "Unable to fetch product" });
    }
  },
};
