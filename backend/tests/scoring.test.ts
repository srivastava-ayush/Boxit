import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_XP_PER_WORKOUT,
  calculateWorkoutScore,
  countPunchSteps,
} from "../src/utils/scoring";

describe("countPunchSteps", () => {
  test("counts code combos", () => {
    assert.equal(countPunchSteps("1-2"), 2);
    assert.equal(countPunchSteps("1-2-3-6"), 4);
  });

  test("counts named combos and ignores defensive steps", () => {
    assert.equal(countPunchSteps("1-2-S-2"), 3);
    assert.equal(countPunchSteps("Jab, Cross, Slip, Cross"), 3);
    assert.equal(countPunchSteps("Jab, Cross, Roll, Duck"), 2);
    assert.equal(countPunchSteps("S-R-D"), 0);
  });
});

describe("calculateWorkoutScore", () => {
  test("awards base XP when no punches were tracked", () => {
    const score = calculateWorkoutScore({ combo: "1-2", reps: 5 });
    assert.equal(score.baseXp, 10);
    assert.equal(score.punchXp, 0);
    assert.equal(score.creditedPunches, 0);
    assert.equal(score.expectedPunches, 10);
    assert.equal(score.xpGained, 10);
  });

  test("adds one XP per tracked punch up to the combo target", () => {
    const partial = calculateWorkoutScore({
      combo: "1-2",
      reps: 5,
      detectedPunches: 6,
    });
    assert.deepEqual(
      { baseXp: partial.baseXp, punchXp: partial.punchXp, xpGained: partial.xpGained },
      { baseXp: 10, punchXp: 6, xpGained: 16 },
    );

    const full = calculateWorkoutScore({
      combo: "1-2",
      reps: 5,
      detectedPunches: 10,
    });
    assert.equal(full.punchXp, 10);
    assert.equal(full.xpGained, 20);
  });

  test("caps the bonus at expected punch steps excluding defence", () => {
    const score = calculateWorkoutScore({
      combo: "1-2-S-2",
      reps: 4,
      detectedPunches: 100,
    });
    assert.equal(score.expectedPunches, 12);
    assert.equal(score.creditedPunches, 12);
    assert.equal(score.punchXp, 12);
    assert.equal(score.baseXp, 8);
    assert.equal(score.xpGained, 20);
  });

  test("never awards punch bonus for a defensive-only combo", () => {
    const score = calculateWorkoutScore({
      combo: "S-R",
      reps: 3,
      detectedPunches: 10,
    });
    assert.equal(score.expectedPunches, 0);
    assert.equal(score.punchXp, 0);
    assert.equal(score.xpGained, 6);
  });

  test("clamps total XP to the schema maximum", () => {
    const longCombo = Array.from({ length: 49 }, () => "1").join("-");
    const score = calculateWorkoutScore({
      combo: longCombo,
      reps: 200,
      detectedPunches: 10_000,
    });
    assert.equal(score.xpGained, MAX_XP_PER_WORKOUT);
    assert.equal(score.baseXp + score.punchXp, score.xpGained);
  });

  test("treats negative detections as zero", () => {
    const score = calculateWorkoutScore({
      combo: "1-2",
      reps: 2,
      detectedPunches: -5,
    });
    assert.equal(score.creditedPunches, 0);
    assert.equal(score.xpGained, 4);
  });
});
