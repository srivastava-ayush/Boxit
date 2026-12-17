import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { PunchTracker } from "../src/utils/punchTracker";
import type { ClassifiableKeypoint, Point } from "../src/utils/punchClassifier";

const keypoints = (): ClassifiableKeypoint[] => [
  { name: "left_shoulder", x: 100, y: 100, score: 0.95 },
  { name: "right_shoulder", x: 200, y: 100, score: 0.95 },
  { name: "left_elbow", x: 85, y: 110, score: 0.95 },
  { name: "right_elbow", x: 215, y: 110, score: 0.95 },
];

const feed = (
  tracker: PunchTracker,
  side: "left" | "right",
  positions: Array<{ t: number; x: number; y: number }>,
  kps = keypoints(),
) => {
  const punches = [];
  for (const position of positions) {
    const punch = tracker.update({
      keypoints: kps,
      side,
      wrist: { x: position.x, y: position.y },
      timestamp: position.t,
    });
    if (punch) punches.push({ ...punch, t: position.t });
  }
  return punches;
};

describe("PunchTracker", () => {
  test("counts a jab once, then rearms after a slow return to guard", () => {
    const tracker = new PunchTracker();
    const guard = { x: 105, y: 120 };

    // Guard -> fast extension -> hold -> retract -> guard -> second jab.
    const punches = feed(tracker, "left", [
      { t: 0, ...guard },
      { t: 50, x: 70, y: 120 },
      { t: 100, x: 60, y: 120 },
      { t: 150, x: 55, y: 120 },
      { t: 200, x: 60, y: 120 },
      { t: 250, x: 70, y: 120 },
      { t: 300, x: 85, y: 120 },
      { t: 350, x: 100, y: 120 },
      { t: 400, x: 105, y: 120 },
      { t: 450, x: 105, y: 120 },
      { t: 500, x: 105, y: 120 },
      { t: 550, x: 65, y: 120 },
      { t: 600, x: 55, y: 120 },
    ]);

    assert.equal(punches.length, 2);
    assert.equal(punches[0].id, "1");
    assert.equal(punches[0].category, "jab");
    assert.equal(punches[1].t, 600);
  });

  test("does not recount while the arm is still moving or being held out", () => {
    const tracker = new PunchTracker();
    const punches = feed(tracker, "left", [
      { t: 0, x: 105, y: 120 },
      { t: 50, x: 70, y: 120 },
      { t: 100, x: 60, y: 120 },
      { t: 150, x: 50, y: 120 },
      { t: 200, x: 45, y: 120 },
      { t: 250, x: 45, y: 121 },
      { t: 300, x: 45, y: 120 },
    ]);

    assert.equal(punches.length, 1);
  });


  test("does not rearm while the hand is held extended", () => {
    const tracker = new PunchTracker();
    const positions: Array<{ t: number; x: number; y: number }> = [
      { t: 0, x: 105, y: 120 },
      { t: 50, x: 70, y: 120 },
      { t: 100, x: 60, y: 120 },
    ];

    // Hold the hand out for most of a second, then twitch further out.
    for (let t = 150; t <= 900; t += 50) {
      positions.push({ t, x: 45, y: 120 });
    }
    positions.push({ t: 950, x: 30, y: 120 });

    const punches = feed(tracker, "left", positions);
    assert.equal(punches.length, 1);
  });

  test("rearms after returning to guard", () => {
    const tracker = new PunchTracker();
    const guard = { x: 105, y: 120 };
    const punches = feed(tracker, "left", [
      { t: 0, ...guard },
      { t: 50, x: 70, y: 120 },
      { t: 100, x: 60, y: 120 },
      // Return to guard and pause.
      { t: 200, x: 80, y: 120 },
      { t: 300, x: 100, y: 120 },
      { t: 350, x: 105, y: 120 },
      { t: 400, x: 105, y: 120 },
      { t: 450, x: 105, y: 120 },
      // Next jab.
      { t: 500, x: 70, y: 120 },
      { t: 550, x: 60, y: 120 },
    ]);

    assert.equal(punches.length, 2);
  });


  test("counts a punch when wrist confidence drops during the extension", () => {
    const tracker = new PunchTracker();
    const positions = [
      { t: 0, x: 105, y: 120, score: 0.6 },
      { t: 50, x: 70, y: 120, score: 0.55 },
      { t: 100, x: 60, y: 120, score: 0.25 },
      { t: 150, x: 60, y: 120, score: 0.24 },
      { t: 200, x: 60, y: 120, score: 0.6 },
    ];
    const punches = [];
    for (const position of positions) {
      const punch = tracker.update({
        keypoints: keypoints(),
        side: "left",
        wrist: { x: position.x, y: position.y, score: position.score },
        timestamp: position.t,
      });
      if (punch) punches.push(punch);
    }

    assert.equal(punches.length, 1);
    assert.equal(punches[0].id, "1");
  });

  test("ignores a fast guard adjustment with a bent elbow", () => {
    const tracker = new PunchTracker();
    const guardKeypoints = () => [
      { name: "left_shoulder", x: 100, y: 100, score: 0.95 },
      { name: "right_shoulder", x: 200, y: 100, score: 0.95 },
      { name: "left_elbow", x: 85, y: 150, score: 0.95 },
      { name: "right_elbow", x: 215, y: 150, score: 0.95 },
    ];
    const punches = feed(
      tracker,
      "left",
      [
        { t: 0, x: 105, y: 120 },
        { t: 50, x: 80, y: 120 },
        { t: 100, x: 80, y: 120 },
        { t: 150, x: 80, y: 120 },
        { t: 200, x: 80, y: 120 },
      ],
      guardKeypoints(),
    );

    assert.equal(punches.length, 0);
  });

  test("classifies a cross from peak extension rather than onset", () => {
    const tracker = new PunchTracker();
    const frames = [
      {
        t: 0,
        wrist: { x: 205, y: 120 },
        elbow: { x: 215, y: 140 },
      },
      {
        t: 50,
        wrist: { x: 240, y: 120 },
        elbow: { x: 215, y: 140 },
      },
      {
        t: 100,
        wrist: { x: 280, y: 120 },
        elbow: { x: 240, y: 120 },
      },
    ];
    const punches = [];
    for (const frame of frames) {
      const kps: ClassifiableKeypoint[] = [
        { name: "left_shoulder", x: 100, y: 100, score: 0.95 },
        { name: "right_shoulder", x: 200, y: 100, score: 0.95 },
        { name: "left_elbow", x: 85, y: 150, score: 0.95 },
        {
          name: "right_elbow",
          x: frame.elbow.x,
          y: frame.elbow.y,
          score: 0.95,
        },
      ];
      const punch = tracker.update({
        keypoints: kps,
        side: "right",
        wrist: frame.wrist,
        timestamp: frame.t,
      });
      if (punch) punches.push(punch);
    }

    assert.equal(punches.length, 1);
    assert.equal(punches[0].id, "2");
    assert.equal(punches[0].category, "cross");
  });

  test("ignores slow drift and pose jitter", () => {
    const tracker = new PunchTracker();
    const positions = [{ t: 0, x: 105, y: 120 }];
    for (let i = 1; i <= 20; i += 1) {
      positions.push({
        t: i * 50,
        x: 105 + (i % 2 === 0 ? 2 : -2),
        y: 120 + (i % 3 === 0 ? 2 : -1),
      });
    }

    assert.equal(feed(tracker, "left", positions).length, 0);
  });

  test("ignores retraction toward the shoulder", () => {
    const tracker = new PunchTracker();
    const punches = feed(tracker, "left", [
      { t: 0, x: 55, y: 120 },
      { t: 50, x: 95, y: 120 },
      { t: 100, x: 105, y: 120 },
      { t: 150, x: 108, y: 120 },
    ]);

    assert.equal(punches.length, 0);
  });

  test("counts an uppercut rising from below the shoulder", () => {
    const tracker = new PunchTracker();
    const kps = keypoints();
    kps.find((kp) => kp.name === "left_elbow")!.x = 80;
    kps.find((kp) => kp.name === "left_elbow")!.y = 140;

    const punches = feed(
      tracker,
      "left",
      [
        { t: 0, x: 105, y: 180 },
        { t: 50, x: 105, y: 140 },
        { t: 100, x: 105, y: 140 },
      ],
      kps,
    );

    assert.equal(punches.length, 1);
    assert.equal(punches[0].id, "5");
    assert.equal(punches[0].category, "uppercut");
  });

  test("normalizes speed by shoulder width", () => {
    const run = (scale: number) => {
      const tracker = new PunchTracker();
      const kps = keypoints().map((kp) => ({
        ...kp,
        x: kp.x * scale,
        y: kp.y * scale,
      }));
      const points: Array<{ t: number; x: number; y: number }> = [
        { t: 0, x: 105 * scale, y: 120 * scale },
        { t: 50, x: 70 * scale, y: 120 * scale },
        { t: 100, x: 60 * scale, y: 120 * scale },
      ];
      return feed(tracker, "left", points, kps).length;
    };

    assert.equal(run(1), 1);
    assert.equal(run(2), 1);
    assert.equal(run(3.5), 1);
  });

  test("reset clears the per-hand state", () => {
    const tracker = new PunchTracker();
    feed(tracker, "left", [
      { t: 0, x: 105, y: 120 },
      { t: 50, x: 70, y: 120 },
      { t: 100, x: 60, y: 120 },
    ]);

    tracker.reset("left");

    const punches = feed(tracker, "left", [
      { t: 200, x: 105, y: 120 },
      { t: 250, x: 70, y: 120 },
      { t: 300, x: 60, y: 120 },
    ]);

    assert.equal(punches.length, 1);
  });

  test("ignores frames without a tracked shoulder", () => {
    const tracker = new PunchTracker();
    const wrist: Point = { x: 70, y: 120 };

    const first = tracker.update({
      keypoints: [],
      side: "left",
      wrist,
      timestamp: 0,
    });
    const second = tracker.update({
      keypoints: [],
      side: "left",
      wrist: { x: 50, y: 120 },
      timestamp: 50,
    });

    assert.equal(first, null);
    assert.equal(second, null);
  });
});
