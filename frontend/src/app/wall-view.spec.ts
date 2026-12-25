import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Activity, Challenge, CtfEvent, Game, Pin, Timer } from './hub.service';
import { WallView, cardsPerColumn, wallFontSize } from './wall-view';

const HOUR = 3_600_000;
const iso = (hoursFromNow: number) => new Date(Date.now() + hoursFromNow * HOUR).toISOString();

const events = (): CtfEvent[] => [
  { id: 1, name: 'Winter Warmup', start: iso(-100), end: iso(-90) },
  { id: 2, name: 'Nebula Nights', start: iso(-1), end: iso(3) },
];

const challenge = (id: number, name: string, extra: Partial<Challenge> = {}): Challenge => ({
  id,
  eventId: 2,
  name,
  category: 'MISC',
  points: 100,
  status: 'OPEN',
  assignee: null,
  estimateHours: 1,
  hoursSpent: 0,
  solvedAt: null,
  firstBlood: false,
  ...extra,
});

const solved = (id: number, hour: number) =>
  challenge(id, `Solved ${hour}`, {
    status: 'SOLVED',
    assignee: 'Maya',
    solvedAt: `2027-01-16T1${hour}:00:00Z`,
  });

const challenges: Challenge[] = [
  challenge(1, 'Stack Smash', { points: 300 }),
  challenge(2, 'Baby RSA', { status: 'IN_PROGRESS', assignee: 'Sheldon' }),
  challenge(3, 'Padding Oracle', { status: 'STUCK', assignee: 'Noor' }),
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((hour) => solved(10 + hour, hour)),
];

const game: Game = {
  leaderboard: ['Maya', 'Sheldon', 'Noor', 'Jax'].map((name, i) => ({
    rank: i + 1,
    name,
    xp: 400 - i * 100,
    level: 3,
    xpIntoLevel: 0,
    xpForNextLevel: 200,
    solves: 1,
    firstBloods: 0,
    badges: [],
  })),
  milestones: [],
};

const activities: Activity[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: n,
  eventId: 2,
  time: '2027-01-16T10:00:00Z',
  kind: 'SOLVED',
  challengeId: n,
  challengeName: `C${n}`,
  player: 'Maya',
  text: `Entry ${n}.`,
}));

const pin: Pin = { text: 'Flags go in the sheet.', author: 'Maya', updatedAt: null };

const running = (minutes: number, player: string | null = 'Maya'): Timer => ({
  player,
  startedAt: new Date(Date.now() - minutes * 60_000).toISOString(),
});

describe('WallView', () => {
  let fixture: ComponentFixture<WallView>;
  let http: HttpTestingController;
  let root: HTMLElement;

  async function open(search = '?view=wall') {
    history.replaceState(null, '', `/${search}`);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(WallView);
    http = TestBed.inject(HttpTestingController);
    root = fixture.nativeElement;
    await fixture.whenStable();
  }

  async function answer(
    eventId = 2,
    list: CtfEvent[] = events(),
    items = challenges,
    timers: Record<number, Timer> | null = {},
    scores = game,
    log = activities,
  ) {
    http.expectOne('/api/events').flush(list);
    http.expectOne(`/api/events/${eventId}/challenges`).flush(items);
    http.expectOne(`/api/events/${eventId}/game`).flush(scores);
    http.expectOne(`/api/events/${eventId}/activity`).flush(log);
    http.expectOne(`/api/events/${eventId}/pin`).flush(pin);
    const request = http.expectOne(`/api/events/${eventId}/timers`);
    if (timers) {
      request.flush(timers);
    } else {
      request.flush(null, { status: 500, statusText: 'No' });
    }
    await fixture.whenStable();
  }

  async function tick() {
    vi.advanceTimersByTime(10_000);
    await fixture.whenStable();
  }

  async function fail(status: number) {
    http.expectOne('/api/events').flush(null, { status, statusText: 'No' });
    await fixture.whenStable();
  }

  const text = (selector: string) =>
    (root.querySelector(selector)?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const column = (status: string) => text(`[data-status="${status}"]`);

  beforeEach(() => {
    localStorage.clear();
    // Only the refresh timer; Angular keeps its own timeouts.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  it('shows the live event with its score, pin, columns, latest and top three', async () => {
    await open();
    await answer();

    expect(text('h1')).toBe('Nebula Nights');
    expect(text('.countdown')).toMatch(/^Ends in (3 h|2 h \d+ min)$/);
    expect(text('.score')).toBe('800 of 1300 points');
    expect(text('.pin')).toBe('Pinned: Flags go in the sheet. by Maya');
    expect(text('[data-status="OPEN"] h2')).toBe('Open (1)');
    expect(text('[data-status="OPEN"] li')).toBe('Stack Smash 300 pts · nobody yet');
    expect(text('[data-status="IN_PROGRESS"] li')).toBe('Baby RSA 100 pts · Sheldon');
    expect(text('[data-status="STUCK"] li')).toBe('Padding Oracle Stuck · 100 pts · Noor');
    expect(column('SOLVED')).toContain('Solved (8)Solved 8');
    expect(column('SOLVED')).toContain('Solved 4');
    expect(column('SOLVED')).not.toContain('Solved 3');
    expect(column('SOLVED')).toContain('+ 3 more');
    expect(root.querySelectorAll('.latest li').length).toBe(5);
    expect(text('.latest')).not.toContain('Entry 6.');
    expect(root.querySelectorAll('.top li').length).toBe(3);
    expect(text('.top li')).toBe('1. Maya Level 3 · 400 XP');
    expect(text('footer')).toMatch(/Updated \d\d:\d\d:\d\d/);
    expect(root.querySelector('footer a')?.getAttribute('href')).toBe('/');
  });

  it('shows nothing of a flag: everybody in the room can read this screen', async () => {
    const flag = 'BIG{keep_this_off_the_wall}';
    const statuses = ['OPEN', 'IN_PROGRESS', 'STUCK', 'SOLVED'] as const;
    const board = (kept: string | null) =>
      statuses.map((status, i) => challenge(i + 1, `Card ${i}`, { status, flag: kept }));
    await open();
    await answer(2, events(), board(null));
    const without = root.querySelector('.columns')!.innerHTML;

    await tick();
    await answer(2, events(), board(flag));

    expect(column('SOLVED')).toContain('Card 3');
    expect(root.querySelector('.columns')!.innerHTML).toBe(without);
    expect(root.innerHTML).not.toContain(flag);
  });

  it('leaves flag entries out of the latest changes, and fills their place', async () => {
    const entry = (id: number, kind: Activity['kind'], line: string): Activity => ({
      ...activities[0],
      id,
      kind,
      text: line,
    });
    await open();
    await answer(2, events(), challenges, {}, game, [
      entry(9, 'FLAG_REMOVED', 'Maya removed the flag from C1'),
      entry(8, 'FLAG_SAVED', 'Maya saved the flag for C1'),
      ...activities,
    ]);

    expect(text('.latest')).not.toContain('flag');
    expect(root.querySelectorAll('.latest li').length).toBe(5);
    expect(text('.latest')).toContain('Entry 5.');
  });

  it('is one main with nothing to fill in or press, and announces nothing', async () => {
    await open();
    await answer();

    expect(root.querySelectorAll('main').length).toBe(1);
    expect(root.querySelector('button, input, select, textarea, form')).toBeNull();
    expect(root.querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
  });

  it('shows the event in the address, live or not', async () => {
    await open('?view=wall&event=1');
    await answer(1);

    expect(text('h1')).toBe('Winter Warmup');
    expect(text('.countdown')).toBe('Ended');
  });

  it('says so for an event that does not exist', async () => {
    await open('?view=wall&event=9');
    http.expectOne('/api/events').flush(events());
    await fixture.whenStable();

    expect(text('.message')).toBe('That event does not exist.');
    expect(text('footer a')).toBe('Open the full hub');
  });

  it('follows the stored theme', async () => {
    localStorage.setItem('ctfhub.theme', 'light');
    await open();
    await answer();

    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('asks again after 10 seconds and shows what changed', async () => {
    await open();
    await answer();

    await tick();
    await answer(2, events(), [challenge(1, 'New one')]);

    expect(column('OPEN')).toContain('New one');
    expect(column('SOLVED')).toBe('Solved (0)');
  });

  it('does not start a second refresh while one is still on its way', async () => {
    await open();

    await tick();

    await answer();
  });

  it('keeps the last board while the backend is away and recovers by itself', async () => {
    await open();
    await answer();

    await tick();
    await fail(502);

    expect(text('footer')).toMatch(/Offline: showing the board as of \d\d:\d\d\./);
    expect(text('footer')).not.toContain('Updated');
    expect(column('OPEN')).toContain('Stack Smash');

    await tick();
    await answer();

    expect(text('footer')).toContain('Updated');
    expect(text('footer')).not.toContain('Offline');
  });

  it('does not call a refused request a lost connection', async () => {
    await open();
    await answer();

    await tick();
    await fail(500);

    expect(text('footer')).toContain('Could not refresh: showing the board as of');
  });

  it('recovers when the first load fails', async () => {
    await open();
    await fail(0);

    expect(text('.message')).toBe('Cannot reach the backend. Trying again…');

    await tick();
    await answer();

    expect(text('h1')).toBe('Nebula Nights');
  });

  const working = () =>
    [...root.querySelectorAll('.working li')].map((li) =>
      li.textContent!.replace(/\s+/g, ' ').trim(),
    );

  it('lists who is working on what, longest running first', async () => {
    await open();
    await answer(2, events(), challenges, { 1: running(5, null), 2: running(65, 'Sheldon') });

    expect(text('.working h2')).toBe('Working now');
    expect(working()).toEqual(['Sheldon · Baby RSA · 1 h 5 min', 'Somebody · Stack Smash · 5 min']);
    expect(text('.working')).not.toContain('more');
  });

  it('shows six timers and counts the rest', async () => {
    await open();
    const timers = Object.fromEntries(challenges.slice(0, 8).map((c, i) => [c.id, running(i)]));
    await answer(2, events(), challenges, timers);

    expect(working().length).toBe(6);
    expect(text('.working p')).toBe('+2 more');
  });

  it('says so in one line when no timer runs', async () => {
    await open();
    await answer();

    expect(working()).toEqual(['No timer is running.']);
  });

  it('keeps the rest of the wall when the timers cannot be loaded, and recovers', async () => {
    await open();
    await answer(2, events(), challenges, null);

    expect(text('.working p')).toBe('Could not load who is working.');
    expect(text('h1')).toBe('Nebula Nights');
    expect(column('OPEN')).toContain('Stack Smash');
    expect(text('footer')).toContain('Updated');

    await tick();
    await answer(2, events(), challenges, { 1: running(5) });

    expect(working()).toEqual(['Maya · Stack Smash · 5 min']);
    expect(text('.working')).not.toContain('Could not load');
  });

  it('counts a running time on between answers', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    await open();
    const timers = { 1: running(5) };
    await answer(2, events(), challenges, timers);

    // One refresh at a time: a single jump would also run the request time limit out.
    for (let i = 0; i < 5; i++) {
      await tick();
      await answer(2, events(), challenges, timers);
    }
    await tick();

    expect(working()).toEqual(['Maya · Stack Smash · 6 min']);
    await answer(2, events(), challenges, timers);
  });

  it('says what is missing on a brand-new event, instead of empty columns', async () => {
    await open();
    await answer(2, events(), [], {}, { leaderboard: [], milestones: [] });

    expect(root.textContent).toContain(
      'No challenges yet. An admin can add them in the Admin panel.',
    );
    expect(root.querySelector('.columns')).toBeNull();
    expect(root.querySelector('.score')).toBeNull();
    expect(text('.top p')).toBe('No players yet.');
  });

  const screen = (width: number, height: number) => {
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', height);
  };

  const names = (status: string) =>
    [...root.querySelectorAll(`[data-status="${status}"] .name`)].map((el) => el.textContent);

  /** Challenges numbered from `from`, worth more the higher the number. */
  const many = (count: number, extra: Partial<Challenge> = {}, from = 1) =>
    Array.from({ length: count }, (_, i) =>
      challenge(from + i, `C${from + i}`, { points: from + i, ...extra }),
    );

  it('fits as many cards as the screen is high, fewer with a pinned message', () => {
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      expect(cardsPerColumn(width, height, true)).toBe(5);
      expect(cardsPerColumn(width, height, false)).toBe(7);
    }
    // The font stops growing at 48px, so 4K has room for one more.
    expect(cardsPerColumn(3840, 2160, true)).toBe(6);
    expect(cardsPerColumn(3840, 2160, false)).toBe(8);
    expect(cardsPerColumn(1280, 300, true)).toBe(1);
  });

  it('sizes the text from the screen, within limits', () => {
    expect(wallFontSize(640, 360)).toBe(16);
    expect(wallFontSize(1920, 1080)).toBeCloseTo(24.84);
    expect(wallFontSize(3840, 2160)).toBe(48);
  });

  it('cuts a full column off with the number left out, keeping the real total', async () => {
    screen(1280, 720);
    await open();
    await answer(2, events(), many(12, { status: 'STUCK' }));

    expect(text('[data-status="STUCK"] h2')).toBe('Stuck (12)');
    expect(names('STUCK')).toEqual(['C12', 'C11', 'C10', 'C9', 'C8']);
    expect(text('[data-status="STUCK"] p')).toBe('+ 7 more');
  });

  it('shows a column that fits in full, without a more line', async () => {
    screen(1280, 720);
    await open();
    await answer(2, events(), many(5, { status: 'IN_PROGRESS' }));

    expect(names('IN_PROGRESS').length).toBe(5);
    expect(root.querySelector('[data-status="IN_PROGRESS"] p')).toBeNull();
  });

  it('puts running timers first in progress and stuck, then the most points', async () => {
    await open();
    const items = [
      ...many(3, { status: 'IN_PROGRESS' }),
      ...many(3, { status: 'STUCK' }, 4),
      ...many(3, {}, 7),
    ];
    await answer(2, events(), items, { 1: running(5), 4: running(5), 7: running(5) });

    expect(names('IN_PROGRESS')).toEqual(['C1', 'C3', 'C2']);
    expect(names('STUCK')).toEqual(['C4', 'C6', 'C5']);
    // A timer does not move an open card.
    expect(names('OPEN')).toEqual(['C9', 'C8', 'C7']);
  });

  it('sums up the open challenges per category on a big board', async () => {
    screen(1280, 720);
    await open();
    const items = [
      ...many(4, { category: 'CRYPTO' }),
      ...many(6, { category: 'WEB' }, 5),
      ...many(21, { status: 'SOLVED' }, 11),
    ];
    await answer(2, events(), items);

    expect(text('[data-status="OPEN"] h2')).toBe('Open (10)');
    expect([...root.querySelectorAll('.tally')].map((li) => li.textContent)).toEqual([
      'WEB 6',
      'CRYPTO 4',
    ]);
    expect(names('OPEN')).toEqual([]);
    expect(root.querySelector('[data-status="OPEN"] p')).toBeNull();
  });

  it('keeps the open cards on a big board when they all fit', async () => {
    screen(1280, 720);
    await open();
    await answer(2, events(), [...many(3), ...many(30, { status: 'SOLVED' }, 4)]);

    expect(names('OPEN')).toEqual(['C3', 'C2', 'C1']);
    expect(root.querySelector('.tally')).toBeNull();
  });

  it('counts again when the screen changes size', async () => {
    screen(1280, 720);
    await open();
    await answer(2, events(), many(12));
    expect(names('OPEN').length).toBe(5);

    screen(3840, 2160);
    window.dispatchEvent(new Event('resize'));
    await fixture.whenStable();

    expect(names('OPEN').length).toBe(6);
    expect(text('[data-status="OPEN"] p')).toBe('+ 6 more');
    expect(root.querySelector('main')!.style.fontSize).toBe('48px');
  });

  it('stops listening for resizes when it goes away', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    await open();
    await answer();
    const listener = add.mock.calls.find(([type]) => type === 'resize')![1];

    fixture.destroy();

    expect(remove).toHaveBeenCalledWith('resize', listener);
    add.mockRestore();
    remove.mockRestore();
  });
});
