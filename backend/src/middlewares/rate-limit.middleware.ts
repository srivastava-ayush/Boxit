import rateLimit from "express-rate-limit";
import { Request } from "express";

const commonOptions = {
  standardHeaders: "draft-7" as const,
  legacyHeaders: false,
};

const fifteenMinutes = 15 * 60 * 1000;
const oneHour = 60 * 60 * 1000;

const tooManyRequests = (message: string) => ({ success: false, message });

/** Broad safety net for every API route. */
export const apiLimiter = rateLimit({
  ...commonOptions,
  windowMs: fifteenMinutes,
  limit: 300,
  message: tooManyRequests("Too many requests. Please try again later."),
});

/** Successful logins do not count toward the limit. */
export const loginLimiter = rateLimit({
  ...commonOptions,
  windowMs: fifteenMinutes,
  limit: 10,
  skipSuccessfulRequests: true,
  message: tooManyRequests(
    "Too many login attempts. Please wait 15 minutes and try again.",
  ),
});

export const registerLimiter = rateLimit({
  ...commonOptions,
  windowMs: oneHour,
  limit: 5,
  message: tooManyRequests(
    "Too many accounts created from this address. Please try again later.",
  ),
});

const emailKey = (req: Request): string => {
  const email = (req.body as { email?: unknown } | undefined)?.email;

  return typeof email === "string"
    ? `email:${email.trim().toLowerCase()}`
    : `ip:${req.ip ?? "unknown"}`;
};

/**
 * Caps reset/verification emails per address so nobody can use the app to
 * email-bomb a victim (or burn the Brevo quota).
 */
export const authEmailLimiter = rateLimit({
  ...commonOptions,
  windowMs: oneHour,
  limit: 3,
  keyGenerator: emailKey,
  message: tooManyRequests(
    "Too many emails requested for this address. Please check your inbox and try again later.",
  ),
});

export const passwordResetLimiter = rateLimit({
  ...commonOptions,
  windowMs: fifteenMinutes,
  limit: 10,
  message: tooManyRequests("Too many reset attempts. Please try again later."),
});

export const verifyEmailLimiter = rateLimit({
  ...commonOptions,
  windowMs: fifteenMinutes,
  limit: 20,
  message: tooManyRequests("Too many verification attempts. Please try again later."),
});
