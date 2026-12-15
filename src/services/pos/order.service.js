import Order from "../../models/order.model.js";
import Store from "../../models/store.model.js";
import User from "../../models/user.model.js";
import { OrderService } from "../../services/order.service.js";
import { AppError } from "../../utils/AppError.js";
import { toObjectId } from "../../utils/object-id.js";

const assertVendorStore = async (vendor_id, store_id) => {
  if (!store_id || !String(store_id).trim()) {
    throw new AppError(400, "store_id is required");
  }

  const vendorId = toObjectId(vendor_id, "vendor_id");
  const storeId = toObjectId(store_id, "store_id");
  const store = await Store.findOne({ _id: storeId, vendor_id: vendorId })
    .select("_id")
    .lean()
    .exec();

  if (!store) {
    throw new AppError(404, "Store not found");
  }

  return { vendorId, storeId };
};

const userImage = (user) => user?.profilePicture || user?.avatar || "";

export const PosOrderService = {
  listOrders: async (params) => {
    const { orders, pagination } = await OrderService.listVendorOrders(params);
    if (!orders.length) return { orders, pagination };

    const orderIds = orders.map((order) => order._id);
    const orderUsers = await Order.find({ _id: { $in: orderIds } })
      .select("user_id")
      .lean()
      .exec();

    const userIds = [
      ...new Set(
        orderUsers
          .map((order) => (order.user_id ? String(order.user_id) : ""))
          .filter(Boolean),
      ),
    ];
    const users = await User.find({ _id: { $in: userIds } })
      .select("profilePicture avatar")
      .lean()
      .exec();

    const imageByUserId = new Map(
      users.map((user) => [String(user._id), userImage(user)]),
    );
    const imageByOrderId = new Map(
      orderUsers.map((order) => [
        String(order._id),
        imageByUserId.get(String(order.user_id)) || "",
      ]),
    );

    return {
      orders: orders.map((order) => ({
        ...order,
        user_image: imageByOrderId.get(String(order._id)) || "",
      })),
      pagination,
    };
  },

  placeOrder: async ({
    vendor_id,
    store_id,
    address_id,
    paymentMethod,
    coupon_code,
  }) => {
    const { vendorId, storeId } = await assertVendorStore(vendor_id, store_id);

    return OrderService.placeOrder({
      user_id: vendorId,
      store_id: String(storeId),
      address_id,
      paymentMethod,
      coupon_code,
    });
  },
};
