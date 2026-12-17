import { Request, Response } from "express";
import User from "../models/user.model";
import Workout from "../models/workout.model";
import { asyncHandler } from "../utils/async-handler";
import { HttpError } from "../utils/http-error";
import { getStatsRange } from "../utils/date-range";
import { parseQuery } from "../utils/parse-query";
import { calculateWorkoutScore } from "../utils/scoring";
import {
  workoutHistoryQuerySchema,
  workoutStatsQuerySchema,
} from "../validation/workout.schema";

const MAX_DAYS = 90;

interface TotalsRow {
  workouts: number;
  reps: number;
  punches: number;
  xp: number;
  durationMs: number;
  lastWorkoutAt: Date | null;
}

interface DailyRow {
  _id: string;
  workouts: number;
  reps: number;
  punches: number;
  xp: number;
  durationMs: number;
}

interface FavoriteComboRow {
  _id: string;
  count: number;
}

const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

// POST /workouts — award XP and persist the session.
export const createWorkout = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { combo, reps, durationMs, detectedPunches, punchBreakdown } =
      req.body;

    const user = await User.findById(req.user!._id);

    if (!user) {
      throw new HttpError(404, "User not found");
    }

    const levelBefore = user.level;
    const score = calculateWorkoutScore({ combo, reps, detectedPunches });
    const { xpGained } = score;

    user.addXP(xpGained);

    await user.save({ validateBeforeSave: false });

    // XP is the user-visible reward, so a failed history write must not fail
    // the request (the client would retry and award XP twice).
    let workoutId: string | null = null;
    try {
      const workout = await Workout.create({
        user: user._id,
        combo,
        reps,
        durationMs,
        detectedPunches,
        punchBreakdown,
        xpGained,
      });
      workoutId = workout._id.toString();
    } catch (err) {
      console.error("[workouts] Failed to save workout history:", err);
    }

    const levelGained = user.level - levelBefore;
    const isNewLevel = levelGained > 0;

    res.status(201).json({
      success: true,
      message: isNewLevel ? "Workout complete! Level up!" : "Workout complete!",
      workoutId,
      xpGained,
      xp: user.xp,
      level: user.level,
      levelGained,
      isNewLevel,
      scoring: {
        baseXp: score.baseXp,
        punchXp: score.punchXp,
        creditedPunches: score.creditedPunches,
        detectedPunches: score.detectedPunches,
        expectedPunches: score.expectedPunches,
      },
    });
  },
);

// GET /workouts/stats?days=7&tzOffsetMinutes=330
export const getWorkoutStats = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { days, tzOffsetMinutes } = parseQuery(
      workoutStatsQuerySchema,
      req.query,
    );
    const userId = req.user!._id;
    const { since, dates, timezone } = getStatsRange(days, tzOffsetMinutes);

    const [totalsRows, dailyRows, favoriteRows] = await Promise.all([
      Workout.aggregate<TotalsRow>([
        { $match: { user: userId } },
        {
          $group: {
            _id: null,
            workouts: { $sum: 1 },
            reps: { $sum: "$reps" },
            punches: { $sum: { $ifNull: ["$detectedPunches", 0] } },
            xp: { $sum: "$xpGained" },
            durationMs: { $sum: { $ifNull: ["$durationMs", 0] } },
            lastWorkoutAt: { $max: "$createdAt" },
          },
        },
      ]),
      Workout.aggregate<DailyRow>([
        { $match: { user: userId, createdAt: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$createdAt",
                timezone,
              },
            },
            workouts: { $sum: 1 },
            reps: { $sum: "$reps" },
            punches: { $sum: { $ifNull: ["$detectedPunches", 0] } },
            xp: { $sum: "$xpGained" },
            durationMs: { $sum: { $ifNull: ["$durationMs", 0] } },
          },
        },
      ]),
      Workout.aggregate<FavoriteComboRow>([
        { $match: { user: userId } },
        { $group: { _id: "$combo", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 1 },
      ]),
    ]);

    const totalsRow = totalsRows[0];
    const totals = {
      workouts: totalsRow?.workouts ?? 0,
      reps: totalsRow?.reps ?? 0,
      punches: totalsRow?.punches ?? 0,
      xp: totalsRow?.xp ?? 0,
      durationMs: totalsRow?.durationMs ?? 0,
    };

    // Mongo only returns days that have sessions; fill the gaps so the client
    // can render a dense chart without doing date math.
    const rowsByDate = new Map(dailyRows.map((row) => [row._id, row]));
    const daily = dates.map((date) => {
      const row = rowsByDate.get(date);
      return {
        date,
        workouts: row?.workouts ?? 0,
        reps: row?.reps ?? 0,
        punches: row?.punches ?? 0,
        xp: row?.xp ?? 0,
        durationMs: row?.durationMs ?? 0,
      };
    });

    res.json({
      success: true,
      stats: {
        range: { days, timezone, since: since.toISOString(), maxDays: MAX_DAYS },
        totals,
        averages: {
          punchesPerRep:
            totals.reps > 0 ? roundTo(totals.punches / totals.reps, 1) : 0,
          durationMsPerWorkout:
            totals.workouts > 0
              ? Math.round(totals.durationMs / totals.workouts)
              : 0,
        },
        bestCombo: favoriteRows[0]?._id ?? null,
        bestComboSessions: favoriteRows[0]?.count ?? 0,
        lastWorkoutAt: totalsRow?.lastWorkoutAt?.toISOString() ?? null,
        daily,
      },
    });
  },
);

// GET /workouts?limit=10 — newest first.
export const listWorkouts = asyncHandler(
  async (req: Request, res: Response): Promise<void> => {
    const { limit } = parseQuery(workoutHistoryQuerySchema, req.query);

    const workouts = await Workout.find({ user: req.user!._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .select("combo reps durationMs detectedPunches punchBreakdown xpGained createdAt")
      .lean();

    res.json({
      success: true,
      count: workouts.length,
      workouts,
    });
  },
);
