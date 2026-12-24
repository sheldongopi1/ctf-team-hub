import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChallengeCard, webLink } from './challenge-card';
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

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  /** 13 h 20 min: a timer that was forgotten overnight. */
  const FORGOTTEN_MS = 48_000_000;
  const question = 'This timer ran for 13 h 20 min. Add all of it to the hours spent?';
  const forget = async () => {
    startTimer(7, 0);
    vi.setSystemTime(FORGOTTEN_MS);
    await create();
  };
  const solve = async () => {
    const select = find('select.status') as HTMLSelectElement;
    select.value = 'SOLVED';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };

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

  it('counts a running timer when the card is set to solved', async () => {
    await create();
    await click();
    vi.setSystemTime(30 * 60_000);

    const select = find('select.status') as HTMLSelectElement;
    select.value = 'SOLVED';
    select.dispatchEvent(new Event('change'));

    expect(changes).toEqual([{ status: 'SOLVED', hoursSpent: 1.5 }]);
    // Still stored: it is dropped when the solved card appears, not when the save might fail.
    expect(readTimers()).toEqual({ 7: 0 });
  });

  it('has no timer on a solved card and drops the stored one', async () => {
    startTimer(7, 0);
    await create({ status: 'SOLVED' });

    expect(find('.timer-toggle')).toBeNull();
    expect(readTimers()).toEqual({});
  });

  it('says in text that a timer has run for over 8 hours', async () => {
    startTimer(7, 0);
    vi.setSystemTime(8 * 3_600_000);
    await create();
    expect(find('.too-long')).toBeNull();

    vi.advanceTimersByTime(1000);
    await fixture.whenStable();
    expect(find('.too-long')!.textContent).toContain('running for over 8 h');
  });

  it('adds a very long time on stop after OK', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await forget();
    await click();

    expect(confirm).toHaveBeenCalledExactlyOnceWith(question);
    expect(changes).toEqual([{ hoursSpent: 14.33 }]);
    expect(readTimers()).toEqual({});
  });

  it('drops a very long timer on stop after Cancel', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await forget();
    await click();

    expect(changes).toEqual([]);
    expect(readTimers()).toEqual({});
    expect(find('.elapsed')).toBeNull();
  });

  it('counts a very long timer on solve after OK', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await forget();
    await solve();

    expect(confirm).toHaveBeenCalledExactlyOnceWith(question);
    expect(changes).toEqual([{ status: 'SOLVED', hoursSpent: 14.33 }]);
  });

  it('solves without the hours of a very long timer after Cancel', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await forget();
    await solve();

    expect(changes).toEqual([{ status: 'SOLVED' }]);
    expect(readTimers()).toEqual({});
    expect(find('.elapsed')).toBeNull();
  });
});

describe('ChallengeCard note', () => {
  const line = async (details: object | null | undefined) => {
    const fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', challenge);
    fixture.componentRef.setInput('players', []);
    fixture.componentRef.setInput('details', details);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('.notes-changed')?.textContent;
  };
  const at = (day: number) => new Date(2026, 11, day, 14, 5).toISOString();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 18, 0));
  });

  afterEach(() => vi.useRealTimers());

  it('says who changed the note and at what time today', async () => {
    expect(await line({ text: 'x', author: 'Noor', updatedAt: at(24) })).toBe(
      'Last changed by Noor at 14:05',
    );
  });

  it('adds the date for an earlier day', async () => {
    expect(await line({ text: 'x', author: 'Noor', updatedAt: at(23) })).toBe(
      'Last changed by Noor at 23 Dec 14:05',
    );
  });

  it('leaves out an unknown author', async () => {
    expect(await line({ text: 'x', author: null, updatedAt: at(24) })).toBe(
      'Last changed at 14:05',
    );
  });

  it('shows no line without details', async () => {
    expect(await line(undefined)).toBeUndefined();
    expect(await line(null)).toBeUndefined();
    expect(await line({ text: 'x', author: null, updatedAt: null })).toBeUndefined();
  });
});

describe('webLink', () => {
  it('lets only http and https addresses through', () => {
    expect(webLink('http://ctf.example.org')).toBe('http://ctf.example.org');
    expect(webLink('HtTpS://ctf.example.org')).toBe('HtTpS://ctf.example.org');
    for (const bad of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,x',
      'file:///etc/passwd',
      '//ctf.example.org',
      ' https://ctf.example.org',
      '',
      null,
      undefined,
    ]) {
      expect(webLink(bad)).toBeNull();
    }
  });
});

describe('ChallengeCard link', () => {
  const render = async (link: string | null | undefined) => {
    const fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', { ...challenge, link });
    fixture.componentRef.setInput('players', []);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).querySelector('a');
  };

  it('opens the challenge in a new tab and names it', async () => {
    const anchor = (await render('https://ctf.example.org/challenges/baby-rsa'))!;

    expect(anchor.textContent!.trim()).toBe('Open challenge');
    expect(anchor.getAttribute('href')).toBe('https://ctf.example.org/challenges/baby-rsa');
    expect(anchor.target).toBe('_blank');
    expect(anchor.rel).toBe('noopener noreferrer');
    expect(anchor.getAttribute('aria-label')).toBe('Open challenge: Baby RSA (opens in a new tab)');
  });

  it('shows no link without one or with a value that is not a web address', async () => {
    expect(await render(undefined)).toBeNull();
    expect(await render(null)).toBeNull();
    expect(await render('javascript:alert(1)')).toBeNull();
  });
});
