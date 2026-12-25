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

describe('ChallengeCard compact', () => {
  let fixture: ComponentFixture<ChallengeCard>;
  let el: HTMLElement;

  const set = async (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  };
  const create = async (inputs: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(ChallengeCard);
    el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    await set({ challenge, players: [{ name: 'Sheldon' }], compact: true, ...inputs });
  };
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el.querySelector<T>(selector)!;
  const open = () => find('.name-toggle').getAttribute('aria-expanded') === 'true';
  const text = (selector: string) => find(selector).textContent!.replace(/\s+/g, ' ').trim();
  const key = async (selector: string, value: string, extra: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: value,
      bubbles: true,
      cancelable: true,
      ...extra,
    });
    find(selector).dispatchEvent(event);
    await fixture.whenStable();
    return event;
  };
  const click = async (selector: string) => {
    find(selector).click();
    await fixture.whenStable();
  };

  afterEach(() => {
    el.remove();
    vi.useRealTimers();
  });

  it('shows two lines: the name, and the facts', async () => {
    await create();

    expect(find('h3 img').getAttribute('alt')).toBe('CRYPTO');
    expect(text('.name-toggle')).toBe('Baby RSA');
    expect(find('.name-toggle').title).toBe('Baby RSA');
    expect(find('.name-toggle').getAttribute('aria-label')).toBe('Baby RSA, show controls');
    expect(open()).toBe(false);
    expect(text('.facts')).toBe('200 pts Sheldon 1 h');
    expect(find('article').getAttribute('role')).toBeNull();
    // The name is the only control, a native button, so the global 24 px rule covers it.
    const controls = el.querySelectorAll('a, button, input, select, textarea, summary');
    expect([...controls].map((c) => c.tagName)).toEqual(['BUTTON']);
    expect(el.querySelector('.summary, .tags, details')).toBeNull();
  });

  it('marks a running timer with its ticking time, a note and first blood', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(12 * 60_000);
    await create({
      challenge: { ...challenge, assignee: null, firstBlood: true },
      timer: { player: 'Maya', startedAt: new Date(0).toISOString() },
      note: 'x',
    });

    expect(text('.facts')).toBe('200 pts nobody yet 1 h⏱Timer running 12 min note');
    expect(find('.facts .first-blood img').getAttribute('alt')).toBe('First blood');

    vi.advanceTimersByTime(60_000);
    await fixture.whenStable();
    expect(text('.running')).toContain('13 min');
  });

  it('still says that the assignee was removed', async () => {
    await create({ players: [{ name: 'Maya' }] });

    expect(text('.who')).toBe('Sheldon (removed)');
  });

  it('opens and closes by its name and by a click on the card', async () => {
    await create();
    const name = find('.name-toggle');

    await click('.name-toggle');
    expect(open()).toBe(true);
    expect(find('.status')).not.toBeNull();
    // The same button stays, so the keyboard focus is not lost.
    expect(find('.name-toggle')).toBe(name);

    await click('.summary');
    expect(open()).toBe(false);
    await click('.facts');
    expect(open()).toBe(true);
    // A click on a control is that control's business.
    await click('.hours');
    expect(open()).toBe(true);
  });

  it('opens and closes with Enter and Space on the card only', async () => {
    await create();

    expect((await key('article', 'Enter')).defaultPrevented).toBe(true);
    expect(open()).toBe(true);
    await key('article', ' ');
    expect(open()).toBe(false);

    await key('article', 'Enter', { repeat: true });
    await key('.name-toggle', 'Enter');
    expect(open()).toBe(false);
  });

  it('leaves the card as it was when compact cards are off', async () => {
    await create({ compact: false });

    expect(el.querySelector('.name-toggle, .facts')).toBeNull();
    expect(find('h3').innerHTML).toBe('Baby RSA');
    await click('.summary');
    await key('article', 'Enter');
    await set({ compact: true });
    expect(open()).toBe(false);
  });

  it('stays open while a draft or a hint is unsaved', async () => {
    await create({ draft: 'typed' });
    expect(open()).toBe(true);
    await click('.name-toggle');
    expect(open()).toBe(true);

    await set({ draft: null, draftHint: 'Not saved yet.' });
    expect(open()).toBe(true);
    await set({ draftHint: undefined });
    expect(open()).toBe(false);
  });

  it('stays open while it celebrates', async () => {
    await create({ celebrate: 'solved' });
    expect(open()).toBe(true);

    await set({ celebrate: null });
    expect(open()).toBe(false);
  });

  it('stays open while Notes or History is open', async () => {
    await create({ history: { entries: [], older: true, unlisted: true } });

    for (const selector of ['.notes', '.history']) {
      await click('.name-toggle');
      const details = find<HTMLDetailsElement>(selector);
      details.open = true;
      details.dispatchEvent(new Event('toggle'));
      // Closing by hand is remembered, and happens once the section is closed.
      await click('.name-toggle');
      expect(open()).toBe(true);

      details.open = false;
      details.dispatchEvent(new Event('toggle'));
      await fixture.whenStable();
      expect(open()).toBe(false);
    }
  });

  it('stays open while one of its controls has the focus', async () => {
    await create({ draft: 'typed' });
    find('.status').focus();
    await set({ draft: null });
    expect(open()).toBe(true);

    find('.hours').focus();
    await fixture.whenStable();
    expect(open()).toBe(true);

    find('.hours').blur();
    await fixture.whenStable();
    expect(open()).toBe(false);
  });
});

describe('ChallengeCard flag', () => {
  const FLAG = 'BIG{some_text}';
  let fixture: ComponentFixture<ChallengeCard>;
  let el: HTMLElement;
  let changes: Partial<ChallengeUpdate>[];

  const show = async (extra: Partial<Challenge>, inputs: Record<string, unknown> = {}) => {
    fixture.componentRef.setInput('challenge', { ...challenge, ...extra });
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  };
  const field = () => el.querySelector<HTMLInputElement>('input.flag')!;
  const type = async (value: string) => {
    field().focus();
    field().value = value;
    field().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const enter = async (value: string) => {
    await type(value);
    field().dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  const copyButton = () => el.querySelector<HTMLButtonElement>('.copy-flag');
  const copied = () => el.querySelector('[aria-live]')!.textContent;
  const copy = async () => {
    copyButton()!.click();
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(ChallengeCard);
    el = fixture.nativeElement;
    document.body.append(el);
    fixture.componentRef.setInput('players', []);
    changes = [];
    fixture.componentInstance.changed.subscribe((change) => changes.push(change));
  });

  afterEach(() => {
    el.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(['OPEN', 'IN_PROGRESS', 'STUCK', 'SOLVED'] as const)(
    'has a field for it when %s',
    async (status) => {
      await show({ status, flag: FLAG });

      expect(field().value).toBe(FLAG);
      expect(field().maxLength).toBe(200);
      expect(field().getAttribute('autocomplete')).toBe('off');
      expect(field().getAttribute('spellcheck')).toBe('false');
      expect(field().getAttribute('aria-label')).toBe('Flag of Baby RSA');
    },
  );

  it('reports a new flag trimmed, and goes back to the saved one until it is accepted', async () => {
    await show({});
    expect(field().value).toBe('');

    await enter(` ${FLAG} `);
    expect(changes).toEqual([{ flag: FLAG }]);
    expect(field().value).toBe('');

    // Still in the field after Enter: the accepted flag shows all the same.
    await show({ flag: FLAG });
    expect(document.activeElement).toBe(field());
    expect(field().value).toBe(FLAG);
  });

  it('clears with an empty field, and reports nothing for the same flag', async () => {
    await show({ flag: FLAG });
    await enter(`${FLAG} `);
    expect(changes).toEqual([]);
    expect(field().value).toBe(FLAG);

    await enter('  ');
    expect(changes).toEqual([{ flag: null }]);

    await show({ flag: null });
    await enter(' ');
    expect(changes).toHaveLength(1);
  });

  it("keeps what is typed when a teammate's flag arrives, and shows that one after", async () => {
    await show({});
    await type('BIG{ha');
    await show({ flag: FLAG });
    expect(field().value).toBe('BIG{ha');

    // Left without a change to save: the browser sends no change event then.
    field().blur();
    await fixture.whenStable();
    expect(field().value).toBe(FLAG);
    expect(changes).toEqual([]);
  });

  it('copies a saved flag and says so for two seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await show({});
    expect(copyButton()).toBeNull();
    await show({ flag: FLAG });
    expect(copyButton()!.getAttribute('aria-label')).toBe('Copy the flag of Baby RSA');
    expect(copied()).toBe('');

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    copyButton()!.click();
    await vi.advanceTimersByTimeAsync(1900);
    expect(writeText).toHaveBeenCalledWith(FLAG);
    fixture.detectChanges();
    expect(copied()).toBe('Copied');

    await vi.advanceTimersByTimeAsync(200);
    fixture.detectChanges();
    expect(copied()).toBe('');
  });

  it('copies what the field shows while it is typed, without leaving the field', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const press = () => {
      const mousedown = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      copyButton()!.dispatchEvent(mousedown);
      return mousedown.defaultPrevented;
    };
    await show({ flag: FLAG });
    // Nothing typed: the button takes the focus as usual.
    expect(press()).toBe(false);

    await type(' BIG{newer} ');
    // In a browser this keeps the focus, so the blur does not put the old flag back first.
    expect(press()).toBe(true);
    await copy();
    expect(writeText).toHaveBeenLastCalledWith('BIG{newer}');

    await type(' ');
    await copy();
    expect(writeText).toHaveBeenLastCalledWith(FLAG);
  });

  it('saves a restored draft on Enter or when the field is left, once', async () => {
    let left = 0;
    fixture.componentInstance.flagLeft.subscribe(() => left++);
    await show({ flag: FLAG }, { flagDraft: 'BIG{ha', compact: true });
    // The draft keeps a compact card open, and says that it is not saved.
    expect(field().value).toBe('BIG{ha');
    expect(copied()).toContain('Not saved yet');

    field().focus();
    field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    field().blur();
    expect(changes).toEqual([{ flag: 'BIG{ha' }]);
    expect(left).toBeGreaterThan(0);
  });

  it('keeps what is typed when only the window loses the focus', async () => {
    // Going to another window sends a blur, but the field stays the active element.
    const leaveWindow = () => field().dispatchEvent(new FocusEvent('blur'));
    await show({}, { flagDraft: 'BIG{ha' });
    field().focus();
    leaveWindow();
    expect(changes).toEqual([]);
    expect(field().value).toBe('BIG{ha');

    // Without a draft: a teammate's flag that arrives meanwhile still waits.
    await show({}, { flagDraft: null });
    await type('BIG{typed');
    leaveWindow();
    await show({ flag: FLAG });
    expect(field().value).toBe('BIG{typed');
  });

  it.each([
    ['is missing', {}],
    ['refuses', { clipboard: { writeText: () => Promise.reject(new Error('No')) } }],
  ])('selects the flag when the clipboard %s', async (_, navigator) => {
    vi.stubGlobal('navigator', navigator);
    await show({ flag: FLAG });
    await copy();

    await vi.waitFor(() => expect(document.activeElement).toBe(field()));
    expect([field().selectionStart, field().selectionEnd]).toEqual([0, FLAG.length]);
    expect(copied()).toBe('');
  });

  it('leaves the choice to the two buttons while a teammate has another flag', async () => {
    const edited: string[] = [];
    const forced: (string | null)[] = [];
    let left = 0;
    const card = fixture.componentInstance;
    card.flagEdited.subscribe((text) => edited.push(text));
    card.flagForced.subscribe((flag) => forced.push(flag));
    card.flagLeft.subscribe(() => left++);
    await show({ flag: FLAG }, { flagDraft: 'BIG{mine}', otherFlag: FLAG, compact: true });
    expect(el.querySelector('.flag-question code')!.textContent).toBe(FLAG);

    await enter('BIG{mine2}');
    field().blur();
    expect(edited[0]).toBe('BIG{mine2}');
    expect([changes, left]).toEqual([[], 0]);

    el.querySelector<HTMLButtonElement>('.save-mine')!.click();
    expect(forced).toEqual(['BIG{mine2}']);
    el.querySelector<HTMLButtonElement>('.keep-theirs')!.click();
    expect([field().value, left]).toEqual([FLAG, 1]);
  });

  const second = () => el.querySelector<HTMLButtonElement>('.save-mine');
  const label = () => second()?.textContent!.replace(/\s+/g, ' ').trim();

  it("says that an empty field removes the teammate's flag, as long as it is empty", async () => {
    const forced: (string | null)[] = [];
    fixture.componentInstance.flagForced.subscribe((flag) => forced.push(flag));
    await show({ flag: FLAG }, { flagDraft: '', otherFlag: FLAG });
    expect(label()).toBe('Remove the flag of Baby RSA');

    // Every keystroke counts, without leaving the field.
    await type('B');
    expect(label()).toBe('Save mine for Baby RSA');
    await type('  ');
    expect(label()).toBe('Remove the flag of Baby RSA');

    second()!.click();
    expect(forced).toEqual([null]);
  });

  it('offers only "Keep theirs" when the flag was removed and the field is empty', async () => {
    await show({ flag: null }, { flagDraft: '', otherFlag: null });
    expect(second()).toBeNull();
    expect(el.querySelector('.keep-theirs')).not.toBeNull();

    await type('BIG{mine}');
    expect(label()).toBe('Save mine for Baby RSA');
    await type('');
    expect(second()).toBeNull();
  });

  it('is a word on a compact card, and does not open it', async () => {
    await show({ flag: FLAG }, { compact: true });
    expect(el.querySelector('.facts .has-flag')!.textContent).toBe('flag');
    expect(el.innerHTML).not.toContain(FLAG);
    expect(field()).toBeNull();

    await show({ flag: null });
    expect(el.querySelector('.has-flag')).toBeNull();
  });
});
