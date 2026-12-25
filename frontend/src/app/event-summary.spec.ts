import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  categoryFigures,
  estimateSentences,
  EventSummary,
  figuresMarkdown,
  formatDateTime,
  playerFigures,
  summarize,
  summaryFileName,
  toMarkdown,
} from './event-summary';
import { Challenge, Timer } from './hub.service';

const challenge = (extra: Partial<Challenge>): Challenge => ({
  id: 1,
  eventId: 2,
  name: 'Warmup',
  category: 'WEB',
  points: 100,
  status: 'SOLVED',
  assignee: 'Maya',
  estimateHours: 2,
  hoursSpent: 1,
  solvedAt: '2026-12-10T10:00:00Z',
  firstBlood: false,
  ...extra,
});

const board = [
  challenge({ id: 1, points: 100, assignee: 'Maya', hoursSpent: 1, estimateHours: 2 }),
  challenge({
    id: 2,
    points: 300,
    assignee: 'Jax',
    category: 'PWN',
    hoursSpent: 4,
    estimateHours: 3,
  }),
  challenge({
    id: 3,
    points: 150,
    assignee: 'Maya',
    category: 'PWN',
    hoursSpent: 2,
    estimateHours: 2,
  }),
  challenge({
    id: 4,
    points: 400,
    status: 'STUCK',
    assignee: 'Noor',
    category: 'CRYPTO',
    solvedAt: null,
  }),
];

describe('summarize', () => {
  it('adds up the solved challenges and points', () => {
    const summary = summarize(board);

    expect(summary.solved).toBe(3);
    expect(summary.total).toBe(4);
    expect(summary.solvedPoints).toBe(550);
    expect(summary.totalPoints).toBe(950);
  });

  it('lists only the categories of this event, with what was solved in each', () => {
    expect(summarize(board).categories).toEqual([
      { category: 'WEB', solved: 1, total: 1, points: 100 },
      { category: 'CRYPTO', solved: 0, total: 1, points: 0 },
      { category: 'PWN', solved: 2, total: 2, points: 450 },
    ]);
  });

  it('lists the players with a solve, most points first, with hours against the estimate', () => {
    expect(summarize(board).players).toEqual([
      { name: 'Jax', solves: 1, points: 300, hours: 4, estimate: 3 },
      { name: 'Maya', solves: 2, points: 250, hours: 3, estimate: 4 },
    ]);
  });

  it('gives zeros for an event without challenges', () => {
    expect(summarize([])).toEqual({
      solved: 0,
      total: 0,
      solvedPoints: 0,
      totalPoints: 0,
      categories: [],
      players: [],
    });
  });
});

describe('estimateSentences', () => {
  const solved = (name: string, estimateHours: number, hoursSpent: number) =>
    challenge({ name, estimateHours, hoursSpent });

  it('says how far over, with the biggest miss each way', () => {
    const list = [
      solved('Warmup', 2, 0.5),
      solved('Small', 1, 1.5),
      solved('Heap of Trouble', 3, 6),
      solved('Near', 1.5, 1),
    ];

    expect(estimateSentences(list)).toEqual([
      'Solved work took 9 h against an estimate of 7.5 h (20% over).',
      'Biggest overrun: Heap of Trouble, 6 h against 3 h.',
      'Biggest saving: Warmup, 0.5 h against 2 h.',
    ]);
  });

  it('says how far under, and names no overrun when there is none', () => {
    expect(estimateSentences([solved('Warmup', 10, 9)])).toEqual([
      'Solved work took 9 h against an estimate of 10 h (10% under).',
      'Biggest saving: Warmup, 9 h against 10 h.',
    ]);
  });

  it('calls 5% or less right on the estimate', () => {
    expect(estimateSentences([solved('A', 10, 10.5)])[0]).toContain('(right on the estimate)');
    expect(estimateSentences([solved('A', 10, 9.5)])[0]).toContain('(right on the estimate)');
    expect(estimateSentences([solved('A', 2, 2)])).toEqual([
      'Solved work took 2 h against an estimate of 2 h (right on the estimate).',
    ]);
  });

  it('rounds hours to one decimal', () => {
    expect(estimateSentences([solved('A', 1, 1.25), solved('B', 1, 1.01)])[0]).toContain(
      'took 2.3 h against an estimate of 2 h',
    );
  });

  it('names no miss that rounds to nothing', () => {
    expect(estimateSentences([solved('A', 2, 2.02), solved('B', 1, 0.98)])).toHaveLength(1);
  });

  it('leaves solved challenges without hours out, and counts them', () => {
    const one = estimateSentences([solved('A', 2, 2), solved('B', 8, 0)]);
    const two = estimateSentences([solved('A', 2, 2), solved('B', 8, 0), solved('C', 1, 0)]);

    expect(one[0]).toContain('took 2 h against an estimate of 2 h');
    expect(one[1]).toBe('1 solved challenge has no hours logged.');
    expect(two[1]).toBe('2 solved challenges have no hours logged.');
  });

  it('says so when there is nothing to compare', () => {
    const none = ['No hours were logged on solved challenges, so there is nothing to compare.'];

    expect(estimateSentences([solved('A', 2, 0)])).toEqual(none);
    // Hours on unsolved work do not count.
    expect(estimateSentences([board[3]])).toEqual(none);
  });
});

describe('playerFigures', () => {
  it('counts everyone with a challenge, sorted by points and then name', () => {
    const rows = playerFigures([
      challenge({ assignee: 'Zed', points: 100, hoursSpent: 3, firstBlood: true }),
      challenge({ assignee: 'Zed', points: 500, status: 'STUCK', hoursSpent: 1 }),
      challenge({ assignee: 'Abe', points: 100, hoursSpent: 0 }),
      challenge({ assignee: 'Noor', status: 'IN_PROGRESS', hoursSpent: 2 }),
      challenge({ assignee: null, status: 'OPEN' }),
    ]);

    expect(rows.map((row) => row.name)).toEqual(['Abe', 'Zed', 'Noor']);
    expect(rows[0].perHour).toBe('–');
    expect(rows[1]).toEqual({
      name: 'Zed',
      solves: 1,
      points: 100,
      hours: '4 h',
      estimate: '4 h',
      perHour: '25.0',
      firstBloods: 1,
    });
    expect(rows[2].perHour).toBe('0.0');
  });
});

describe('categoryFigures', () => {
  it('adds the points available to what was earned', () => {
    expect(categoryFigures(board).map((row) => [row.category, row.points, row.available])).toEqual([
      ['WEB', 100, 100],
      ['CRYPTO', 0, 400],
      ['PWN', 450, 450],
    ]);
  });
});

describe('figuresMarkdown', () => {
  it('writes the three blocks', () => {
    const text = figuresMarkdown([
      challenge({ assignee: 'J|x', firstBlood: true }),
      challenge({ assignee: 'Noor', status: 'STUCK', points: 300, hoursSpent: 0 }),
    ]);

    expect(text).toBe(`
## Estimates against reality

Solved work took 1 h against an estimate of 2 h (50% under).

Biggest saving: Warmup, 1 h against 2 h.

## Player figures

| Player | Solved | Points | Hours spent | Points per hour | First bloods |
| --- | ---: | ---: | ---: | ---: | ---: |
| J\\|x | 1 | 100 | 1 h | 100.0 | 1 |
| Noor | 0 | 0 | 0 h | – | 0 |

## Points per category

| Category | Solved | Points earned |
| --- | ---: | ---: |
| WEB | 1 of 2 | 100 of 400 |
`);
  });

  it('says so when nobody was assigned, and adds nothing to an empty event', () => {
    expect(figuresMarkdown([challenge({ status: 'OPEN', assignee: null })])).toContain(
      'Nobody was assigned a challenge.',
    );
    expect(figuresMarkdown([])).toBe('');
  });
});

describe('toMarkdown', () => {
  const event = { id: 2, name: 'Winter Warmup CTF', start: '', end: '' };
  const period = '2026-12-10 09:00 to 2026-12-10 21:00';
  const small = [
    challenge({ id: 1, name: 'Warmup', points: 100, assignee: 'Maya' }),
    challenge({
      id: 2,
      name: 'Pipe | Dream',
      points: 300,
      assignee: 'J|x',
      category: 'PWN',
      hoursSpent: 4,
      estimateHours: 3,
    }),
    challenge({ id: 3, name: 'Locked', points: 400, status: 'STUCK', category: 'PWN' }),
  ];

  it('writes the headline, both tables and the solves, most points first', () => {
    expect(toMarkdown(event, small, period)).toBe(`# Winter Warmup CTF

2026-12-10 09:00 to 2026-12-10 21:00

400 of 800 points · 2 of 3 challenges solved

## Per category

| Category | Solved | Points |
| --- | ---: | ---: |
| WEB | 1 of 1 | 100 |
| PWN | 1 of 2 | 300 |

## Per player

| Player | Solves | Points | Hours (estimate) |
| --- | ---: | ---: | ---: |
| J\\|x | 1 | 300 | 4 h (3 h) |
| Maya | 1 | 100 | 1 h (2 h) |

## Solved challenges

- Pipe \\| Dream (PWN, 300 points), solved by J\\|x
- Warmup (WEB, 100 points), solved by Maya
`);
  });

  it('rounds the hours of a player, like the page does', () => {
    const text = toMarkdown(
      event,
      [
        challenge({ hoursSpent: 0.1, estimateHours: 1.1 }),
        challenge({ id: 2, hoursSpent: 0.2, estimateHours: 2.2 }),
      ],
      period,
    );

    expect(text).toContain('| Maya | 2 | 200 | 0.3 h (3.3 h) |');
  });

  it('shows names as they are, not as Markdown or HTML', () => {
    const text = toMarkdown(
      { ...event, name: 'Winter\n# Fake' },
      [challenge({ name: '# __free_hook <!-- `x`' })],
      period,
    );

    expect(text).toContain('# Winter \\# Fake\n');
    expect(text).toContain('- \\# \\_\\_free\\_hook \\<!-- \\`x\\` (WEB');
  });

  it('says so when there are no challenges', () => {
    expect(toMarkdown(event, [], period)).toBe(`# Winter Warmup CTF

2026-12-10 09:00 to 2026-12-10 21:00

This event had no challenges.
`);
  });

  it('says so when nobody solved anything', () => {
    expect(toMarkdown(event, [small[2]], period)).toBe(`# Winter Warmup CTF

2026-12-10 09:00 to 2026-12-10 21:00

0 of 400 points · 0 of 1 challenges solved

## Per category

| Category | Solved | Points |
| --- | ---: | ---: |
| PWN | 0 of 1 | 0 |

Nobody solved a challenge.
`);
  });

  it('formats a date in local time', () => {
    const local = new Date(2026, 0, 5, 7, 3).toISOString();

    expect(formatDateTime(local)).toBe('2026-01-05 07:03');
  });

  it('makes a file name from the event name', () => {
    expect(summaryFileName('  Winter Warmup: CTF #2! ')).toBe('winter-warmup-ctf-2-summary.md');
    expect(summaryFileName('???')).toBe('event-summary.md');
  });
});

describe('EventSummary', () => {
  let fixture: ComponentFixture<EventSummary>;
  let el: HTMLElement;
  const event = {
    id: 2,
    name: 'Winter Warmup CTF',
    start: '2026-12-10T09:00:00Z',
    end: '2026-12-10T21:00:00Z',
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(EventSummary);
    fixture.componentRef.setInput('event', event);
    fixture.componentRef.setInput('challenges', board);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('shows the headline and a row per category and per player', () => {
    expect(el.querySelector('.hint')?.textContent).toContain('Winter Warmup CTF has ended');
    expect(el.querySelector('.headline')?.textContent).toContain('550');
    expect(el.querySelector('.headline')?.textContent).toContain('3 of 4 challenges solved');
    const tables = el.querySelectorAll('table');
    expect(tables[0].querySelectorAll('tbody tr').length).toBe(3);
    expect(tables[1].querySelector('tbody tr')?.textContent).toContain('Jax');
    expect(tables[1].querySelector('tbody tr')?.textContent).toContain('4 h (3 h)');
  });

  it('shows the estimates, the figures per player and the points per category', () => {
    expect(el.querySelector('.estimate')?.textContent).toContain(
      'Solved work took 7 h against an estimate of 7 h (right on the estimate).',
    );
    const [categories, players] = el.querySelectorAll('table');
    expect(categories.querySelector('tbody tr')?.textContent).toContain('100 of 100');
    expect(players.querySelector('caption')?.textContent).toContain('Per player');
    expect(players.querySelectorAll('tbody th[scope="row"]').length).toBe(3);
    expect(players.querySelectorAll('thead th[scope="col"]').length).toBe(6);
    expect(players.querySelector('tbody tr')?.textContent).toContain('75.0');
    expect(el.querySelector('.scroll')?.getAttribute('tabindex')).toBe('0');
    expect(el.querySelector('.scroll')?.getAttribute('aria-label')).toBeTruthy();
  });

  it('says so when no hours were logged and nobody was assigned', async () => {
    fixture.componentRef.setInput('challenges', [
      challenge({ status: 'OPEN', assignee: null, hoursSpent: 0 }),
    ]);
    await fixture.whenStable();

    expect(el.textContent).toContain('No hours were logged on solved challenges');
    expect(el.textContent).toContain('Nobody was assigned a challenge.');
    expect(el.querySelectorAll('table').length).toBe(1);
  });

  it('downloads the summary as a Markdown file', async () => {
    let blob: Blob | undefined;
    const create = vi.fn((content: Blob) => {
      blob = content;
      return 'blob:summary';
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    let name = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });

    el.querySelector<HTMLButtonElement>('.download')!.click();

    expect(name).toBe('winter-warmup-ctf-summary.md');
    const text = await blob!.text();
    expect(text).toContain('# Winter Warmup CTF');
    // The new blocks come after the lines that were already there.
    expect(text.indexOf('## Estimates against reality')).toBeGreaterThan(
      text.indexOf('## Solved challenges'),
    );
    expect(revoke).toHaveBeenCalledWith('blob:summary');
    vi.restoreAllMocks();
  });

  it('downloads a write-up starter', async () => {
    let blob: Blob | undefined;
    const create = vi.fn((content: Blob) => {
      blob = content;
      return 'blob:writeup';
    });
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    let name = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });

    const button = el.querySelector<HTMLButtonElement>('.writeup')!;
    expect(button.textContent?.trim()).toBe('Download write-up starter');
    button.click();

    expect(name).toBe('winter-warmup-ctf-writeups.md');
    expect(await blob!.text()).toContain('Write the solution here.');
    expect(revoke).toHaveBeenCalledWith('blob:writeup');
    vi.restoreAllMocks();
  });

  it('says so when the event had no challenges', async () => {
    fixture.componentRef.setInput('challenges', []);
    await fixture.whenStable();

    expect(el.querySelector('.empty')?.textContent).toContain('no challenges');
    expect(el.querySelector('table')).toBeNull();
    expect(el.querySelector('.download')).toBeNull();
  });

  it('says so when nobody solved anything', async () => {
    fixture.componentRef.setInput('challenges', [board[3]]);
    await fixture.whenStable();

    expect(el.textContent).toContain('Nobody solved a challenge.');
    expect(el.querySelectorAll('table').length).toBe(1);
  });

  it('lets long names wrap, also inside the player table', async () => {
    const style = (selector: string) => getComputedStyle(el.querySelector(selector)!);

    expect(style('.estimate').overflowWrap).toBe('anywhere');
    expect(style('tbody .player').overflowWrap).toBe('anywhere');
    expect(style('tbody .player').maxWidth).toBe('192px');
  });
});

describe('EventSummary running timers', () => {
  const event = {
    id: 2,
    name: 'Winter Warmup CTF',
    start: '2026-12-10T09:00:00Z',
    end: '2026-12-11T09:00:00Z',
  };
  const names = ['Parcel Tracker', 'Whale Song', 'Baby RSA', 'Cookie Monster', 'Stack Smash'];
  const challenges = names.map((name, i) => challenge({ id: i + 1, name, status: 'IN_PROGRESS' }));
  const timer = (player: string | null, minute = 0) => ({
    player,
    startedAt: `2026-12-11T08:0${minute}:00Z`,
  });
  const render = async (timers: Record<number, Timer>, me = '') => {
    const fixture = TestBed.createComponent(EventSummary);
    fixture.componentRef.setInput('event', event);
    fixture.componentRef.setInput('challenges', challenges);
    fixture.componentRef.setInput('timers', timers);
    fixture.componentRef.setInput('me', me);
    await fixture.whenStable();
    return fixture;
  };
  const element = async (timers: Record<number, Timer>, me = '') =>
    (await render(timers, me)).nativeElement as HTMLElement;
  const line = (el: HTMLElement) => el.querySelector('.running')?.textContent;

  it('says nothing while no timer runs', async () => {
    const el = await element({}, 'Jax');

    expect(el.querySelector('.running, .stop')).toBeNull();
  });

  it('says so in the singular for one timer', async () => {
    expect(line(await element({ 1: timer('Jax') }))).toBe(
      '1 timer is still running: Jax on Parcel Tracker. Hours keep counting until it is stopped.',
    );
  });

  it('names the player and challenge of each timer, longest running first', async () => {
    expect(line(await element({ 1: timer(null, 2), 2: timer('Noor', 1) }))).toBe(
      '2 timers are still running: Noor on Whale Song, Somebody on Parcel Tracker. ' +
        'Hours keep counting until they are stopped.',
    );
  });

  it('cuts a long list after three', async () => {
    const timers = Object.fromEntries(challenges.map((c, i) => [c.id, timer('Jax', i)]));

    expect(line(await element(timers))).toContain(
      '5 timers are still running: Jax on Parcel Tracker, Jax on Whale Song, Jax on Baby RSA, and 2 more.',
    );
  });

  it('offers to stop only the own timer, and asks the page to do it', async () => {
    const fixture = await render({ 1: timer('Jax'), 2: timer('Noor'), 3: timer(null) }, 'Noor');
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const stopped: Challenge[] = [];
    fixture.componentInstance.timerStopped.subscribe((c) => stopped.push(c));
    const buttons = el.querySelectorAll<HTMLButtonElement>('.stop');

    expect([...buttons].map((b) => b.textContent?.trim())).toEqual(['Stop my timer on Whale Song']);
    buttons[0].click();
    expect(stopped).toEqual([challenges[1]]);
    expect(document.activeElement?.id).toBe('summary-title');
    el.remove();
  });

  it('offers no button when nobody is picked', async () => {
    const el = await element({ 1: timer(null) });

    expect(el.querySelector('.stop')).toBeNull();
  });
});
