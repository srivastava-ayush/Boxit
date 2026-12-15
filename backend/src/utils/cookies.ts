import { CookieOptions, Response } from "express";
import { env } from "../configs/env";
import { AUTH_TOKEN_TTL_SECONDS } from "./jwt";

export const AUTH_COOKIE_NAME = "token";

/**
 * Every place that sets or clears the auth cookie goes through this helper.
 * Setting and clearing must use identical options or browsers keep the old
 * cookie around / refuse to overwrite it.
 */
const baseCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? "none" : "lax",
  path: "/",
  ...(env.cookieDomain ? { domain: env.cookieDomain } : {}),
});

export const setAuthCookie = (res: Response, token: string): void => {
  res.cookie(AUTH_COOKIE_NAME, token, {
    ...baseCookieOptions(),
    maxAge: AUTH_TOKEN_TTL_SECONDS * 1000,
  });
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie(AUTH_COOKIE_NAME, baseCookieOptions());
};
