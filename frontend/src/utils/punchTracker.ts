import {
  classifyPunch,
  type ClassifiableKeypoint,
  type Point,
  type PunchClassification,
  type PunchSide,
} from "./punchClassifier";

/**
 * Stateful per-hand punch detector.
 *
 * A raw wrist-speed threshold over-counts: camera jitter, guard adjustments,
 * retractions and one long punch all look like repeated hits. This tracker:
 *
 *   - smooths wrist positions to remove pose-estimation jitter
 *   - measures speed relative to shoulder width, so distance from the camera
 *     and video resolution do not change the threshold
 *   - only accepts motion that moves the fist away from the shoulder (or an
 *     uppercut rising from below the shoulder)
 *   - counts one punch per motion burst and requires the hand to slow down
 *     again before another punch can be counted
 */

const SMOOTHING = 0.6;
const GUARD_SMOOTHING = 0.15;
const DEFAULT_BODY_SCALE = 100;

// Body widths per second.
const MIN_PUNCH_SPEED = 2.4;
const MIN_OUTWARD_SPEED = 0.8;
const MIN_UPPERCUT_SPEED = 1.6;
const REARM_SPEED = 1.1;

// The fist must leave the learned guard position, otherwise pose jitter and
// small guard adjustments are counted as punches.
const MIN_GUARD_DISPLACEMENT = 0.22;

// Re-arm once the hand has slowed down near its guard. If the hand is held
// out for a long time, force a re-arm so tracking cannot get stuck.
const REARM_GUARD_DISTANCE = 0.45;
const REARM_TIMEOUT_MS = 1200;

const REARM_FRAMES = 2;
const MIN_PUNCH_GAP_MS = 200;
const MAX_FRAME_GAP_MS = 400;

export interface PunchTrackerInput {
  keypoints: ClassifiableKeypoint[];
  side: PunchSide;
  wrist: Point;
  /** Monotonic timestamp in milliseconds (Date.now() is fine). */
  timestamp: number;
}

export interface TrackedPunch extends PunchClassification {
  /** Smoothed wrist speed in body widths per second. */
  speed: number;
  /** Wrist reach from the shoulder in shoulder widths. */
  extension: number;
}

interface HandState {
  smoothed: Point | null;
  /** Slowly adapting resting/guard position for this hand. */
  guard: Point | null;
  lastTimestamp: number | null;
  armed: boolean;
  lastPunchAt: number;
  lowSpeedFrames: number;
}

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const findKeypoint = (
  keypoints: ClassifiableKeypoint[],
  name: string,
): ClassifiableKeypoint | null => {
  const keypoint = keypoints.find((kp) => kp.name === name);
  if (!keypoint) return null;
  if (keypoint.score !== undefined && keypoint.score < 0.3) return null;
  return keypoint;
};

const newHandState = (): HandState => ({
  smoothed: null,
  guard: null,
  lastTimestamp: null,
  armed: true,
  lastPunchAt: 0,
  lowSpeedFrames: 0,
});

export class PunchTracker {
  private hands: Record<PunchSide, HandState> = {
    left: newHandState(),
    right: newHandState(),
  };

  /** Clears history for one hand or both (call between workouts). */
  reset(side?: PunchSide): void {
    if (side) {
      this.hands[side] = newHandState();
      return;
    }

    this.hands = { left: newHandState(), right: newHandState() };
  }

  update({
    keypoints,
    side,
    wrist,
    timestamp,
  }: PunchTrackerInput): TrackedPunch | null {
    if (
      !wrist ||
      !Number.isFinite(wrist.x) ||
      !Number.isFinite(wrist.y) ||
      !Number.isFinite(timestamp)
    ) {
      return null;
    }

    const state = this.hands[side];

    if (
      state.lastTimestamp !== null &&
      (timestamp < state.lastTimestamp ||
        timestamp - state.lastTimestamp > MAX_FRAME_GAP_MS)
    ) {
      // Tracking was interrupted; restart from the current position.
      this.hands[side] = {
        ...newHandState(),
        smoothed: { x: wrist.x, y: wrist.y },
        guard: { x: wrist.x, y: wrist.y },
        lastTimestamp: timestamp,
      };
      return null;
    }

    if (!state.smoothed || state.lastTimestamp === null) {
      state.smoothed = { x: wrist.x, y: wrist.y };
      state.guard = { x: wrist.x, y: wrist.y };
      state.lastTimestamp = timestamp;
      return null;
    }

    const dt = Math.min(
      Math.max((timestamp - state.lastTimestamp) / 1000, 0.016),
      0.25,
    );
    const previous = state.smoothed;
    const smoothed = {
      x: previous.x + (wrist.x - previous.x) * SMOOTHING,
      y: previous.y + (wrist.y - previous.y) * SMOOTHING,
    };

    state.smoothed = smoothed;
    state.lastTimestamp = timestamp;

    const shoulder = findKeypoint(keypoints, `${side}_shoulder`);
    if (!shoulder) return null;

    const otherShoulder = findKeypoint(
      keypoints,
      side === "left" ? "right_shoulder" : "left_shoulder",
    );
    const shoulderWidth = otherShoulder
      ? distance(shoulder, otherShoulder)
      : 0;
    const bodyScale =
      shoulderWidth >= 12 ? shoulderWidth : DEFAULT_BODY_SCALE;

    const speed = distance(previous, smoothed) / dt / bodyScale;
    const outwardSpeed =
      (distance(smoothed, shoulder) - distance(previous, shoulder)) /
      dt /
      bodyScale;
    const upwardSpeed = (previous.y - smoothed.y) / dt / bodyScale;
    const wasBelowShoulder = previous.y >= shoulder.y + 0.15 * bodyScale;

    state.lowSpeedFrames =
      speed <= REARM_SPEED ? state.lowSpeedFrames + 1 : 0;

    if (!state.armed) {
      const sincePunch = timestamp - state.lastPunchAt;
      const nearGuard =
        state.guard !== null &&
        distance(smoothed, state.guard) / bodyScale <= REARM_GUARD_DISTANCE;

      if (
        sincePunch >= MIN_PUNCH_GAP_MS &&
        state.lowSpeedFrames >= REARM_FRAMES &&
        (nearGuard || sincePunch >= REARM_TIMEOUT_MS)
      ) {
        state.armed = true;
        state.guard = { x: smoothed.x, y: smoothed.y };
      }
      return null;
    }

    if (!state.guard) {
      state.guard = { x: previous.x, y: previous.y };
    }

    // Keep the guard baseline current while the hand is not punching.
    if (speed <= REARM_SPEED) {
      state.guard = {
        x: state.guard.x + (smoothed.x - state.guard.x) * GUARD_SMOOTHING,
        y: state.guard.y + (smoothed.y - state.guard.y) * GUARD_SMOOTHING,
      };
    }

    if (speed < MIN_PUNCH_SPEED) return null;

    const guardDisplacement =
      distance(smoothed, state.guard) / bodyScale;
    if (guardDisplacement < MIN_GUARD_DISPLACEMENT) return null;

    const isPunchMotion =
      outwardSpeed >= MIN_OUTWARD_SPEED ||
      (upwardSpeed >= MIN_UPPERCUT_SPEED && wasBelowShoulder);

    if (!isPunchMotion) return null;

    const punch = classifyPunch({
      keypoints,
      side,
      wrist: smoothed,
      previousWrist: previous,
    });

    if (!punch) return null;

    state.armed = false;
    state.lastPunchAt = timestamp;
    state.lowSpeedFrames = 0;

    return {
      ...punch,
      speed,
      extension: distance(smoothed, shoulder) / bodyScale,
    };
  }
}
