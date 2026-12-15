const DAY_MS = 24 * 60 * 60 * 1000;

export interface StatsRange {
  /** Instant that the first (oldest) bucket starts at. */
  since: Date;
  /** Dense list of YYYY-MM-DD labels in the user's timezone, oldest first. */
  dates: string[];
  /** Mongo-compatible UTC offset, e.g. "+05:30". */
  timezone: string;
}

/** Converts "minutes east of UTC" into the offset string Mongo expects. */
export const offsetToTimezone = (tzOffsetMinutes: number): string => {
  const sign = tzOffsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(tzOffsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");

  return `${sign}${hours}:${minutes}`;
};

/**
 * Builds the [since, now] window and the day labels for a stats request.
 * `tzOffsetMinutes` is minutes east of UTC (IST = 330), which is the negative
 * of JavaScript's Date#getTimezoneOffset().
 */
export const getStatsRange = (
  days: number,
  tzOffsetMinutes: number,
): StatsRange => {
  const offsetMs = tzOffsetMinutes * 60 * 1000;
  // Shifting "now" by the offset makes the UTC getters return local fields.
  const localNow = new Date(Date.now() + offsetMs);

  const localStartMs = Date.UTC(
    localNow.getUTCFullYear(),
    localNow.getUTCMonth(),
    localNow.getUTCDate() - (days - 1),
  );

  const dates = Array.from({ length: days }, (_, index) =>
    new Date(localStartMs + index * DAY_MS).toISOString().slice(0, 10),
  );

  return {
    since: new Date(localStartMs - offsetMs),
    dates,
    timezone: offsetToTimezone(tzOffsetMinutes),
  };
};
