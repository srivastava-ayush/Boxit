import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  FEATURES_PER_FRAME,
  MOVENET_KEYPOINT_NAMES,
  WINDOW_FRAMES,
  appendFeatureFrame,
  buildTrainingDataset,
  createTrainingSample,
  keypointsToFeatureFrame,
  keypointsToTraceFrame,
  serializeTrainingDataset,
  TRACE_FEATURES_PER_FRAME,
} from "../src/utils/trainingRecorder";

const makeKeypoints = () =>
  MOVENET_KEYPOINT_NAMES.map((name, index) => ({
    name,
    x: (index + 1) * 10,
    y: (index + 1) * 5,
    score: 0.9,
  }));

describe("keypointsToFeatureFrame", () => {
  test("normalizes and flattens 17 keypoints to 34 features", () => {
    const frame = keypointsToFeatureFrame(makeKeypoints(), 200, 100, 0.3);
    assert.equal(frame.length, FEATURES_PER_FRAME);
    assert.equal(frame[0], 0.05);
    assert.equal(frame[1], 0.05);
    assert.equal(frame[32], 0.85);
    assert.equal(frame[33], 0.85);
  });

  test("zeroes missing and low-confidence keypoints", () => {
    const keypoints = makeKeypoints().map((kp, index) =>
      index === 0 ? { ...kp, score: 0.1 } : kp,
    ).slice(1);
    const frame = keypointsToFeatureFrame(keypoints, 200, 100, 0.3);
    assert.equal(frame[0], 0);
    assert.equal(frame[1], 0);
    assert.equal(frame[2], 0.1);
    assert.equal(frame[3], 0.1);
  });

  test("returns zeros for an invalid frame size", () => {
    const frame = keypointsToFeatureFrame(makeKeypoints(), 0, 100);
    assert.equal(frame.length, FEATURES_PER_FRAME);
    assert.equal(frame.every((value) => value === 0), true);
  });
});

describe("keypointsToTraceFrame", () => {
  test("keeps normalized coordinates and confidence for all 17 keypoints", () => {
    const keypoints = makeKeypoints();
    keypoints[0] = { ...keypoints[0], score: 0.1 };
    const frame = keypointsToTraceFrame(keypoints, 200, 100);
    assert.equal(frame.length, TRACE_FEATURES_PER_FRAME);
    assert.equal(frame[0], 0.05);
    assert.equal(frame[1], 0.05);
    assert.equal(frame[2], 0.1);
    assert.equal(frame[48], 0.85);
    assert.equal(frame[49], 0.85);
    assert.equal(frame[50], 0.9);
  });

  test("zeroes missing keypoints and invalid frames", () => {
    const frame = keypointsToTraceFrame(makeKeypoints().slice(1), 200, 100);
    assert.deepEqual(frame.slice(0, 3), [0, 0, 0]);
    const invalid = keypointsToTraceFrame(makeKeypoints(), 0, 100);
    assert.equal(invalid.every((value) => value === 0), true);
  });
});

describe("appendFeatureFrame", () => {
  test("keeps only the last 30 frames", () => {
    const empty = new Array(FEATURES_PER_FRAME).fill(0);
    let buffer: number[][] = [];
    for (let i = 0; i < 35; i += 1) {
      const frame = [...empty];
      frame[0] = i;
      buffer = appendFeatureFrame(buffer, frame);
    }
    assert.equal(buffer.length, WINDOW_FRAMES);
    assert.equal(buffer[0][0], 5);
    assert.equal(buffer[29][0], 34);
  });
});

describe("training samples and dataset", () => {
  const frame = new Array(FEATURES_PER_FRAME).fill(0.5);
  const fullWindow = Array.from({ length: WINDOW_FRAMES }, () => [...frame]);

  test("createTrainingSample rejects non-punch labels and partial windows", () => {
    assert.equal(createTrainingSample("S", fullWindow), null);
    assert.equal(createTrainingSample("1", fullWindow.slice(0, 29)), null);
    assert.equal(createTrainingSample("1", [frame]), null);
    assert.equal(createTrainingSample("1", new Array(WINDOW_FRAMES).fill([1, 2])), null);
  });

  test("createTrainingSample deep-copies a valid window", () => {
    const sample = createTrainingSample("1", fullWindow);
    assert.ok(sample);
    assert.equal(sample.label, "1");
    assert.equal(sample.frames.length, 30);
    assert.notEqual(sample.frames[0], frame);
    assert.notEqual(sample.frames[0], fullWindow[0]);
  });

  test("buildTrainingDataset includes metadata and round-trips through JSON", () => {
    const sample = createTrainingSample("2", fullWindow);
    assert.ok(sample);

    const traceFrame = {
      t: 120,
      cue: "1",
      keypoints: [0.5, 0.5, 0.9],
    };
    const traceEvent = {
      t: 125,
      cue: "1",
      side: "left" as const,
      id: "1",
      category: "jab",
    };
    const dataset = buildTrainingDataset([sample], {
      captureIntervalMs: 50,
      combo: "1-2",
      exportedAt: new Date("2026-01-01T00:00:00.000Z"),
      trace: [traceFrame],
      events: [traceEvent],
    });

    assert.equal(dataset.version, 2);
    assert.equal(dataset.kind, "boxlit-keypoint-windows");
    assert.equal(dataset.windowFrames, 30);
    assert.equal(dataset.featureShape[0], 17);
    assert.equal(dataset.featureShape[1], 2);
    assert.equal(dataset.keypointNames.length, 17);
    assert.equal(dataset.captureIntervalMs, 50);
    assert.equal(dataset.combo, "1-2");
    assert.equal(dataset.exportedAt, "2026-01-01T00:00:00.000Z");

    const parsed = JSON.parse(serializeTrainingDataset(dataset));
    assert.equal(parsed.samples.length, 1);
    assert.equal(parsed.samples[0].label, "2");
    assert.equal(parsed.samples[0].frames.length, 30);
    assert.equal(parsed.samples[0].frames[0].length, 34);
    assert.equal(parsed.trace.length, 1);
    assert.equal(parsed.trace[0].cue, "1");
    assert.deepEqual(parsed.trace[0].keypoints, [0.5, 0.5, 0.9]);
    assert.equal(parsed.events.length, 1);
    assert.equal(parsed.events[0].category, "jab");
  });
});
