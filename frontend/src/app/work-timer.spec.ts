import {
  OLD_TIMERS_KEY,
  addElapsed,
  formatDuration,
  formatRunning,
  ranTooLong,
  solvedChange,
  takeOldTimers,
} from './work-timer';

describe('work timer', () => {
  beforeEach(() => localStorage.clear());

  it('hands out the old browser timers once and skips what it cannot read', () => {
    localStorage.setItem(OLD_TIMERS_KEY, '{"1":1000,"2":"soon","3":1e300}');
    expect(takeOldTimers()).toEqual([[1, 1000]]);
    expect(takeOldTimers()).toEqual([]);

    for (const broken of ['not json', 'null']) {
      localStorage.setItem(OLD_TIMERS_KEY, broken);
      expect(takeOldTimers()).toEqual([]);
    }
  });

  it('adds the elapsed hours, rounded to 2 decimals', () => {
    expect(addElapsed(1.5, 0, 3_600_000)).toBe(2.5);
    expect(addElapsed(0.1, 0, 725_000)).toBe(0.3);
  });

  it('adds nothing below 36 seconds', () => {
    expect(addElapsed(1, 0, 35_999)).toBeNull();
    expect(addElapsed(1, 0, 36_000)).toBe(1.01);
    expect(addElapsed(1, 5000, 0)).toBeNull();
  });

  it('calls a timer too long only above 8 hours', () => {
    const eightHours = 8 * 3_600_000;

    expect(ranTooLong(1000, 1000 + eightHours)).toBe(false);
    expect(ranTooLong(1000, 1001 + eightHours)).toBe(true);
    expect(ranTooLong(5000, 0)).toBe(false);
  });

  it('formats a long time in hours and minutes', () => {
    expect(formatDuration(13 * 3_600_000 + 20 * 60_000 + 59_000)).toBe('13 h 20 min');
    expect(formatDuration(9 * 3_600_000)).toBe('9 h 0 min');
  });

  it('formats a running time in minutes, with hours from 60 minutes on', () => {
    expect(formatRunning(0)).toBe('0 min');
    expect(formatRunning(725_999)).toBe('12 min');
    expect(formatRunning(3_900_000)).toBe('1 h 5 min');
    expect(formatRunning(-1000)).toBe('0 min');
  });
});

describe('solvedChange', () => {
  const discard = vi.fn();
  beforeEach(() => discard.mockClear());

  it('is only the status when no timer runs', () => {
    expect(solvedChange({ hoursSpent: 1 }, null, 0, discard)).toEqual({ status: 'SOLVED' });
  });

  it('counts a running timer and leaves it to the server to remove', () => {
    expect(solvedChange({ hoursSpent: 1 }, 0, 30 * 60_000, discard)).toEqual({
      status: 'SOLVED',
      hoursSpent: 1.5,
    });
    expect(discard).not.toHaveBeenCalled();
  });

  it('drops the timer and adds nothing when the user refuses the hours', () => {
    expect(solvedChange({ hoursSpent: 1 }, 0, 9 * 3_600_000, discard, () => false)).toEqual({
      status: 'SOLVED',
    });
    expect(discard).toHaveBeenCalledOnce();
  });
});
