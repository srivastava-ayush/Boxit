import { z } from "zod";

const punchCount = z
  .number()
  .int("Punch counts must be whole numbers")
  .min(0, "Punch counts cannot be negative")
  .max(10_000, "Punch count is unrealistically high");

export const workoutSchema = z.object({
  combo: z
    .string({ required_error: "Combo is required" })
    .trim()
    .min(1, "Combo is required")
    .max(120, "Combo is too long"),
  reps: z
    .number({ required_error: "Reps is required", invalid_type_error: "Reps must be a number" })
    .int("Reps must be a whole number")
    .min(1, "Reps must be at least 1")
    .max(200, "Reps must be at most 200"),
  /** Wall-clock session length; optional because not every client reports it. */
  durationMs: z
    .number({ invalid_type_error: "Duration must be a number" })
    .int("Duration must be a whole number of milliseconds")
    .min(0, "Duration cannot be negative")
    .max(6 * 60 * 60 * 1000, "Duration is too long")
    .optional(),
  detectedPunches: punchCount.optional(),
  punchBreakdown: z
    .object({
      jab: punchCount,
      cross: punchCount,
      hook: punchCount,
      uppercut: punchCount,
    })
    .partial()
    .optional(),
});

export const workoutStatsQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .min(1, "days must be between 1 and 90")
    .max(90, "days must be between 1 and 90")
    .default(7),
  tzOffsetMinutes: z.coerce
    .number()
    .int()
    .min(-720, "tzOffsetMinutes must be between -720 and 840")
    .max(840, "tzOffsetMinutes must be between -720 and 840")
    .default(0),
});

export const workoutHistoryQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1, "limit must be between 1 and 50")
    .max(50, "limit must be between 1 and 50")
    .default(10),
});

export type WorkoutInput = z.infer<typeof workoutSchema>;
export type WorkoutStatsQuery = z.infer<typeof workoutStatsQuerySchema>;
