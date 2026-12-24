import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChallengeCard } from './challenge-card';
import { Challenge, ChallengeUpdate } from './hub.service';
import { readTimers, startTimer } from './work-timer';

const challenge: Challenge = {
  id: 7,
  eventId: 1,
  name: 'Baby RSA',
  category: 'CRYPTO',
  points: 200,
  status: 'IN_PROGRESS',
  assignee: 'Sheldon',
  estimateHours: 2,
  hoursSpent: 1,
  solvedAt: null,
  firstBlood: false,
};

describe('ChallengeCard work timer', () => {
  let fixture: ComponentFixture<ChallengeCard>;
  let changes: Partial<ChallengeUpdate>[];

  const create = async (extra: Partial<Challenge> = {}) => {
    fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', { ...challenge, ...extra });
    fixture.componentRef.setInput('players', []);
    changes = [];
    fixture.componentInstance.changed.subscribe((change) => changes.push(change));
    await fixture.whenStable();
  };
  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const click = async () => {
    find('.timer-toggle')!.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    localStorage.clear();
    // Only the clock and the tick are faked, so whenStable keeps working.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(0);
  });

  afterEach(() => vi.useRealTimers());

  it('shows the running time and adds it to the hours on stop', async () => {
    await create();
    await click();
    expect(find('.timer-toggle')!.textContent).toContain('Stop timer');

    vi.advanceTimersByTime(725_000);
    await fixture.whenStable();
    expect(find('.elapsed')!.textContent).toContain('Timer: 0:12:05');

    await click();
    expect(changes).toEqual([{ hoursSpent: 1.2 }]);
    expect(readTimers()).toEqual({});
    expect(find('.elapsed')).toBeNull();
    expect(find('.timer-toggle')!.textContent).toContain('Start timer');
  });

  it('saves nothing for less than 36 seconds', async () => {
    await create();
    await click();
    vi.advanceTimersByTime(35_000);
    await click();

    expect(changes).toEqual([]);
    expect(readTimers()).toEqual({});
  });

  it('picks up a timer that was running before a reload', async () => {
    startTimer(7, 0);
    vi.setSystemTime(3_600_000);
    await create();

    expect(find('.elapsed')!.textContent).toContain('Timer: 1:00:00');
  });

  it('does not add the time twice when the timer was stopped in another tab', async () => {
    await create();
    await click();
    vi.advanceTimersByTime(60_000);
    localStorage.clear();
    await click();

    expect(changes).toEqual([]);
  });

  it('has no timer on a solved card and drops the stored one', async () => {
    startTimer(7, 0);
    await create({ status: 'SOLVED' });

    expect(find('.timer-toggle')).toBeNull();
    expect(readTimers()).toEqual({});
  });
});
