import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosOrderService } from "../../services/pos/order.service.js";
import { OrderService } from "../../services/order.service.js";
import { AppError } from "../../utils/AppError.js";

export const PosOrderController = {
  listOrders: async (req, res) => {
    try {
      const { store_id, status, search, page, limit, filter, start_date, end_date } =
        req.query || {};
      const { orders, pagination } = await PosOrderService.listOrders({
        vendor_id: req.user._id,
        store_id,
        status,
        search,
        page,
        limit,
        filter,
        start_date,
        end_date,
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

  placeMobileOrder: async (req, res) => {
    try {
      const { address_id, paymentMethod, coupon_code } = req.body || {};
      let store_id = req.body?.store_id || req.query?.store_id;
      if (!String(store_id || "").trim()) {
        store_id = await PosOrderService.defaultStoreId(req.user._id);
      }
      const data = await PosOrderService.placeOrder({
        vendor_id: req.user._id,
        store_id,
        address_id,
        paymentMethod: paymentMethod || "ONLINE",
        coupon_code,
      });

      return sendSuccess(res, {
        code: 201,
        message: "Order placed successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (err?.name === "ValidationError") {
        return sendError(res, { code: 400, message: err.message });
      }
      console.error("[pos-order]", err);
      return sendError(res, { code: 500, message: "Unable to place order" });
    }
  },

  updateOrderStatus: async (req, res) => {
    try {
      const data = await OrderService.updateVendorOrderStatus({
        vendor_id: req.user._id,
        order_id: req.params?.order_id,
        status: req.body?.status,
      });
      return sendSuccess(res, {
        message: "Order status updated successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (err?.name === "ValidationError") {
        return sendError(res, { code: 400, message: err.message });
      }
      console.error("[pos-order]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to update order status",
      });
    }
  },

  placeOrder: async (req, res) => {
    try {
      const {
        address_id,
        paymentMethod,
        coupon_code,
        paid_amount,
        user_id,
        orderType,
        pickupAt,
        statusType,
      } = req.body || {};
      const store_id = req.body?.store_id || req.query?.store_id;
      const data = await PosOrderService.placeOrder({
        vendor_id: req.user._id,
        store_id,
        address_id,
        paymentMethod,
        coupon_code,
        paid_amount,
        user_id: user_id || req.query?.user_id,
        order_type: orderType,
        pickup_at: pickupAt,
        statusType,
      });

      return sendSuccess(res, {
        code: 201,
        message: "Order placed successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (err?.name === "ValidationError") {
        return sendError(res, { code: 400, message: err.message });
      }
      console.error("[pos-order]", err);
      return sendError(res, { code: 500, message: "Unable to place order" });
    }
  },
};
