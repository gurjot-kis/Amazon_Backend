import mongoose from "mongoose";

const StoreCustomerSchema = new mongoose.Schema(
  {
    store_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Store",
      required: true,
      index: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
  },
  { timestamps: true, versionKey: false },
);

StoreCustomerSchema.index({ store_id: 1, user_id: 1 }, { unique: true });

const StoreCustomer = mongoose.model("StoreCustomer", StoreCustomerSchema);

export default StoreCustomer;
