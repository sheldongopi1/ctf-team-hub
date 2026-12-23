import { TestBed } from '@angular/core/testing';
import { EventCountdown, timeLeft } from './event-countdown';

const event = { start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' };
const at = (iso: string) => Date.parse(iso);

describe('timeLeft', () => {
  it('counts down to the start before the event', () => {
    expect(timeLeft(event, at('2027-01-16T06:55:00Z'))).toBe('Starts in 2 h 5 min');
    expect(timeLeft(event, at('2027-01-13T08:00:00Z'))).toBe('Starts in 3 d 1 h');
  });

  it('counts down to the end while the event runs', () => {
    expect(timeLeft(event, at('2027-01-16T09:00:00Z'))).toBe('Ends in 1 d');
    expect(timeLeft(event, at('2027-01-16T19:40:00Z'))).toBe('Ends in 13 h 20 min');
    expect(timeLeft(event, at('2027-01-17T07:00:00Z'))).toBe('Ends in 2 h');
    expect(timeLeft(event, at('2027-01-17T08:15:00Z'))).toBe('Ends in 45 min');
  });

  it('never says zero minutes while there is time left', () => {
    expect(timeLeft(event, at('2027-01-17T08:59:50Z'))).toBe('Ends in 1 min');
  });

  it('says ended from the end onwards', () => {
    expect(timeLeft(event, at('2027-01-17T09:00:00Z'))).toBe('Ended');
    expect(timeLeft(event, at('2027-02-01T00:00:00Z'))).toBe('Ended');
  });
});

describe('EventCountdown', () => {
  const render = async (start: number, end: number) => {
    const fixture = TestBed.createComponent(EventCountdown);
    fixture.componentRef.setInput('event', {
      id: 1,
      name: 'Test CTF',
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    });
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('.countdown')!;
  };
  const hour = 3_600_000;

  it('shows the time left of a running event', async () => {
    const label = await render(Date.now() - hour, Date.now() + 5 * hour);

    expect(label.textContent).toMatch(/^Ends in (5 h|4 h 59 min)$/);
    expect(label.classList).not.toContain('soon');
  });

  it('marks the last hour', async () => {
    const label = await render(Date.now() - hour, Date.now() + hour / 2);

    expect(label.textContent).toMatch(/^Ends in (30|29) min$/);
    expect(label.classList).toContain('soon');
  });

  it('shows a finished event as ended, without the mark', async () => {
    const label = await render(Date.now() - 2 * hour, Date.now() - hour);

    expect(label.textContent).toBe('Ended');
    expect(label.classList).not.toContain('soon');
  });
});
