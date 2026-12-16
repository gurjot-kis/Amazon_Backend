import fs from "fs";
import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosCustomerService } from "../../services/pos/customer.service.js";
import { AppError } from "../../utils/AppError.js";

const removeUpload = (filePath) => {
  if (filePath) fs.unlink(filePath, () => {});
};

export const PosCustomerController = {
  listCustomers: async (req, res) => {
    try {
      const { store_id, page, limit, search, name, email, phone } =
        req.query || {};
      const { data, pagination } = await PosCustomerService.listCustomers({
        vendor_id: req.user._id,
        store_id,
        page,
        limit,
        search,
        name,
        email,
        phone,
      });

      return sendSuccess(res, {
        message: "Customers fetched successfully",
        data,
        pagination,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-customer]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to fetch customers",
      });
    }
  },

  addCustomer: async (req, res) => {
    const uploadedPath = req.file?.path || "";
    try {
      const { name, email, phone, countryCode } = req.body || {};
      const store_id = req.body?.store_id || req.query?.store_id;
      const profilePicture = req.file
        ? `/uploads/profiles/${req.file.filename}`
        : req.body?.profilePicture;
      const data = await PosCustomerService.addCustomer({
        vendor_id: req.user._id,
        store_id,
        name,
        email,
        phone,
        countryCode,
        profilePicture,
        uploadedPath,
      });

      return sendSuccess(res, {
        code: 201,
        message: "Customer added successfully",
        data,
      });
    } catch (err) {
      removeUpload(uploadedPath);
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      if (err?.code === 11000) {
        return sendError(res, { code: 409, message: "Email already in use" });
      }
      console.error("[pos-customer]", err);
      return sendError(res, { code: 500, message: "Unable to add customer" });
    }
  },
};
