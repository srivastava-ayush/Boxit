import { NextFunction, Request, Response } from "express";
import User from "../models/user.model";
import { AUTH_COOKIE_NAME } from "../utils/cookies";
import { verifyAuthToken } from "../utils/jwt";

export const protect = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : undefined;
  const token = bearerToken || req.cookies?.[AUTH_COOKIE_NAME];

  if (!token) {
    res.status(401).json({ success: false, message: "Not authorized" });
    return;
  }

  try {
    const decoded = verifyAuthToken(token);
    const user = await User.findById(decoded.id);

    if (!user) {
      res.status(401).json({ success: false, message: "Not authorized" });
      return;
    }

    req.user = user;
    next();
  } catch {
    res
      .status(401)
      .json({ success: false, message: "Session expired. Please log in again." });
  }
};
