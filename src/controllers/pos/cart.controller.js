import { sendError, sendSuccess } from "../../helpers/response.helper.js";
import { PosCartService } from "../../services/pos/cart.service.js";
import { AppError } from "../../utils/AppError.js";

const handleError = (res, err, fallbackMessage) => {
  if (err instanceof AppError || err?.isOperational) {
    return sendError(res, {
      code: err.statusCode || 400,
      message: err.message,
    });
  }

  console.error(`[pos-cart] ${fallbackMessage}:`, err);
  return sendError(res, { code: 500, message: fallbackMessage });
};

const storeIdFrom = (req) => req.query?.store_id || req.body?.store_id;
const userIdFrom = (req) => req.body?.user_id || req.query?.user_id;

export const PosCartController = {
  getCart: async (req, res) => {
    try {
      const data = await PosCartService.getCart({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        user_id: userIdFrom(req),
      });

      return sendSuccess(res, {
        message: "Cart fetched successfully",
        data,
      });
    } catch (err) {
      return handleError(res, err, "Failed to fetch cart");
    }
  },

  addItem: async (req, res) => {
    try {
      const { productId, variantId = null, quantity = 1 } = req.body || {};
      const store_id = storeIdFrom(req);

      const data = await PosCartService.addItem({
        vendor_id: req.user._id,
        store_id,
        user_id: userIdFrom(req),
        productId,
        variantId,
        quantity,
      });

      return sendSuccess(res, { message: "Item added to cart", data });
    } catch (err) {
      return handleError(res, err, "Failed to add item to cart");
    }
  },

  decrementItem: async (req, res) => {
    try {
      const { productId, variantId = null, quantity = 1 } = req.body || {};
      const data = await PosCartService.decrementItem({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        user_id: userIdFrom(req),
        productId,
        variantId,
        quantity,
      });

      return sendSuccess(res, { message: "Cart updated successfully", data });
    } catch (err) {
      return handleError(res, err, "Failed to update cart");
    }
  },

  removeItem: async (req, res) => {
    try {
      const { productId, variantId } = req.body || {};
      const data = await PosCartService.removeItem({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        user_id: userIdFrom(req),
        productId,
        variantId,
      });

      return sendSuccess(res, { message: "Item removed from cart", data });
    } catch (err) {
      return handleError(res, err, "Failed to remove item from cart");
    }
  },

  clearCart: async (req, res) => {
    try {
      const data = await PosCartService.clearCart({
        vendor_id: req.user._id,
        store_id: storeIdFrom(req),
        user_id: userIdFrom(req),
      });

      return sendSuccess(res, {
        message: "Cart cleared successfully",
        data,
      });
    } catch (err) {
      return handleError(res, err, "Failed to clear cart");
    }
  },
};
