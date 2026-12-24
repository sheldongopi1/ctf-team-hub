import { CtfEvent } from './hub.service';
import { rootFor, wallEvent } from './wall-route';

describe('rootFor', () => {
  it('keeps the normal page unless the address asks for the wall', () => {
    for (const search of ['', '?view=board', '?event=2', '?wall']) {
      expect(rootFor(search)).toEqual({ view: 'hub' });
    }
  });

  it('asks for the wall, with or without an event', () => {
    expect(rootFor('?view=wall')).toEqual({ view: 'wall', eventId: null });
    expect(rootFor('?view=wall&event=2')).toEqual({ view: 'wall', eventId: 2 });
  });

  it('keeps a nonsense event id as one that matches nothing', () => {
    expect(rootFor('?view=wall&event=abc')).toEqual({ view: 'wall', eventId: NaN });
  });
});

describe('wallEvent', () => {
  const event = (id: number, day: number): CtfEvent => ({
    id,
    name: `Event ${id}`,
    start: `2027-01-${day}T09:00:00Z`,
    end: `2027-01-${day}T21:00:00Z`,
  });
  const events = [event(1, 10), event(2, 16)];

  it('takes the event that is live now', () => {
    expect(wallEvent(events, null, Date.parse('2027-01-16T12:00:00Z'))?.id).toBe(2);
  });

  it('takes the first event when none is live', () => {
    expect(wallEvent(events, null, Date.parse('2027-01-13T12:00:00Z'))?.id).toBe(1);
    expect(wallEvent([], null, 0)).toBeNull();
  });

  it('takes the asked event, live or not, and nothing for an unknown id', () => {
    const during2 = Date.parse('2027-01-16T12:00:00Z');
    expect(wallEvent(events, 1, during2)?.id).toBe(1);
    expect(wallEvent(events, 9, during2)).toBeNull();
    expect(wallEvent(events, NaN, during2)).toBeNull();
  });
});
