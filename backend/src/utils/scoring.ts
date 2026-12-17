/**
 * Server-side workout scoring.
 *
 * XP has two parts:
 *   - base XP for completing reps (always awarded, even without a camera)
 *   - punch bonus for camera-tracked punches, capped at the number of punch
 *     steps the combo actually called for (so extra detections / spam cannot
 *     inflate XP)
 */
export const XP_PER_REP = 2;
export const XP_PER_CREDITED_PUNCH = 1;
export const MAX_XP_PER_WORKOUT = 10_000;

const PUNCH_CODES = new Set(["1", "2", "3", "4", "5", "6"]);
const PUNCH_NAMES = new Set([
  "jab",
  "cross",
  "hook",
  "lead hook",
  "rear hook",
  "uppercut",
  "lead uppercut",
  "rear uppercut",
]);

export interface WorkoutScoreInput {
  combo: string;
  reps: number;
  detectedPunches?: number;
}

export interface WorkoutScore {
  xpGained: number;
  baseXp: number;
  punchXp: number;
  creditedPunches: number;
  detectedPunches: number;
  expectedPunches: number;
}

/** Counts punch steps in a combo, ignoring defensive cues (S/R/D, slip...). */
export const countPunchSteps = (combo: string): number => {
  const tokens = combo.split(/[-,]/);

  return tokens
    .map((token) => token.trim().toLowerCase())
    .filter((token) => token.length > 0)
    .filter((token) => PUNCH_CODES.has(token) || PUNCH_NAMES.has(token))
    .length;
};

export const calculateWorkoutScore = ({
  combo,
  reps,
  detectedPunches = 0,
}: WorkoutScoreInput): WorkoutScore => {
  const baseXp = reps * XP_PER_REP;
  const expectedPunches = countPunchSteps(combo) * reps;
  const maxPunchXp = Math.max(0, MAX_XP_PER_WORKOUT - baseXp);
  const maxCreditedPunches = Math.floor(maxPunchXp / XP_PER_CREDITED_PUNCH);

  const creditedPunches = Math.min(
    Math.max(0, detectedPunches),
    expectedPunches,
    maxCreditedPunches,
  );
  const punchXp = creditedPunches * XP_PER_CREDITED_PUNCH;

  return {
    xpGained: baseXp + punchXp,
    baseXp,
    punchXp,
    creditedPunches,
    detectedPunches,
    expectedPunches,
  };
};
