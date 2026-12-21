import fs from "fs";
import { sendSuccess, sendError } from "../../helpers/response.helper.js";
import { PosCustomerService } from "../../services/pos/customer.service.js";
import { PosOrderPaymentService } from "../../services/pos/order-payment.service.js";
import { PosPaymentService } from "../../services/pos/payment.service.js";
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
      const body = req.body || {};
      const { name, email, phone, countryCode } = body;
      const store_id = body.store_id || req.query?.store_id;
      const profilePicture = req.file
        ? `/uploads/profiles/${req.file.filename}`
        : body.profilePicture;
      const data = await PosCustomerService.addCustomer({
        vendor_id: req.user._id,
        store_id,
        name,
        email,
        phone,
        countryCode,
        profilePicture,
        uploadedPath,
        address: {
          fullName: body.fullName,
          addressLine1: body.addressLine1,
          addressLine2: body.addressLine2,
          label: body.label,
          landmark: body.landmark,
          city: body.city,
          state: body.state,
          country: body.country,
          pincode: body.pincode,
          isDefault: body.isDefault,
          latitude: body.latitude,
          longitude: body.longitude,
        },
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

  listOrders: async (req, res) => {
    try {
      const data = await PosOrderPaymentService.listCustomerOrders({
        vendor_id: req.user._id,
        store_id: req.query?.store_id,
        customer_id: req.params?.customerId,
      });
      return sendSuccess(res, {
        message: "Customer orders fetched successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-customer]", err);
      return sendError(res, {
        code: 500,
        message: "Unable to fetch customer orders",
      });
    }
  },

  applyPayment: async (req, res) => {
    try {
      const { amount, method, orders } = req.body || {};
      const data = await PosOrderPaymentService.applyPayment({
        vendor_id: req.user._id,
        store_id: req.body?.store_id || req.query?.store_id,
        customer_id: req.params?.customerId,
        amount,
        method,
        orders,
      });
      return sendSuccess(res, {
        message: data.razorpay
          ? "Complete the payment in Razorpay"
          : "Payment applied successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-customer]", err);
      return sendError(res, { code: 500, message: "Unable to apply payment" });
    }
  },

  verifyPayment: async (req, res) => {
    try {
      const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
        req.body || {};
      const data = await PosPaymentService.verifyRazorpayPayment({
        vendor_id: req.user._id,
        store_id: req.body?.store_id || req.query?.store_id,
        customer_id: req.params?.customerId,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      });
      return sendSuccess(res, {
        message: "Payment verified successfully",
        data,
      });
    } catch (err) {
      if (err instanceof AppError) {
        return sendError(res, { code: err.statusCode, message: err.message });
      }
      console.error("[pos-customer]", err);
      return sendError(res, { code: 500, message: "Unable to verify payment" });
    }
  },

  editCustomer: async (req, res) => {
    const uploadedPath = req.file?.path || "";
    try {
      const body = req.body || {};
      const store_id = body.store_id || req.query?.store_id;
      const profilePicture = req.file
        ? `/uploads/profiles/${req.file.filename}`
        : body.profilePicture;
      const data = await PosCustomerService.updateCustomer({
        vendor_id: req.user._id,
        store_id,
        customer_id: req.params?.customerId,
        name: body.name,
        email: body.email,
        phone: body.phone,
        countryCode: body.countryCode,
        profilePicture,
        uploadedPath,
        address: {
          fullName: body.fullName,
          addressLine1: body.addressLine1,
          addressLine2: body.addressLine2,
          label: body.label,
          landmark: body.landmark,
          city: body.city,
          state: body.state,
          country: body.country,
          pincode: body.pincode,
          isDefault: body.isDefault,
          latitude: body.latitude,
          longitude: body.longitude,
        },
      });

      return sendSuccess(res, {
        message: "Customer updated successfully",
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
      return sendError(res, { code: 500, message: "Unable to update customer" });
    }
  },
};
