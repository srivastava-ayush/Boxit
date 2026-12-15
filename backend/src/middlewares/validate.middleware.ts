import { NextFunction, Request, Response } from "express";
import { ZodTypeAny } from "zod";

/**
 * Parses and normalizes req.body against a zod schema. Unknown keys are
 * stripped, so controllers only ever see the fields they expect.
 */
export const validateBody =
  (schema: ZodTypeAny) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      const issues = result.error.issues;

      res.status(400).json({
        success: false,
        // First issue doubles as a human-readable message for the UI.
        message: issues[0]?.message ?? "Invalid request",
        errors: issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          message: issue.message,
        })),
      });
      return;
    }

    req.body = result.data;
    next();
  };
