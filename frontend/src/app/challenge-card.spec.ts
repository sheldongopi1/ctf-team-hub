import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChallengeCard, webLink } from './challenge-card';
import { Challenge, ChallengeUpdate } from './hub.service';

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

describe('ChallengeCard assignee', () => {
  const picked = async (players: string[]) => {
    const fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', { ...challenge, status: 'SOLVED' });
    fixture.componentRef.setInput(
      'players',
      players.map((name) => ({ name, availableHours: 8 })),
    );
    await fixture.whenStable();
    const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      '.assignee',
    )!;
    return [select.value, select.selectedOptions[0].textContent?.trim(), select.options.length];
  };

  it('still names a removed player on a solve', async () => {
    expect(await picked(['Maya'])).toEqual(['Sheldon', 'Sheldon (removed)', 3]);
    expect(await picked(['Maya', 'Sheldon'])).toEqual(['Sheldon', 'Sheldon', 3]);
  });
});

describe('ChallengeCard work timer', () => {
  let fixture: ComponentFixture<ChallengeCard>;
  let changes: Partial<ChallengeUpdate>[];
  let events: string[];

  const since = (ms: number, player: string | null = 'Maya') => ({
    player,
    startedAt: new Date(ms).toISOString(),
  });
  const create = async (inputs: Record<string, unknown> = {}, extra: Partial<Challenge> = {}) => {
    fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', { ...challenge, ...extra });
    fixture.componentRef.setInput('players', []);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    changes = [];
    events = [];
    const card = fixture.componentInstance;
    card.changed.subscribe((change) => changes.push(change));
    card.timerStarted.subscribe(() => events.push('start'));
    card.timerStopped.subscribe(() => events.push('stop'));
    card.timerDiscarded.subscribe(() => events.push('discard'));
    await fixture.whenStable();
  };
  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const button = () => find('.timer-toggle')!.textContent!.replace(/\s+/g, ' ').trim();

  beforeEach(() => {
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
    vi.setSystemTime(FORGOTTEN_MS);
    await create({ timer: since(0) });
  };
  const solve = async () => {
    const select = find('select.status') as HTMLSelectElement;
    select.value = 'SOLVED';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };

  it('asks to start, and to stop once the server has a timer', async () => {
    await create();
    expect(button()).toBe('Start timer for Baby RSA');
    expect(find('.elapsed')).toBeNull();
    find('.timer-toggle')!.click();

    fixture.componentRef.setInput('timer', since(0));
    await fixture.whenStable();
    find('.timer-toggle')!.click();

    expect(events).toEqual(['start', 'stop']);
  });

  it('says who runs the timer and for how long, and keeps counting', async () => {
    vi.setSystemTime(42 * 60_000);
    await create({ timer: since(0), me: 'Sheldon' });
    expect(find('.elapsed')!.textContent).toBe('Maya · running 42 min');
    expect(button()).toBe('Stop timer for Baby RSA, started by Maya');

    vi.advanceTimersByTime(60_000);
    await fixture.whenStable();
    expect(find('.elapsed')!.textContent).toBe('Maya · running 43 min');

    fixture.componentRef.setInput('me', 'Maya');
    await fixture.whenStable();
    expect(find('.elapsed')!.textContent).toBe('You · running 43 min');
    expect(button()).toBe('Stop timer for Baby RSA, started by you');
  });

  it('names nobody for a timer started without a name', async () => {
    vi.setSystemTime(3_600_000);
    await create({ timer: since(0, null) });

    expect(find('.elapsed')!.textContent).toBe('Running 1 h 0 min');
    expect(button()).toBe('Stop timer for Baby RSA');
  });

  it('counts a running timer when the card is set to solved', async () => {
    vi.setSystemTime(30 * 60_000);
    await create({ timer: since(0) });
    await solve();

    expect(changes).toEqual([{ status: 'SOLVED', hoursSpent: 1.5 }]);
    // The server removes it when it accepts the save, so it survives a refused one.
    expect(events).toEqual([]);
  });

  it('has no timer on a solved card', async () => {
    await create({ timer: since(0) }, { status: 'SOLVED' });

    expect(find('.timer-toggle')).toBeNull();
  });

  it('says in text that a timer has run for over 8 hours', async () => {
    vi.setSystemTime(8 * 3_600_000);
    await create({ timer: since(0) });
    expect(find('.too-long')).toBeNull();

    vi.advanceTimersByTime(1000);
    await fixture.whenStable();
    expect(find('.too-long')!.textContent).toContain('running for over 8 h');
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
    expect(events).toEqual(['discard']);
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

describe('ChallengeCard history', () => {
  it('passes its entries on, under the name of the challenge', async () => {
    const fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', challenge);
    fixture.componentRef.setInput('players', []);
    fixture.componentRef.setInput('history', {
      entries: [
        {
          id: 1,
          eventId: 1,
          time: '2027-01-16T10:00:00Z',
          kind: 'STUCK',
          challengeId: 7,
          challengeName: 'Baby RSA',
          player: 'Sheldon',
          text: 'Sheldon is stuck on Baby RSA',
        },
      ],
      older: false,
    });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.history summary')!.getAttribute('aria-label')).toBe(
      'History of Baby RSA, 1 entry',
    );
    expect(el.querySelector('.history li')!.textContent).toContain('Sheldon is stuck on Baby RSA');
  });

  it('shows its own hint under a draft when the page gives one', async () => {
    const fixture = TestBed.createComponent(ChallengeCard);
    fixture.componentRef.setInput('challenge', {
      id: 1,
      eventId: 1,
      name: 'Baby RSA',
      category: 'CRYPTO',
      points: 200,
      status: 'OPEN',
      assignee: null,
      estimateHours: 2,
      hoursSpent: 0,
      solvedAt: null,
      firstBlood: false,
    });
    fixture.componentRef.setInput('players', []);
    fixture.componentRef.setInput('draft', 'typed');
    fixture.componentRef.setInput('draftHint', 'Not saved. Leave the field to try again.');
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('.notes-hint').textContent.trim()).toBe(
      'Not saved. Leave the field to try again.',
    );
  });
});
