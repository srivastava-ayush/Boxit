import { z } from "zod";

/** Tokens are generated with crypto.randomBytes(32).toString("hex"). */
export const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

const username = z
  .string({ required_error: "Username is required" })
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9_]{3,20}$/,
    "Username must be 3-20 characters and contain only lowercase letters, numbers, and underscores",
  );

const email = z
  .string({ required_error: "Email is required" })
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254, "Email is too long");

const password = z
  .string({ required_error: "Password is required" })
  .min(8, "Password must be at least 8 characters")
  .max(100, "Password must be at most 100 characters");

const token = z
  .string({ required_error: "Token is required" })
  .regex(TOKEN_PATTERN, "Invalid token format");

export const registerSchema = z.object({
  username,
  email,
  password,
});

export const loginSchema = z.object({
  // Deliberately laxer than register: existing accounts may contain
  // characters the new registration rules no longer allow.
  username: z
    .string({ required_error: "Username is required" })
    .trim()
    .toLowerCase()
    .min(1, "Username is required")
    .max(64, "Username is too long"),
  password: z
    .string({ required_error: "Password is required" })
    .min(1, "Password is required")
    .max(100, "Password must be at most 100 characters"),
});

export const googleLoginSchema = z.object({
  credential: z
    .string({ required_error: "Google credential is required" })
    .trim()
    .min(20, "Invalid Google credential")
    .max(4096, "Google credential is too long"),
});

export const forgotPasswordSchema = z.object({ email });

export const resendVerificationSchema = z.object({ email });

export const resetPasswordSchema = z.object({
  token,
  newPassword: password,
});

export const verifyEmailParamsSchema = z.object({ token });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
