import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  workoutHistoryQuerySchema,
  workoutSchema,
  workoutStatsQuerySchema,
} from "../src/validation/workout.schema";

describe("workoutSchema", () => {
  test("accepts a complete valid workout", () => {
    const result = workoutSchema.safeParse({
      combo: "1-2-3",
      reps: 5,
      durationMs: 60_000,
      detectedPunches: 20,
      punchBreakdown: { jab: 8, cross: 8, hook: 4, uppercut: 0 },
    });
    assert.equal(result.success, true);
  });

  test("allows omitting optional fields and partial breakdowns", () => {
    const result = workoutSchema.safeParse({
      combo: "Jab",
      reps: 1,
      punchBreakdown: { jab: 3 },
    });
    assert.equal(result.success, true);
  });

  test("rejects invalid reps", () => {
    for (const reps of [0, 201, 2.5, "5", undefined]) {
      const result = workoutSchema.safeParse({ combo: "1-2", reps });
      assert.equal(result.success, false, `expected reps=${String(reps)} to fail`);
    }
  });

  test("rejects empty, overlong and missing combos", () => {
    for (const combo of ["", "   ", "x".repeat(121), undefined]) {
      const result = workoutSchema.safeParse({ combo, reps: 3 });
      assert.equal(result.success, false);
    }
  });

  test("rejects negative counts and excessive duration", () => {
    assert.equal(
      workoutSchema.safeParse({ combo: "1", reps: 1, detectedPunches: -1 }).success,
      false,
    );
    assert.equal(
      workoutSchema.safeParse({ combo: "1", reps: 1, punchBreakdown: { jab: -1 } }).success,
      false,
    );
    assert.equal(
      workoutSchema.safeParse({ combo: "1", reps: 1, durationMs: -5 }).success,
      false,
    );
    assert.equal(
      workoutSchema.safeParse({ combo: "1", reps: 1, durationMs: 6 * 60 * 60 * 1000 + 1 }).success,
      false,
    );
  });
});

describe("workoutStatsQuerySchema", () => {
  test("applies defaults", () => {
    const result = workoutStatsQuerySchema.parse({});
    assert.deepEqual(result, { days: 7, tzOffsetMinutes: 0 });
  });

  test("coerces query strings", () => {
    const result = workoutStatsQuerySchema.parse({
      days: "30",
      tzOffsetMinutes: "330",
    });
    assert.deepEqual(result, { days: 30, tzOffsetMinutes: 330 });
  });

  test("enforces bounds", () => {
    assert.equal(workoutStatsQuerySchema.safeParse({ days: 0 }).success, false);
    assert.equal(workoutStatsQuerySchema.safeParse({ days: 91 }).success, false);
    assert.equal(workoutStatsQuerySchema.safeParse({ days: 7.5 }).success, false);
    assert.equal(
      workoutStatsQuerySchema.safeParse({ tzOffsetMinutes: 841 }).success,
      false,
    );
    assert.equal(
      workoutStatsQuerySchema.safeParse({ tzOffsetMinutes: -721 }).success,
      false,
    );
  });
});

describe("workoutHistoryQuerySchema", () => {
  test("defaults to 10 and caps at 50", () => {
    assert.equal(workoutHistoryQuerySchema.parse({}).limit, 10);
    assert.equal(workoutHistoryQuerySchema.parse({ limit: "50" }).limit, 50);
    assert.equal(workoutHistoryQuerySchema.safeParse({ limit: "51" }).success, false);
    assert.equal(workoutHistoryQuerySchema.safeParse({ limit: "0" }).success, false);
  });
});
