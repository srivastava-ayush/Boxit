import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  angleAt,
  classifyPunch,
  type ClassifiableKeypoint,
} from "../src/utils/punchClassifier";

const kp = (
  name: string,
  x: number,
  y: number,
  score = 0.9,
): ClassifiableKeypoint => ({ name, x, y, score });

const leftShoulder = kp("left_shoulder", 100, 100);
const rightShoulder = kp("right_shoulder", 200, 100);

describe("angleAt", () => {
  test("returns 180 for a straight line and 90 for a right angle", () => {
    assert.equal(
      Math.round(angleAt({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })),
      180,
    );
    assert.equal(
      Math.round(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })),
      90,
    );
  });
});

describe("classifyPunch", () => {
  const cases: Array<{
    name: string;
    side: "left" | "right";
    elbow: ClassifiableKeypoint;
    wrist: { x: number; y: number };
    previousWrist: { x: number; y: number };
    expected: { id: string; category: string; side: string };
  }> = [
    {
      name: "left straight -> jab",
      side: "left",
      elbow: kp("left_elbow", 75, 100),
      wrist: { x: 50, y: 100 },
      previousWrist: { x: 90, y: 100 },
      expected: { id: "1", category: "jab", side: "left" },
    },
    {
      name: "right straight -> cross",
      side: "right",
      elbow: kp("right_elbow", 225, 100),
      wrist: { x: 250, y: 100 },
      previousWrist: { x: 220, y: 100 },
      expected: { id: "2", category: "cross", side: "right" },
    },
    {
      name: "left bent sideways -> lead hook",
      side: "left",
      elbow: kp("left_elbow", 80, 140),
      wrist: { x: 150, y: 110 },
      previousWrist: { x: 80, y: 120 },
      expected: { id: "3", category: "hook", side: "left" },
    },
    {
      name: "right bent sideways -> rear hook",
      side: "right",
      elbow: kp("right_elbow", 220, 140),
      wrist: { x: 150, y: 110 },
      previousWrist: { x: 190, y: 130 },
      expected: { id: "4", category: "hook", side: "right" },
    },
    {
      name: "left bent upward -> lead uppercut",
      side: "left",
      elbow: kp("left_elbow", 70, 140),
      wrist: { x: 90, y: 120 },
      previousWrist: { x: 85, y: 180 },
      expected: { id: "5", category: "uppercut", side: "left" },
    },
    {
      name: "right bent upward -> rear uppercut",
      side: "right",
      elbow: kp("right_elbow", 230, 140),
      wrist: { x: 205, y: 115 },
      previousWrist: { x: 205, y: 180 },
      expected: { id: "6", category: "uppercut", side: "right" },
    },
  ];

  for (const item of cases) {
    test(item.name, () => {
      const result = classifyPunch({
        keypoints: [leftShoulder, rightShoulder, item.elbow],
        side: item.side,
        wrist: item.wrist,
        previousWrist: item.previousWrist,
      });
      assert.deepEqual(result, item.expected);
    });
  }

  test("uses reach when elbow is missing or low-confidence", () => {
    const extended = classifyPunch({
      keypoints: [leftShoulder, rightShoulder],
      side: "left",
      wrist: { x: -40, y: 100 },
      previousWrist: { x: 0, y: 100 },
    });
    assert.deepEqual(extended, { id: "1", category: "jab", side: "left" });

    const lowConfidence = classifyPunch({
      keypoints: [leftShoulder, rightShoulder, kp("right_elbow", 240, 140, 0.1)],
      side: "right",
      wrist: { x: 340, y: 100 },
      previousWrist: { x: 300, y: 100 },
    });
    assert.deepEqual(lowConfidence, {
      id: "2",
      category: "cross",
      side: "right",
    });

    const tucked = classifyPunch({
      keypoints: [leftShoulder, rightShoulder],
      side: "left",
      wrist: { x: 150, y: 110 },
      previousWrist: { x: 100, y: 110 },
    });
    assert.deepEqual(tucked, { id: "3", category: "hook", side: "left" });
  });

  test("falls back to a straight punch when all arm landmarks are unusable", () => {
    const result = classifyPunch({
      keypoints: [
        kp("left_shoulder", 100, 100, 0.4),
        kp("right_shoulder", 200, 100, 0.4),
        kp("left_elbow", 75, 100, 0.4),
      ],
      side: "left",
      wrist: { x: 50, y: 100 },
      previousWrist: { x: 90, y: 100 },
      minConfidence: 0.5,
    });
    assert.deepEqual(result, { id: "1", category: "jab", side: "left" });
  });

  test("straight punch moving upward stays straight", () => {
    const result = classifyPunch({
      keypoints: [leftShoulder, rightShoulder, kp("left_elbow", 105, 150)],
      side: "left",
      wrist: { x: 110, y: 200 },
      previousWrist: { x: 110, y: 240 },
    });
    assert.equal(result?.id, "1");
  });

  test("returns null for missing wrist landmarks", () => {
    assert.equal(
      classifyPunch({
        keypoints: [leftShoulder],
        side: "left",
        wrist: null as never,
        previousWrist: { x: 0, y: 0 },
      }),
      null,
    );
  });
});
