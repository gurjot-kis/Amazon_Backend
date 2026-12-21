import mongoose from "mongoose";

const PaymentPartSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const OrderPaymentSchema = new mongoose.Schema(
  {
    store_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Store",
      required: true,
      index: true,
    },
    order_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true,
      unique: true,
    },
    user_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    order_total: { type: Number, required: true, min: 0 },
    paid_amount: { type: Number, required: true, min: 0, default: 0 },
    pending_amount: { type: Number, required: true, min: 0, default: 0 },
    payment_status: {
      type: String,
      enum: ["pending", "partial", "paid"],
      default: "pending",
    },
    parts: { type: [PaymentPartSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

const PosOrderPayment = mongoose.model("PosOrderPayment", OrderPaymentSchema);

export default PosOrderPayment;
