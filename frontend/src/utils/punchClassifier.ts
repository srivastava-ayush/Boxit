/**
 * Heuristic boxing punch classifier for 2D pose landmarks (MoveNet 17-point).
 *
 * The camera only gives us 2D positions, so there is no true forward (z)
 * velocity. We combine elbow extension with the direction of wrist motion:
 *
 *   - straight (jab / cross): arm extended at impact, small elbow angle
 *   - hook:                  elbow bent, wrist travelling mostly sideways
 *   - uppercut:              elbow bent, wrist travelling upward from below
 *
 * Hand mapping assumes an orthodox stance: the left hand is the lead hand
 * (jab / lead hook / lead uppercut) and the right hand is the rear hand
 * (cross / rear hook / rear uppercut).
 */

export type PunchSide = "left" | "right";
export type PunchId = "1" | "2" | "3" | "4" | "5" | "6";
export type PunchCategory = "jab" | "cross" | "hook" | "uppercut";

export interface ClassifiableKeypoint {
  name?: string;
  x: number;
  y: number;
  score?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface PunchClassification {
  id: PunchId;
  category: PunchCategory;
  side: PunchSide;
}

export interface ClassifyPunchInput {
  keypoints: ClassifiableKeypoint[];
  side: PunchSide;
  wrist: Point;
  previousWrist: Point;
  minConfidence?: number;
}

const DEFAULT_MIN_CONFIDENCE = 0.3;

// Elbow angle thresholds (degrees, 180 = fully straight). From a front-facing
// webcam, forward extension is foreshortened by 2D projection; real straight
// punches often peak around 105-135 degrees rather than 180.
export const BENT_ELBOW_MAX = 95;
export const STRAIGHT_ELBOW_MIN = 105;

// Arm reach relative to shoulder width when elbow angles are unavailable.
const SHORT_REACH_MAX = 0.9;
const FULL_REACH_MIN = 1.2;

// Minimum fraction of motion along an axis before it counts as directional.
const DIRECTION_RATIO = 0.6;

const PUNCH_IDS: Record<
  PunchSide,
  Record<"straight" | "hook" | "uppercut", PunchId>
> = {
  left: { straight: "1", hook: "3", uppercut: "5" },
  right: { straight: "2", hook: "4", uppercut: "6" },
};

const PUNCH_CATEGORIES: Record<PunchSide, Record<"straight" | "hook" | "uppercut", PunchCategory>> = {
  left: { straight: "jab", hook: "hook", uppercut: "uppercut" },
  right: { straight: "cross", hook: "hook", uppercut: "uppercut" },
};

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Interior angle at `b` in degrees (0–180). */
export const angleAt = (a: Point, b: Point, c: Point): number => {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const denom = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);

  if (denom === 0) return 180;

  const cos = Math.min(1, Math.max(-1, (v1x * v2x + v1y * v2y) / denom));
  return (Math.acos(cos) * 180) / Math.PI;
};

const findKeypoint = (
  keypoints: ClassifiableKeypoint[],
  name: string,
  minConfidence: number,
): ClassifiableKeypoint | null => {
  const keypoint = keypoints.find((kp) => kp.name === name);
  if (!keypoint) return null;
  if (keypoint.score !== undefined && keypoint.score < minConfidence) {
    return null;
  }
  return keypoint;
};

/**
 * Classifies a punch that already passed the wrist-speed trigger.
 *
 * Returns `null` only when the caller's landmarks are unusable (e.g. missing
 * wrist). When the elbow is unavailable, reach relative to shoulder width is
 * used instead; if all arm landmarks are missing it falls back to a straight
 * punch for the throwing hand rather than dropping a counted punch.
 */
export const classifyPunch = ({
  keypoints,
  side,
  wrist,
  previousWrist,
  minConfidence = DEFAULT_MIN_CONFIDENCE,
}: ClassifyPunchInput): PunchClassification | null => {
  if (!wrist || !previousWrist) return null;

  const shoulder = findKeypoint(keypoints, `${side}_shoulder`, minConfidence);
  const elbow = findKeypoint(keypoints, `${side}_elbow`, minConfidence);
  const otherShoulderName =
    side === "left" ? "right_shoulder" : "left_shoulder";
  const otherShoulder = findKeypoint(keypoints, otherShoulderName, minConfidence);

  const shoulderWidth =
    shoulder && otherShoulder ? distance(shoulder, otherShoulder) : 0;

  const elbowAngle =
    shoulder && elbow ? angleAt(shoulder, elbow, wrist) : null;
  const reach =
    shoulder && shoulderWidth > 0
      ? distance(shoulder, wrist) / shoulderWidth
      : null;

  const dx = wrist.x - previousWrist.x;
  const dy = wrist.y - previousWrist.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  const scale = shoulderWidth > 0 ? shoulderWidth : 100;
  const movingUp = dy < 0 && absDy >= absDx * DIRECTION_RATIO;
  const wristBelowShoulder = shoulder
    ? wrist.y >= shoulder.y - 0.2 * scale
    : true;

  const bent =
    elbowAngle !== null
      ? elbowAngle < BENT_ELBOW_MAX
      : reach !== null && reach < SHORT_REACH_MAX;
  const straight =
    elbowAngle !== null
      ? elbowAngle >= STRAIGHT_ELBOW_MIN
      : reach !== null && reach >= FULL_REACH_MIN;

  let kind: "straight" | "hook" | "uppercut";

  if (bent) {
    kind = movingUp && wristBelowShoulder ? "uppercut" : "hook";
  } else if (straight) {
    kind = "straight";
  } else if (elbowAngle === null && reach === null) {
    // No usable arm geometry: count it as a straight punch for that hand.
    kind = "straight";
  } else if (movingUp && wristBelowShoulder && (reach === null || reach < 1.0)) {
    kind = "uppercut";
  } else if (
    absDx >= absDy * DIRECTION_RATIO &&
    absDx > 0 &&
    (elbowAngle !== null || (reach !== null && reach < 1.0))
  ) {
    kind = "hook";
  } else {
    kind = "straight";
  }

  return {
    id: PUNCH_IDS[side][kind],
    category: PUNCH_CATEGORIES[side][kind],
    side,
  };
};
