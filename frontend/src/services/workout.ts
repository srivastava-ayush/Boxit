import api from "../api/api";

export interface PunchBreakdown {
  jab?: number;
  cross?: number;
  hook?: number;
  uppercut?: number;
}

export interface CompleteWorkoutPayload {
  combo: string;
  reps: number;
  durationMs?: number;
  detectedPunches?: number;
  punchBreakdown?: PunchBreakdown;
}

export interface WorkoutScoring {
  baseXp: number;
  punchXp: number;
  creditedPunches: number;
  detectedPunches: number;
  expectedPunches: number;
}

export interface CompleteWorkoutResponse {
  success: boolean;
  message: string;
  workoutId: string | null;
  xpGained: number;
  xp: number;
  level: number;
  levelGained: number;
  isNewLevel: boolean;
  scoring?: WorkoutScoring;
}

export interface WorkoutSummary {
  _id: string;
  combo: string;
  reps: number;
  durationMs?: number;
  detectedPunches?: number;
  punchBreakdown?: PunchBreakdown;
  xpGained: number;
  createdAt: string;
}

export interface WorkoutDay {
  date: string;
  workouts: number;
  reps: number;
  punches: number;
  xp: number;
  durationMs: number;
}

export interface WorkoutStats {
  range: { days: number; timezone: string; since: string; maxDays: number };
  totals: {
    workouts: number;
    reps: number;
    punches: number;
    xp: number;
    durationMs: number;
  };
  averages: { punchesPerRep: number; durationMsPerWorkout: number };
  bestCombo: string | null;
  bestComboSessions: number;
  lastWorkoutAt: string | null;
  daily: WorkoutDay[];
}

export const completeWorkout = async (
  payload: CompleteWorkoutPayload,
): Promise<CompleteWorkoutResponse> => {
  const res = await api.post<CompleteWorkoutResponse>("/workouts", payload);
  return res.data;
};

export const fetchWorkoutStats = async (options?: {
  days?: number;
  tzOffsetMinutes?: number;
}): Promise<{ success: boolean; stats: WorkoutStats }> => {
  const res = await api.get("/workouts/stats", { params: options });
  return res.data;
};

export const fetchRecentWorkouts = async (
  limit = 5,
): Promise<{ success: boolean; count: number; workouts: WorkoutSummary[] }> => {
  const res = await api.get("/workouts", { params: { limit } });
  return res.data;
};
