import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { parseQuery } from "../src/utils/parse-query";
import { HttpError } from "../src/utils/http-error";

describe("parseQuery", () => {
  test("returns parsed and coerced data", () => {
    const schema = z.object({ limit: z.coerce.number().int().min(1).max(10).default(5) });
    assert.deepEqual(parseQuery(schema, { limit: "7" }), { limit: 7 });
    assert.deepEqual(parseQuery(schema, {}), { limit: 5 });
  });

  test("throws a 400 HttpError with field details", () => {
    const schema = z.object({ limit: z.coerce.number().int().max(10) });

    assert.throws(
      () => parseQuery(schema, { limit: "20" }),
      (error: unknown) => {
        assert.ok(error instanceof HttpError);
        assert.equal(error.status, 400);
        const details = error.details as Array<{ field: string; message: string }>;
        assert.equal(details[0]?.field, "limit");
        assert.ok(details[0]?.message);
        return true;
      },
    );
  });
});
