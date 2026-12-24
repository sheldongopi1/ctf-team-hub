/**
 * The work timer of a card. Only the start time is kept, so a reload or a slow browser tab
 * cannot lose or miscount time. It is personal: it lives in this browser, not on the server.
 */
export const TIMERS_KEY = 'ctfhub.timers';

const HOUR_MS = 3_600_000;
/** 0.01 h, the smallest step that survives rounding to 2 decimals. */
const MIN_MS = HOUR_MS / 100;

/** Start time in ms per challenge id. Anything unreadable counts as "no timer". */
export function readTimers(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TIMERS_KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(stored ?? {}).filter(([, start]) => Number.isFinite(start)),
    );
  } catch {
    return {};
  }
}

/** Keeps an earlier start, for example one made in another tab. Returns the start that counts. */
export function startTimer(id: number, now: number): number {
  const timers = readTimers();
  timers[id] ??= now;
  localStorage.setItem(TIMERS_KEY, JSON.stringify(timers));
  return timers[id];
}

export function dropTimer(id: number): void {
  const timers = readTimers();
  delete timers[id];
  localStorage.setItem(TIMERS_KEY, JSON.stringify(timers));
}

/** The new "hours spent", or null when the time is too short to count. */
export function addElapsed(hoursSpent: number, start: number, now: number): number | null {
  const elapsed = now - start;
  return elapsed < MIN_MS ? null : Math.round((hoursSpent + elapsed / HOUR_MS) * 100) / 100;
}

/** 725000 becomes "0:12:05". A clock that was set back shows zero instead of a negative time. */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
