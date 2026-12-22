export const ORDER_TYPE = Object.freeze({
  DELIVERY: "delivery",
  PICKUP: "pickup",
});
export const ORDER_STATUS = Object.freeze({
  PAYMENT_PENDING: "payment_pending",
  PLACED: "placed",
  PENDING: "pending",
  CONFIRMED: "confirmed",
  PACKED: "packed",
  SHIPPED: "shipped",
  DELIVERED: "delivered",
  CANCELLED: "cancelled",
});
export const PICKUP_PAYMENT_METHODS = ["ONLINE", "PAY_AT_STORE"];
export const DELIVERY_PAYMENT_METHODS = ["COD", "ONLINE", "WALLET"];

export const ORDER_TYPE_VALUES = Object.values(ORDER_TYPE);
export const ORDER_STATUS_VALUES = Object.values(ORDER_STATUS);
