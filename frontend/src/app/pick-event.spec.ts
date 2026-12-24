import { pickEvent } from './pick-event';

const event = (id: number, start: number, end: number) => ({
  id,
  name: `CTF ${id}`,
  start: new Date(start).toISOString(),
  end: new Date(end).toISOString(),
});

describe('pickEvent', () => {
  const now = 1000;
  const pick = (...events: ReturnType<typeof event>[]) => pickEvent(events, now)?.id;

  it('takes the running event, and of several the one that ends first', () => {
    expect(pick(event(1, 0, 500), event(2, 2000, 3000), event(3, 500, 1500))).toBe(3);
    expect(pick(event(1, 0, 3000), event(2, 500, 1500))).toBe(2);
  });

  it('counts the start as running and the end as over', () => {
    expect(pick(event(1, 2000, 3000), event(2, now, 1500))).toBe(2);
    expect(pick(event(1, 0, now), event(2, 2000, 3000))).toBe(2);
  });

  it('takes the next upcoming event when none runs', () => {
    expect(pick(event(1, 0, 500), event(2, 3000, 4000), event(3, 2000, 5000))).toBe(3);
  });

  it('takes the most recently ended event when all are over', () => {
    expect(pick(event(1, 0, 100), event(2, 200, 900), event(3, 100, 500))).toBe(2);
  });

  it('falls back to the first event when the dates cannot be read', () => {
    const broken = { id: 7, name: 'CTF', start: 'soon', end: 'later' };
    expect(pickEvent([broken, { ...broken, id: 8 }], now)?.id).toBe(7);
    expect(pickEvent([], now)).toBeUndefined();
  });
});
