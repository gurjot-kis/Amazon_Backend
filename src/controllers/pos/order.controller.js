import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosOrderService } from "../../services/pos/order.service.js";
import { AppError } from "../../utils/AppError.js";

export const PosOrderController = {
  listOrders: async (req, res) => {
    try {
      const { store_id, status, search, page, limit } = req.query || {};
      const { orders, pagination } = await PosOrderService.listOrders({
        vendor_id: req.user._id,
        store_id,
        status,
        search,
        page,
        limit,
      });

      return sendSuccess(res, {
        message: "Orders fetched successfully",
        data: orders,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (err?.name === "ValidationError") {
        return sendError(res, { code: 400, message: err.message });
      }
      console.error("[pos-order]", err);
      return sendError(res, { code: 500, message: "Unable to fetch orders" });
    }
  },
};
