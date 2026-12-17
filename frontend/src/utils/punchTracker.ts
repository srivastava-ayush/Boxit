import {
  angleAt,
  classifyPunch,
  STRAIGHT_ELBOW_MIN,
  type ClassifiableKeypoint,
  type Point,
  type PunchClassification,
  type PunchSide,
} from "./punchClassifier";

/**
 * Stateful per-hand punch detector.
 *
 * Pose estimation in a webcam feed is noisy and a punch is more than "wrist
 * moved fast". This tracker combines:
 *
 *   - wrist positions measured relative to the shoulder, so body sway does not
 *     look like a punch
 *   - a slowly adapting body scale, so shoulder-width changes while turning
 *     do not inflate speed
 *   - smoothing and a low wrist confidence gate (fast punches often have low
 *     MoveNet wrist confidence)
 *   - burst tracking: a punch must start with fast motion away from guard and
 *     then show arm extension (or a large displacement / rising uppercut)
 *   - peak-based classification: a cross that starts with a bent elbow is
 *     classified once the arm extends, not on the first frame of movement
 *   - guard-return re-arming with cooldowns, so one punch counts once
 */

const SMOOTHING = 0.6;
const GUARD_SMOOTHING = 0.08;
const GUARD_ANGLE_SMOOTHING = 0.05;
const BODY_SCALE_SMOOTHING = 0.05;
const DEFAULT_BODY_SCALE = 100;

// Confidence gates. MoveNet wrist confidence regularly drops to ~0.25 during
// a fast punch, especially with motion blur, so 0.5 was far too strict.
const MIN_WRIST_CONFIDENCE = 0.2;
const MIN_SHOULDER_CONFIDENCE = 0.25;
const MIN_ELBOW_CONFIDENCE = 0.25;
const MIN_BODY_SCALE_PX = 12;

// Body widths per second.
const START_SPEED = 1.8;
const MIN_PUNCH_SPEED = 2.0;
const LOW_SPEED = 1.1;
const REARM_SPEED = 1.1;
const MIN_START_OUTWARD_SPEED = 0.25;
const MIN_START_UPPERCUT_SPEED = 0.4;
const MIN_UPPERCUT_SPEED = 1.6;

// Guard displacement (body widths).
const MIN_START_DISPLACEMENT = 0.1;
const MIN_CONFIRM_DISPLACEMENT = 0.15;
const EXTENSION_OR_LARGE_DISPLACEMENT = 0.65;
const LARGE_DISPLACEMENT = 0.85;
const LARGE_REACH_DELTA = 0.65;
const MIN_UPPERCUT_DISPLACEMENT = 0.15;

// Arm extension (degrees).
const MIN_EXTENDED_ELBOW = 50;
const MIN_ELBOW_GAIN = 25;

// Burst end / re-arm timing.
const REARM_FRAMES = 2;
const BURST_LOW_FRAMES = 3;
const BURST_MAX_MS = 900;
const BURST_IDLE_MS = 220;
const FAST_BURST_SPEED = 1.5;
const MIN_PUNCH_GAP_MS = 180;
const VALID_RECOVER_TIMEOUT_MS = 1200;
const INVALID_RECOVER_TIMEOUT_MS = 600;
const MAX_FRAME_GAP_MS = 400;
const REARM_GUARD_DISTANCE = 0.45;

export interface PunchTrackerInput {
  keypoints: ClassifiableKeypoint[];
  side: PunchSide;
  wrist: Point & { score?: number };
  /** Monotonic timestamp in milliseconds (Date.now() is fine). */
  timestamp: number;
}

export interface TrackedPunch extends PunchClassification {
  /** Smoothed wrist speed in body widths per second at the peak frame. */
  speed: number;
  /** Wrist reach from the shoulder in body widths at the peak frame. */
  extension: number;
}

interface PeakSnapshot {
  timestamp: number;
  keypoints: ClassifiableKeypoint[];
  wrist: Point;
  previousWrist: Point;
  angle: number | null;
  speed: number;
  extension: number;
}

interface BurstState {
  startedAt: number;
  lastFastAt: number;
  lowSpeedFrames: number;
  maxSpeed: number;
  maxGuardDistance: number;
  maxReachDelta: number;
  maxUpwardSpeed: number;
  maxUpwardDisplacement: number;
  maxAngle: number | null;
  peakAngle: PeakSnapshot | null;
  peakMotion: PeakSnapshot | null;
  bestGuardDistance: number;
  guardReach: number;
}

interface HandState {
  smoothedRel: Point | null;
  guardRel: Point | null;
  guardAngle: number | null;
  bodyScale: number | null;
  lastTimestamp: number | null;
  lastRawWrist: Point | null;
  armed: boolean;
  burst: BurstState | null;
  lastPunchAt: number;
  recoverTimeoutMs: number;
  lowSpeedFrames: number;
}

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

const findKeypoint = (
  keypoints: ClassifiableKeypoint[],
  name: string,
  minConfidence: number,
): ClassifiableKeypoint | null => {
  const keypoint = keypoints.find((kp) => kp.name === name);
  if (!keypoint) return null;
  if (keypoint.score !== undefined && keypoint.score < minConfidence) return null;
  return keypoint;
};

const newHandState = (): HandState => ({
  smoothedRel: null,
  guardRel: null,
  guardAngle: null,
  bodyScale: null,
  lastTimestamp: null,
  lastRawWrist: null,
  armed: true,
  burst: null,
  lastPunchAt: 0,
  recoverTimeoutMs: VALID_RECOVER_TIMEOUT_MS,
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

  private snapshotKeypoints(
    keypoints: ClassifiableKeypoint[],
    side: PunchSide,
  ): ClassifiableKeypoint[] {
    const names = new Set([
      `${side}_shoulder`,
      side === "left" ? "right_shoulder" : "left_shoulder",
      `${side}_elbow`,
    ]);
    return keypoints
      .filter((kp) => kp.name && names.has(kp.name))
      .map((kp) => ({ ...kp }));
  }

  private createSnapshot(
    keypoints: ClassifiableKeypoint[],
    side: PunchSide,
    wrist: Point,
    previousWrist: Point | null,
    angle: number | null,
    speed: number,
    extension: number,
    timestamp: number,
  ): PeakSnapshot {
    return {
      timestamp,
      keypoints: this.snapshotKeypoints(keypoints, side),
      wrist: { x: wrist.x, y: wrist.y },
      previousWrist: previousWrist
        ? { x: previousWrist.x, y: previousWrist.y }
        : { x: wrist.x, y: wrist.y },
      angle,
      speed,
      extension,
    };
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
      wrist.score !== undefined &&
      wrist.score < MIN_WRIST_CONFIDENCE
    ) {
      return null;
    }

    const shoulder = findKeypoint(
      keypoints,
      `${side}_shoulder`,
      MIN_SHOULDER_CONFIDENCE,
    );
    if (!shoulder) return null;

    const otherShoulder = findKeypoint(
      keypoints,
      side === "left" ? "right_shoulder" : "left_shoulder",
      MIN_SHOULDER_CONFIDENCE,
    );
    const shoulderWidth = otherShoulder
      ? distance(shoulder, otherShoulder)
      : 0;

    const elbow = findKeypoint(
      keypoints,
      `${side}_elbow`,
      MIN_ELBOW_CONFIDENCE,
    );
    const angle = elbow ? angleAt(shoulder, elbow, wrist) : null;

    if (state.bodyScale === null) {
      state.bodyScale =
        shoulderWidth >= MIN_BODY_SCALE_PX
          ? shoulderWidth
          : DEFAULT_BODY_SCALE;
    } else if (!state.burst && shoulderWidth >= MIN_BODY_SCALE_PX) {
      state.bodyScale +=
        (shoulderWidth - state.bodyScale) * BODY_SCALE_SMOOTHING;
    }
    const bodyScale = state.bodyScale;

    const rawRel: Point = {
      x: wrist.x - shoulder.x,
      y: wrist.y - shoulder.y,
    };

    const gapTooLong =
      state.lastTimestamp === null ||
      timestamp < state.lastTimestamp ||
      timestamp - state.lastTimestamp > MAX_FRAME_GAP_MS;

    if (!state.smoothedRel || gapTooLong) {
      this.hands[side] = {
        ...newHandState(),
        smoothedRel: rawRel,
        guardRel: rawRel,
        guardAngle: angle,
        bodyScale,
        lastTimestamp: timestamp,
        lastRawWrist: { x: wrist.x, y: wrist.y },
      };
      return null;
    }

    const dt = Math.min(
      Math.max((timestamp - state.lastTimestamp!) / 1000, 0.016),
      0.25,
    );
    const previous = state.smoothedRel;
    const smoothed: Point = {
      x: previous.x + (rawRel.x - previous.x) * SMOOTHING,
      y: previous.y + (rawRel.y - previous.y) * SMOOTHING,
    };
    const previousRaw = state.lastRawWrist;

    state.smoothedRel = smoothed;
    state.lastTimestamp = timestamp;
    state.lastRawWrist = { x: wrist.x, y: wrist.y };

    const speed = distance(previous, smoothed) / dt / bodyScale;
    const outwardSpeed =
      (distance(smoothed, { x: 0, y: 0 }) -
        distance(previous, { x: 0, y: 0 })) /
      dt /
      bodyScale;
    const upwardSpeed = (previous.y - smoothed.y) / dt / bodyScale;
    const wasBelowShoulder = previous.y >= 0.1 * bodyScale;

    state.lowSpeedFrames =
      speed <= REARM_SPEED ? state.lowSpeedFrames + 1 : 0;

    const guard = state.guardRel!;
    const guardDistance = distance(smoothed, guard) / bodyScale;
    const reach = distance(smoothed, { x: 0, y: 0 }) / bodyScale;
    const guardReach = distance(guard, { x: 0, y: 0 }) / bodyScale;
    const reachDelta = reach - guardReach;
    const extension = distance(wrist, shoulder) / bodyScale;

    // ---------------------------------------------------------------
    // Active burst: accumulate evidence and confirm/finalize once.
    // ---------------------------------------------------------------
    if (state.burst) {
      const burst = state.burst;
      const duration = timestamp - burst.startedAt;
      burst.lowSpeedFrames =
        speed <= LOW_SPEED ? burst.lowSpeedFrames + 1 : 0;
      burst.maxSpeed = Math.max(burst.maxSpeed, speed);
      burst.maxGuardDistance = Math.max(burst.maxGuardDistance, guardDistance);
      burst.maxReachDelta = Math.max(burst.maxReachDelta, reachDelta);
      burst.maxUpwardSpeed = Math.max(burst.maxUpwardSpeed, upwardSpeed);
      burst.maxUpwardDisplacement = Math.max(
        burst.maxUpwardDisplacement,
        (guard.y - smoothed.y) / bodyScale,
      );
      if (speed >= FAST_BURST_SPEED) burst.lastFastAt = timestamp;

      if (angle !== null && (burst.maxAngle === null || angle > burst.maxAngle)) {
        burst.maxAngle = angle;
        burst.peakAngle = this.createSnapshot(
          keypoints,
          side,
          wrist,
          previousRaw,
          angle,
          speed,
          extension,
          timestamp,
        );
      }

      if (guardDistance >= burst.bestGuardDistance) {
        burst.bestGuardDistance = guardDistance;
        burst.peakMotion = this.createSnapshot(
          keypoints,
          side,
          wrist,
          previousRaw,
          angle,
          speed,
          extension,
          timestamp,
        );
      }

      const angleGain =
        burst.peakAngle && state.guardAngle !== null
          ? burst.peakAngle.angle! - state.guardAngle
          : burst.peakAngle
            ? burst.peakAngle.angle!
            : 0;

      const straightConfirmed =
        burst.maxSpeed >= MIN_PUNCH_SPEED &&
        burst.peakAngle !== null &&
        burst.peakAngle.angle !== null &&
        burst.peakAngle.angle >= STRAIGHT_ELBOW_MIN &&
        angleGain >= MIN_ELBOW_GAIN &&
        burst.maxGuardDistance >= MIN_CONFIRM_DISPLACEMENT;

      const uppercutConfirmed =
        burst.maxSpeed >= MIN_PUNCH_SPEED &&
        burst.peakAngle !== null &&
        burst.peakAngle.angle !== null &&
        burst.peakAngle.angle >= MIN_EXTENDED_ELBOW &&
        burst.peakAngle.angle < STRAIGHT_ELBOW_MIN &&
        burst.maxUpwardSpeed >= MIN_UPPERCUT_SPEED &&
        burst.maxUpwardDisplacement >= MIN_UPPERCUT_DISPLACEMENT &&
        burst.maxGuardDistance >= MIN_CONFIRM_DISPLACEMENT;

      const ended =
        burst.lowSpeedFrames >= BURST_LOW_FRAMES ||
        duration >= BURST_MAX_MS ||
        timestamp - burst.lastFastAt > BURST_IDLE_MS;

      if (straightConfirmed || uppercutConfirmed || ended) {
        let valid = straightConfirmed || uppercutConfirmed;

        if (!valid) {
          const hasElbowExtension =
            burst.peakAngle !== null &&
            burst.peakAngle.angle !== null &&
            burst.peakAngle.angle >= MIN_EXTENDED_ELBOW &&
            (angleGain >= MIN_ELBOW_GAIN ||
              burst.maxGuardDistance >= EXTENSION_OR_LARGE_DISPLACEMENT ||
              (burst.maxUpwardSpeed >= MIN_UPPERCUT_SPEED &&
                burst.maxUpwardDisplacement >= MIN_UPPERCUT_DISPLACEMENT));

          const hasLargeMotion =
            burst.maxGuardDistance >= LARGE_DISPLACEMENT ||
            burst.maxReachDelta >= LARGE_REACH_DELTA;

          valid =
            burst.maxSpeed >= MIN_PUNCH_SPEED &&
            (hasElbowExtension || hasLargeMotion);
        }

        const snapshot = burst.peakAngle ?? burst.peakMotion;
        state.burst = null;

        if (valid && snapshot) {
          const punch = classifyPunch({
            keypoints: snapshot.keypoints,
            side,
            wrist: snapshot.wrist,
            previousWrist: snapshot.previousWrist,
            minConfidence: MIN_ELBOW_CONFIDENCE,
          });

          if (punch) {
            state.armed = false;
            state.lastPunchAt = timestamp;
            state.recoverTimeoutMs = VALID_RECOVER_TIMEOUT_MS;
            state.lowSpeedFrames = 0;
            return {
              ...punch,
              speed: snapshot.speed,
              extension: snapshot.extension,
            };
          }
        }

        // Invalid burst: cooldown briefly and wait for the hand to settle.
        state.armed = false;
        state.lastPunchAt = timestamp;
        state.recoverTimeoutMs = INVALID_RECOVER_TIMEOUT_MS;
        state.lowSpeedFrames = 0;
      }

      return null;
    }

    // ---------------------------------------------------------------
    // Re-arm only after the hand returns to guard or a recovery timeout.
    // ---------------------------------------------------------------
    if (!state.armed) {
      const sincePunch = timestamp - state.lastPunchAt;
      const nearGuard = guardDistance <= REARM_GUARD_DISTANCE;
      if (
        sincePunch >= MIN_PUNCH_GAP_MS &&
        state.lowSpeedFrames >= REARM_FRAMES &&
        (nearGuard || sincePunch >= state.recoverTimeoutMs)
      ) {
        state.armed = true;
        state.guardRel = { x: smoothed.x, y: smoothed.y };
        if (angle !== null) state.guardAngle = angle;
        state.lowSpeedFrames = 0;
      }
      return null;
    }

    // While armed and moving slowly, keep the resting guard baseline current.
    if (speed <= LOW_SPEED) {
      state.guardRel = {
        x: state.guardRel!.x + (smoothed.x - state.guardRel!.x) * GUARD_SMOOTHING,
        y: state.guardRel!.y + (smoothed.y - state.guardRel!.y) * GUARD_SMOOTHING,
      };
      if (angle !== null) {
        state.guardAngle =
          state.guardAngle === null
            ? angle
            : state.guardAngle +
              (angle - state.guardAngle) * GUARD_ANGLE_SMOOTHING;
      }
    }

    // ---------------------------------------------------------------
    // Armed: start a burst on fast motion away from guard.
    // ---------------------------------------------------------------
    const movingOut =
      outwardSpeed >= MIN_START_OUTWARD_SPEED ||
      (upwardSpeed >= MIN_START_UPPERCUT_SPEED && wasBelowShoulder);

    if (
      speed >= START_SPEED &&
      guardDistance >= MIN_START_DISPLACEMENT &&
      movingOut
    ) {
      const snapshot =
        angle !== null
          ? this.createSnapshot(
              keypoints,
              side,
              wrist,
              previousRaw,
              angle,
              speed,
              extension,
              timestamp,
            )
          : null;

      state.burst = {
        startedAt: timestamp,
        lastFastAt: timestamp,
        lowSpeedFrames: 0,
        maxSpeed: speed,
        maxGuardDistance: guardDistance,
        maxReachDelta: reachDelta,
        maxUpwardSpeed: upwardSpeed,
        maxUpwardDisplacement: (guard.y - smoothed.y) / bodyScale,
        maxAngle: angle,
        peakAngle: snapshot,
        peakMotion: this.createSnapshot(
          keypoints,
          side,
          wrist,
          previousRaw,
          angle,
          speed,
          extension,
          timestamp,
        ),
        bestGuardDistance: guardDistance,
        guardReach,
      };
    }

    return null;
  }
}
