import jwt, { JwtPayload } from "jsonwebtoken";
import { env } from "../configs/env";

/** Single source of truth for how long an auth token (and its cookie) lives. */
export const AUTH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface AuthTokenPayload extends JwtPayload {
  id: string;
}

export const generateToken = (userId: string): string =>
  jwt.sign({ id: userId }, env.jwtSecret, {
    expiresIn: AUTH_TOKEN_TTL_SECONDS,
  });

export const verifyAuthToken = (token: string): AuthTokenPayload => {
  const decoded = jwt.verify(token, env.jwtSecret);

  if (typeof decoded === "string" || typeof decoded.id !== "string") {
    throw new Error("Malformed auth token payload");
  }

  return decoded as AuthTokenPayload;
};
