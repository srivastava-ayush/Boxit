import { z } from "zod";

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
});

export type WorkoutInput = z.infer<typeof workoutSchema>;
