import { Progress } from './hub.service';

const HOUR = 3_600_000;

export interface Forecast {
  /** Points per hour over the elapsed part of the event. */
  pace: number;
  /** Points at the end of the event if the pace holds, never more than the total. */
  points: number;
  /** Length of the event in hours. */
  endHour: number;
  /** Hour at which everything is solved; null when the pace does not get there. */
  fullHour: number | null;
}

/**
 * Straight-line forecast from the solved points so far. The backend ends the series at "now"
 * while the event runs, so by default the last sample says how many hours have passed.
 *
 * @returns null when there is nothing sensible to say
 */
export function forecast(progress: Progress, nowHour?: number): Forecast | null {
  const last = progress.points.at(-1);
  if (!last) {
    return null;
  }
  const startMs = Date.parse(progress.start);
  const endHour = (Date.parse(progress.end) - startMs) / HOUR;
  const now = nowHour ?? (Date.parse(last.time) - startMs) / HOUR;
  const solved = last.solvedPoints;
  const total = progress.totalPoints;
  // Under one hour (which includes "not started") a single solve would swing the pace wildly.
  if (now < 1 || now >= endHour || solved <= 0 || solved >= total) {
    return null;
  }
  const pace = solved / now;
  const projected = pace * endHour;
  return {
    pace,
    points: Math.min(projected, total),
    endHour,
    fullHour: projected >= total ? total / pace : null,
  };
}
