import mongoose from "mongoose";

export interface IPunchBreakdown {
  jab?: number;
  cross?: number;
  hook?: number;
  uppercut?: number;
}

export interface IWorkout extends mongoose.Document {
  user: mongoose.Types.ObjectId;
  combo: string;
  reps: number;
  durationMs?: number;
  detectedPunches?: number;
  punchBreakdown?: IPunchBreakdown;
  xpGained: number;
  createdAt: Date;
  updatedAt: Date;
}

const ONE_HOUR_MS = 60 * 60 * 1000;

const workoutSchema = new mongoose.Schema<IWorkout>(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    combo: { type: String, required: true, trim: true, maxlength: 120 },
    reps: { type: Number, required: true, min: 1, max: 200 },
    durationMs: { type: Number, min: 0, max: 6 * ONE_HOUR_MS },
    detectedPunches: { type: Number, min: 0, max: 10_000 },
    punchBreakdown: {
      type: new mongoose.Schema<IPunchBreakdown>(
        {
          jab: { type: Number, min: 0, max: 10_000 },
          cross: { type: Number, min: 0, max: 10_000 },
          hook: { type: Number, min: 0, max: 10_000 },
          uppercut: { type: Number, min: 0, max: 10_000 },
        },
        { _id: false },
      ),
      default: undefined,
    },
    xpGained: { type: Number, required: true, min: 0, max: 10_000 },
  },
  { timestamps: true },
);

// Every query is "this user's sessions, newest first".
workoutSchema.index({ user: 1, createdAt: -1 });

export const Workout = mongoose.model<IWorkout>("Workout", workoutSchema);

export default Workout;
