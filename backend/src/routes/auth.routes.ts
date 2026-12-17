import express from "express";
import {
  forgotPassword,
  googleLogin,
  loginUser,
  logoutUser,
  registerUser,
  resendVerification,
  resetPassword,
  returnUser,
  verifyEmail,
} from "../controllers/auth.controller";
import { protect } from "../middlewares/auth.middleware";
import { validateBody } from "../middlewares/validate.middleware";
import {
  authEmailLimiter,
  loginLimiter,
  passwordResetLimiter,
  registerLimiter,
  verifyEmailLimiter,
} from "../middlewares/rate-limit.middleware";
import {
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
} from "../validation/auth.schema";

const authRouter = express.Router();

authRouter.post(
  "/register",
  registerLimiter,
  validateBody(registerSchema),
  registerUser,
);
authRouter.post("/login", loginLimiter, validateBody(loginSchema), loginUser);
authRouter.post(
  "/google",
  loginLimiter,
  validateBody(googleLoginSchema),
  googleLogin,
);
authRouter.get("/me", protect, returnUser);
// Deliberately unprotected: a user with an expired token must still be able
// to clear their auth cookie.
authRouter.post("/logout", logoutUser);
authRouter.post(
  "/resend-verification",
  authEmailLimiter,
  validateBody(resendVerificationSchema),
  resendVerification,
);
authRouter.post(
  "/forgot-password",
  authEmailLimiter,
  validateBody(forgotPasswordSchema),
  forgotPassword,
);
authRouter.post(
  "/reset-password",
  passwordResetLimiter,
  validateBody(resetPasswordSchema),
  resetPassword,
);
authRouter.get("/verify-email/:token", verifyEmailLimiter, verifyEmail);

export default authRouter;
