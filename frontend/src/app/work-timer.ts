import { isObject, readJson, removeStored } from './browser-storage';

/**
 * The arithmetic of the work timer. The running timers live on the server, so the whole team sees
 * them; only the start time is kept, so a reload or a slow tab cannot lose or miscount time.
 */

/** Where older versions kept the timers. Read once, to hand them to the server. */
export const OLD_TIMERS_KEY = 'ctfhub.timers';

export const HOUR_MS = 3_600_000;
/** 0.01 h, the smallest step that survives rounding to 2 decimals. */
const MIN_MS = HOUR_MS / 100;
/** Longer than this and the timer was probably forgotten, so the user has to confirm the time. */
export const LONG_HOURS = 8;
const LONG_MS = LONG_HOURS * HOUR_MS;

export function ranTooLong(start: number, now: number): boolean {
  return now - start > LONG_MS;
}

/** 48000000 becomes "13 h 20 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** The old timers as [challenge id, start in ms]; they are removed, so this answers once. */
export function takeOldTimers(): [number, number][] {
  const stored = readJson('local', OLD_TIMERS_KEY, isObject) ?? {};
  removeStored('local', OLD_TIMERS_KEY);
  return Object.entries(stored)
    .filter(([, start]) => typeof start === 'number' && !Number.isNaN(new Date(start).getTime()))
    .map(([id, start]) => [Number(id), start as number]);
}

/** The new "hours spent", or null when the time is too short to count. */
export function addElapsed(hoursSpent: number, start: number, now: number): number | null {
  const elapsed = now - start;
  return elapsed < MIN_MS ? null : Math.round((hoursSpent + elapsed / HOUR_MS) * 100) / 100;
}

/** 725000 becomes "12 min". A clock that was set back shows zero instead of a negative time. */
export function formatRunning(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  return minutes < 60 ? `${minutes} min` : formatDuration(minutes * 60_000);
}

/** Asks the user whether a timer that ran very long may be counted. */
export function confirmLongTimer(start: number, now: number): boolean {
  return (
    !ranTooLong(start, now) ||
    confirm(`This timer ran for ${formatDuration(now - start)}. Add all of it to the hours spent?`)
  );
}

/**
 * The change that sets a challenge to solved. Solving ends the work, so a running timer is
 * counted in the same save. The server removes the timer once that save is accepted, so it
 * keeps running if the save is refused. Hours the user refuses are discarded at once.
 */
export function solvedChange(
  challenge: { hoursSpent: number },
  start: number | null,
  now: number,
  discard: () => void,
  mayAdd: (start: number, now: number) => boolean = confirmLongTimer,
): { status: 'SOLVED'; hoursSpent?: number } {
  if (start === null) {
    return { status: 'SOLVED' };
  }
  if (!mayAdd(start, now)) {
    discard();
    return { status: 'SOLVED' };
  }
  const total = addElapsed(challenge.hoursSpent, start, now);
  return total === null ? { status: 'SOLVED' } : { status: 'SOLVED', hoursSpent: total };
}
