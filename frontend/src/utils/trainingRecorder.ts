/**
 * Helpers for opt-in training-data capture on the Train page.
 *
 * Each sample is a 30-frame window of MoveNet's 17 keypoints (x, y), normalized
 * to the video frame and flattened to 34 features per frame. Only coordinates
 * are kept — no camera frames or images leave the browser.
 */

export const MOVENET_KEYPOINT_NAMES = [
  "nose",
  "left_eye",
  "right_eye",
  "left_ear",
  "right_ear",
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
] as const;

export const WINDOW_FRAMES = 30;
export const KEYPOINT_COUNT = MOVENET_KEYPOINT_NAMES.length;
export const FEATURES_PER_FRAME = KEYPOINT_COUNT * 2;
export const TRACE_FEATURES_PER_FRAME = KEYPOINT_COUNT * 3;
export const MAX_TRACE_FRAMES = 7200;
export const DATASET_VERSION = 2;
export const PUNCH_LABELS = new Set(["1", "2", "3", "4", "5", "6"]);

export interface PoseKeypointLike {
  name?: string;
  x: number;
  y: number;
  score?: number;
}

export interface TrainingSample {
  label: string;
  /** 30 frames, each with 34 numbers: [x0, y0, x1, y1, ...]. */
  frames: number[][];
}

export interface TrainingTraceFrame {
  /** Milliseconds since the cue sequence started. */
  t: number;
  /** Cue displayed in the HUD when this frame was captured. */
  cue: string;
  /** 17 x (normalized x, normalized y, confidence). */
  keypoints: number[];
}

export interface TrainingTraceEvent {
  t: number;
  cue: string;
  side: "left" | "right";
  id: string;
  category: string;
}

export interface TrainingDataset {
  version: typeof DATASET_VERSION;
  kind: "boxlit-keypoint-windows";
  exportedAt: string;
  windowFrames: typeof WINDOW_FRAMES;
  keypointNames: readonly string[];
  featureShape: [typeof KEYPOINT_COUNT, 2];
  captureIntervalMs: number;
  combo?: string;
  samples: TrainingSample[];
  /** Continuous pose trace (including low-confidence points) for calibration. */
  trace: TrainingTraceFrame[];
  /** Punches counted by the tracker during the recorded session. */
  events: TrainingTraceEvent[];
}

/**
 * Converts one pose frame into 17 normalized (x, y) pairs.
 * Missing or low-confidence keypoints become (0, 0).
 */
export const keypointsToFeatureFrame = (
  keypoints: PoseKeypointLike[],
  frameWidth: number,
  frameHeight: number,
  minConfidence = 0.3,
): number[] => {
  const frame: number[] = new Array(FEATURES_PER_FRAME).fill(0);
  if (frameWidth <= 0 || frameHeight <= 0) return frame;

  MOVENET_KEYPOINT_NAMES.forEach((name, index) => {
    const byName = keypoints.find((kp) => kp.name === name);
    const keypoint =
      byName ?? (keypoints.length === KEYPOINT_COUNT ? keypoints[index] : undefined);

    if (
      !keypoint ||
      (keypoint.score !== undefined && keypoint.score < minConfidence)
    ) {
      return;
    }

    const x = Math.min(1, Math.max(0, keypoint.x / frameWidth));
    const y = Math.min(1, Math.max(0, keypoint.y / frameHeight));

    frame[index * 2] = Math.round(x * 10_000) / 10_000;
    frame[index * 2 + 1] = Math.round(y * 10_000) / 10_000;
  });

  return frame;
};

/**
 * Converts one pose frame into 17 normalized (x, y, confidence) triples.
 * Unlike feature frames, low-confidence and missing keypoints are kept so the
 * raw trace can be used to diagnose false positives and missed punches.
 */
export const keypointsToTraceFrame = (
  keypoints: PoseKeypointLike[],
  frameWidth: number,
  frameHeight: number,
): number[] => {
  const frame: number[] = new Array(TRACE_FEATURES_PER_FRAME).fill(0);
  if (frameWidth <= 0 || frameHeight <= 0) return frame;

  MOVENET_KEYPOINT_NAMES.forEach((name, index) => {
    const byName = keypoints.find((kp) => kp.name === name);
    const keypoint =
      byName ?? (keypoints.length === KEYPOINT_COUNT ? keypoints[index] : undefined);
    if (!keypoint) return;

    const x = Math.min(1, Math.max(0, keypoint.x / frameWidth));
    const y = Math.min(1, Math.max(0, keypoint.y / frameHeight));
    const score = Math.min(1, Math.max(0, keypoint.score ?? 0));

    frame[index * 3] = Math.round(x * 10_000) / 10_000;
    frame[index * 3 + 1] = Math.round(y * 10_000) / 10_000;
    frame[index * 3 + 2] = Math.round(score * 1000) / 1000;
  });

  return frame;
};

/** Appends a frame and keeps only the most recent `maxFrames` frames. */
export const appendFeatureFrame = (
  buffer: number[][],
  frame: number[],
  maxFrames = WINDOW_FRAMES,
): number[][] => {
  const next = [...buffer, frame];
  return next.length > maxFrames ? next.slice(next.length - maxFrames) : next;
};

/** Builds a sample only when the window is complete and well-formed. */
export const createTrainingSample = (
  label: string,
  frames: number[][],
  windowFrames = WINDOW_FRAMES,
): TrainingSample | null => {
  if (!PUNCH_LABELS.has(label)) return null;
  if (frames.length !== windowFrames) return null;
  if (frames.some((frame) => frame.length !== FEATURES_PER_FRAME)) return null;

  return {
    label,
    frames: frames.map((frame) => [...frame]),
  };
};

export const buildTrainingDataset = (
  samples: TrainingSample[],
  options: {
    captureIntervalMs: number;
    combo?: string;
    exportedAt?: Date;
    trace?: TrainingTraceFrame[];
    events?: TrainingTraceEvent[];
  },
): TrainingDataset => ({
  version: DATASET_VERSION,
  kind: "boxlit-keypoint-windows",
  exportedAt: (options.exportedAt ?? new Date()).toISOString(),
  windowFrames: WINDOW_FRAMES,
  keypointNames: [...MOVENET_KEYPOINT_NAMES],
  featureShape: [KEYPOINT_COUNT, 2],
  captureIntervalMs: options.captureIntervalMs,
  ...(options.combo ? { combo: options.combo } : {}),
  samples: samples.map((sample) => ({
    label: sample.label,
    frames: sample.frames.map((frame) => [...frame]),
  })),
  trace: (options.trace ?? []).map((frame) => ({
    t: frame.t,
    cue: frame.cue,
    keypoints: [...frame.keypoints],
  })),
  events: (options.events ?? []).map((event) => ({ ...event })),
});

export const serializeTrainingDataset = (dataset: TrainingDataset): string =>
  JSON.stringify(dataset);
