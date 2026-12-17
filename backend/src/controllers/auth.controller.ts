import { Request, Response } from "express";
import crypto from "crypto";
import User, { type UserDocument } from "../models/user.model";
import { env } from "../configs/env";
import { HttpError } from "../utils/http-error";
import { asyncHandler } from "../utils/async-handler";
import { generateToken } from "../utils/jwt";
import { clearAuthCookie, setAuthCookie } from "../utils/cookies";
import { verifyGoogleIdToken } from "../utils/google";
import { usernameBaseFromEmail } from "../utils/username";
import { TOKEN_PATTERN } from "../validation/auth.schema";
import {
  sendResetEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
} from "../utils/email";

const VERIFICATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const VERIFICATION_XP = 50;
const DAILY_STREAK_XP = 50;

const newToken = (): string => crypto.randomBytes(32).toString("hex");

/**
 * Same response whether or not an account exists, so forgot-password and
 * resend-verification cannot be used to enumerate registered emails.
 */
const GENERIC_EMAIL_RESPONSE = {
  success: true,
  message:
    "If that email belongs to an account that needs it, you'll receive an email shortly.",
};

const publicUser = (user: UserDocument) => ({
  _id: user._id,
  username: user.username,
  email: user.email,
  xp: user.xp,
  level: user.level,
  streak: user.streak,
  achievements: user.achievements,
});

/**
 * Shared post-authentication step for password and Google logins: updates the
 * streak, awards daily login XP, saves, sets the auth cookie and responds.
 */
const completeLogin = async (
  user: UserDocument,
  res: Response,
  message: string,
): Promise<void> => {
  const prevLastLogin = user.lastLogin;
  user.updateStreak();

  const isNewDayLogin =
    !prevLastLogin ||
    !user.lastLogin ||
    prevLastLogin.getTime() !== user.lastLogin.getTime();

  let streakReward: { xpGained: number; levelGained: number } | null = null;
  if (isNewDayLogin) {
    const levelGained = user.addXP(DAILY_STREAK_XP);
    streakReward = { xpGained: DAILY_STREAK_XP, levelGained };
  }

  await user.save({ validateBeforeSave: false });

  setAuthCookie(res, generateToken(user._id.toString()));

  res.json({
    success: true,
    message,
    user: publicUser(user),
    streakReward,
  });
};

const createUniqueUsername = async (email: string): Promise<string> => {
  const base = usernameBaseFromEmail(email);

  if (!(await User.exists({ username: base }))) return base;

  for (let i = 1; i <= 999; i += 1) {
    const suffix = String(i);
    const candidate = `${base.slice(0, 20 - suffix.length)}${suffix}`;
    if (!(await User.exists({ username: candidate }))) return candidate;
  }

  return `${base.slice(0, 12)}_${crypto.randomBytes(3).toString("hex")}`.slice(
    0,
    20,
  );
};

// REGISTER
export const registerUser = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { username, email, password } = req.body;

    const existing = await User.findOne({
      $or: [{ username }, { email }],
    }).select("username email");

    if (existing) {
      throw new HttpError(
        409,
        existing.username === username
          ? "Username is already taken"
          : "An account with this email already exists",
      );
    }

    const verificationToken = newToken();

    await User.create({
      username,
      email,
      password,
      verificationToken,
      verificationTokenExpires: new Date(
        Date.now() + VERIFICATION_TOKEN_TTL_MS,
      ),
    });

    sendVerificationEmail(email, verificationToken).catch((err) =>
      console.error("[AUTH] Background verification email failed:", err),
    );

    res.status(201).json({
      success: true,
      message: "Account created! Check your email to verify.",
    });
  },
);

// LOGIN
export const loginUser = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { username, password } = req.body;

    const user = await User.findOne({ username }).select("+password");

    if (!user || !user.password) {
      throw new HttpError(400, "Invalid credentials");
    }

    const isMatch = await user.matchPassword(password);
    if (!isMatch) {
      throw new HttpError(400, "Invalid credentials");
    }

    if (!user.isVerified) {
      throw new HttpError(
        403,
        "Please verify your email before logging in",
      );
    }

    await completeLogin(user, res, "Login successful ✅");
  },
);

// GOOGLE OAUTH (Google Identity Services ID token)
export const googleLogin = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    if (!env.googleClientId) {
      throw new HttpError(503, "Google sign-in is not configured");
    }

    let profile;
    try {
      profile = await verifyGoogleIdToken(
        req.body.credential,
        env.googleClientId,
      );
    } catch (err) {
      console.warn("[AUTH] Google token verification failed:", err);
      throw new HttpError(401, "Google sign-in failed. Please try again.");
    }

    if (!profile.emailVerified) {
      throw new HttpError(401, "Google account email is not verified");
    }

    let user = await User.findOne({ googleId: profile.sub });
    let createdNewUser = false;

    if (!user) {
      user = await User.findOne({ email: profile.email });

      if (user) {
        if (user.googleId && user.googleId !== profile.sub) {
          throw new HttpError(
            409,
            "This email is already linked to a different Google account",
          );
        }
        user.googleId = profile.sub;
      } else {
        const username = await createUniqueUsername(profile.email);
        user = new User({
          username,
          email: profile.email,
          googleId: profile.sub,
          isVerified: false,
        });
        createdNewUser = true;
      }
    }

    if (!user.isVerified) {
      user.isVerified = true;
      user.verificationToken = undefined;
      user.verificationTokenExpires = undefined;
      user.addXP(VERIFICATION_XP);

      if (createdNewUser) {
        sendWelcomeEmail(user.email, user.username).catch((err) =>
          console.error("[AUTH] Background welcome email failed:", err),
        );
      }
    }

    await completeLogin(user, res, "Login successful ✅");
  },
);

export const logoutUser = (_req: Request, res: Response): void => {
  clearAuthCookie(res);
  res.json({ success: true, message: "Logged out ✅" });
};

export const returnUser = (req: Request, res: Response): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: "Not authorized" });
    return;
  }

  res.json(req.user);
};

export const verifyEmail = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const token =
      typeof req.params.token === "string" ? req.params.token : "";

    if (!token || !TOKEN_PATTERN.test(token)) {
      throw new HttpError(400, "Invalid or expired verification token");
    }

    const user = await User.findOne({
      verificationToken: token,
      verificationTokenExpires: { $gt: new Date() },
    });

    if (!user) {
      throw new HttpError(400, "Invalid or expired verification token");
    }

    const wasVerified = user.isVerified;

    user.isVerified = true;
    user.verificationToken = undefined;
    user.verificationTokenExpires = undefined;

    if (!wasVerified) {
      user.updateStreak();
      user.addXP(VERIFICATION_XP);
    }

    await user.save({ validateBeforeSave: false });

    if (!wasVerified) {
      sendWelcomeEmail(user.email, user.username).catch((err) =>
        console.error("[AUTH] Background welcome email failed:", err),
      );
    }

    setAuthCookie(res, generateToken(user._id.toString()));

    res.json({
      success: true,
      message: "Email verified successfully",
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        xp: user.xp,
        level: user.level,
        streak: user.streak,
        achievements: user.achievements,
        isVerified: user.isVerified,
      },
    });
  },
);

export const resendVerification = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { email } = req.body;

    const user = await User.findOne({ email });

    if (user && !user.isVerified) {
      const verificationToken = newToken();
      user.verificationToken = verificationToken;
      user.verificationTokenExpires = new Date(
        Date.now() + VERIFICATION_TOKEN_TTL_MS,
      );
      await user.save({ validateBeforeSave: false });

      sendVerificationEmail(email, verificationToken).catch((err) =>
        console.error("[AUTH] Background verification email failed:", err),
      );
    }

    res.json(GENERIC_EMAIL_RESPONSE);
  },
);

export const forgotPassword = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { email } = req.body;

    const user = await User.findOne({ email }).select("+password");

    // Google-only accounts have no password to reset.
    if (user && user.password) {
      const token = newToken();
      user.resetPasswordToken = token;
      user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await user.save({ validateBeforeSave: false });

      sendResetEmail(email, token).catch((err) =>
        console.error("[AUTH] Background reset email failed:", err),
      );
    }

    res.json(GENERIC_EMAIL_RESPONSE);
  },
);

export const resetPassword = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { token, newPassword } = req.body;

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: new Date() },
    }).select("+password");

    if (!user) {
      throw new HttpError(400, "Invalid or expired reset token");
    }

    user.password = newPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    // Password already validated by zod. Skip full-document validation so
    // legacy usernames that predate the charset rule can still reset.
    await user.save({ validateBeforeSave: false });

    res.json({ success: true, message: "Password reset successful" });
  },
);
