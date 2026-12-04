import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../../models/user.model.js";
import Store from "../../models/store.model.js";
import { assertUserCanLogin, mapUserStatus } from "../../utils/user-status.js";

const signAuthToken = (user) => {
  const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
  const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "365d";

  return jwt.sign(
    {
      _id: user._id.toString(),
      user_id: user.user_id,
      email: user.email,
      role: user.role || "User",
    },
    JWT_SECRET,
    { algorithm: "HS256", expiresIn: JWT_EXPIRES_IN },
  );
};

const resolveVendorStoreId = async (user) => {
  const store = await Store.findOne({ vendor_id: user._id })
    .sort({ is_default: -1, createdAt: 1 })
    .select("_id")
    .lean()
    .exec();

  if (store?._id) return String(store._id);
  if (user.active_store_id) return String(user.active_store_id);
  return "";
};

const buildPosLoginResponse = (user, token, storeId) => ({
  _id: user._id.toString(),
  user_id: user.user_id,
  name: user.name,
  email: user.email,
  phone: user.phone || "",
  countryCode: user.countryCode || "+91",
  role: user.role,
  status: mapUserStatus(user.status),
  profilePicture: user.profilePicture || "",
  token,
  store_id: storeId,
});

export const PosAuthService = {
  login: async ({ email, password }) => {
    if (!email || !password) {
      throw new Error("Email and password are required");
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).exec();

    if (!user || !user.passwordHash) {
      throw new Error("Invalid credentials");
    }

    const isMatch = await bcrypt.compare(String(password), user.passwordHash);
    if (!isMatch) {
      throw new Error("Invalid credentials");
    }

    assertUserCanLogin(user);

    if (user.role !== "Vendor") {
      throw new Error("Vendor account required");
    }

    const token = signAuthToken(user);
    const storeId = await resolveVendorStoreId(user);
    return buildPosLoginResponse(user, token, storeId);
  },
};
