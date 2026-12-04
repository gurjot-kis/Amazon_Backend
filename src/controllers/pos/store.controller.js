import { sendSuccess } from "../../helpers/response.helper.js";
import { PosStoreService } from "../../services/pos/store.service.js";

export const PosStoreController = {
  getStores: async (req, res, next) => {
    try {
      const { page, limit, search, status, verification_status } =
        req.query || {};
      const { data, pagination } = await PosStoreService.getVendorStores(
        req.user._id,
        { page, limit, search, status, verification_status },
      );

      return sendSuccess(res, {
        message: "Stores fetched successfully",
        data,
        pagination,
      });
    } catch (error) {
      next(error);
    }
  },
};
