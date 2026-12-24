import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  EventSummary,
  formatDateTime,
  summarize,
  summaryFileName,
  toMarkdown,
} from './event-summary';
import { Challenge } from './hub.service';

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
    expect(await blob!.text()).toContain('# Winter Warmup CTF');
    expect(revoke).toHaveBeenCalledWith('blob:summary');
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
});
