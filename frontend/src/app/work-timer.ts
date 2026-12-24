import { computed, signal } from '@angular/core';
import { isObject, readJson, writeStored } from './browser-storage';

/**
 * The work timer of a card. Only the start time is kept, so a reload or a slow browser tab
 * cannot lose or miscount time. It is personal: it lives in this browser, not on the server.
 */
export const TIMERS_KEY = 'ctfhub.timers';

/** All timers, held here after the browser refused to save them; null while saving works. */
const unsaved = signal<Record<string, number> | null>(null);
export const hasUnsavedTimer = computed(() => Object.keys(unsaved() ?? {}).length > 0);

const HOUR_MS = 3_600_000;
/** 0.01 h, the smallest step that survives rounding to 2 decimals. */
const MIN_MS = HOUR_MS / 100;
/** Longer than this and the timer was probably forgotten, so the user has to confirm the time. */
const LONG_MS = 8 * HOUR_MS;

export function ranTooLong(start: number, now: number): boolean {
  return now - start > LONG_MS;
}

/** 48000000 becomes "13 h 20 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** Start time in ms per challenge id. Anything unreadable counts as "no timer". */
export function readTimers(): Record<string, number> {
  const held = unsaved();
  if (held) {
    return { ...held };
  }
  const stored = readJson('local', TIMERS_KEY, isObject) ?? {};
  return Object.fromEntries(Object.entries(stored).filter(([, start]) => Number.isFinite(start)));
}

function writeTimers(timers: Record<string, number>): void {
  const saved = writeStored('local', TIMERS_KEY, JSON.stringify(timers));
  unsaved.set(saved ? null : timers);
}

/** Keeps an earlier start, for example one made in another tab. Returns the start that counts. */
export function startTimer(id: number, now: number): number {
  const timers = readTimers();
  timers[id] ??= now;
  writeTimers(timers);
  return timers[id];
}

export function dropTimer(id: number): void {
  const timers = readTimers();
  // Every solved card calls this; without a timer there is nothing to save.
  if (!(id in timers)) {
    return;
  }
  delete timers[id];
  writeTimers(timers);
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

/** Asks the user whether a timer that ran very long may be counted. */
export function confirmLongTimer(start: number, now: number): boolean {
  return (
    !ranTooLong(start, now) ||
    confirm(`This timer ran for ${formatDuration(now - start)}. Add all of it to the hours spent?`)
  );
}

/**
 * The change that sets a challenge to solved. Solving ends the work, so a running timer is
 * counted in the same save. The timer itself is dropped when the solved card appears, so it
 * keeps running if the save is refused. Hours the user refuses are dropped at once.
 */
export function solvedChange(
  challenge: { id: number; hoursSpent: number },
  now: number,
  mayAdd: (start: number, now: number) => boolean = confirmLongTimer,
): { status: 'SOLVED'; hoursSpent?: number } {
  const start = readTimers()[challenge.id];
  if (start === undefined) {
    return { status: 'SOLVED' };
  }
  if (!mayAdd(start, now)) {
    dropTimer(challenge.id);
    return { status: 'SOLVED' };
  }
  const total = addElapsed(challenge.hoursSpent, start, now);
  return total === null ? { status: 'SOLVED' } : { status: 'SOLVED', hoursSpent: total };
}
