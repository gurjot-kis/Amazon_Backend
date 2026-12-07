import Order from "../../models/order.model.js";
import User from "../../models/user.model.js";
import { OrderService } from "../../services/order.service.js";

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
};
