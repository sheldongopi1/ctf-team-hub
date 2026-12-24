import {
  TIMERS_KEY,
  addElapsed,
  dropTimer,
  formatDuration,
  formatElapsed,
  ranTooLong,
  readTimers,
  startTimer,
} from './work-timer';

describe('work timer', () => {
  beforeEach(() => localStorage.clear());

  it('keeps one start time per challenge', () => {
    startTimer(1, 1000);
    startTimer(2, 2000);

    expect(readTimers()).toEqual({ 1: 1000, 2: 2000 });

    dropTimer(1);
    expect(readTimers()).toEqual({ 2: 2000 });
  });

  it('keeps the earlier start when a timer is started twice', () => {
    startTimer(1, 1000);

    expect(startTimer(1, 5000)).toBe(1000);
  });

  it('ignores storage it cannot read', () => {
    for (const broken of ['not json', 'null', '{"1":"soon"}']) {
      localStorage.setItem(TIMERS_KEY, broken);
      expect(readTimers()).toEqual({});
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

  it('formats the time as h:mm:ss', () => {
    expect(formatElapsed(0)).toBe('0:00:00');
    expect(formatElapsed(725_999)).toBe('0:12:05');
    expect(formatElapsed(36_061_000)).toBe('10:01:01');
    expect(formatElapsed(-1000)).toBe('0:00:00');
  });
});
