import mongoose from "mongoose";
import Store from "../../models/store.model.js";
import { paginateAggregate } from "../pagination.service.js";

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizePagination = (page, limit) => ({
  page: Math.max(Number(page) || 1, 1),
  limit: Math.min(Math.max(Number(limit) || 10, 1), 100),
});

export const PosStoreService = {
  getVendorStores: async (
    vendor_id,
    { page, limit, search = "", status = "", verification_status = "" } = {},
  ) => {
    const match = { vendor_id: new mongoose.Types.ObjectId(vendor_id) };
    const term = String(search || "").trim();

    if (term) {
      match.store_name = { $regex: escapeRegex(term), $options: "i" };
    }
    if (status) match.status = String(status).trim();
    if (verification_status) {
      match.verification_status = String(verification_status).trim();
    }

    return paginateAggregate(
      Store,
      [
        { $match: match },
        { $sort: { is_default: -1, createdAt: -1 } },
      ],
      normalizePagination(page, limit),
    );
  },
};
