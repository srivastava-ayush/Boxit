import { z, ZodTypeAny } from "zod";
import { HttpError } from "./http-error";

/**
 * Validates query-string params (which are always strings) into typed values.
 * Throws a 400 HttpError with field details instead of letting bad input reach
 * a Mongo aggregation.
 */
export const parseQuery = <T extends ZodTypeAny>(
  schema: T,
  value: unknown,
): z.infer<T> => {
  const result = schema.safeParse(value);

  if (!result.success) {
    throw new HttpError(
      400,
      result.error.issues[0]?.message ?? "Invalid query parameters",
      result.error.issues.map((issue) => ({
        field: issue.path.join(".") || "query",
        message: issue.message,
      })),
    );
  }

  return result.data;
};
