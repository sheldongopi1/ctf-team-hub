import { CtfEvent } from './hub.service';

/**
 * The event a fresh page opens on: the one running now (the first to end when there are more),
 * else the next one to start, else the last one that ended. Undefined only for an empty list.
 */
export function pickEvent(events: CtfEvent[], now: number): CtfEvent | undefined {
  const start = (e: CtfEvent) => Date.parse(e.start);
  const end = (e: CtfEvent) => Date.parse(e.end);
  const [live] = events
    .filter((e) => start(e) <= now && now < end(e))
    .sort((a, b) => end(a) - end(b));
  const [next] = events.filter((e) => start(e) > now).sort((a, b) => start(a) - start(b));
  const [ended] = events.filter((e) => end(e) <= now).sort((a, b) => end(b) - end(a));
  return live ?? next ?? ended ?? events[0];
}
