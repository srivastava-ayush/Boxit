import { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { HttpError } from "../utils/http-error";

export const notFoundHandler = (req: Request, res: Response): void => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.originalUrl} not found`,
  });
};

const isJsonParseError = (err: unknown): boolean =>
  err instanceof SyntaxError && "body" in err;

/**
 * Single place where errors become responses. Internal details (stack traces,
 * Mongo/driver messages) are logged server-side and never sent to clients.
 */
export const errorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      success: false,
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
    return;
  }

  if (isJsonParseError(err)) {
    res.status(400).json({ success: false, message: "Malformed JSON body" });
    return;
  }

  if (err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({
      success: false,
      message: Object.values(err.errors)[0]?.message ?? "Invalid request",
    });
    return;
  }

  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({ success: false, message: "Invalid identifier" });
    return;
  }

  const isDuplicateKey =
    typeof err === "object" &&
    err !== null &&
    (err as { code?: number }).code === 11000;

  if (isDuplicateKey) {
    res.status(409).json({
      success: false,
      message: "That username or email is already registered",
    });
    return;
  }

  console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({
    success: false,
    message: "Something went wrong. Please try again.",
  });
};
