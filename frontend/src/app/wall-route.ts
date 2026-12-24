import { CtfEvent } from './hub.service';

export type RootChoice = { view: 'hub' } | { view: 'wall'; eventId: number | null };

/**
 * `?view=wall` asks for the wall, `&event=<id>` pins it to one event. A nonsense id stays a
 * number that matches no event, so a typo says so instead of showing another event.
 */
export function rootFor(search: string): RootChoice {
  const query = new URLSearchParams(search);
  if (query.get('view') !== 'wall') {
    return { view: 'hub' };
  }
  const event = query.get('event');
  return { view: 'wall', eventId: event === null ? null : Number(event) };
}

/** The event asked for; without one the event that is live now, else the first. */
export function wallEvent(
  events: CtfEvent[],
  eventId: number | null,
  now: number,
): CtfEvent | null {
  if (eventId !== null) {
    return events.find((e) => e.id === eventId) ?? null;
  }
  const live = events.find((e) => Date.parse(e.start) <= now && now < Date.parse(e.end));
  return live ?? events[0] ?? null;
}
