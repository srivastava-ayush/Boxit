import { afterEach, describe, test, mock } from "node:test";
import assert from "node:assert/strict";
import { getStatsRange, offsetToTimezone } from "../src/utils/date-range";

describe("offsetToTimezone", () => {
  test("formats UTC, positive and negative offsets", () => {
    assert.equal(offsetToTimezone(0), "+00:00");
    assert.equal(offsetToTimezone(330), "+05:30");
    assert.equal(offsetToTimezone(-300), "-05:00");
    assert.equal(offsetToTimezone(840), "+14:00");
    assert.equal(offsetToTimezone(-720), "-12:00");
  });
});

describe("getStatsRange", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  test("builds a dense IST window across the UTC date boundary", () => {
    // 2026-01-15 20:30 UTC is 2026-01-16 02:00 IST.
    const now = Date.UTC(2026, 0, 15, 20, 30, 0);
    mock.method(Date, "now", () => now);

    const range = getStatsRange(7, 330);

    assert.equal(range.timezone, "+05:30");
    assert.equal(range.dates.length, 7);
    assert.equal(range.dates[0], "2026-01-10");
    assert.equal(range.dates[6], "2026-01-16");
    assert.equal(range.since.toISOString(), "2026-01-09T18:30:00.000Z");
  });

  test("one-day UTC window starts at local midnight", () => {
    const now = Date.UTC(2026, 5, 10, 12, 0, 0);
    mock.method(Date, "now", () => now);

    const range = getStatsRange(1, 0);

    assert.deepEqual(range.dates, ["2026-06-10"]);
    assert.equal(range.since.toISOString(), "2026-06-10T00:00:00.000Z");
  });

  test("dense dates are contiguous regardless of window size", () => {
    mock.method(Date, "now", () => Date.UTC(2026, 2, 1, 0, 0, 0));

    const range = getStatsRange(30, -300);

    assert.equal(range.dates.length, 30);
    assert.equal(range.timezone, "-05:00");
    for (let i = 1; i < range.dates.length; i += 1) {
      const previous = new Date(`${range.dates[i - 1]}T00:00:00Z`).getTime();
      const current = new Date(`${range.dates[i]}T00:00:00Z`).getTime();
      assert.equal(current - previous, 24 * 60 * 60 * 1000);
    }
  });
});
