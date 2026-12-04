import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosReportService } from "../../services/pos/report.service.js";
import { AppError } from "../../utils/AppError.js";

export const PosReportController = {
  getReport: async (req, res) => {
    try {
      const data = await PosReportService.getStoreReport({
        vendor_id: req.user._id,
        store_id: req.query?.store_id,
        filter: req.query?.filter,
        start_date: req.query?.start_date,
        end_date: req.query?.end_date,
      });

      return sendSuccess(res, {
        message: "Report fetched successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-report]", err);
      return sendError(res, { code: 500, message: "Unable to fetch report" });
    }
  },
};
