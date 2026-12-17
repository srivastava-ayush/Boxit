import { describe, test } from "node:test";
import assert from "node:assert/strict";
import parseCombo from "../src/utils/parseCombo";

describe("parseCombo", () => {
  test("splits code-format combos", () => {
    assert.deepEqual(parseCombo("1-2-3"), ["1", "2", "3"]);
    assert.deepEqual(parseCombo("1-2-3-S"), ["1", "2", "3", "S"]);
  });

  test("maps named punches to codes", () => {
    assert.deepEqual(parseCombo("Jab, Cross, Hook"), ["1", "2", "3"]);
    assert.deepEqual(
      parseCombo("Lead Hook, Rear Hook, Lead Uppercut, Rear Uppercut"),
      ["3", "4", "5", "6"],
    );
    assert.deepEqual(parseCombo("Slip, Roll, Duck"), ["S", "R", "D"]);
  });

  test("preserves unknown tokens", () => {
    assert.deepEqual(parseCombo("Jab, Custom"), ["1", "Custom"]);
  });
});
