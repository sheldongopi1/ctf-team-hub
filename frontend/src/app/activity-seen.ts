import { Injectable } from '@angular/core';
import { isObject, readJson, writeStored } from './browser-storage';
import { Activity } from './hub.service';

/** Per event id, the time (ms) of the newest activity entry this browser has shown. */
export const SEEN_KEY = 'ctfhub.seen';
const MAX_EVENTS = 20;

function readAll(): [string, number][] {
  return Object.entries(readJson('local', SEEN_KEY, isObject) ?? {}).filter(
    (entry): entry is [string, number] => Number.isFinite(entry[1]),
  );
}

/** null when nothing is remembered for the event. */
export function readSeen(eventId: number): number | null {
  return readAll().find(([id]) => id === String(eventId))?.[1] ?? null;
}

/** Only moves forward. false when the browser refuses to save it. */
export function writeSeen(eventId: number, time: number): boolean {
  // The event being written always stays; of the others the longest quiet ones go first.
  const others = readAll()
    .filter(([id]) => id !== String(eventId))
    .sort(([, a], [, b]) => b - a)
    .slice(0, MAX_EVENTS - 1);
  const newest = Math.max(time, readSeen(eventId) ?? time);
  return writeStored(
    'local',
    SEEN_KEY,
    JSON.stringify(Object.fromEntries([...others, [eventId, newest]])),
  );
}

/** Lives as long as the page, because the panel itself is rebuilt on every event switch. */
@Injectable({ providedIn: 'root' })
export class ActivitySeen {
  private readonly newByEvent = new Map<number, ReadonlySet<number>>();

  /**
   * Remembers the newest entry of this list, and returns the ids of the entries that were new
   * when this page load first showed the event. Later arrivals were seen live, so never count.
   */
  show(activities: Activity[]): ReadonlySet<number> {
    if (activities.length === 0) {
      return new Set();
    }
    const eventId = activities[0].eventId;
    const since = readSeen(eventId);
    const saved = writeSeen(eventId, Math.max(...activities.map((a) => Date.parse(a.time))));
    let fresh = this.newByEvent.get(eventId);
    if (!fresh) {
      // Without working storage a marker could not move on, so there is none.
      const unseen =
        since !== null && saved ? activities.filter((a) => Date.parse(a.time) > since) : [];
      fresh = new Set(unseen.map((a) => a.id));
      this.newByEvent.set(eventId, fresh);
    }
    return fresh;
  }
}
