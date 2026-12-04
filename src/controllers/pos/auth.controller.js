import { PosAuthService } from "../../services/pos/auth.service.js";
import {
  ACCOUNT_DEACTIVATED_MESSAGE,
  ACCOUNT_DELETED_MESSAGE,
} from "../../utils/user-status.js";

const authErrorStatus = (message) => {
  if (message === "Invalid credentials") return 401;
  if (message === "Vendor account required") return 403;
  if (message === ACCOUNT_DEACTIVATED_MESSAGE) return 403;
  if (message === ACCOUNT_DELETED_MESSAGE) return 404;
  return 400;
};

const buildFailureResponse = (res, code, message) => {
  res.status(code).json({
    success: false,
    code,
    message,
    data: null,
  });
};

export const PosAuthController = {
  login: async (req, res) => {
    try {
      const { email, password } = req.body || {};
      const data = await PosAuthService.login({ email, password });

      return res.status(200).json({
        success: true,
        code: 200,
        message: "Login successful",
        data,
      });
    } catch (err) {
      const message = err?.message || "Login failed";
      return buildFailureResponse(res, authErrorStatus(message), message);
    }
  },
};
