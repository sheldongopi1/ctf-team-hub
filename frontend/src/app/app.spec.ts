import {
  HttpInterceptorFn,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { toLocalInput } from './admin-panel';
import { App } from './app';
import { readView } from './board-filter-store';
import {
  Capacity,
  CapacityLine,
  HubService,
  Challenge,
  ChallengePatch,
  Game,
  PlayerScore,
  Progress,
  Activity,
  AttentionItem,
  Pin,
  Plan,
} from './hub.service';

const challenge = (id: number, name: string, extra: Partial<Challenge>): Challenge => ({
  id,
  eventId: 1,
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

const line = (name: string, available: number, spent: number, planned: number): CapacityLine => ({
  name,
  availableHours: available,
  spentHours: spent,
  plannedHours: planned,
  remainingHours: available - spent,
  overloaded: planned > available - spent,
});

const capacity: Capacity = {
  players: [line('Sheldon', 10, 3, 1), line('Maya', 8, 7, 3)],
  team: line('Team', 18, 10, 4),
};

const progress = (solved: number): Progress => ({
  start: '2027-01-16T09:00:00Z',
  end: '2027-01-17T09:00:00Z',
  totalPoints: 950,
  totalByCategory: { MISC: 950 },
  points: [
    { time: '2027-01-16T09:00:00Z', solvedPoints: 0, solvedByCategory: { MISC: 0 } },
    { time: '2027-01-16T10:00:00Z', solvedPoints: solved, solvedByCategory: { MISC: solved } },
  ],
});

const score = (rank: number, name: string, xp: number, badges: string[] = []): PlayerScore => ({
  rank,
  name,
  xp,
  level: 1 + Math.floor(xp / 200),
  xpIntoLevel: xp % 200,
  xpForNextLevel: 200,
  solves: 1,
  firstBloods: 0,
  badges: badges.map((title) => ({ code: title.toUpperCase(), title, description: 'Earned' })),
});

/** Before the solve: Maya leads and no milestone is reached. */
const game: Game = {
  leaderboard: [score(1, 'Maya', 150), score(2, 'Sheldon', 100)],
  milestones: [
    { percent: 25, points: 238, reached: false, reachedAt: null },
    { percent: 50, points: 475, reached: false, reachedAt: null },
  ],
};

/** After Sheldon solves Baby RSA: level 2, first place, a badge and the 25% milestone. */
const gameAfterSolve: Game = {
  leaderboard: [score(1, 'Sheldon', 300, ['Specialist']), score(2, 'Maya', 150)],
  milestones: [
    { percent: 25, points: 238, reached: true, reachedAt: '2027-01-16T12:00:00Z' },
    { percent: 50, points: 475, reached: false, reachedAt: null },
  ],
};

const activities: Activity[] = [
  {
    id: 1,
    eventId: 1,
    time: '2027-01-16T10:00:00Z',
    kind: 'SOLVED',
    challengeId: 1,
    challengeName: 'Cookie Monster',
    player: 'Sheldon',
    text: 'Sheldon solved Cookie Monster (+100 points)',
  },
];

const attention: AttentionItem[] = [
  { kind: 'OVERLOADED', subject: 'Maya', text: 'Maya is 2 h over capacity.' },
];

const noPlan: Plan = { suggestions: [], leftOver: [] };

/** Padding Oracle (id 4) has a note; the other cards have none. */
const notes: Record<number, string> = { 4: 'Server rate limits after 50 requests.' };

/**
 * Every load also asks for the pinned message. The tests below are not about it, so it is
 * answered with "nothing pinned" here; "the pinned message on the page" tests the request.
 */
const nothingPinned: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url.endsWith('/pin')
    ? of(new HttpResponse({ status: 204 }))
    : next(request);

/** The same for the work timers; "work timers on the server" tests the requests. */
const noTimers: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url.endsWith('/timers')
    ? of(new HttpResponse({ body: {} }))
    : next(request);

/** And the save status; "the save status on the page" tests the request. */
const savingFine: HttpInterceptorFn = (request, next) =>
  request.method === 'GET' && request.url === '/api/state/status'
    ? of(new HttpResponse({ body: { file: false, lastSaved: null, lastError: null } }))
    : next(request);

const sameEvents = (http: HttpTestingController, fixture: ComponentFixture<App>) =>
  http.expectOne('/api/events').flush(fixture.componentInstance['events']());

/**
 * A refresh also asks for the players and the events; outside the tests about them, nothing
 * changed.
 */
const samePlayers = (http: HttpTestingController, fixture: ComponentFixture<App>) => {
  http.expectOne('/api/players').flush(fixture.componentInstance['players']());
  sameEvents(http, fixture);
};

// The board filter is remembered in sessionStorage; no test may inherit another's choice.
beforeEach(() => sessionStorage.clear());

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const columns = () => [...el.querySelectorAll('section')].map((s) => s.textContent ?? '');

  /** Sets a form control and fires the change event, like a user would. */
  const change = (selector: string, value: string) => {
    const control = el.querySelector<HTMLSelectElement | HTMLInputElement>(selector)!;
    control.value = value;
    control.dispatchEvent(new Event('change'));
  };

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(withInterceptors([nothingPinned, noTimers, savingFine])),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(App);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;

    http.expectOne('/api/events').flush([
      {
        id: 1,
        name: 'Nebula Nights CTF',
        start: '2027-01-16T09:00:00Z',
        end: '2027-01-17T09:00:00Z',
      },
      {
        id: 2,
        name: 'Winter Warmup CTF',
        start: '2026-12-17T09:00:00Z',
        end: '2026-12-17T21:00:00Z',
      },
    ]);
    http.expectOne('/api/players').flush([
      { name: 'Sheldon', availableHours: 10 },
      { name: 'Maya', availableHours: 8 },
    ]);
    http
      .expectOne('/api/events/1/challenges')
      .flush([
        challenge(1, 'Cookie Monster', { points: 100, status: 'SOLVED', assignee: 'Sheldon' }),
        challenge(2, 'Baby RSA', { points: 200, status: 'IN_PROGRESS', assignee: 'Sheldon' }),
        challenge(3, 'Stack Smash', { points: 300 }),
        challenge(4, 'Padding Oracle', { points: 350, status: 'STUCK', assignee: 'Maya' }),
      ]);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(100));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush(attention);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

  it('opens a fresh page on the live event, even when it is listed second', () => {
    const past = {
      id: 1,
      name: 'Past',
      start: '2000-01-01T00:00:00Z',
      end: '2000-01-02T00:00:00Z',
    };
    const live = {
      id: 2,
      name: 'Live',
      start: '2000-01-01T00:00:00Z',
      end: '2999-01-01T00:00:00Z',
    };
    const second = TestBed.createComponent(App);
    http.expectOne('/api/events').flush([past, live]);
    http.expectOne('/api/players').flush([]);

    http.expectOne('/api/events/2/challenges').flush([]);
    // The rest of the board does not matter here.
    http.match(() => true);
    second.destroy();
  });

  it('puts challenges in their column and counts only solved points', () => {
    expect(columns()[0]).toContain('Stack Smash');
    expect(columns()[0]).toContain('nobody yet');
    expect(columns()[1]).toContain('Baby RSA');
    expect(columns()[2]).toContain('Padding Oracle');
    expect(columns()[3]).toContain('Cookie Monster');
    expect(el.querySelector('.score')?.textContent).toContain('100');
  });

  it('saves a status change and moves the card when the server accepts it', async () => {
    // The in-progress column holds Baby RSA.
    change('section:nth-of-type(2) .status', 'SOLVED');

    const request = http.expectOne('/api/challenges/2');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ status: 'SOLVED' });
    request.flush(
      challenge(2, 'Baby RSA', {
        points: 200,
        status: 'SOLVED',
        assignee: 'Sheldon',
        solvedAt: '2027-01-16T12:00:00Z',
      }),
    );
    // A saved change can shift hours, so the capacity is asked again.
    http.expectOne('/api/events/1/capacity').flush({
      players: [line('Sheldon', 10, 3, 0), line('Maya', 8, 4, 3)],
      team: line('Team', 18, 7, 3),
    });
    http.expectOne('/api/events/1/progress').flush(progress(300));
    http.expectOne('/api/events/1/game').flush(gameAfterSolve);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();

    expect(columns()[3]).toContain('Baby RSA');
    expect(el.querySelector('.score')?.textContent).toContain('300');
    expect(el.querySelector('app-capacity-panel')?.textContent).not.toContain('Overloaded');
    expect(el.querySelector('app-burnup-chart')?.textContent).toContain('300 of 950 points');
  });

  it('shows the capacity of the team and warns about an overloaded player', () => {
    const lines = [...el.querySelectorAll('app-capacity-panel li')].map((li) => li.textContent);

    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Team');
    expect(lines[1]).toContain('Sheldon');
    expect(lines[1]).not.toContain('Overloaded');
    expect(lines[2]).toContain('Maya');
    expect(lines[2]).toContain('Overloaded by 2 h');
  });

  it('shows the reason and leaves the card in place when the server refuses', async () => {
    change('section:nth-of-type(1) .status', 'SOLVED');

    http
      .expectOne('/api/challenges/3')
      .flush(
        { detail: 'Pick an assignee before setting this status' },
        { status: 400, statusText: 'Bad Request' },
      );
    await fixture.whenStable();

    expect(el.querySelector('[role=alert]')?.textContent).toContain('Pick an assignee');
    expect(columns()[0]).toContain('Stack Smash');
    expect(el.querySelector<HTMLSelectElement>('section:nth-of-type(1) .status')?.value).toBe(
      'OPEN',
    );
  });

  it('loads the other board when another event is picked', async () => {
    change('.event-picker', '2');

    http
      .expectOne('/api/events/2/challenges')
      .flush([
        challenge(9, 'Hello Flag', { eventId: 2, points: 50, status: 'SOLVED', assignee: 'Maya' }),
      ]);
    http.expectOne('/api/events/2/capacity').flush(capacity);
    http.expectOne('/api/events/2/progress').flush(progress(50));
    http.expectOne('/api/events/2/game').flush(game);
    http.expectOne('/api/events/2/notes').flush(notes);
    http.expectOne('/api/events/2/activity').flush(activities);
    http.expectOne('/api/events/2/attention').flush([]);
    http.expectOne('/api/events/2/plan').flush(noPlan);
    await fixture.whenStable();

    expect(columns()[3]).toContain('Hello Flag');
    // The three columns without cards show the empty-column illustration.
    expect(el.querySelectorAll('section .empty img')).toHaveLength(3);
    expect(columns()[0]).toContain('Nothing here');
    expect(columns().join()).not.toContain('Cookie Monster');
    expect(el.querySelector('.score')?.textContent).toContain('50');
  });

  it('shows a summary only for an event that has ended', async () => {
    // The first event in this test is still to come.
    expect(el.querySelector('app-event-summary')).toBeNull();

    change('.event-picker', '2');
    http
      .expectOne('/api/events/2/challenges')
      .flush([
        challenge(9, 'Hello Flag', { eventId: 2, points: 50, status: 'SOLVED', assignee: 'Maya' }),
      ]);
    http.expectOne('/api/events/2/capacity').flush(capacity);
    http.expectOne('/api/events/2/progress').flush(progress(50));
    http.expectOne('/api/events/2/game').flush(game);
    http.expectOne('/api/events/2/notes').flush(notes);
    http.expectOne('/api/events/2/activity').flush(activities);
    http.expectOne('/api/events/2/attention').flush([]);
    http.expectOne('/api/events/2/plan').flush(noPlan);
    await fixture.whenStable();

    const summary = el.querySelector('app-event-summary')!;
    expect(summary.textContent).toContain('Winter Warmup CTF has ended');
    expect(summary.textContent).toContain('1 of 1 challenges solved');
  });

  it('shows the leaderboard with levels, and the levels in the capacity panel', () => {
    const rows = [...el.querySelectorAll('app-leaderboard-panel ol > li')].map(
      (li) => li.textContent,
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Maya');
    expect(rows[0]).toContain('150 XP');
    expect(rows[1]).toContain('Level 1');
    expect(el.querySelector('app-capacity-panel')?.textContent).toContain('Lv 1');
    // Loading the page is not a gain, so nothing is celebrated yet.
    expect(el.querySelectorAll('.toast')).toHaveLength(0);
  });

  it('celebrates a level-up, a badge and a team milestone after a solve', async () => {
    change('article[data-id="2"] .status', 'SOLVED');
    http.expectOne('/api/challenges/2').flush(
      challenge(2, 'Baby RSA', {
        points: 200,
        status: 'SOLVED',
        assignee: 'Sheldon',
        solvedAt: '2027-01-16T12:00:00Z',
      }),
    );
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(300));
    http.expectOne('/api/events/1/game').flush(gameAfterSolve);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();

    const toasts = [...el.querySelectorAll('.toast')].map((toast) => toast.textContent?.trim());
    expect(toasts).toEqual([
      'Team milestone: 25% of the points!',
      'Sheldon reached level 2!',
      'Sheldon earned the Specialist badge!',
    ]);
    // The team milestone is the big one, and screen readers hear the messages too.
    expect(el.querySelector('.toast.big')?.textContent).toContain('Team milestone');
    expect(el.querySelector('.toasts')?.getAttribute('role')).toBe('status');

    const first = el.querySelector('app-leaderboard-panel ol > li')!;
    expect(first.textContent).toContain('Sheldon');
    expect(first.classList).toContain('moved-up');
    expect(first.classList).toContain('level-up');
    expect(first.querySelector('.badges li')?.classList).toContain('new');
    expect(el.querySelector('.milestones .reached')?.textContent).toContain('25% reached');
  });

  it("refreshes by itself, shows a teammate's solve and celebrates it", async () => {
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);

    http
      .expectOne('/api/events/1/challenges')
      .flush([
        challenge(1, 'Cookie Monster', { points: 100, status: 'SOLVED', assignee: 'Sheldon' }),
        challenge(2, 'Baby RSA', { points: 200, status: 'SOLVED', assignee: 'Sheldon' }),
      ]);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(300));
    http.expectOne('/api/events/1/game').flush(gameAfterSolve);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();

    expect(columns()[3]).toContain('Baby RSA');
    expect(el.querySelector('.score')?.textContent).toContain('300');
    expect(el.querySelector('.toast.big')?.textContent).toContain('Team milestone');
  });

  it('does not refresh while a field has the focus, so typing is never overwritten', () => {
    document.body.append(el);
    el.querySelector<HTMLInputElement>('article[data-id="2"] .hours')!.focus();

    fixture.componentInstance.refresh();

    http.expectNone('/api/events/1/challenges');
    el.remove();
  });

  it('drops the unreachable message when a refresh works again', async () => {
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    http.expectOne('/api/events/1/challenges').error(new ProgressEvent('error'));
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(100));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Is the backend running?');

    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    http.expectOne('/api/events/1/challenges').flush([challenge(1, 'Cookie Monster', {})]);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(100));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush(notes);
    http.expectOne('/api/events/1/activity').flush(activities);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  describe('admin mode', () => {
    const flushBoard = (challenges: Challenge[]) => {
      http.expectOne('/api/events/1/challenges').flush(challenges);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
    };
    const submitForm = (name: string) => {
      el.querySelector<HTMLInputElement>('app-admin-panel [name=name]')!.value = name;
      el.querySelector('app-admin-panel form')!.dispatchEvent(new Event('submit'));
    };

    beforeEach(async () => {
      el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
      await fixture.whenStable();
    });
    afterEach(() => localStorage.removeItem('ctfhub.admin'));

    it('is off for a team member: no admin panel and no edit or delete buttons', async () => {
      el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
      await fixture.whenStable();

      expect(el.querySelector('app-admin-panel')).toBeNull();
      expect(el.querySelector('.admin-actions')).toBeNull();
    });

    it('adds a challenge and loads the board again', async () => {
      submitForm('Flag Factory');

      const request = http.expectOne('/api/events/1/challenges');
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({
        name: 'Flag Factory',
        category: 'WEB',
        points: 100,
        estimateHours: 2,
      });
      request.flush(challenge(20, 'Flag Factory', {}));
      flushBoard([challenge(20, 'Flag Factory', {})]);
      await fixture.whenStable();

      expect(columns()[0]).toContain('Flag Factory');
      expect(el.querySelector('[aria-live]')?.textContent).toContain('Flag Factory added.');
    });

    it('edits a challenge through its card', async () => {
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .edit')!.click();
      await fixture.whenStable();
      expect(el.querySelector('app-admin-panel form h3')?.textContent).toContain(
        'Edit Stack Smash',
      );

      submitForm('Stack Smash 2');
      const request = http.expectOne('/api/challenges/3');
      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual({ name: 'Stack Smash 2' });
      request.flush(challenge(3, 'Stack Smash 2', { points: 300 }));
      flushBoard([challenge(3, 'Stack Smash 2', { points: 300 })]);
      await fixture.whenStable();

      expect(columns()[0]).toContain('Stack Smash 2');
      expect(el.querySelector('app-admin-panel form h3')?.textContent).toContain('Add a challenge');
    });

    it('sends a list of challenges once when the form is submitted twice in a row', () => {
      const area = el.querySelector<HTMLTextAreaElement>('app-admin-panel [name=bulk]')!;
      area.value = 'A, web, 100, 1';
      area.dispatchEvent(new Event('input'));
      const form = el.querySelector('app-admin-panel .bulk-form')!;

      form.dispatchEvent(new Event('submit'));
      form.dispatchEvent(new Event('submit'));

      const request = http.expectOne('/api/events/1/challenges/bulk');
      request.flush({ detail: 'refused' }, { status: 400, statusText: 'Bad Request' });
    });

    it('adds several challenges at once and keeps the text when the server refuses', async () => {
      const area = () => el.querySelector<HTMLTextAreaElement>('app-admin-panel [name=bulk]')!;
      const send = () => {
        el.querySelector('app-admin-panel .bulk-form')!.dispatchEvent(new Event('submit'));
        return http.expectOne('/api/events/1/challenges/bulk');
      };
      area().value = 'A, web, 100, 1\nB, pwn, 200, 2';
      area().dispatchEvent(new Event('input'));

      send().flush(
        { detail: 'Line 2: B already exists in this event.' },
        { status: 400, statusText: 'Bad Request' },
      );
      await fixture.whenStable();
      expect(el.textContent).toContain('Line 2: B already exists in this event.');
      expect(area().value).toContain('B, pwn');

      const request = send();
      expect(request.request.body).toHaveLength(2);
      request.flush([challenge(5, 'A', {}), challenge(6, 'B', {})]);
      http.expectOne('/api/events/1/challenges').flush([challenge(5, 'A', {})]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush(attention);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await fixture.whenStable();

      expect(area().value).toBe('');
      expect(el.textContent).toContain('2 challenges added.');
    });

    it('deletes a challenge only after the admin confirms', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .delete')!.click();
      http.expectNone('/api/challenges/3');

      confirm.mockReturnValueOnce(true);
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .delete')!.click();
      const request = http.expectOne('/api/challenges/3');
      expect(request.request.method).toBe('DELETE');
      request.flush(null);
      flushBoard([]);
      await fixture.whenStable();

      expect(columns().join()).not.toContain('Stack Smash');
      confirm.mockRestore();
    });

    it('shows the reason when the server refuses a challenge', async () => {
      submitForm('Too Big');
      http
        .expectOne('/api/events/1/challenges')
        .flush({ detail: 'Invalid request content.' }, { status: 400, statusText: 'Bad Request' });
      await fixture.whenStable();

      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Too Big: Invalid request content.',
      );
    });

    it('keeps what was typed when the server refuses a new challenge', async () => {
      const field = (name: string) =>
        el.querySelector<HTMLInputElement>(`app-admin-panel [name=${name}]`)!;
      field('link').value = 'ftp://ctf.example.org/x';
      submitForm('Flag Factory');
      expect(field('name').value).toBe('');

      http
        .expectOne('/api/events/1/challenges')
        .flush(
          { detail: 'Link must start with http:// or https://.' },
          { status: 400, statusText: 'Bad Request' },
        );
      await fixture.whenStable();

      expect(field('name').value).toBe('Flag Factory');
      expect(field('link').value).toBe('ftp://ctf.example.org/x');
      expect(el.querySelector('[role=alert] span')?.textContent).toBe(
        'Could not add Flag Factory: Link must start with http:// or https://.',
      );
    });

    it('names the card when the server refuses an edit', async () => {
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .edit')!.click();
      await fixture.whenStable();
      submitForm('Renamed');
      http.expectOne('/api/challenges/3').flush('broken', { status: 500, statusText: 'Error' });
      await fixture.whenStable();

      expect(el.querySelector('[role=alert] span')?.textContent).toBe(
        'Could not save Stack Smash: the server did not save it',
      );
    });

    it('adds an event, switches to it, and shows the reason when the server refuses', async () => {
      const submitEvent = (start: string, end: string) => {
        const form = el.querySelector<HTMLFormElement>('app-admin-panel .event-form')!;
        form.querySelector<HTMLInputElement>('[name=eventName]')!.value = 'Spring Fling CTF';
        form.querySelector<HTMLInputElement>('[name=start]')!.value = start;
        form.querySelector<HTMLInputElement>('[name=end]')!.value = end;
        form.dispatchEvent(new Event('submit'));
      };

      submitEvent('2027-03-02T09:00', '2027-03-01T09:00');
      http
        .expectOne('/api/events')
        .flush(
          { detail: 'The end must be after the start.' },
          { status: 400, statusText: 'Bad Request' },
        );
      await fixture.whenStable();
      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Spring Fling CTF: The end must be after the start.',
      );

      submitEvent('2027-03-01T09:00', '2027-03-02T09:00');
      const request = http.expectOne('/api/events');
      expect(request.request.method).toBe('POST');
      expect(request.request.body.name).toBe('Spring Fling CTF');
      request.flush({
        id: 3,
        name: 'Spring Fling CTF',
        start: '2027-03-01T08:00:00Z',
        end: '2027-03-02T08:00:00Z',
      });
      http.expectOne('/api/events/3/challenges').flush([]);
      http.expectOne('/api/events/3/capacity').flush(capacity);
      http.expectOne('/api/events/3/progress').flush(progress(0));
      http.expectOne('/api/events/3/game').flush(game);
      http.expectOne('/api/events/3/notes').flush(notes);
      http.expectOne('/api/events/3/activity').flush([]);
      http.expectOne('/api/events/3/attention').flush([]);
      http.expectOne('/api/events/3/plan').flush(noPlan);
      await fixture.whenStable();

      const picker = el.querySelector<HTMLSelectElement>('.event-picker')!;
      expect([...picker.options].map((o) => o.textContent?.trim())).toContain('Spring Fling CTF');
      expect(picker.value).toBe('3');
      expect(el.querySelector('[role=alert]')).toBeNull();
      expect(columns()[0]).toContain('Nothing here');
    });

    it('saves a new name for the event on screen', async () => {
      const form = el.querySelector<HTMLFormElement>('app-admin-panel .event-edit-form')!;
      form.querySelector<HTMLInputElement>('[name=eventName]')!.value = 'Nebula Nights II';
      form.dispatchEvent(new Event('submit'));
      const request = http.expectOne('/api/events/1');
      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual({ name: 'Nebula Nights II' });
      request.flush({
        id: 1,
        name: 'Nebula Nights II',
        start: '2027-01-16T09:00:00Z',
        end: '2027-01-17T09:00:00Z',
      });
      flushBoard([]);
      await fixture.whenStable();

      const picker = el.querySelector<HTMLSelectElement>('.event-picker')!;
      expect(picker.selectedOptions[0].textContent?.trim()).toBe('Nebula Nights II');
    });

    describe('when a teammate edits the same thing', () => {
      const field = (name: string) =>
        el.querySelector<HTMLInputElement>(`app-admin-panel form [name=${name}]`)!;
      const eventForm = () =>
        el.querySelector<HTMLFormElement>('app-admin-panel .event-edit-form')!;
      const eventField = (name: string) =>
        eventForm().querySelector<HTMLInputElement>(`[name=${name}]`)!;
      const announced = () => el.querySelector('[aria-live=polite]')?.textContent;
      const nebula = {
        id: 1,
        name: 'Nebula Nights CTF',
        start: '2027-01-16T09:00:00Z',
        end: '2027-01-17T09:00:00Z',
      };
      const linked = challenge(3, 'Stack Smash', {
        points: 300,
        link: 'https://ctf.example.org/x',
      });
      const refreshWith = async (board: Challenge[], events = [nebula]) => {
        fixture.componentInstance.refresh();
        http.expectOne('/api/players').flush(fixture.componentInstance['players']());
        http.expectOne('/api/events').flush(events);
        flushBoard(board);
        await fixture.whenStable();
      };
      const edit = async () => {
        el.querySelector<HTMLButtonElement>('article[data-id="3"] .edit')!.click();
        await fixture.whenStable();
      };
      /** Sends the challenge form and gives the body of the request. */
      const sent = async (answer: Challenge) => {
        el.querySelector('app-admin-panel form')!.dispatchEvent(new Event('submit'));
        const request = http.expectOne('/api/challenges/3');
        expect(request.request.method).toBe('PATCH');
        request.flush(answer);
        flushBoard([answer]);
        await fixture.whenStable();
        return request.request.body;
      };

      it('sends only the details that were changed in the form', async () => {
        const changes: [string, string, object][] = [
          ['name', 'New', { name: 'New' }],
          ['category', 'PWN', { category: 'PWN' }],
          ['points', '250', { points: 250 }],
          ['estimateHours', '4.5', { estimateHours: 4.5 }],
          ['link', 'https://ctf.example.org/y', { link: 'https://ctf.example.org/y' }],
          ['link', '', { link: null }],
        ];
        await refreshWith([linked]);
        for (const [name, value, body] of changes) {
          await edit();
          field(name).value = value;
          field(name).dispatchEvent(new Event('input'));
          expect(await sent(linked)).toEqual(body);
        }
      });

      it('leaves what a refresh changed while the form was open', async () => {
        await refreshWith([linked]);
        await edit();
        field('name').value = 'Stack Smash (typo fixed)';

        const fixed = { ...linked, points: 450, link: 'https://ctf.example.org/moved' };
        await refreshWith([fixed]);

        expect(await sent({ ...fixed, name: 'Stack Smash (typo fixed)' })).toEqual({
          name: 'Stack Smash (typo fixed)',
        });
        expect(el.querySelector('article[data-id="3"]')?.textContent).toContain('450');
      });

      it('sends an unchanged form as the name on the board, and closes it', async () => {
        await refreshWith([linked]);
        await edit();
        await refreshWith([{ ...linked, name: 'Renamed by Maya' }]);

        expect(await sent({ ...linked, name: 'Renamed by Maya' })).toEqual({
          name: 'Renamed by Maya',
        });
        expect(el.querySelector('app-admin-panel form h3')?.textContent).toContain(
          'Add a challenge',
        );
      });

      it('sends only the changed part of an event, and keeps a refreshed one', async () => {
        eventField('eventName').value = 'Nebula Nights II';
        const longer = { ...nebula, end: '2027-01-17T12:00:00Z' };
        await refreshWith([], [longer]);
        expect(eventField('eventName').value).toBe('Nebula Nights II');

        eventForm().dispatchEvent(new Event('submit'));
        const name = http.expectOne('/api/events/1');
        expect(name.request.body).toEqual({ name: 'Nebula Nights II' });
        name.flush({ ...longer, name: 'Nebula Nights II' });
        flushBoard([]);
        await fixture.whenStable();

        const end = new Date('2027-01-17T15:00:00Z');
        eventField('end').value = toLocalInput(end.toISOString());
        eventForm().dispatchEvent(new Event('submit'));
        const dates = http.expectOne('/api/events/1');
        expect(dates.request.body).toEqual({ end: end.toISOString() });
        dates.flush({ ...longer, name: 'Nebula Nights II', end: end.toISOString() });
        flushBoard([]);
      });

      it('sends nothing for an event that was not changed, and says so', async () => {
        eventForm().dispatchEvent(new Event('submit'));
        await fixture.whenStable();

        http.expectNone('/api/events/1');
        expect(announced()).toBe('Nothing to save: the event was not changed.');
      });
    });

    it('deletes the event on screen after a confirm and shows the next one', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
      const button = () =>
        el.querySelector<HTMLButtonElement>('app-admin-panel .event-edit-form .danger')!;
      button().click();
      http.expectNone('/api/events/1');

      confirm.mockReturnValueOnce(true);
      button().click();
      const request = http.expectOne('/api/events/1');
      expect(request.request.method).toBe('DELETE');
      request.flush(null);
      http.expectOne('/api/events/2/challenges').flush([]);
      http.expectOne('/api/events/2/capacity').flush(capacity);
      http.expectOne('/api/events/2/progress').flush(progress(0));
      http.expectOne('/api/events/2/game').flush(game);
      http.expectOne('/api/events/2/notes').flush({});
      http.expectOne('/api/events/2/activity').flush([]);
      http.expectOne('/api/events/2/attention').flush([]);
      http.expectOne('/api/events/2/plan').flush(noPlan);
      await fixture.whenStable();

      const picker = el.querySelector<HTMLSelectElement>('.event-picker')!;
      expect(picker.options.length).toBe(1);
      expect(button().disabled).toBe(true);
      confirm.mockRestore();
    });

    it('loads a saved state after a confirm and shows the events from it', async () => {
      const pick = async (text: string) => {
        const input = el.querySelector<HTMLInputElement>('app-admin-panel .load-state input')!;
        Object.defineProperty(input, 'files', {
          value: [new File([text], 'state.json')],
          configurable: true,
        });
        input.dispatchEvent(new Event('change'));
        // Reading the file takes a moment.
        await new Promise((done) => setTimeout(done, 20));
        await fixture.whenStable();
      };
      const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

      await pick('not json');
      http.expectNone('/api/state');
      expect(el.querySelector('[role=alert]')?.textContent).toContain('it is not JSON');

      await pick('{"version":2}');
      http
        .expectOne('/api/state')
        .flush(
          { detail: 'This file has version 2, this hub reads version 1.' },
          { status: 400, statusText: 'Bad Request' },
        );
      await fixture.whenStable();
      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Could not load the file: This file has version 2',
      );

      const me = el.querySelector<HTMLSelectElement>('.me-picker')!;
      me.value = 'Sheldon';
      me.dispatchEvent(new Event('change'));
      expect(localStorage.getItem('ctfhub.me')).toBe('Sheldon');

      await pick('{"version":1}');
      const request = http.expectOne('/api/state');
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({ version: 1 });
      request.flush(null);
      http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
      http
        .expectOne('/api/events')
        .flush([
          { id: 7, name: 'Loaded CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' },
        ]);
      http.expectOne('/api/events/7/challenges').flush([]);
      http.expectOne('/api/events/7/capacity').flush(capacity);
      http.expectOne('/api/events/7/progress').flush(progress(0));
      http.expectOne('/api/events/7/game').flush(game);
      http.expectOne('/api/events/7/notes').flush({});
      http.expectOne('/api/events/7/activity').flush([]);
      http.expectOne('/api/events/7/attention').flush([]);
      http.expectOne('/api/events/7/plan').flush(noPlan);
      await fixture.whenStable();

      const picker = el.querySelector<HTMLSelectElement>('.event-picker')!;
      expect(picker.selectedOptions[0].textContent?.trim()).toBe('Loaded CTF');
      // Sheldon was picked as "I am" but is not in the loaded file, so the choice is dropped.
      expect(localStorage.getItem('ctfhub.me')).toBeNull();
      expect(el.querySelector('[role=alert]')).toBeNull();
      confirm.mockRestore();
    });

    it('saves the state as a file download', async () => {
      const create = vi.fn(() => 'blob:state');
      const revoke = vi.fn();
      Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      el.querySelector<HTMLButtonElement>('app-admin-panel .save-state')!.click();
      http.expectOne('/api/state').flush({ version: 1, events: [] });
      await fixture.whenStable();

      expect(create).toHaveBeenCalledOnce();
      expect(click).toHaveBeenCalledOnce();
      expect(revoke).toHaveBeenCalledWith('blob:state');
      click.mockRestore();
    });

    describe('the team', () => {
      const labelled = (label: string) =>
        el.querySelector<HTMLInputElement & HTMLButtonElement>(
          `app-admin-panel [aria-label="${label}"]`,
        )!;
      const picker = () => el.querySelector<HTMLSelectElement>('.me-picker')!;
      const names = () => [...picker().options].map((option) => option.textContent?.trim());
      const alert = () => el.querySelector('[role=alert]')?.textContent;
      const refusal = { status: 400, statusText: 'Bad Request' };
      const flushAll = async (list: Challenge[]) => {
        http.expectOne('/api/events/1/challenges').flush(list);
        http.expectOne('/api/events/1/capacity').flush(capacity);
        http.expectOne('/api/events/1/progress').flush(progress(100));
        // Sheldon first: a gain that must not be celebrated here.
        http.expectOne('/api/events/1/game').flush(gameAfterSolve);
        http.expectOne('/api/events/1/notes').flush(notes);
        http.expectOne('/api/events/1/activity').flush(activities);
        http.expectOne('/api/events/1/attention').flush([]);
        http.expectOne('/api/events/1/plan').flush(noPlan);
        await fixture.whenStable();
        expect(el.textContent).not.toContain('reached level');
      };
      const rename = async (to: string) => {
        labelled('Rename Maya').click();
        await fixture.whenStable();
        labelled('New name for Maya').value = to;
        labelled('New name for Maya').form!.dispatchEvent(new Event('submit'));
      };
      afterEach(() => vi.restoreAllMocks());
      /** The removal question asks the server first; unanswered, it counts from the page. */
      const noFreshNumbers = () =>
        http.expectOne('/api/events/1/challenges').error(new ProgressEvent('error'));

      it('adds a player, and keeps the typed name when the server refuses', async () => {
        const form = el.querySelector('app-admin-panel .player-form')!;
        const name = labelled('Name of the new player');
        name.value = 'maya';
        form.dispatchEvent(new Event('submit'));
        // A double click sends it once.
        form.dispatchEvent(new Event('submit'));
        http.expectOne('/api/players').flush({ detail: 'Maya is already a player.' }, refusal);
        await fixture.whenStable();
        expect(alert()).toContain('Could not add maya: Maya is already a player.');
        expect(name.value).toBe('maya');

        name.value = 'Robin';
        form.dispatchEvent(new Event('submit'));
        const request = http.expectOne('/api/players');
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ name: 'Robin', availableHours: 8 });
        request.flush({ name: 'Robin', availableHours: 8 });
        await flushAll([]);

        expect(names()).toEqual(['Not set', 'Sheldon', 'Maya', 'Robin']);
        expect(name.value).toBe('');
        expect(alert()).toBeUndefined();
      });

      it('lets "I am" follow a rename, and keeps the typed name after a refusal', async () => {
        change('.me-picker', 'Maya');
        await rename('Sheldon');
        http
          .expectOne('/api/players/Maya/rename')
          .flush({ detail: 'Sheldon is already a player.' }, refusal);
        await fixture.whenStable();
        expect(alert()).toContain('Could not rename Maya: Sheldon is already a player.');
        expect(labelled('New name for Maya').value).toBe('Sheldon');

        labelled('New name for Maya').value = 'Mia';
        labelled('New name for Maya').form!.dispatchEvent(new Event('submit'));
        const request = http.expectOne('/api/players/Maya/rename');
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({ name: 'Mia' });
        request.flush({ name: 'Mia', availableHours: 8 });
        await flushAll([challenge(4, 'Padding Oracle', { status: 'STUCK', assignee: 'Mia' })]);

        expect(names()).toEqual(['Not set', 'Sheldon', 'Mia']);
        expect(picker().value).toBe('Mia');
        expect(localStorage.getItem('ctfhub.me')).toBe('Mia');
        expect(columns()[2]).toContain('Mia');
      });

      it('leaves "I am" alone when somebody else is renamed', async () => {
        change('.me-picker', 'Sheldon');
        await rename('Mia');
        http.expectOne('/api/players/Maya/rename').flush({ name: 'Mia', availableHours: 8 });
        await flushAll([]);

        expect(localStorage.getItem('ctfhub.me')).toBe('Sheldon');
      });

      it('says what a removal changes and only sends it after a confirm', async () => {
        fixture.componentInstance['timers'].set({
          2: { player: 'Maya', startedAt: '2027-01-16T10:00:00Z' },
        });
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const other = ' That is this event; the other events change too.';

        labelled('Remove Maya').click();
        noFreshNumbers();
        expect(ask).toHaveBeenLastCalledWith(
          `Remove Maya? 1 challenge becomes unassigned and 1 timer stops.${other}`,
        );
        // Sheldon's solve is not counted, and their work in progress cannot stay with nobody.
        labelled('Remove Sheldon').click();
        noFreshNumbers();
        expect(ask).toHaveBeenLastCalledWith(
          'Remove Sheldon? 1 challenge becomes unassigned and 0 timers stop. ' +
            `Work in progress goes back to Open.${other}`,
        );
        http.expectNone('/api/players/Maya');

        fixture.componentInstance['events'].update((events) => events.slice(0, 1));
        fixture.componentInstance['challenges'].update((list) =>
          list!.map((c) => (c.id === 3 ? { ...c, status: 'STUCK', assignee: 'Maya' } : c)),
        );
        labelled('Remove Maya').click();
        noFreshNumbers();
        expect(ask).toHaveBeenLastCalledWith(
          'Remove Maya? 2 challenges become unassigned and 1 timer stops.',
        );
      });

      it('resets "I am" and the filter when that player is removed', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        change('.me-picker', 'Maya');
        fixture.componentInstance['setFilter']({
          category: 'ALL',
          onlyMine: false,
          search: '',
          assignee: 'Maya',
        });
        await fixture.whenStable();
        expect(columns().join()).not.toContain('Stack Smash');

        labelled('Remove Maya').click();
        noFreshNumbers();
        const request = http.expectOne('/api/players/Maya');
        expect(request.request.method).toBe('DELETE');
        request.flush({ unassigned: 2, timersStopped: 1 });
        await flushAll([challenge(3, 'Stack Smash', {})]);

        expect(names()).toEqual(['Not set', 'Sheldon']);
        expect(picker().value).toBe('');
        expect(localStorage.getItem('ctfhub.me')).toBeNull();
        expect(columns()[0]).toContain('Stack Smash');
        expect(el.textContent).toContain('Maya removed: 2 challenges unassigned, 1 timer stopped.');
      });

      it('counts the removal from what the server has now, not from the page', () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);

        labelled('Remove Maya').click();
        expect(ask).not.toHaveBeenCalled();
        http
          .expectOne('/api/events/1/challenges')
          .flush([
            challenge(3, 'Stack Smash', { status: 'STUCK', assignee: 'Maya' }),
            challenge(4, 'Padding Oracle', { status: 'STUCK', assignee: 'Maya' }),
          ]);

        expect(ask).toHaveBeenCalledExactlyOnceWith(
          'Remove Maya? 2 challenges become unassigned and 0 timers stop. ' +
            'That is this event; the other events change too.',
        );
      });

      it.each(['another event is picked', 'admin mode goes off'])(
        'drops the removal question when %s, and can ask again',
        async (what) => {
          const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
          labelled('Remove Maya').click();
          const old = http.expectOne('/api/events/1/challenges');
          const admin = () => el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
          if (what === 'admin mode goes off') {
            admin();
            await fixture.whenStable();
            admin();
          } else {
            change('.event-picker', '2');
            http.match((r) => r.url.startsWith('/api/events/2/'));
          }
          await fixture.whenStable();

          expect(old.cancelled).toBe(true);
          labelled('Remove Maya').click();
          http.expectOne((r) => r.url.endsWith('/challenges')).flush([]);
          expect(ask).toHaveBeenCalledOnce();
        },
      );

      it('does not ask to remove a player who left while the numbers were on their way', () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
        labelled('Remove Maya').click();
        fixture.componentInstance['players'].update((all) => all.filter((p) => p.name !== 'Maya'));
        http.expectOne('/api/events/1/challenges').flush([]);

        expect(ask).not.toHaveBeenCalled();
      });

      it('keeps the player when the server refuses the removal', async () => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        labelled('Remove Maya').click();
        noFreshNumbers();
        http
          .expectOne('/api/players/Maya')
          .flush({ detail: 'The last player cannot be removed.' }, refusal);
        await fixture.whenStable();

        expect(alert()).toContain('Could not remove Maya: The last player cannot be removed.');
        expect(names()).toContain('Maya');
      });
    });

    it('saves new hours for a player and asks for the capacity again', async () => {
      const maya = el.querySelector<HTMLInputElement>('app-admin-panel [data-player=Maya]')!;
      maya.value = '12';
      maya.dispatchEvent(new Event('change'));

      const request = http.expectOne('/api/players/Maya');
      expect(request.request.body).toEqual({ availableHours: 12 });
      request.flush({ name: 'Maya', availableHours: 12 });
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await fixture.whenStable();

      expect(el.querySelector<HTMLInputElement>('[data-player=Maya]')!.value).toBe('12');
    });
  });

  describe('players changed in another tab', () => {
    const sheldon = { name: 'Sheldon', availableHours: 10 };
    const maya = { name: 'Maya', availableHours: 8 };
    const robin = { name: 'Robin', availableHours: 8 };
    const reset = 'Maya is no longer a player, so "I am" was reset.';
    const options = (selector: string) =>
      [...el.querySelector<HTMLSelectElement>(selector)!.options].map((o) => o.text.trim());
    const picked = () => el.querySelector<HTMLSelectElement>('.me-picker')!.value;
    const notice = () => el.querySelector('app-page-notice')?.textContent;

    /** A refresh whose players request is left for the test to answer. */
    const refresh = () => {
      fixture.componentInstance.refresh();
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      sameEvents(http, fixture);
      return http.expectOne('/api/players');
    };
    const pickMaya = async () => {
      change('.me-picker', 'Maya');
      fixture.componentInstance['setFilter']({
        category: 'ALL',
        onlyMine: false,
        search: '',
        assignee: 'Maya',
      });
      await fixture.whenStable();
    };

    it('updates the lists, resets a missing "I am" once and lets the filter go', async () => {
      await pickMaya();

      refresh().flush([sheldon, robin]);
      await fixture.whenStable();

      expect(options('.me-picker')).toEqual(['Not set', 'Sheldon', 'Robin']);
      expect(options('article[data-id="3"] .assignee')).toEqual(['Nobody', 'Sheldon', 'Robin']);
      expect(picked()).toBe('');
      expect(localStorage.getItem('ctfhub.me')).toBeNull();
      expect(el.querySelector<HTMLSelectElement>('app-board-filter .assignee')!.value).toBe('ALL');
      expect(columns()[0]).toContain('Stack Smash');
      expect(notice()).toContain(reset);

      el.querySelector<HTMLButtonElement>('app-page-notice button')!.click();
      refresh().flush([sheldon, robin]);
      await fixture.whenStable();

      expect(notice()).toBeUndefined();
    });

    it('does nothing for the same list or a failed request', async () => {
      await pickMaya();

      refresh().flush([sheldon, maya]);
      refresh().flush({}, { status: 500, statusText: 'Error' });
      await fixture.whenStable();

      expect(picked()).toBe('Maya');
      expect(options('.me-picker')).toEqual(['Not set', 'Sheldon', 'Maya']);
      expect(notice()).toBeUndefined();
      expect(el.querySelector('[role=alert]')).toBeNull();
    });

    it('leaves the options alone when a select got the focus while it was asked', async () => {
      document.body.append(el);
      const request = refresh();
      el.querySelector<HTMLSelectElement>('.me-picker')!.focus();

      request.flush([sheldon]);
      await fixture.whenStable();

      expect(options('.me-picker')).toEqual(['Not set', 'Sheldon', 'Maya']);
      el.remove();
    });

    it('ignores an answer from before the hours were changed here', async () => {
      const request = refresh();
      fixture.componentInstance['players'].set([sheldon, { ...maya, availableHours: 12 }]);

      request.flush([sheldon]);
      await fixture.whenStable();

      expect(options('.me-picker')).toEqual(['Not set', 'Sheldon', 'Maya']);
    });

    it('closes the undo bar when its step names a player who is gone', async () => {
      change('section:nth-of-type(2) .assignee', 'Maya');
      http
        .expectOne('/api/challenges/2')
        .flush(challenge(2, 'Baby RSA', { status: 'IN_PROGRESS', assignee: 'Maya' }));
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await fixture.whenStable();

      refresh().flush([sheldon, maya, robin]);
      await fixture.whenStable();
      expect(el.querySelector('app-undo-bar')).not.toBeNull();

      refresh().flush([sheldon, robin]);
      await fixture.whenStable();
      expect(el.querySelector('app-undo-bar')).toBeNull();
    });
  });

  describe('events changed in another tab', () => {
    const nebula = {
      id: 1,
      name: 'Nebula Nights CTF',
      start: '2027-01-16T09:00:00Z',
      end: '2027-01-17T09:00:00Z',
    };
    const winter = {
      id: 2,
      name: 'Winter Warmup CTF',
      start: '2026-12-17T09:00:00Z',
      end: '2026-12-17T21:00:00Z',
    };
    const gone = { status: 404, statusText: 'Not Found' };
    const deleted = 'Nebula Nights CTF was deleted. You are now on Winter Warmup CTF.';
    const picker = () => el.querySelector<HTMLSelectElement>('.event-picker')!;
    const names = () => [...picker().options].map((o) => o.text.trim());
    const notice = () => el.querySelector('app-page-notice')?.textContent;
    const alert = () => el.querySelector('[role=alert]')?.textContent;

    const flushNumbers = (id = 1) => {
      http.expectOne(`/api/events/${id}/capacity`).flush(capacity);
      http.expectOne(`/api/events/${id}/progress`).flush(progress(100));
      http.expectOne(`/api/events/${id}/game`).flush(game);
      http.expectOne(`/api/events/${id}/notes`).flush(notes);
      http.expectOne(`/api/events/${id}/activity`).flush([]);
      http.expectOne(`/api/events/${id}/attention`).flush([]);
      http.expectOne(`/api/events/${id}/plan`).flush(noPlan);
    };
    const flushEvent = (id: number) => {
      http.expectOne(`/api/events/${id}/challenges`).flush([]);
      flushNumbers(id);
    };
    /** A refresh whose events request is left for the test to answer. */
    const refresh = () => {
      fixture.componentInstance.refresh();
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      flushNumbers();
      http.expectOne('/api/players').flush(fixture.componentInstance['players']());
      return http.expectOne('/api/events');
    };

    it('keeps the same list, and says nothing, when nothing changed', async () => {
      const before = fixture.componentInstance['events']();

      refresh().flush([nebula, winter]);
      await fixture.whenStable();

      expect(fixture.componentInstance['events']()).toBe(before);
      expect(notice()).toBeUndefined();
    });

    it('updates the name and the countdown, adds new events and stays where it was', async () => {
      const countdown = () => el.querySelector('app-event-countdown')?.textContent;
      expect(countdown()).toContain('Starts in');

      refresh().flush([
        { ...nebula, name: 'Nebula II', start: '2000-01-01T00:00:00Z' },
        winter,
        { ...winter, id: 3, name: 'Spring CTF' },
      ]);
      await fixture.whenStable();

      expect(names()).toEqual(['Nebula II', 'Winter Warmup CTF', 'Spring CTF']);
      expect(picker().value).toBe('1');
      expect(countdown()).toContain('Ends in');
      expect(notice()).toBeUndefined();
      expect(columns()[0]).toContain('Stack Smash');
    });

    it('switches when the event on screen is gone, and leaves nothing of it behind', async () => {
      change('article[data-id="2"] .status', 'STUCK');
      http.expectOne('/api/challenges/2').flush(challenge(2, 'Baby RSA', { status: 'STUCK' }));
      flushNumbers();
      fixture.componentInstance['editing'].set(challenge(3, 'Stack Smash', {}));
      fixture.componentInstance['timers'].set({ 2: { startedAt: '', player: null } });

      refresh().flush([winter]);
      flushEvent(2);
      await fixture.whenStable();

      expect(picker().value).toBe('2');
      expect(notice()).toContain(deleted);
      expect(el.querySelector('app-undo-bar')).toBeNull();
      expect(fixture.componentInstance['editing']()).toBeNull();
      expect(fixture.componentInstance['timers']()).toEqual({});
      expect(alert()).toBeUndefined();
    });

    it('asks for the events at once, and blames no backend, when the board is gone', async () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush({}, gone);
      http.match((request) => request.url.startsWith('/api/events/1/'));
      await fixture.whenStable();
      expect(alert()).toBeUndefined();

      http.expectOne('/api/events').flush([winter]);
      flushEvent(2);
      await fixture.whenStable();

      expect(notice()).toContain(deleted);
      expect(alert()).toBeUndefined();
    });

    it('keeps the error for a board that fails for another reason', async () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http
        .expectOne('/api/events/1/challenges')
        .flush({}, { status: 500, statusText: 'Server Error' });
      flushNumbers();
      await fixture.whenStable();

      expect(alert()).toContain('Is the backend running?');
    });

    it('shows no event when none is left, and opens one that is added later', async () => {
      refresh().flush([]);
      await fixture.whenStable();

      expect(names()).toEqual([]);
      expect(notice()).toContain('Nebula Nights CTF was deleted.');
      expect(el.querySelector('article')).toBeNull();

      fixture.componentInstance.refresh();
      http.expectOne('/api/events').flush([winter]);
      flushEvent(2);
      await fixture.whenStable();

      expect(picker().value).toBe('2');
    });

    it('ignores an answer that arrives after another event was picked', async () => {
      const request = refresh();
      change('.event-picker', '2');
      flushEvent(2);

      request.flush([nebula]);
      await fixture.whenStable();

      expect(names()).toHaveLength(2);
      expect(picker().value).toBe('2');
      expect(notice()).toBeUndefined();
    });

    it('does not let an answer undo an own change that is on its way', async () => {
      const renamed = { ...nebula, name: 'Own name' };
      fixture.componentInstance['saveEvent'](renamed);
      const save = http.expectOne('/api/events/1');

      // The server can already know the change; neither answer may get in first.
      refresh().flush([winter]);
      const late = refresh();
      save.flush(renamed);
      flushEvent(1);
      late.flush([nebula, winter]);
      await fixture.whenStable();

      expect(names()).toEqual(['Own name', 'Winter Warmup CTF']);
      expect(notice()).toBeUndefined();
    });

    it('changes and shows nothing when the events cannot be read', async () => {
      refresh().flush({}, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();

      expect(names()).toHaveLength(2);
      expect(alert()).toBeUndefined();
      expect(notice()).toBeUndefined();
    });
  });

  it('shows the activity feed and no loading text once everything has arrived', () => {
    expect(el.querySelector('app-activity-panel')?.textContent).toContain(
      'Sheldon solved Cookie Monster (+100 points)',
    );
    expect(el.querySelector('.loading')).toBeNull();
  });

  it('shows what needs attention as the first panel', () => {
    const first = el.querySelector('.insights')!.firstElementChild!;

    // The panels are wrapped in a collapsible section now, so the first child is that section.
    expect(first.querySelector('app-attention-panel')).not.toBeNull();
    expect(first.id).toBe('panel-attention');
    expect(first.textContent).toContain('Maya is 2 h over capacity.');
  });

  it('starts with a skip link that moves the focus to the board, past the banner', () => {
    // Focus only works on elements that are in the page.
    document.body.appendChild(el);
    const first = el.querySelector<HTMLElement>('a[href], button, input, select, [tabindex]')!;

    expect(first.textContent).toBe('Skip to the board');
    first.click();

    expect(document.activeElement).toBe(el.querySelector('.board'));
    expect(el.querySelector('header + main')).not.toBeNull();
    el.remove();
  });

  it('tells the assistant who "I am" is', async () => {
    const line = () => el.querySelector('app-assistant-panel .asking')?.textContent?.trim();
    expect(line()).toBe('Set "I am" to ask about your own work.');

    change('.me-picker', 'Maya');
    await fixture.whenStable();

    expect(line()).toBe('Asking as Maya.');
  });

  describe('my work', () => {
    const panel = () => el.querySelector('app-my-work-panel');

    it('is not there while "I am" is not set', () => {
      expect(panel()).toBeNull();
      expect(el.querySelector('#panel-mine')).toBeNull();
    });

    it('is the first panel under the board once I said who I am', async () => {
      change('.me-picker', 'Maya');
      await fixture.whenStable();

      expect(el.querySelector('.insights')!.firstElementChild!.id).toBe('panel-mine');
      expect(panel()?.textContent).toContain('Padding Oracle');
    });

    it('focuses the card of a challenge, also when the filter hid it', async () => {
      // Keyboard focus only works for elements that are in the page.
      document.body.appendChild(el);
      change('.me-picker', 'Maya');
      const search = el.querySelector<HTMLInputElement>('app-board-filter .search')!;
      search.value = 'baby';
      search.dispatchEvent(new Event('input'));
      await fixture.whenStable();

      panel()!.querySelector<HTMLButtonElement>('.plate button')!.click();
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));

      expect(document.activeElement?.getAttribute('data-id')).toBe('4');
      el.remove();
    });

    it('saves me as the assignee with "Assign to me"', async () => {
      change('.me-picker', 'Maya');
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush({
        suggestions: [
          {
            challengeId: 3,
            challenge: 'Stack Smash',
            player: 'Maya',
            points: 300,
            estimateHours: 1,
            reason: 'Maya has the most time left (6 h).',
          },
        ],
        leftOver: [],
      });
      await fixture.whenStable();

      panel()!.querySelector<HTMLButtonElement>('.suggested button')!.click();

      const request = http.expectOne('/api/challenges/3');
      expect(request.request.body).toEqual({ assignee: 'Maya' });
      // The refusal keeps this test to the request; a saved change is covered above.
      request.flush({}, { status: 400, statusText: 'Bad Request' });
    });
  });

  it('assigns a suggested player, and ignores a challenge that is gone', async () => {
    // The last check is about a running event, so do not depend on today's date.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2027-01-16T10:00:00Z'));
    onTestFinished(() => void vi.useRealTimers());
    const flushNumbers = (plan: Plan) => {
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(plan);
    };
    const suggested = (challengeId: number, name: string) => ({
      challengeId,
      challenge: name,
      player: 'Maya',
      points: 300,
      estimateHours: 1,
      reason: 'Maya has the most time left (6 h).',
    });
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
    flushNumbers({
      suggestions: [suggested(3, 'Stack Smash'), suggested(99, 'Deleted')],
      leftOver: [],
    });
    await fixture.whenStable();
    const buttons = el.querySelectorAll<HTMLButtonElement>('app-plan-panel button');

    buttons[1].click();
    http.expectNone('/api/challenges/99');

    buttons[0].click();
    const request = http.expectOne('/api/challenges/3');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ assignee: 'Maya' });
    request.flush(challenge(3, 'Stack Smash', { status: 'IN_PROGRESS', assignee: 'Maya' }));
    flushNumbers(noPlan);
    await fixture.whenStable();

    expect(columns()[1]).toContain('Stack Smash');
    expect(el.querySelector('app-plan-panel')?.textContent).toContain(
      'No open challenges to plan.',
    );
  });

  it('says it is loading while the panels of another event are on their way', async () => {
    change('.event-picker', '2');
    await fixture.whenStable();

    expect([...el.querySelectorAll('.loading')].map((p) => p.textContent)).toEqual([
      'Loading challenges…',
      'Loading the numbers…',
    ]);

    http.expectOne('/api/events/2/challenges').flush([]);
    http.expectOne('/api/events/2/capacity').flush(capacity);
    http.expectOne('/api/events/2/progress').flush(progress(0));
    http.expectOne('/api/events/2/game').flush(game);
    http.expectOne('/api/events/2/notes').flush(notes);
    http.expectOne('/api/events/2/activity').flush([]);
    http.expectOne('/api/events/2/attention').flush([]);
    http.expectOne('/api/events/2/plan').flush(noPlan);
    await fixture.whenStable();

    expect(el.querySelector('.loading')).toBeNull();
    expect(el.querySelector('app-activity-panel')?.textContent).toContain(
      'Nothing has happened yet',
    );
  });

  it('filters the board on category, search and my own challenges', async () => {
    const input = (selector: string, value: string) => {
      const control = el.querySelector<HTMLInputElement>(selector)!;
      control.value = value;
      control.dispatchEvent(new Event('input'));
    };
    const titles = () => [...el.querySelectorAll('article h3')].map((h) => h.textContent);

    input('app-board-filter .search', 'baby');
    await fixture.whenStable();
    expect(titles()).toEqual(['Baby RSA']);
    expect(el.querySelector('app-board-filter .count')?.textContent).toBe('Showing 1 of 4');
    // The column headings count what is shown, and an empty column says why it is empty.
    expect(columns()[1]).toContain('In progress (1)');
    expect(columns()[0]).toContain('Nothing matches the filter');
    // The team score is about the whole event, not about the filter.
    expect(el.querySelector('.score')?.textContent).toContain('100');

    el.querySelector<HTMLButtonElement>('app-board-filter .clear')!.click();
    await fixture.whenStable();
    expect(titles()).toHaveLength(4);

    change('.me-picker', 'Maya');
    await fixture.whenStable();
    const mine = el.querySelector<HTMLInputElement>('app-board-filter .mine')!;
    mine.checked = true;
    mine.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(titles()).toEqual(['Padding Oracle']);
    localStorage.removeItem('ctfhub.me');
  });

  describe('a remembered filter', () => {
    const titles = (root: HTMLElement) =>
      [...root.querySelectorAll('article h3')].map((h) => h.textContent);
    const pick = async (selector: string, value: string) => {
      change(selector, value);
      await fixture.whenStable();
    };
    const tick = async (selector: string) => {
      el.querySelector<HTMLInputElement>(selector)!.click();
      await fixture.whenStable();
    };
    const flushEvent = (id: number, list: Challenge[]) => {
      http.expectOne(`/api/events/${id}/challenges`).flush(list);
      http.expectOne(`/api/events/${id}/capacity`).flush(capacity);
      http.expectOne(`/api/events/${id}/progress`).flush(progress(100));
      http.expectOne(`/api/events/${id}/game`).flush(game);
      http.expectOne(`/api/events/${id}/notes`).flush(notes);
      http.expectOne(`/api/events/${id}/activity`).flush(activities);
      http.expectOne(`/api/events/${id}/attention`).flush([]);
      http.expectOne(`/api/events/${id}/plan`).flush(noPlan);
    };

    it('hides the solved cards and says so in the column heading', async () => {
      await tick('app-board-filter .hide-solved');

      expect(titles(el)).not.toContain('Cookie Monster');
      expect(el.querySelector('section[data-status=SOLVED] h2')?.textContent?.trim()).toBe(
        'Solved (0 of 1 shown)',
      );
    });

    it('restores the filter and the sort after a reload', async () => {
      await pick('app-board-filter .assignee', '=Maya');
      await pick('app-board-filter .sort', 'POINTS');

      const again = TestBed.createComponent(App);
      const page = again.nativeElement as HTMLElement;
      http.expectOne('/api/events').flush([
        {
          id: 1,
          name: 'Nebula Nights CTF',
          start: '2027-01-16T09:00:00Z',
          end: '2027-01-17T09:00:00Z',
        },
      ]);
      http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
      flushEvent(1, [
        challenge(2, 'Baby RSA', {}),
        challenge(4, 'Padding Oracle', { assignee: 'Maya' }),
      ]);
      await again.whenStable();

      expect(titles(page)).toEqual(['Padding Oracle']);
      expect(page.querySelector<HTMLSelectElement>('.assignee')!.value).toBe('=Maya');
      expect(page.querySelector<HTMLSelectElement>('.sort')!.value).toBe('POINTS');
    });

    it('keeps a filter of its own for each event', async () => {
      await pick('app-board-filter .category', 'WEB');

      await pick('.event-picker', '2');
      flushEvent(2, [challenge(9, 'Hello Flag', { eventId: 2 })]);
      await fixture.whenStable();
      expect(titles(el)).toEqual(['Hello Flag']);
      await pick('app-board-filter .assignee', 'NOBODY');

      await pick('.event-picker', '1');
      flushEvent(1, [challenge(2, 'Baby RSA', {})]);
      await fixture.whenStable();
      expect(el.querySelector<HTMLSelectElement>('app-board-filter .category')!.value).toBe('WEB');
      expect(el.querySelector<HTMLSelectElement>('app-board-filter .assignee')!.value).toBe('ALL');
    });
  });

  it('shows how much time the event has left', () => {
    // The test event ran in January 2027, long before or after "now" in either direction.
    expect(el.querySelector('app-event-countdown')?.textContent).toMatch(/^(Starts in|Ended)/);
  });

  it('shows the note of a challenge and saves a changed one', async () => {
    const noted = el.querySelector('article[data-id="4"] .notes')!;
    const area = noted.querySelector('textarea')!;
    expect(noted.querySelector('summary')?.textContent).toContain('1 note');
    expect(area.value).toBe('Server rate limits after 50 requests.');
    expect(el.querySelector('article[data-id="3"] .has-note')).toBeNull();

    // Leaving the field unchanged saves nothing.
    area.dispatchEvent(new Event('change'));
    http.expectNone('/api/challenges/4/notes');

    area.value = ' Try the timing side channel. ';
    area.dispatchEvent(new Event('change'));
    const request = http.expectOne('/api/challenges/4/notes');
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ text: 'Try the timing side channel.' });
    request.flush({ challengeId: 4, text: 'Try the timing side channel.' });
    await fixture.whenStable();

    expect(el.querySelector('[aria-live]')?.textContent).toContain(
      'Note for Padding Oracle saved.',
    );

    area.value = '';
    area.dispatchEvent(new Event('change'));
    http.expectOne('/api/challenges/4/notes').flush({ challengeId: 4, text: '' });
    await fixture.whenStable();
    expect(el.querySelector('article[data-id="4"] .has-note')).toBeNull();
  });

  describe('a note a teammate may have changed', () => {
    const url = '/api/events/1/notes/details';
    const by = (author: string, updatedAt: string) => ({
      4: { text: notes[4], author, updatedAt },
    });
    const before = by('Maya', '2027-01-16T10:00:00Z');
    const after = by('Maya', '2027-01-16T11:00:00Z');
    let area: HTMLTextAreaElement;

    /** Sheldon opens the note, starts typing and leaves the field. */
    const edit = async () => {
      change('.me-picker', 'Sheldon');
      const section = el.querySelector<HTMLDetailsElement>('article[data-id="4"] .notes')!;
      // The browser reports the opening a moment later.
      const opened = new Promise((done) =>
        section.addEventListener('toggle', done, { once: true }),
      );
      section.open = true;
      await opened;
      http.expectOne(url).flush(before);
      await fixture.whenStable();
      area = section.querySelector('textarea')!;
      area.dispatchEvent(new Event('focus'));
      area.value = 'My text';
      area.dispatchEvent(new Event('change'));
    };

    /** Takes the save and the reload of the details that follows it. */
    const expectSave = () => {
      const request = http.expectOne('/api/challenges/4/notes');
      expect(request.request.body).toEqual({ text: 'My text', author: 'Sheldon' });
      request.flush({ challengeId: 4, text: 'My text' });
      http.expectOne(url).flush(by('Sheldon', '2027-01-16T12:00:00Z'));
    };

    it('is saved without a question when nobody changed it', async () => {
      const ask = vi.spyOn(window, 'confirm');
      await edit();
      http.expectOne(url).flush(before);

      expectSave();
      expect(ask).not.toHaveBeenCalled();
      await fixture.whenStable();
      expect(el.querySelector('article[data-id="4"] .notes-changed')?.textContent).toContain(
        'Last changed by Sheldon at',
      );
      ask.mockRestore();
    });

    it('is overwritten after OK', async () => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
      await edit();
      http.expectOne(url).flush(after);

      expect(ask).toHaveBeenCalledExactlyOnceWith(
        expect.stringMatching(/^Maya changed this note at .*Overwrite it with your text\?$/),
      );
      expectSave();
      ask.mockRestore();
    });

    it('keeps the typed text unsaved after Cancel', async () => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
      await edit();
      http.expectOne(url).flush(after);
      await fixture.whenStable();

      http.expectNone('/api/challenges/4/notes');
      expect(area.value).toBe('My text');
      expect(el.querySelector('article[data-id="4"] .notes-hint')?.textContent).toContain(
        'Not saved',
      );
      ask.mockRestore();
    });
  });

  describe('a note that could not be saved', () => {
    const url = '/api/challenges/4/notes';
    const lost = { status: 500, statusText: 'Server Error' };
    const card = () => el.querySelector<HTMLElement>('article[data-id="4"]')!;
    const area = () => card().querySelector('textarea')!;
    const hint = () => card().querySelector('.notes-hint')?.textContent;
    const type = (text: string) => {
      area().value = text;
      area().dispatchEvent(new Event('change'));
    };
    const leave = () => area().dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    const fail = async (text = 'My text') => {
      type(text);
      http.expectOne(url).flush('broken', lost);
      await fixture.whenStable();
    };
    const succeed = async (text: string) => {
      const request = http.expectOne(url);
      expect(request.request.body).toEqual({ text });
      request.flush({ challengeId: 4, text });
      await fixture.whenStable();
    };

    it('stays in the field when the card is rebuilt, and after a refresh', async () => {
      await fail();
      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Padding Oracle: could not save the note; the text is still in the field',
      );
      const before = card();

      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http
        .expectOne('/api/events/1/challenges')
        .flush([challenge(4, 'Padding Oracle', { status: 'OPEN' })]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush(attention);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await fixture.whenStable();

      expect(card()).not.toBe(before);
      expect(area().value).toBe('My text');
      expect(hint()).toContain('Not saved');
    });

    it('has a hint of its own until the save succeeds', async () => {
      const page = fixture.componentInstance;
      expect(page['draftHintFor'](4)).toBeUndefined();
      await fail();
      expect(page['draftHintFor'](4)).toBe(
        'Not saved yet. Change the note or leave the field to try again.',
      );
      expect(page['draftHintFor'](2)).toBeUndefined();

      leave();
      await succeed('My text');
      expect(page['draftHintFor'](4)).toBeUndefined();
    });

    it('is sent again when the field is left without a change, until it is saved', async () => {
      await fail();

      leave();
      http.expectOne(url).flush('broken', lost);
      await fixture.whenStable();
      leave();
      await succeed('My text');

      expect(area().value).toBe('My text');
      expect(hint()).toContain('Saved when you leave the field.');
      // afterEach verifies that nothing more is sent.
      leave();
    });

    it('is sent once when the text was changed before leaving', async () => {
      await fail();

      type('Better text');
      leave();
      await succeed('Better text');

      expect(area().value).toBe('Better text');
      expect(hint()).toContain('Saved when you leave the field.');
    });

    it('is discarded when the saved note is typed back', async () => {
      await fail();

      type(notes[4]);
      leave();
      await fixture.whenStable();

      expect(area().value).toBe(notes[4]);
      expect(hint()).toContain('Saved when you leave the field.');
    });

    it('does not replace what is being typed when the refusal arrives', async () => {
      document.body.append(el);
      type('My text');
      area().focus();
      area().value = 'My text and more';
      http.expectOne(url).flush('broken', lost);
      await fixture.whenStable();

      expect(area().value).toBe('My text and more');
      el.remove();
    });

    it('is not brought back by an older save that fails after a newer one', async () => {
      type('First');
      const first = http.expectOne(url);
      type('Second');
      await succeed('Second');
      first.flush('broken', lost);
      await fixture.whenStable();

      expect(area().value).toBe('Second');
      expect(hint()).toContain('Saved when you leave the field.');
    });
  });

  describe('a hub without any event', () => {
    const gone = { status: 404, statusText: 'Not Found' };
    const added = {
      id: 3,
      name: 'Spring CTF',
      start: '2027-03-01T09:00:00Z',
      end: '2027-03-02T09:00:00Z',
    };
    let page: ComponentFixture<App>;
    let root: HTMLElement;
    const block = () => root.querySelector('.no-event')?.textContent?.replace(/\s+/g, ' ').trim();
    const links = () =>
      [...root.querySelectorAll('nav[aria-label="Panels"] a')].map((a) => a.textContent?.trim());

    const open = async () => {
      page = TestBed.createComponent(App);
      root = page.nativeElement as HTMLElement;
      http.expectOne('/api/events').flush([]);
      http.expectOne('/api/players').flush([]);
      await page.whenStable();
    };
    const openAdded = async () => {
      http.expectOne('/api/events/3/challenges').flush([]);
      http.expectOne('/api/events/3/capacity').flush(capacity);
      http.expectOne('/api/events/3/progress').flush(progress(0));
      http.expectOne('/api/events/3/game').flush(game);
      http.expectOne('/api/events/3/notes').flush({});
      http.expectOne('/api/events/3/activity').flush([]);
      http.expectOne('/api/events/3/attention').flush([]);
      http.expectOne('/api/events/3/plan').flush(noPlan);
      await page.whenStable();
    };
    const fill = (name: string, value: string) =>
      (root.querySelector<HTMLInputElement>(`app-admin-panel [name=${name}]`)!.value = value);
    const submit = async (field: string) => {
      root
        .querySelector<HTMLInputElement>(`app-admin-panel [name=${field}]`)!
        .closest('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await new Promise((done) => setTimeout(done));
      await page.whenStable();
    };

    it('says so instead of loading, and points at Admin mode', async () => {
      await open();

      expect(block()).toBe('There is no event yet. Switch on Admin mode to add one.');
      // Plain text in the main landmark, nothing that interrupts.
      expect(root.querySelector('main .no-event')!.closest('[role]')).toBeNull();
      expect(root.querySelector('[role=alert]')).toBeNull();
      expect(root.querySelector('.loading')).toBeNull();
      expect(root.querySelector('.event-picker')!.closest('label')!.hidden).toBe(true);
      expect(root.querySelector('.board')).toBeNull();
      expect(root.querySelector('app-board-filter')).toBeNull();
      expect(root.querySelector('app-panel-section')).toBeNull();
      expect(root.querySelector('nav[aria-label="Panels"]')).toBeNull();
      expect(root.querySelector('.dates, app-event-countdown, .skip-link')).toBeNull();
      expect(root.querySelector('app-pinned-message')?.textContent?.trim()).toBe('');
    });

    it('adds the first event from the admin panel and opens it', async () => {
      localStorage.setItem('ctfhub.admin', 'on');
      await open();
      expect(block()).toBe(
        'There is no event yet. Add one with “Add an event” in the Admin panel below.',
      );
      expect(links()).toEqual(['Admin']);

      fill('eventName', added.name);
      fill('start', '2027-03-01T10:00');
      fill('end', '2027-03-02T10:00');
      await submit('eventName');
      http.expectOne('/api/events').flush(added);
      await openAdded();

      expect(block()).toBeUndefined();
      expect(root.querySelector<HTMLSelectElement>('.event-picker')!.value).toBe('3');
      expect(root.querySelector('.board')).not.toBeNull();
    });

    it('keeps a challenge that has no event to go to, and says why', async () => {
      localStorage.setItem('ctfhub.admin', 'on');
      await open();

      fill('name', 'Too early');
      await submit('name');

      expect(root.querySelector('[role=alert]')?.textContent).toContain('Add an event first');
      expect(root.querySelector<HTMLInputElement>('app-admin-panel [name=name]')!.value).toBe(
        'Too early',
      );
    });

    it('opens an event that was added elsewhere by itself', async () => {
      await open();

      page.componentInstance.refresh();
      http.expectOne('/api/events').flush([added]);
      await openAdded();

      expect(block()).toBeUndefined();
      expect(root.querySelector<HTMLSelectElement>('.event-picker')!.value).toBe('3');
    });

    it('takes over when the last event goes, and keeps the focus in the page', async () => {
      document.body.append(el);
      el.querySelector<HTMLElement>('article[data-id="3"]')!.focus();

      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush({}, gone);
      http.match((request) => request.url.startsWith('/api/events/1/'));
      http.expectOne('/api/events').flush([]);
      await fixture.whenStable();

      expect(el.querySelector('.no-event')).not.toBeNull();
      expect(el.querySelector('app-page-notice')?.textContent).toContain(
        'Nebula Nights CTF was deleted.',
      );
      expect(el.querySelector('.loading')).toBeNull();
      expect(el.querySelector('app-panel-section')).toBeNull();
      expect(document.activeElement).toBe(el.querySelector('.notices'));
      el.remove();
    });

    it('takes over after a loaded file without events', async () => {
      fixture.componentInstance['loadEvents']();
      http.expectOne('/api/players').flush([]);
      http.expectOne('/api/events').flush([]);
      await fixture.whenStable();

      expect(el.querySelector('.no-event')).not.toBeNull();
      expect(el.querySelector('article')).toBeNull();
      expect(el.querySelector('.loading')).toBeNull();
    });
  });

  describe('the event on screen was deleted elsewhere', () => {
    const paths = [
      'capacity',
      'progress',
      'game',
      'notes',
      'activity',
      'attention',
      'plan',
      'pin',
      'timers',
      'notes/details',
    ];

    it.each(paths.filter((path) => path !== 'pin' && path !== 'timers'))(
      'asks for the events and shows no error for a 404 on %s',
      async (path) => {
        if (path === 'notes/details') {
          fixture.componentInstance['showNoteDetails']();
        } else {
          fixture.componentInstance['loadNumbers'](1);
          http
            .match((request) => !request.url.endsWith(`/api/events/1/${path}`))
            .forEach((request) => expect(request.request.method).toBe('GET'));
        }
        http
          .expectOne(`/api/events/1/${path}`)
          .flush('gone', { status: 404, statusText: 'Not Found' });
        await fixture.whenStable();

        // afterEach verifies that it was asked once.
        http.expectOne('/api/events').flush(fixture.componentInstance['events']());
        expect(el.querySelector('app-panel-failure')).toBeNull();
        expect(el.querySelector('[role=alert]')).toBeNull();
      },
    );

    it('asks once when all panels answer 404 together', async () => {
      change('.event-picker', '2');
      for (const path of ['challenges', ...paths.filter((p) => !/pin|timers|details/.test(p))]) {
        http
          .expectOne(`/api/events/2/${path}`)
          .flush('gone', { status: 404, statusText: 'Not Found' });
      }
      await fixture.whenStable();

      http.expectOne('/api/events').flush([]);
      await fixture.whenStable();
      expect(el.querySelector('app-panel-failure')).toBeNull();
      expect(el.querySelector('[role=alert]')).toBeNull();
    });
  });

  it('switches to the light theme and remembers the choice', async () => {
    expect(document.documentElement.dataset['theme']).toBe('dark');

    const toggle = [...el.querySelectorAll<HTMLLabelElement>('.admin-toggle')]
      .find((label) => label.textContent?.includes('Light theme'))!
      .querySelector('input')!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem('ctfhub.theme')).toBe('light');
  });

  it('says so when the backend cannot be reached', async () => {
    change('.event-picker', '2');

    http.expectOne('/api/events/2/challenges').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/capacity').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/progress').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/game').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/notes').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/activity').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/attention').error(new ProgressEvent('error'));
    http.expectOne('/api/events/2/plan').error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(el.querySelector('[role=alert]')?.textContent).toContain('Is the backend running?');
    expect(el.textContent).not.toContain('Loading challenges');

    // The message stays in view while scrolling, so it can be put away by hand.
    el.querySelector<HTMLButtonElement>('[role=alert] .dismiss')!.click();
    await fixture.whenStable();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  describe('a backend that is away', () => {
    const lost = () => new ProgressEvent('error');
    const banner = () => el.querySelector('.offline')?.textContent?.replace(/\s+/g, ' ').trim();
    const announced = () => el.querySelector('[aria-live=polite]')?.textContent;

    /** A refresh where the board does not arrive but the panels still do. */
    const loseBoard = async () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').error(lost());
      flushPanels();
      await fixture.whenStable();
    };
    const flushPanels = () => {
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
    };

    /** A second page, opened while the backend does not answer. */
    const openWithoutBackend = async () => {
      const page = TestBed.createComponent(App);
      http.expectOne('/api/events').error(lost());
      http.expectOne('/api/players').error(lost());
      await page.whenStable();
      return { page, root: page.nativeElement as HTMLElement };
    };
    const answerStart = async (page: ComponentFixture<App>) => {
      http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
      http
        .expectOne('/api/events')
        .flush([
          { id: 1, name: 'Back CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' },
        ]);
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      flushPanels();
      await page.whenStable();
    };

    it('shows one state when the first load fails, and "Try again" loads the page', async () => {
      const { page, root } = await openWithoutBackend();

      expect(root.querySelector('.unreachable h2')?.textContent).toBe('Cannot reach the backend');
      expect(root.querySelector('[role=alert]')).toBeNull();
      expect(root.querySelector('.loading')).toBeNull();

      root.querySelector<HTMLButtonElement>('button.retry')!.click();
      await answerStart(page);

      expect(root.querySelector('.unreachable')).toBeNull();
      expect(root.querySelector('[role=alert]')).toBeNull();
      expect(root.querySelector('article h3')?.textContent).toBe('Stack Smash');
    });

    it('retries the first load by itself every 10 seconds', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      try {
        const { page, root } = await openWithoutBackend();

        vi.advanceTimersByTime(10_000);
        await answerStart(page);

        expect(root.querySelector('.unreachable')).toBeNull();
        expect(root.querySelector('article h3')?.textContent).toBe('Stack Smash');
        page.destroy();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the board with an offline banner and does not repeat the error', async () => {
      await loseBoard();

      expect(banner()).toMatch(
        /^Offline: showing the board as of \d\d:\d\d\. Changes cannot be saved\.$/,
      );
      expect(el.querySelector('.offline')?.closest('[role=status]')).not.toBeNull();
      expect(columns()[0]).toContain('Stack Smash');

      el.querySelector<HTMLButtonElement>('[role=alert] .dismiss')!.click();
      await loseBoard();

      expect(banner()).toContain('Offline');
      expect(el.querySelector('[role=alert]')).toBeNull();
    });

    it('also goes offline when a proxy answers that the backend is away', async () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http
        .expectOne('/api/events/1/challenges')
        .flush('Bad Gateway', { status: 502, statusText: 'Bad Gateway' });
      flushPanels();
      await fixture.whenStable();

      expect(banner()).toContain('Offline');
      expect(columns()[0]).toContain('Stack Smash');
    });

    it('removes the banner and says so when the backend is back', async () => {
      await loseBoard();

      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      flushPanels();
      await fixture.whenStable();

      expect(banner()).toBeUndefined();
      expect(el.querySelector('[role=alert]')).toBeNull();
      expect(announced()).toBe('Back online.');
    });

    it('goes offline when a save gets no answer, and says which change was lost', async () => {
      change('section:nth-of-type(1) .status', 'SOLVED');
      http.expectOne('/api/challenges/3').error(lost());
      await fixture.whenStable();

      expect(banner()).toContain('Offline');
      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Stack Smash: could not save the change',
      );
    });

    it('shows no banner when the server refuses a save', async () => {
      change('section:nth-of-type(1) .status', 'SOLVED');
      http
        .expectOne('/api/challenges/3')
        .flush({ detail: 'Pick an assignee first' }, { status: 400, statusText: 'Bad Request' });
      await fixture.whenStable();

      expect(banner()).toBeUndefined();
      expect(el.querySelector('[role=alert]')?.textContent).toContain(
        'Stack Smash: Pick an assignee first',
      );
    });
  });

  describe('notes the server cannot give', () => {
    const fail = { status: 500, statusText: 'Server Error' };
    const alert = () => el.querySelector('[role=alert] span')?.textContent;

    it('says it is the notes, not the board', async () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush('boom', fail);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await fixture.whenStable();

      expect(alert()).toBe(
        'Could not load the notes. The board still works; reload the page to try again.',
      );
    });

    it('says the same for the note details', async () => {
      const section = el.querySelector<HTMLDetailsElement>('article[data-id="4"] .notes')!;
      const opened = new Promise((done) =>
        section.addEventListener('toggle', done, { once: true }),
      );
      section.open = true;
      await opened;
      http.expectOne('/api/events/1/notes/details').flush('boom', fail);
      await fixture.whenStable();

      expect(alert()).toContain('Could not load the notes.');
    });
  });

  describe('a browser that refuses all storage', () => {
    const refuse = () => {
      throw new Error('refused');
    };
    const refusing = {
      getItem: refuse,
      setItem: refuse,
      removeItem: refuse,
      clear: refuse,
      key: refuse,
    };

    afterEach(() => vi.unstubAllGlobals());

    it('still shows the board and keeps every choice for this page view', async () => {
      const errors = vi.spyOn(console, 'error');
      vi.stubGlobal('localStorage', refusing);
      vi.stubGlobal('sessionStorage', refusing);
      const page = TestBed.createComponent(App);
      const root = page.nativeElement as HTMLElement;
      http.expectOne('/api/events').flush([
        {
          id: 1,
          name: 'Nebula Nights CTF',
          start: '2027-01-16T09:00:00Z',
          end: '2027-01-17T09:00:00Z',
        },
      ]);
      http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
      http
        .expectOne('/api/events/1/challenges')
        .flush([
          challenge(3, 'Stack Smash', { points: 300 }),
          challenge(1, 'Cookie Monster', { status: 'SOLVED' }),
        ]);
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(game);
      http.expectOne('/api/events/1/notes').flush({});
      http.expectOne('/api/events/1/activity').flush([]);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
      await page.whenStable();
      const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
      const act = async (selector: string, value?: string, type = 'change') => {
        const control = find<HTMLInputElement>(selector);
        if (value === undefined) {
          control.click();
        } else {
          control.value = value;
          control.dispatchEvent(new Event(type));
        }
        await page.whenStable();
      };

      expect(root.textContent).toContain('Stack Smash');

      await act('.me-picker', 'Maya');
      expect(find<HTMLSelectElement>('.me-picker').value).toBe('Maya');

      await act('#panel-capacity button');
      expect(find('#panel-capacity-content').hidden).toBe(true);

      await act('.admin-toggle ~ .admin-toggle input');
      expect(document.documentElement.dataset['theme']).toBe('light');

      await act('.search', 'nothing like this', 'input');
      expect(root.textContent).not.toContain('Stack Smash');
      await act('.search', '', 'input');

      // The server keeps the timer, so a refusing browser makes no difference.
      await act('.timer-toggle');
      http
        .expectOne('/api/challenges/3/timer')
        .flush({ player: 'Maya', startedAt: new Date().toISOString() });
      await page.whenStable();
      expect(find('.timer-toggle').textContent).toContain('Stop timer');
      await act('.timer-toggle');
      http
        .expectOne('/api/challenges/3/timer?count=true&maxHours=8')
        .flush({ challenge: challenge(3, 'Stack Smash', { status: 'OPEN' }), added: 0 });
      await page.whenStable();
      expect(find('.timer-toggle').textContent).toContain('Start timer');

      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
      page.destroy();
    });
  });

  describe('getting started', () => {
    const welcome = () => el.querySelector('app-getting-started');
    const click = async (root: HTMLElement, selector: string) => {
      root.querySelector<HTMLButtonElement>(selector)!.click();
      await fixture.whenStable();
    };

    /** The page as a new visit would build it, with what the browser remembers by now. */
    const visitAgain = async () => {
      const page = TestBed.createComponent(App);
      http.expectOne('/api/events').flush([]);
      http.expectOne('/api/players').flush([]);
      await page.whenStable();
      return page.nativeElement as HTMLElement;
    };

    // Focus only works on elements that are in the document.
    beforeEach(() => document.body.append(el));
    afterEach(() => el.remove());

    it('shows on a first visit, between the header controls and the board filter', () => {
      const follows = (a: string, b: string) =>
        el.querySelector(a)!.compareDocumentPosition(el.querySelector(b)!) &
        Node.DOCUMENT_POSITION_FOLLOWING;
      expect(follows('.event', 'app-getting-started')).toBeTruthy();
      expect(follows('app-getting-started', 'app-board-filter')).toBeTruthy();
      expect(welcome()?.textContent).toContain('Getting started');
      expect(document.activeElement).toBe(document.body);
    });

    it('stays away after Dismiss, also on the next visit', async () => {
      await click(el, '.close-welcome');

      expect(welcome()).toBeNull();
      expect(localStorage.getItem('ctfhub.welcome')).toBe('1');
      expect(document.activeElement).toBe(el.querySelector('.help-button'));
      expect((await visitAgain()).querySelector('app-getting-started')).toBeNull();
    });

    it('moves the focus to "I am" for "Choose your name"', async () => {
      await click(el, '.choose-name');

      expect(document.activeElement).toBe(el.querySelector('.me-picker'));
    });

    it('opens the shortcuts, and comes back from there', async () => {
      await click(el, '.close-welcome');
      await click(el, '.help-button');
      await click(el, '.show-welcome');

      expect(welcome()).not.toBeNull();
      expect(el.querySelector('.help')).toBeNull();
      expect(localStorage.getItem('ctfhub.welcome')).toBeNull();
    });

    it('opens the existing shortcuts dialog from the card', async () => {
      await click(el, '.show-shortcuts');

      expect(el.querySelector('.help [id=help-title]')).not.toBeNull();
    });

    it('still shows, and can be dismissed, when storage throws for it', async () => {
      const real = {
        get: Storage.prototype.getItem,
        set: Storage.prototype.setItem,
      };
      const refuse = (key: string) => {
        if (key === 'ctfhub.welcome') {
          throw new Error('refused');
        }
      };
      const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
        this: Storage,
        key: string,
      ) {
        refuse(key);
        return real.get.call(this, key);
      });
      const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
        this: Storage,
        key: string,
        value: string,
      ) {
        refuse(key);
        real.set.call(this, key, value);
      });
      try {
        const root = await visitAgain();
        expect(root.querySelector('app-getting-started')).not.toBeNull();

        await click(root, '.close-welcome');
        expect(root.querySelector('app-getting-started')).toBeNull();
      } finally {
        get.mockRestore();
        set.mockRestore();
      }
    });
  });

  describe('polish', () => {
    const press = (key: string) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    /** The title of the card that has the keyboard focus; undefined when no card has it. */
    const focusedCard = () =>
      document.activeElement?.closest('article')?.querySelector('h3')?.textContent;
    const solved = challenge(2, 'Baby RSA', {
      points: 200,
      status: 'SOLVED',
      assignee: 'Sheldon',
      solvedAt: '2027-01-16T12:00:00Z',
    });
    const flushNumbers = () => {
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(300));
      http.expectOne('/api/events/1/game').flush(gameAfterSolve);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
    };

    beforeEach(() => {
      // Keyboard focus only works for elements that are in the page.
      document.body.appendChild(el);
    });
    afterEach(() => el.remove());

    it('gives every card its category as a data attribute for the color', () => {
      const card = el.querySelector('app-challenge-card article')!;

      expect(card.getAttribute('data-category')).toBe('MISC');
      expect(card.getAttribute('tabindex')).toBe('0');
      expect(card.querySelector('.icon')?.getAttribute('src')).toBe('art/cat-misc.png');
      // The icon is decoration, so screen readers skip it and read the category name.
      expect(card.querySelector('.icon')?.getAttribute('alt')).toBe('');
      expect(card.querySelector('.category')?.textContent).toContain('MISC');
    });

    it('walks the cards with j and k', () => {
      press('j');
      expect(focusedCard()).toBe('Stack Smash');
      press('j');
      expect(focusedCard()).toBe('Baby RSA');
      press('k');
      expect(focusedCard()).toBe('Stack Smash');
      press('k');
      expect(focusedCard()).toBe('Stack Smash');
    });

    it('solves the focused card with s, celebrates it and says so for screen readers', async () => {
      press('j');
      press('j');
      press('s');

      const request = http.expectOne('/api/challenges/2');
      expect(request.request.body.status).toBe('SOLVED');
      request.flush(solved);
      flushNumbers();
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));

      const card = el.querySelector('article[data-id="2"]')!;
      expect(card.classList).toContain('celebrate');
      expect(card.querySelector('.burst')).toBeNull();
      expect(el.querySelector('[aria-live=polite].visually-hidden')?.textContent).toBe(
        'Baby RSA solved, plus 200 points.',
      );
      // The card moved to another column, and the focus moved with it.
      expect(focusedCard()).toBe('Baby RSA');
    });

    it('throws confetti for a first blood', async () => {
      el.querySelector<HTMLElement>('article[data-id="1"]')!.focus();
      press('b');

      const request = http.expectOne('/api/challenges/1');
      expect(request.request.body.firstBlood).toBe(true);
      request.flush(
        challenge(1, 'Cookie Monster', { status: 'SOLVED', assignee: 'Sheldon', firstBlood: true }),
      );
      flushNumbers();
      await fixture.whenStable();

      expect(el.querySelectorAll('article[data-id="1"] .burst i')).toHaveLength(12);
      expect(el.querySelector('[aria-live=polite].visually-hidden')?.textContent).toBe(
        'First blood on Cookie Monster!',
      );
    });

    it('assigns the focused card to me once I said who I am', async () => {
      el.querySelector<HTMLElement>('article[data-id="3"]')!.focus();
      press('m');
      await fixture.whenStable();
      expect(el.querySelector('[role=alert]')?.textContent).toContain('Pick who you are');

      change('.me-picker', 'Maya');
      expect(localStorage.getItem('ctfhub.me')).toBe('Maya');
      el.querySelector<HTMLElement>('article[data-id="3"]')!.focus();
      press('m');

      const request = http.expectOne('/api/challenges/3');
      expect(request.request.body).toEqual({ assignee: 'Maya' });
      request.flush(challenge(3, 'Stack Smash', { status: 'IN_PROGRESS', assignee: 'Maya' }));
      flushNumbers();
    });

    it('does not act on keys typed in a field', () => {
      el.querySelector<HTMLInputElement>('article[data-id="2"] .hours')!.focus();
      press('s');

      http.expectNone('/api/challenges/2');
    });

    it('opens the help with ?, closes it with Escape and can switch the shortcuts off', async () => {
      press('?');
      await fixture.whenStable();

      const help = el.querySelector('.help')!;
      expect(help.getAttribute('role')).toBe('dialog');
      expect(help.textContent).toContain('Set the focused card to solved');

      const toggle = help.querySelector<HTMLInputElement>('.shortcuts-toggle')!;
      toggle.checked = false;
      toggle.dispatchEvent(new Event('change'));
      press('Escape');
      await fixture.whenStable();
      expect(el.querySelector('.help')).toBeNull();

      (document.activeElement as HTMLElement | null)?.blur();
      press('j');
      expect(focusedCard()).toBeUndefined();
      expect(localStorage.getItem('ctfhub.shortcuts')).toBe('off');
    });

    it('jumps to the assistant with /', () => {
      press('/');

      expect(document.activeElement?.id).toBe('assistant-question');
    });
  });

  describe('undo of the last change', () => {
    const before = challenge(2, 'Baby RSA', {
      points: 200,
      status: 'IN_PROGRESS',
      assignee: 'Sheldon',
    });
    const solved = challenge(2, 'Baby RSA', {
      points: 200,
      status: 'SOLVED',
      assignee: 'Sheldon',
      solvedAt: '2027-01-16T12:00:00Z',
    });
    const bar = () => el.querySelector('app-undo-bar .text')?.textContent;
    const announced = () => el.querySelector('[aria-live=polite]')?.textContent;
    const undoButton = () => el.querySelector<HTMLButtonElement>('app-undo-bar .undo');
    const press = (key: string) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

    const flushNumbers = (after: Game = game) => {
      http.expectOne('/api/events/1/capacity').flush(capacity);
      http.expectOne('/api/events/1/progress').flush(progress(100));
      http.expectOne('/api/events/1/game').flush(after);
      http.expectOne('/api/events/1/notes').flush(notes);
      http.expectOne('/api/events/1/activity').flush(activities);
      http.expectOne('/api/events/1/attention').flush([]);
      http.expectOne('/api/events/1/plan').flush(noPlan);
    };
    /** Answers the save of a card, and everything that is asked again after it. */
    const answer = (saved: Challenge, after?: Game) => {
      http.expectOne(`/api/challenges/${saved.id}`).flush(saved);
      flushNumbers(after);
      fixture.detectChanges();
    };
    const solve = () => {
      change('article[data-id="2"] .status', 'SOLVED');
      answer(solved, gameAfterSolve);
    };
    const wait = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };

    beforeEach(() => {
      // Only the timeouts of the page; Angular still renders when the test asks for it.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      document.body.appendChild(el);
    });
    afterEach(() => {
      el.remove();
      vi.useRealTimers();
    });

    it('shows what changed, sends the previous values back and says "Undone."', () => {
      expect(el.querySelector('app-undo-bar')).toBeNull();
      solve();

      expect(bar()).toBe('Baby RSA set to Solved.');
      // The solve has its own announcement, and the bar adds no second one.
      expect(announced()).toBe('Baby RSA solved, plus 200 points.');
      expect(el.querySelector('app-undo-bar [role], app-undo-bar[role]')).toBeNull();

      undoButton()!.click();
      const request = http.expectOne('/api/challenges/2');
      expect(request.request.method).toBe('PATCH');
      expect(request.request.body).toEqual({ status: 'IN_PROGRESS' });
      request.flush(before);
      flushNumbers();
      fixture.detectChanges();

      expect(columns()[1]).toContain('Baby RSA');
      expect(bar()).toBe('Undone.');
      expect(announced()).toBe('Undone.');
      expect(undoButton()).toBeNull();
      wait(4000);
      expect(el.querySelector('app-undo-bar')).toBeNull();
    });

    it('announces a change that nothing else speaks', () => {
      change('article[data-id="2"] .status', 'STUCK');
      answer({ ...before, status: 'STUCK' });

      expect(announced()).toBe('Baby RSA set to Stuck.');
    });

    it('goes after 15 seconds, or when dismissed', () => {
      solve();
      wait(14_999);
      expect(bar()).toBe('Baby RSA set to Solved.');
      wait(1);
      expect(el.querySelector('app-undo-bar')).toBeNull();

      change('article[data-id="2"] .status', 'STUCK');
      answer({ ...before, status: 'STUCK' });
      el.querySelector<HTMLButtonElement>('app-undo-bar .close')!.click();
      fixture.detectChanges();
      expect(el.querySelector('app-undo-bar')).toBeNull();
    });

    it('keeps one step: a second change replaces the first and gets its own 15 seconds', () => {
      solve();
      wait(10_000);
      change('article[data-id="3"] .status', 'STUCK');
      answer(challenge(3, 'Stack Smash', { points: 300, status: 'STUCK' }));
      wait(10_000);

      expect(bar()).toBe('Stack Smash set to Stuck.');
      undoButton()!.click();
      const request = http.expectOne('/api/challenges/3');
      expect(request.request.body.status).toBe('OPEN');
      request.flush(challenge(3, 'Stack Smash', { points: 300 }));
      flushNumbers();
    });

    it('takes the change back with z, but not while a field has the focus', () => {
      solve();
      el.querySelector<HTMLInputElement>('article[data-id="2"] .hours')!.focus();
      press('z');
      http.expectNone('/api/challenges/2');

      el.querySelector<HTMLElement>('article[data-id="2"]')!.focus();
      press('z');
      answer(before);
      wait(0);

      expect(bar()).toBe('Undone.');
      // The card moved back, and the focus moved with it.
      expect(document.activeElement).toBe(el.querySelector('article[data-id="2"]'));
      // There is no undo of the undo.
      press('z');
      http.expectNone('/api/challenges/2');
    });

    it('celebrates nothing when an undo brings a solve back', () => {
      change('article[data-id="1"] .status', 'STUCK');
      answer(challenge(1, 'Cookie Monster', { status: 'STUCK', assignee: 'Sheldon' }));

      undoButton()!.click();
      answer(
        challenge(1, 'Cookie Monster', { status: 'SOLVED', assignee: 'Sheldon' }),
        gameAfterSolve,
      );

      expect(el.querySelector('article[data-id="1"]')!.classList).not.toContain('celebrate');
      expect(el.querySelectorAll('.toast')).toHaveLength(0);
      expect(announced()).toBe('Undone.');
    });

    it('shows the usual error and drops the bar when the server refuses', () => {
      solve();
      undoButton()!.click();
      http
        .expectOne('/api/challenges/2')
        .flush({ detail: 'Unknown player' }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();

      expect(el.querySelector('[role=alert]')?.textContent).toContain('Baby RSA: Unknown player');
      expect(el.querySelector('app-undo-bar')).toBeNull();
    });

    it('forgets the step when another event is picked', () => {
      solve();

      change('.event-picker', '2');
      fixture.detectChanges();

      expect(el.querySelector('app-undo-bar')).toBeNull();
      press('z');
      http.expectNone('/api/challenges/2');
      http.expectOne('/api/events/2/challenges').flush([]);
      http.expectOne('/api/events/2/capacity').flush(capacity);
      http.expectOne('/api/events/2/progress').flush(progress(0));
      http.expectOne('/api/events/2/game').flush(game);
      http.expectOne('/api/events/2/notes').flush({});
      http.expectOne('/api/events/2/activity').flush([]);
      http.expectOne('/api/events/2/attention').flush([]);
      http.expectOne('/api/events/2/plan').flush(noPlan);
    });
  });

  describe('panels under the board', () => {
    const links = () => [...el.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Panels"] a')];
    const content = (key: string) => el.querySelector<HTMLElement>(`#panel-${key}-content`)!;
    const click = (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };

    it('lists only the panels on the page in the jump bar', () => {
      expect(links().map((link) => link.getAttribute('href'))).toEqual(
        [...el.querySelectorAll('app-panel-section')].map((panel) => `#${panel.id}`),
      );
      const titles = links().map((link) => link.textContent);
      expect(titles).toContain('Capacity');
      expect(titles).not.toContain('Summary');
      expect(titles).not.toContain('Admin');
    });

    it('expands a collapsed panel and focuses it when its link is used', () => {
      click('#panel-capacity button');
      expect(content('capacity').hidden).toBe(true);

      click('a[href="#panel-capacity"]');

      expect(content('capacity').hidden).toBe(false);
      expect(document.activeElement?.id).toBe('panel-capacity');
    });

    it('collapses and expands all panels at once and remembers it', () => {
      const hidden = () => links().map((link) => content(link.hash.slice('#panel-'.length)).hidden);

      click('.collapse-all');
      expect(hidden()).not.toContain(false);
      expect(localStorage.getItem('ctfhub.panels')).toContain('"capacity":true');

      click('.expand-all');
      expect(hidden()).not.toContain(true);
      expect(localStorage.getItem('ctfhub.panels')).toBe('{}');
    });

    it('opens a collapsed assistant for the / shortcut', () => {
      click('.collapse-all');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/' }));

      expect(content('assistant').hidden).toBe(false);
      expect(document.activeElement?.id).toBe('assistant-question');
    });
  });

  describe('the history on the cards', () => {
    const history = (id: number) =>
      el.querySelector(`app-challenge-card article[data-id="${id}"] .history`);

    it('puts an entry on the card of its challenge and on no other', () => {
      expect(history(1)!.textContent).toContain('Sheldon solved Cookie Monster');
      expect(history(2)).toBeNull();
      expect(el.querySelectorAll('app-challenge-card .history')).toHaveLength(1);
    });
  });

  describe('a panel that does not load', () => {
    const failure = (key: string) =>
      el.querySelector(`#panel-${key} app-panel-failure span`)?.textContent?.trim();
    const retryButton = (key: string) =>
      el.querySelector<HTMLButtonElement>(`#panel-${key} app-panel-failure button`)!;
    const announced = () => el.querySelector('[aria-live=polite]')?.textContent;

    /** Answers every number of an event; the one named in `failing` with that status. */
    const answerNumbers = (eventId: number, failing = '', status = 500) => {
      const answers: Record<string, object> = {
        capacity,
        progress: progress(100),
        game,
        notes,
        activity: activities,
        attention,
        plan: noPlan,
      };
      for (const [path, body] of Object.entries(answers)) {
        const request = http.expectOne(`/api/events/${eventId}/${path}`);
        if (path === failing) {
          request.flush('broken', { status, statusText: 'Error' });
        } else {
          request.flush(body);
        }
      }
    };
    /** The first load of the second event, with one number failing. */
    const openWithFailure = async (failing: string) => {
      change('.event-picker', '2');
      http.expectOne('/api/events/2/challenges').flush([]);
      answerNumbers(2, failing);
      await fixture.whenStable();
    };
    const refreshWithFailure = async (failing: string, status = 500) => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Stack Smash', {})]);
      answerNumbers(1, failing, status);
      await fixture.whenStable();
    };

    it.each([
      ['capacity', 'capacity', 'app-capacity-panel', 'the capacity'],
      ['progress', 'progress', 'app-burnup-chart', 'the progress'],
      ['leaderboard', 'game', 'app-leaderboard-panel', 'the leaderboard'],
      ['activity', 'activity', 'app-activity-panel', 'the activity'],
      ['attention', 'attention', 'app-attention-panel', 'the attention list'],
      ['plan', 'plan', 'app-plan-panel', 'the plan'],
    ])(
      'says so in the %s panel only and loads just that one again',
      async (key, path, tag, noun) => {
        await openWithFailure(path);

        expect(failure(key)).toBe(`Could not load ${noun}.`);
        expect(retryButton(key).textContent).toBe('Try again');
        expect(el.querySelector(tag)).toBeNull();
        expect(el.querySelectorAll('app-panel-failure')).toHaveLength(1);
        const others = ['capacity', 'progress', 'leaderboard', 'activity', 'attention', 'plan'];
        for (const other of others.filter((name) => name !== key)) {
          expect(el.querySelector(`#panel-${other}`)).not.toBeNull();
        }
        expect(el.querySelector('[role=alert]')).toBeNull();
        expect(el.querySelector('.loading')).toBeNull();
        expect(announced()).toBe(`Could not load ${noun}.`);

        retryButton(key).focus();
        retryButton(key).click();
        const answers: Record<string, object> = {
          capacity,
          progress: progress(100),
          game,
          activity: activities,
          attention,
          plan: noPlan,
        };
        // afterEach verifies that nothing else was asked.
        http.expectOne(`/api/events/2/${path}`).flush(answers[path]);
        await fixture.whenStable();

        expect(el.querySelector('app-panel-failure')).toBeNull();
        expect(el.querySelector(tag)).not.toBeNull();
      },
    );

    it('keeps older numbers when a refresh fails, until a refresh works again', async () => {
      await refreshWithFailure('capacity');

      expect(failure('capacity')).toBe('Could not refresh; showing older numbers.');
      expect(el.querySelector('#panel-capacity app-capacity-panel')?.textContent).toContain('Maya');
      expect(el.querySelector('[role=alert]')).toBeNull();

      await refreshWithFailure('');

      expect(failure('capacity')).toBeUndefined();
      expect(el.querySelector('app-capacity-panel')).not.toBeNull();
    });

    it('announces a failure once, not on every refresh', async () => {
      await refreshWithFailure('activity');
      expect(announced()).toBe('Could not load the activity.');

      fixture.componentInstance['announcement'].set('');
      await refreshWithFailure('activity');

      expect(announced()).toBe('');
    });

    it('forgets the failure when another event is picked', async () => {
      await refreshWithFailure('plan');

      change('.event-picker', '2');
      await fixture.whenStable();
      expect(el.querySelector('app-panel-failure')).toBeNull();

      http.expectOne('/api/events/2/challenges').flush([]);
      answerNumbers(2);
    });

    it('leaves a backend that is away to the offline banner', async () => {
      await refreshWithFailure('game', 502);

      expect(el.querySelector('.offline')).not.toBeNull();
      expect(el.querySelector('app-panel-failure')).toBeNull();
      expect(el.querySelector('[role=alert]')?.textContent).toContain('Is the backend running?');
    });
  });

  describe('answers and changes that cross each other', () => {
    const baby = (extra: Partial<Challenge> = {}) =>
      challenge(2, 'Baby RSA', {
        points: 200,
        status: 'IN_PROGRESS',
        assignee: 'Sheldon',
        ...extra,
      });
    const board = () => http.expectOne('/api/events/1/challenges');
    const flushNumbers = (id = 1, after: Game = game) => {
      http.expectOne(`/api/events/${id}/capacity`).flush(capacity);
      http.expectOne(`/api/events/${id}/progress`).flush(progress(100));
      http.expectOne(`/api/events/${id}/game`).flush(after);
      http.expectOne(`/api/events/${id}/notes`).flush(notes);
      http.expectOne(`/api/events/${id}/activity`).flush([]);
      http.expectOne(`/api/events/${id}/attention`).flush([]);
      http.expectOne(`/api/events/${id}/plan`).flush(noPlan);
    };
    const refresh = () => {
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
    };
    const alert = () => el.querySelector('[role=alert]')?.textContent;
    const pickSecondEvent = () => {
      change('.event-picker', '2');
      http.expectOne('/api/events/2/challenges').flush([]);
      flushNumbers(2);
    };
    const adminOn = async () => {
      el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
      await fixture.whenStable();
    };
    const press = (key: string, repeat = false) =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key, repeat, bubbles: true }),
      );

    beforeEach(() => document.body.append(el));
    afterEach(() => {
      el.remove();
      vi.restoreAllMocks();
    });

    describe('a challenge a teammate deleted', () => {
      const gone = { status: 404, statusText: 'Not Found' };
      const detail = { detail: 'Challenge 2 does not exist.' };
      const card = () => el.querySelector('article[data-id="2"]');
      const notice = () => el.querySelector('app-page-notice')?.textContent;
      const toldAndGone = async () => {
        board().flush([]);
        flushNumbers();
        await fixture.whenStable();
        expect(card()).toBeNull();
        expect(notice()).toContain('"Baby RSA" was deleted by a teammate.');
        expect(alert()).toBeUndefined();
      };

      it('takes the card away on a refused save, and sends nothing that waited', async () => {
        change('article[data-id="2"] .status', 'STUCK');
        change('article[data-id="2"] .status', 'OPEN');
        http.expectOne('/api/challenges/2').flush(detail, gone);
        await fixture.whenStable();
        // At once, without waiting for the board.
        expect(card()).toBeNull();

        await toldAndGone();
      });

      it.each([
        ['timer start', 'startTimer', '/api/challenges/2/timer'],
        ['timer stop', 'stopTimer', '/api/challenges/2/timer?count=true&maxHours=8'],
      ] as const)('does the same for a refused %s', async (_, method, url) => {
        fixture.componentInstance[method](baby());
        http.expectOne(url).flush(detail, gone);

        await toldAndGone();
      });

      it('does the same for a refused note, and drops its draft', async () => {
        fixture.componentInstance['saveNote'](baby(), { text: 'mine', seen: undefined });
        http.expectOne('/api/challenges/2/notes').flush(detail, gone);

        await toldAndGone();
        expect(fixture.componentInstance['drafts']()).toEqual({});
      });

      it('closes the edit form on a refused detail edit', async () => {
        await adminOn();
        el.querySelector<HTMLButtonElement>('article[data-id="2"] .edit')!.click();
        await fixture.whenStable();
        el.querySelector('app-admin-panel form')!.dispatchEvent(new Event('submit'));
        http.expectOne('/api/challenges/2').flush(detail, gone);

        await toldAndGone();
        expect(el.querySelector('app-admin-panel h3')?.textContent).toBe('Add a challenge');
      });

      it('does the same for a refused delete', async () => {
        await adminOn();
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        el.querySelector<HTMLButtonElement>('article[data-id="2"] .delete')!.click();
        http.expectOne('/api/challenges/2').flush(detail, gone);

        await toldAndGone();
      });

      it('does the same when the history of a card is gone, and drops its undo', async () => {
        change('article[data-id="2"] .status', 'STUCK');
        http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
        flushNumbers();
        TestBed.inject(HubService)
          .getChallengeActivity(2)
          .subscribe({ error: () => {} });
        http.expectOne('/api/challenges/2/activity').flush(detail, gone);

        await toldAndGone();
        expect(el.querySelector('app-undo-bar')).toBeNull();
      });

      const area = () => card()!.querySelector('textarea')!;

      it('does not turn the rest of a typed note into shortcuts on the next card', async () => {
        fixture.componentInstance['startTimer'](baby());
        area().focus();
        http.expectOne('/api/challenges/2/timer').flush(detail, gone);
        await toldAndGone();

        expect(document.activeElement?.className).toBe('notices');
      });

      it.each([
        ['the card', 'article[data-id="2"]'],
        ['a button on it', 'article[data-id="2"] .timer-toggle'],
        ['a select that was just used', 'article[data-id="2"] .status'],
      ])('parks the focus, not on a neighbour, when it was on %s', async (_, selector) => {
        const held = el.querySelector<HTMLElement>(selector)!;
        held.focus();
        fixture.componentInstance['settle'](held);
        fixture.componentInstance['startTimer'](baby());
        expect(document.activeElement).toBe(held);
        http.expectOne('/api/challenges/2/timer').flush(detail, gone);

        // Before the board answers, which would take the neighbour away as well.
        expect(document.activeElement).toBe(el.querySelector('.notices'));
        await toldAndGone();
        expect(document.activeElement).toBe(el.querySelector('.notices'));
      });

      it('names the event when the answer comes on another one', async () => {
        fixture.componentInstance['startTimer'](baby());
        pickSecondEvent();
        http.expectOne('/api/challenges/2/timer').flush(detail, gone);
        await fixture.whenStable();

        expect(notice()).toContain('"Baby RSA" in Nebula Nights CTF was deleted by a teammate.');
      });

      it('keeps the focus on the page when a refresh takes the card away', async () => {
        refresh();
        area().focus();
        area().value = 'Half a no';
        board().flush([challenge(3, 'Stack Smash', {})]);
        flushNumbers();
        await fixture.whenStable();

        expect(document.activeElement?.className).toBe('notices');
        expect(fixture.componentInstance['drafts']()).toEqual({});
      });

      it('saves again on a card that a loaded file brought back', async () => {
        change('article[data-id="2"] .status', 'STUCK');
        http.expectOne('/api/challenges/2').flush(detail, gone);
        await toldAndGone();
        refresh();
        board().flush([baby()]);
        flushNumbers();
        await fixture.whenStable();

        change('article[data-id="2"] .status', 'STUCK');
        http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
        flushNumbers();
      });

      it('tells it once, also when the second answer comes on another event', async () => {
        fixture.componentInstance['startTimer'](baby());
        fixture.componentInstance['putNote'](baby(), 'mine');
        http.expectOne('/api/challenges/2/timer').flush(detail, gone);
        await toldAndGone();
        pickSecondEvent();
        http.expectOne('/api/challenges/2/notes').flush(detail, gone);
        await fixture.whenStable();

        expect(notice()).toBeUndefined();
      });

      it('does not blame a teammate for a challenge of a deleted event', async () => {
        change('article[data-id="2"] .status', 'STUCK');
        const { events } = fixture.componentInstance as unknown as {
          events: () => { id: number }[];
        };
        fixture.componentInstance['takeEvents'](events().filter((e) => e.id === 2) as never);
        http.expectOne('/api/events/2/challenges').flush([]);
        flushNumbers(2);
        http.expectOne('/api/challenges/2').flush(detail, gone);
        await fixture.whenStable();

        expect(notice()).toContain('Nebula Nights CTF was deleted.');
      });

      it('offers no undo when an older save answers after the card went', async () => {
        change('article[data-id="2"] .status', 'STUCK');
        fixture.componentInstance['startTimer'](baby());
        http.expectOne('/api/challenges/2/timer').flush(detail, gone);
        await toldAndGone();
        http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
        flushNumbers();
        await fixture.whenStable();

        expect(el.querySelector('app-undo-bar')).toBeNull();
      });

      it('sends and asks nothing more for a card that was deleted here', async () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
        change('article[data-id="2"] .status', 'STUCK');
        change('article[data-id="2"] .status', 'OPEN');
        fixture.componentInstance['removeChallenge'](baby());
        http.expectOne((r) => r.method === 'DELETE').flush(null);
        board().flush([]);
        flushNumbers();
        // afterEach verifies that the second change is not sent.
        http
          .expectOne((r) => r.method === 'PATCH')
          .flush({ detail: 'No.' }, { status: 400, statusText: 'Bad Request' });

        expect(ask).toHaveBeenCalledOnce();
      });

      it('does not ask about the long timer of a card that was deleted here', () => {
        const ask = vi.spyOn(window, 'confirm').mockReturnValue(true);
        fixture.componentInstance['stopTimer'](baby());
        fixture.componentInstance['removeChallenge'](baby());
        http.expectOne('/api/challenges/2').flush(null);
        http
          .expectOne('/api/challenges/2/timer?count=true&maxHours=8')
          .flush({ elapsedHours: 20 }, { status: 409, statusText: 'Conflict' });
        board().flush([]);
        flushNumbers();

        expect(ask).toHaveBeenCalledOnce();
      });
    });

    it('asks again when a refresh was asked before a save and answers after it', async () => {
      refresh();
      const old = board();
      flushNumbers();
      change('article[data-id="2"] .status', 'STUCK');
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();

      old.flush([baby()]);
      await fixture.whenStable();
      expect(columns()[2]).toContain('Baby RSA');

      board().flush([baby({ status: 'STUCK' }), challenge(3, 'Stack Smash', {})]);
      await fixture.whenStable();
      expect(columns()[2]).toContain('Baby RSA');
      expect(columns()[0]).toContain('Stack Smash');
    });

    it('drops the numbers of an older refresh that answers last', async () => {
      const load = () => {
        fixture.componentInstance['loadPanel']('attention', 1);
        return http.expectOne('/api/events/1/attention');
      };
      const older = load();
      load().flush([]);
      older.flush(attention);
      await fixture.whenStable();

      expect(el.querySelector('app-attention-panel')?.textContent).not.toContain('Maya');
    });

    it('keeps a saved note when an older refresh answers after it', async () => {
      refresh();
      board().flush([baby()]);
      const old = http.expectOne('/api/events/1/notes');
      http.match((request) => request.url.startsWith('/api/events/1/'));
      fixture.componentInstance['putNote'](baby(), 'New');
      http.expectOne('/api/challenges/2/notes').flush({ challengeId: 2, text: 'New' });

      old.flush({});
      expect(fixture.componentInstance['notes']()[2]).toBe('New');
      http.expectOne('/api/events/1/notes').flush({ 2: 'New' });
    });

    it('sends a second change to a card after the first, on top of its answer', () => {
      change('article[data-id="2"] .status', 'STUCK');
      change('article[data-id="2"] .assignee', 'Maya');

      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();
      const second = http.expectOne('/api/challenges/2');
      expect(second.request.body).toEqual({ assignee: 'Maya' });
      second.flush(baby({ status: 'STUCK', assignee: 'Maya' }));
      flushNumbers();

      // Nothing is left waiting: the next change goes out at once.
      change('article[data-id="2"] .status', 'IN_PROGRESS');
      http.expectOne('/api/challenges/2').flush(baby({ assignee: 'Maya' }));
      flushNumbers();
    });

    it('still sends the second change, and keeps the reason, when the first is refused', async () => {
      change('article[data-id="2"] .status', 'STUCK');
      change('article[data-id="2"] .assignee', 'Maya');

      http
        .expectOne('/api/challenges/2')
        .flush({ detail: 'Not now' }, { status: 400, statusText: 'Bad Request' });
      const second = http.expectOne('/api/challenges/2');
      expect(second.request.body).toEqual({ assignee: 'Maya' });
      second.flush(baby({ assignee: 'Maya' }));
      flushNumbers();
      await fixture.whenStable();

      expect(alert()).toContain('Baby RSA: Not now');
    });

    it('sends only the field that a control changed', () => {
      const sent = (id: number, answer: Challenge) => {
        const request = http.expectOne(`/api/challenges/${id}`);
        request.flush(answer);
        flushNumbers();
        return [request.request.method, request.request.body];
      };
      const solved = challenge(1, 'Cookie Monster', { status: 'SOLVED', assignee: 'Sheldon' });

      change('article[data-id="2"] .status', 'STUCK');
      expect(sent(2, baby({ status: 'STUCK' }))).toEqual(['PATCH', { status: 'STUCK' }]);
      change('article[data-id="2"] .assignee', '');
      expect(sent(2, baby({ status: 'STUCK', assignee: null }))).toEqual([
        'PATCH',
        { assignee: null },
      ]);
      change('article[data-id="2"] .hours', '2.5');
      expect(sent(2, baby({ hoursSpent: 2.5 }))).toEqual(['PATCH', { hoursSpent: 2.5 }]);
      el.querySelector<HTMLInputElement>('article[data-id="1"] .first-blood-toggle')!.click();
      expect(sent(1, { ...solved, firstBlood: true })).toEqual(['PATCH', { firstBlood: true }]);
    });

    it('sends only the flag, after the save that is on its way, and offers no undo', async () => {
      change('article[data-id="2"] .status', 'STUCK');
      change('article[data-id="2"] .flag', 'BIG{some_text}');
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();
      const save = http.expectOne('/api/challenges/2');
      expect([save.request.method, save.request.body]).toEqual([
        'PATCH',
        { flag: 'BIG{some_text}' },
      ]);
      save.flush(baby({ status: 'STUCK', flag: 'BIG{some_text}' }));
      flushNumbers();
      await fixture.whenStable();

      expect(el.querySelector<HTMLInputElement>('article[data-id="2"] .flag')!.value).toBe(
        'BIG{some_text}',
      );
      // The step before it can still be taken back, without touching the flag.
      el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
      const undo = http.expectOne('/api/challenges/2');
      expect(undo.request.body).toEqual({ status: 'IN_PROGRESS' });
      undo.flush(baby({ flag: 'BIG{some_text}' }));
      flushNumbers();
    });

    it('says why a flag was refused and shows the saved one again, as for the hours', async () => {
      change('article[data-id="2"] .flag', 'BIG{too_long}');
      http
        .expectOne('/api/challenges/2')
        .flush({ detail: 'The flag is too long' }, { status: 400, statusText: 'Bad Request' });
      await fixture.whenStable();

      expect(alert()).toContain('Baby RSA: The flag is too long');
      expect(el.querySelector<HTMLInputElement>('article[data-id="2"] .flag')!.value).toBe('');
      expect(el.querySelector('app-undo-bar')).toBeNull();
    });

    it('keeps what a teammate changed while a save was on its way, also after an undo', async () => {
      refresh();
      const refreshed = board();
      flushNumbers();
      change('article[data-id="2"] .status', 'STUCK');
      change('article[data-id="2"] .assignee', 'Maya');
      // This answer has 3 hours from a teammate; the page still showed 0 when it saved.
      refreshed.flush([baby({ hoursSpent: 3 })]);
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK', hoursSpent: 3 }));
      flushNumbers();
      await fixture.whenStable();
      // Only the own change is in the bar, not the hours of the teammate.
      expect(el.querySelector('app-undo-bar')?.textContent).toContain('Baby RSA set to Stuck.');

      const second = http.expectOne('/api/challenges/2');
      expect(second.request.body).toEqual({ assignee: 'Maya' });
      second.flush(baby({ status: 'STUCK', assignee: 'Maya', hoursSpent: 3 }));
      flushNumbers();
      await fixture.whenStable();
      expect(el.querySelector('article[data-id="2"]')?.textContent).toContain('3 h spent');

      el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
      const undo = http.expectOne('/api/challenges/2');
      expect(undo.request.body).toEqual({ assignee: 'Sheldon' });
      undo.flush(baby({ status: 'STUCK', hoursSpent: 3 }));
      flushNumbers();
    });

    it('does not offer or celebrate what only a teammate changed', async () => {
      change('article[data-id="2"] .hours', '2');
      http.expectOne('/api/challenges/2').flush(baby({ status: 'SOLVED', hoursSpent: 2 }));
      flushNumbers();
      await fixture.whenStable();

      expect(el.querySelector('article[data-id="2"]')!.classList).not.toContain('celebrate');
      expect(el.querySelector('app-undo-bar')?.textContent).toContain('Baby RSA hours set to 2.');
      el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
      const undo = http.expectOne('/api/challenges/2');
      expect(undo.request.body).toEqual({ hoursSpent: 0 });
      undo.flush(baby({ status: 'SOLVED' }));
      flushNumbers();
    });

    it('undoes the start of an open challenge together with its assignee', async () => {
      change('article[data-id="3"] .assignee', 'Maya');
      http
        .expectOne('/api/challenges/3')
        .flush(challenge(3, 'Stack Smash', { status: 'IN_PROGRESS', assignee: 'Maya' }));
      flushNumbers();
      await fixture.whenStable();

      el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
      const undo = http.expectOne('/api/challenges/3');
      expect(undo.request.body).toEqual({ status: 'OPEN', assignee: null });
      undo.flush(challenge(3, 'Stack Smash', {}));
      flushNumbers();
    });

    it('saves nothing for a key that is held down, but keeps walking the cards', () => {
      el.querySelector<HTMLElement>('article[data-id="3"]')!.focus();
      press('x', true);
      http.expectNone('/api/challenges/3');
      press('j', true);

      expect(document.activeElement).toBe(el.querySelector('article[data-id="2"]'));
    });

    it('refreshes while a used select or a checkbox keeps the focus, not once it is opened', () => {
      const picker = el.querySelector<HTMLSelectElement>('.me-picker')!;
      picker.focus();
      fixture.componentInstance.refresh();
      http.expectNone('/api/players');

      picker.dispatchEvent(new Event('change', { bubbles: true }));
      refresh();
      board().flush([baby()]);
      flushNumbers();

      picker.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      fixture.componentInstance.refresh();
      http.expectNone('/api/players');

      el.querySelector<HTMLInputElement>('.admin-toggle input')!.focus();
      refresh();
      board().flush([baby()]);
      flushNumbers();
    });

    it('refreshes after a status change moved the card and its focused select', async () => {
      const select = el.querySelector<HTMLSelectElement>('article[data-id="2"] .status')!;
      select.focus();
      select.value = 'STUCK';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
      expect(document.activeElement).toBe(el.querySelector('article[data-id="2"] .status'));

      refresh();
      board().flush([baby({ status: 'STUCK' })]);
      flushNumbers();
    });

    it('refreshes at once when the tab is shown again', () => {
      document.dispatchEvent(new Event('visibilitychange'));

      samePlayers(http, fixture);
      board().flush([baby()]);
      flushNumbers();
    });

    const later = () => new Promise((done) => setTimeout(done));
    const cardOf = (id: number) => el.querySelector<HTMLElement>(`article[data-id="${id}"]`)!;

    it('leaves the focus where the user went while a shortcut was being saved', async () => {
      cardOf(2).focus();
      press('x');
      const question = el.querySelector<HTMLElement>('app-assistant-panel input, textarea')!;
      question.focus();
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();
      await fixture.whenStable();
      await later();
      expect(document.activeElement).toBe(question);

      // Without going anywhere, the focus still follows the card to its new column.
      cardOf(2).focus();
      press('p');
      http.expectOne('/api/challenges/2').flush(baby());
      flushNumbers();
      await fixture.whenStable();
      await later();
      expect(document.activeElement).toBe(cardOf(2));
    });

    it.each(['own save', 'refresh'])(
      'keeps a half-typed note and its cursor when a card moves by %s',
      async (how) => {
        const area = () => cardOf(2).querySelector('textarea')!;
        const moved = baby({ status: 'STUCK' });
        if (how === 'refresh') {
          refresh();
        } else {
          cardOf(2).focus();
          press('x');
        }
        const first = area();
        first.focus();
        first.value = 'Half a no';
        if (how === 'refresh') {
          board().flush([moved]);
        } else {
          http.expectOne('/api/challenges/2').flush(moved);
        }
        flushNumbers();
        await fixture.whenStable();
        await later();

        expect(area()).not.toBe(first);
        expect(area().value).toBe('Half a no');
        expect(document.activeElement).toBe(area());
        // The section is open again, and asks who wrote the note.
        const details = '/api/events/1/notes/details';
        await vi.waitFor(() => http.expectOne(details).flush({}));

        area().blur();
        http.expectOne('/api/challenges/2/notes').flush({ challengeId: 2, text: 'Half a no' });
        http.expectOne(details).flush({});
      },
    );

    describe('a half-typed flag', () => {
      const flag = () => cardOf(2).querySelector<HTMLInputElement>('.flag')!;
      const type = (text: string) => {
        flag().focus();
        flag().value = text;
        flag().dispatchEvent(new Event('input'));
        flag().setSelectionRange(3, 3);
      };
      const settled = async () => {
        await fixture.whenStable();
        await later();
        await fixture.whenStable();
      };
      const typeAndMove = async (how = 'refresh') => {
        const moved = baby({ status: 'SOLVED' });
        if (how === 'refresh') {
          refresh();
        } else {
          change('article[data-id="2"] .status', 'SOLVED');
        }
        const first = flag();
        type('BIG{ha');
        if (how === 'refresh') {
          board().flush([moved]);
        } else {
          http.expectOne('/api/challenges/2').flush(moved);
        }
        flushNumbers();
        // Chrome reports the typed text while it takes the old card away.
        first.dispatchEvent(new Event('change'));
        first.dispatchEvent(new Event('blur'));
        await settled();
        expect(flag()).not.toBe(first);
      };

      it.each([
        ['own save', 'leaving'],
        ['refresh', 'leaving'],
        ['refresh', 'Enter'],
      ])('survives a move by %s with its cursor, and is saved by %s', async (how, end) => {
        await typeAndMove(how);

        expect(flag().value).toBe('BIG{ha');
        expect(document.activeElement).toBe(flag());
        expect(flag().selectionStart).toBe(3);
        http.expectNone('/api/challenges/2');

        if (end === 'Enter') {
          press('Enter');
        } else {
          flag().blur();
        }
        const save = http.expectOne('/api/challenges/2');
        expect(save.request.body).toEqual({ flag: 'BIG{ha' });
        expect(fixture.componentInstance['flagDrafts']()).toEqual({});
        await settled();
        save.flush(baby({ status: 'SOLVED', flag: 'BIG{ha' }));
        flushNumbers();
        await settled();
        expect(flag().value).toBe('BIG{ha');
      });

      it('survives a second move, with what was typed since', async () => {
        await typeAndMove();
        type('BIG{half');
        const second = flag();
        fixture.componentInstance['showBoard']([baby()]);
        second.dispatchEvent(new Event('blur'));
        await settled();

        expect(flag()).not.toBe(second);
        expect(flag().value).toBe('BIG{half');
        http.expectNone('/api/challenges/2');

        // Typed back to what is saved: nothing is left to keep.
        type('');
        fixture.componentInstance['showBoard']([baby({ status: 'STUCK' })]);
        await settled();
        expect(fixture.componentInstance['flagDrafts']()).toEqual({});
      });

      it('is not called unsaved when a teammate saved the same flag', async () => {
        refresh();
        type('BIG{same}');
        board().flush([baby({ status: 'SOLVED', flag: 'BIG{same}' })]);
        flushNumbers();
        await settled();

        expect(flag().value).toBe('BIG{same}');
        expect(document.activeElement).toBe(flag());
        expect(cardOf(2).textContent).not.toContain('Not saved yet');
      });

      it('keeps a card the filter would hide on the board until the flag is saved', async () => {
        const page = fixture.componentInstance;
        page['setFilter']({ ...page['filter'](), hideSolved: true });
        await settled();
        await typeAndMove('own save');

        expect(flag().value).toBe('BIG{ha');
        expect(document.activeElement).toBe(flag());
        expect(el.querySelector('[data-status="SOLVED"] h2')!.textContent).toContain('1 of 2');

        press('Enter');
        const save = http.expectOne('/api/challenges/2');
        expect(save.request.body).toEqual({ flag: 'BIG{ha' });
        await settled();
        expect(cardOf(2)).toBeNull();
        // Its field went with the card.
        expect(document.activeElement).toBe(el.querySelector('.notices'));
        save.flush(baby({ status: 'SOLVED', flag: 'BIG{ha' }));
        flushNumbers();
      });

      it('does not come back on a deleted card that a loaded file brought back', async () => {
        await typeAndMove();
        const page = fixture.componentInstance;
        page['showBoard']([]);
        // Leaving the field for the card that goes still tries to save it.
        http.match('/api/challenges/2');
        await settled();
        page['showBoard']([baby()]);
        await settled();

        expect(flag().value).toBe('');
      });

      it('goes with a refused save on a deleted card', async () => {
        await typeAndMove();
        fixture.componentInstance['startTimer'](baby({ status: 'SOLVED' }));
        http
          .expectOne('/api/challenges/2/timer')
          .flush({ detail: 'Gone.' }, { status: 404, statusText: 'Not Found' });
        board().flush([]);
        flushNumbers();
        await settled();

        // afterEach verifies that the flag is not sent.
        expect(fixture.componentInstance['flagDrafts']()).toEqual({});
      });

      it('does not follow to another event', async () => {
        await typeAndMove();
        pickSecondEvent();
        await settled();

        expect(fixture.componentInstance['flagDrafts']()).toEqual({});
        // The field was left by the switch, so the flag may have been saved; never more than that.
        http.match('/api/challenges/2');
      });
    });

    describe('a flag that a teammate changed', () => {
      const field = () => cardOf(2).querySelector<HTMLInputElement>('.flag')!;
      const question = () => cardOf(2).querySelector('.flag-question');
      const asked = () => question()?.querySelector('[role=alert]')?.textContent?.trim();
      const click = (button: string) =>
        cardOf(2).querySelector<HTMLButtonElement>(`.${button}`)!.click();
      const type = (text: string) => {
        field().focus();
        field().value = text;
        field().dispatchEvent(new Event('input'));
      };
      const commit = () => field().dispatchEvent(new Event('change'));
      const settled = async () => {
        await fixture.whenStable();
        await later();
        await fixture.whenStable();
      };
      const show = async (extra: Partial<Challenge>) => {
        fixture.componentInstance['showBoard']([baby(extra)]);
        await settled();
      };
      const patch = () => http.expectOne('/api/challenges/2');
      const refuse = async (flag: string | null, save = patch()) => {
        save.flush({ detail: `Now ${flag}`, flag }, { status: 409, statusText: 'Conflict' });
        await settled();
      };
      const accept = async (flag: string | null, extra: Partial<Challenge> = {}) => {
        patch().flush(baby({ flag, ...extra }));
        flushNumbers();
        await settled();
      };
      /** Typed over OLD, refused because THEIRS is there now. */
      const conflict = async (theirs: string | null = 'THEIRS') => {
        await show({ flag: 'OLD' });
        type('MINE');
        commit();
        await refuse(theirs);
      };

      it('sends the flag that was in view when typing started, not a later one', async () => {
        await show({ flag: 'OLD' });
        type('MI');
        await show({ flag: 'THEIRS' });
        type('MINE');
        commit();

        const save = patch();
        expect(save.request.body).toEqual({ flag: 'MINE', expectedFlag: 'OLD' });
        await refuse('THEIRS', save);
        expect(field().value).toBe('MINE');
      });

      it('sends it as none when the flag came in while the first one was typed', async () => {
        type('MINE');
        await show({ flag: 'THEIRS' });
        commit();
        const save = patch();
        expect(save.request.body).toEqual({ flag: 'MINE', expectedFlag: null });
        await refuse('THEIRS', save);
      });

      it('remembers it for text that went along to another column', async () => {
        await show({ flag: 'OLD' });
        type('MINE');
        await show({ flag: 'THEIRS', status: 'STUCK' });
        await show({ flag: 'THEIRS', status: 'SOLVED' });
        expect(field().value).toBe('MINE');
        field().blur();

        const save = patch();
        expect(save.request.body).toEqual({ flag: 'MINE', expectedFlag: 'OLD' });
        await refuse('THEIRS', save);
        expect(asked()).toContain('THEIRS');
      });

      it('does not take the own flag that was on its way for one of a teammate', async () => {
        await show({ flag: 'OLD' });
        type('FIRST');
        commit();
        type('SECOND');
        commit();
        type('THIRD');
        await accept('FIRST');
        const second = patch();
        expect(second.request.body).toEqual({ flag: 'SECOND', expectedFlag: 'FIRST' });
        second.flush(baby({ flag: 'SECOND' }));
        flushNumbers();
        await settled();
        commit();
        const third = patch();
        expect(third.request.body).toEqual({ flag: 'THIRD', expectedFlag: 'SECOND' });
        third.flush(baby({ flag: 'THIRD' }));
        flushNumbers();
      });

      it('knows an own flag that came in view while the next one was on its way', async () => {
        await show({ flag: 'OLD' });
        type('FIRST');
        commit();
        type('SECOND');
        commit();
        await accept('FIRST');
        type('THIRD');
        await accept('SECOND');
        commit();
        const third = patch();
        expect(third.request.body).toEqual({ flag: 'THIRD', expectedFlag: 'SECOND' });
        third.flush(baby({ flag: 'THIRD' }));
        flushNumbers();
      });

      it.each(['OLD', null])('takes back an own flag by typing %s again', async (before) => {
        await show({ flag: before });
        type('WRONG');
        commit();
        type(before ?? '');
        await accept('WRONG');
        commit();
        const back = patch();
        expect(back.request.body).toEqual({ flag: before, expectedFlag: 'WRONG' });
        back.flush(baby({ flag: before }));
        flushNumbers();
      });

      it('goes on with the next change after a flag that was typed back', async () => {
        await show({ flag: 'OLD' });
        change('article[data-id="2"] .hours', '2');
        type('OL');
        await show({ flag: 'THEIRS' });
        type('OLD');
        commit();
        change('article[data-id="2"] .hours', '3');
        await accept('THEIRS', { hoursSpent: 2 });
        const last = patch();
        expect(last.request.body).toEqual({ hoursSpent: 3 });
        last.flush(baby({ flag: 'THEIRS', hoursSpent: 3 }));
        flushNumbers();
      });

      it('keeps the text and shows the other flag, on the card only', async () => {
        const log = vi.spyOn(console, 'error');
        await conflict();

        expect(field().value).toBe('MINE');
        expect(asked()).toBe('A teammate saved another flag: THEIRS');
        const elsewhere = el.cloneNode(true) as HTMLElement;
        elsewhere.querySelector('article[data-id="2"]')!.remove();
        expect(elsewhere.textContent).not.toContain('THEIRS');
        expect(JSON.stringify({ ...localStorage })).not.toContain('THEIRS');
        expect(log).not.toHaveBeenCalled();
        expect(el.querySelector('app-undo-bar')).toBeNull();
        expect(
          [...question()!.querySelectorAll('button')].map((b) => b.textContent!.trim()),
        ).toEqual(['Keep theirs for Baby RSA', 'Save mine for Baby RSA']);
      });

      it('drops the text on "Keep theirs"', async () => {
        await conflict();
        cardOf(2).querySelector<HTMLButtonElement>('.keep-theirs')!.focus();
        click('keep-theirs');
        await settled();

        expect(field().value).toBe('THEIRS');
        expect(question()).toBeNull();
        expect(document.activeElement).toBe(cardOf(2));
      });

      it('sends the text again on "Save mine", and asks again after a third change', async () => {
        await conflict();
        click('save-mine');
        const again = patch();
        expect(again.request.body).toEqual({ flag: 'MINE', expectedFlag: 'THEIRS' });
        await refuse('THIRD', again);
        expect(asked()).toContain('THIRD');

        click('save-mine');
        await settled();
        await accept('MINE');
        expect(field().value).toBe('MINE');
        expect(question()).toBeNull();
      });

      it('says so when the flag was removed, and still checks "Save mine"', async () => {
        await conflict(null);
        expect(asked()).toBe('A teammate removed the flag.');

        click('save-mine');
        const save = patch();
        expect(save.request.body).toEqual({ flag: 'MINE', expectedFlag: null });
        save.flush(baby({ flag: 'MINE' }));
        flushNumbers();
      });

      it('asks again when "Save mine" does not arrive', async () => {
        await conflict();
        click('save-mine');
        await settled();
        patch().flush({ detail: 'Not now' }, { status: 400, statusText: 'Bad Request' });
        await settled();

        expect(alert()).toContain('Not now');
        expect(field().value).toBe('MINE');
        expect(asked()).toContain('THEIRS');
      });

      it('keeps the question and the changed text, and saves nothing by leaving', async () => {
        await conflict();
        type('MINE2');
        commit();
        press('Enter');
        field().blur();
        await show({ flag: 'THEIRS' });
        await show({ flag: 'THEIRS', status: 'STUCK' });

        expect(field().value).toBe('MINE2');
        expect(asked()).toContain('THEIRS');
        // Also when the card moves while the field has the focus.
        type('MINE3');
        await show({ flag: 'THEIRS' });
        expect(field().value).toBe('MINE3');
        expect(asked()).toContain('THEIRS');
        http.expectNone('/api/challenges/2');
      });

      it('leaves alone what was typed since', async () => {
        await show({ flag: 'OLD' });
        type('MINE');
        commit();
        type('NEWER');
        await refuse('THEIRS');
        expect(field().value).toBe('NEWER');
        expect(asked()).toContain('THEIRS');
      });

      it('asks about the last of two flags that were both refused', async () => {
        await show({ flag: 'OLD' });
        type('FIRST');
        commit();
        type('SECOND');
        commit();
        await refuse('THEIRS');
        const second = patch();
        expect(second.request.body).toEqual({ flag: 'SECOND', expectedFlag: 'OLD' });
        await refuse('THEIRS', second);
        expect(field().value).toBe('SECOND');
      });

      it('drops the question with the card', async () => {
        await conflict();
        expect(question()).not.toBeNull();
        fixture.componentInstance['showBoard']([]);
        await settled();
        await show({ flag: 'THEIRS' });
        expect(question()).toBeNull();
        expect(field().value).toBe('THEIRS');
      });

      it('names no flag when the answer comes on another event', async () => {
        await show({ flag: 'OLD' });
        type('MINE');
        commit();
        const save = patch();
        pickSecondEvent();
        await refuse('THEIRS', save);

        expect(fixture.componentInstance['flagDrafts']()).toEqual({});
        expect(alert()).toContain('Baby RSA: flag not saved, a teammate changed it first');
        expect(el.textContent).not.toContain('THEIRS');
      });

      it('empties only a flag the user saw', async () => {
        await show({ flag: 'OLD' });
        type('');
        commit();
        const save = patch();
        expect(save.request.body).toEqual({ flag: null, expectedFlag: 'OLD' });
        save.flush(baby({ flag: null }));
        flushNumbers();
        await settled();

        // Own text discarded while a teammate's flag came in: there is nothing to erase.
        type('MI');
        await show({ flag: 'THEIRS' });
        type('');
        commit();
        http.expectNone('/api/challenges/2');
        await settled();
        expect(field().value).toBe('THEIRS');
      });
    });

    it('saves the newest note when the check of an older one answers last', () => {
      const save = (text: string) => {
        fixture.componentInstance['saveNote'](baby(), { text, seen: null });
        return http.expectOne('/api/events/1/notes/details');
      };
      const older = save('Older');
      save('Newer').flush({});
      http.expectOne('/api/challenges/2/notes').flush({ challengeId: 2, text: 'Newer' });

      // afterEach verifies that the older text is not sent any more.
      older.flush({});
    });

    it('keeps the newest note on the card when an older save answers last', () => {
      const put = (text: string) => {
        fixture.componentInstance['putNote'](baby(), text);
        return http.expectOne('/api/challenges/2/notes');
      };
      const older = put('Older');
      put('Newer').flush({ challengeId: 2, text: 'Newer' });
      older.flush({ challengeId: 2, text: 'Older' });

      expect(fixture.componentInstance['notes']()[2]).toBe('Newer');
    });

    it('follows "I am" when it is changed in another tab, as every change is sent under it', async () => {
      change('.me-picker', 'Sheldon');
      localStorage.setItem('ctfhub.me', 'Maya');
      window.dispatchEvent(new StorageEvent('storage', { key: 'ctfhub.me' }));
      await fixture.whenStable();

      expect(el.querySelector<HTMLSelectElement>('.me-picker')!.value).toBe('Maya');
    });

    it('takes the undo bar away with the deleted card', async () => {
      change('article[data-id="2"] .status', 'STUCK');
      http.expectOne('/api/challenges/2').flush(baby({ status: 'STUCK' }));
      flushNumbers();
      await adminOn();
      expect(el.querySelector('app-undo-bar')).not.toBeNull();

      vi.spyOn(window, 'confirm').mockReturnValue(true);
      el.querySelector<HTMLButtonElement>('article[data-id="2"] .delete')!.click();
      http.expectOne('/api/challenges/2').flush(null);
      board().flush([]);
      flushNumbers();
      await fixture.whenStable();

      expect(el.querySelector('app-undo-bar')).toBeNull();
    });

    it('leaves the form of another challenge open when an earlier edit is saved', async () => {
      await adminOn();
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .edit')!.click();
      await fixture.whenStable();
      el.querySelector('app-admin-panel form')!.dispatchEvent(new Event('submit'));
      el.querySelector<HTMLButtonElement>('article[data-id="2"] .edit')!.click();

      http.expectOne('/api/challenges/3').flush(challenge(3, 'Stack Smash', {}));
      board().flush([baby(), challenge(3, 'Stack Smash', {})]);
      flushNumbers();
      await fixture.whenStable();

      expect(el.querySelector('app-admin-panel h3')?.textContent).toBe('Edit Baby RSA');
    });

    it('closes the edit form when another event is picked', async () => {
      await adminOn();
      el.querySelector<HTMLButtonElement>('article[data-id="3"] .edit')!.click();
      await fixture.whenStable();
      pickSecondEvent();
      await fixture.whenStable();

      expect(el.querySelector('app-admin-panel h3')?.textContent).toBe('Add a challenge');
    });

    it('takes the gains of one event away when another is picked', async () => {
      refresh();
      board().flush([baby()]);
      flushNumbers(1, gameAfterSolve);
      await fixture.whenStable();
      expect(el.querySelectorAll('.toast').length).toBeGreaterThan(0);

      pickSecondEvent();
      await fixture.whenStable();

      expect(el.querySelectorAll('.toast')).toHaveLength(0);
      expect(el.querySelector('app-leaderboard-panel .moved-up')).toBeNull();
    });

    it('says nothing about the board of an event that was left', async () => {
      refresh();
      const gone = { status: 404, statusText: 'Not Found' };
      const old = board();
      const oldNotes = http.expectOne('/api/events/1/notes');
      http.match((request) => request.url.startsWith('/api/events/1/'));
      pickSecondEvent();
      old.flush({}, gone);
      oldNotes.flush({}, gone);
      await fixture.whenStable();

      expect(alert()).toBeUndefined();
    });

    it('keeps the reason of a refused save when the notes do not load', async () => {
      fixture.componentInstance['error'].set('Baby RSA: Not now');
      refresh();
      board().flush([baby()]);
      http
        .expectOne('/api/events/1/notes')
        .flush('boom', { status: 500, statusText: 'Server Error' });
      http.match((request) => request.url.startsWith('/api/events/1/'));
      await fixture.whenStable();

      expect(alert()).toContain('Baby RSA: Not now');
    });

    it('adds an event once when its form is submitted twice in a row', () => {
      const details = { name: 'Twice', start: '2027-03-01T08:00:00Z', end: '2027-03-02T08:00:00Z' };
      const bad = { status: 400, statusText: 'Bad Request' };
      fixture.componentInstance['addEvent'](details);
      fixture.componentInstance['addEvent'](details);
      http.expectOne('/api/events').flush({}, bad);

      // A refusal does not block the next try.
      fixture.componentInstance['addEvent'](details);
      http.expectOne('/api/events').flush({}, bad);
    });

    it('stays on the event that was picked while another was being deleted', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      pickSecondEvent();
      fixture.componentInstance['removeEvent']();
      change('.event-picker', '1');
      board().flush([baby()]);
      flushNumbers();
      fixture.componentInstance['editing'].set(baby());

      http.expectOne('/api/events/2').flush(null);
      await fixture.whenStable();

      // Not even loaded again: that would have closed what is open.
      expect(fixture.componentInstance['editing']()).not.toBeNull();
    });

    it('opens the live event once when "Try again" is used twice', () => {
      const event = (id: number, end: string) => ({
        id,
        name: `CTF ${id}`,
        start: '2000-01-01T00:00:00Z',
        end,
      });
      const page = TestBed.createComponent(App);
      http.expectOne('/api/events').error(new ProgressEvent('error'));
      page.componentInstance['loadEvents']();
      page.componentInstance['loadEvents']();
      const asked = http.match('/api/events');
      expect(asked[0].cancelled).toBe(true);
      asked[1].flush([event(1, '2000-01-02T00:00:00Z'), event(2, '2999-01-01T00:00:00Z')]);

      expect(page.componentInstance['selectedEventId']()).toBe(2);
      http.match(() => true);
      page.destroy();
    });
  });
  describe('compact cards', () => {
    /** As a refresh delivers it: new objects with the same ids. */
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) => challenge(i + 1, `Task ${i + 1}`, {}));
    const load = async (count: number) => {
      fixture.componentInstance['challenges'].set(many(count));
      await fixture.whenStable();
    };
    const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
      el.querySelector<T>(selector)!;
    const box = () => find<HTMLInputElement>('app-board-filter .compact-cards');
    const open = (id: number) =>
      find(`article[data-id="${id}"] .name-toggle`).getAttribute('aria-expanded') === 'true';
    const press = async (key: string) => {
      (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
      await fixture.whenStable();
    };

    beforeEach(() => document.body.appendChild(el));
    afterEach(() => el.remove());

    it('starts on above 20 challenges, and a choice wins from then on', async () => {
      await load(20);
      expect(box().checked).toBe(false);
      expect(el.querySelector('.name-toggle')).toBeNull();

      await load(21);
      expect(box().checked).toBe(true);
      expect(el.querySelectorAll('.name-toggle')).toHaveLength(21);

      box().click();
      await load(55);
      expect(el.querySelector('.name-toggle')).toBeNull();
      expect(readView(1).filter.compact).toBe(false);
    });

    it('keeps the choice when the filters are cleared', async () => {
      await load(2);
      box().click();
      await fixture.whenStable();
      change('app-board-filter .category', 'WEB');
      await fixture.whenStable();
      find('app-board-filter .clear').click();
      await fixture.whenStable();

      expect(box().checked).toBe(true);
      expect(readView(1).filter.compact).toBe(true);
    });

    it('keeps a card open over a refresh and a filter change', async () => {
      await load(21);
      find('article[data-id="3"] .name-toggle').click();
      await load(21);
      expect(open(3)).toBe(true);

      change('app-board-filter .category', 'WEB');
      await fixture.whenStable();
      expect(el.querySelector('article')).toBeNull();
      change('app-board-filter .category', 'ALL');
      await fixture.whenStable();

      expect(open(3)).toBe(true);
      expect(open(4)).toBe(false);
    });

    it('opens the focused card with e, and leaves it closed for other shortcuts', async () => {
      await load(21);
      find('article[data-id="2"]').focus();

      await press('e');
      expect(open(2)).toBe(true);
      await press('e');
      expect(open(2)).toBe(false);
      expect(document.activeElement).toBe(find('article[data-id="2"]'));

      await press('x');
      const request = http.expectOne('/api/challenges/2');
      expect(request.request.body).toMatchObject({ status: 'STUCK' });
    });

    it('shows the whole card while the edit form is open on it', async () => {
      await load(21);
      find<HTMLInputElement>('.admin-toggle input').click();
      await fixture.whenStable();
      find('article[data-id="2"] .name-toggle').click();
      await fixture.whenStable();
      find('article[data-id="2"] .edit').click();
      find('article[data-id="2"] .name-toggle')?.click();
      await fixture.whenStable();

      expect(el.querySelector('article[data-id="2"] .status')).not.toBeNull();
    });
  });
});

describe('the pinned message on the page', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const pin = (text: string) => ({ text, author: 'Maya', updatedAt: null });
  const shown = () => el.querySelector('app-pinned-message .text')?.textContent;
  const announced = () => el.querySelector('[aria-live=polite]')?.textContent;
  const nothing = () => [null, { status: 204, statusText: 'No Content' }] as const;

  /** Answers the board and its numbers, all but the pinned message. */
  const flushRest = () => {
    http.expectOne('/api/events/1/challenges').flush([]);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(0));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush({});
    http.expectOne('/api/events/1/activity').flush([]);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
  };
  const open = async (answer: string | null) => {
    http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
    http
      .expectOne('/api/events')
      .flush([{ id: 1, name: 'CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' }]);
    flushRest();
    const request = http.expectOne('/api/events/1/pin');
    if (answer === null) {
      request.flush(...nothing());
    } else {
      request.flush(pin(answer));
    }
    await fixture.whenStable();
  };
  const refresh = async (answer: (url: string) => void) => {
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushRest();
    answer('/api/events/1/pin');
    await fixture.whenStable();
  };
  const answerWith = (text: string) => (url: string) => http.expectOne(url).flush(pin(text));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(withInterceptors([noTimers, savingFine])),
        provideHttpClientTesting(),
      ],
    });
    fixture = TestBed.createComponent(App);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
  });
  afterEach(() => {
    localStorage.clear();
    http.verify();
  });

  it('asks for the events, and shows nothing, when the pin of a deleted event is gone', async () => {
    await open('Meet at 14:00');

    await refresh((url) =>
      http.expectOne(url).flush('gone', { status: 404, statusText: 'Not Found' }),
    );

    sameEvents(http, fixture);
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('shows the message between the event line and the board, without announcing it', async () => {
    await open('Flag format: NEB{...}');

    expect(shown()).toBe('Flag format: NEB{...}');
    expect(announced()).toBe('');
    const order = [...el.querySelectorAll('.event, app-pinned-message, app-board-filter')];
    expect(order.map((node) => node.tagName)).toEqual([
      'DIV',
      'APP-PINNED-MESSAGE',
      'APP-BOARD-FILTER',
    ]);
  });

  it('announces a changed message once', async () => {
    await open(null);

    await refresh(answerWith('New'));
    expect(shown()).toBe('New');
    expect(announced()).toBe('Pinned message changed.');

    await refresh(answerWith('New'));
    expect(announced()).toBe('');

    await refresh((url) => http.expectOne(url).flush(...nothing()));
    expect(shown()).toBeUndefined();
    expect(announced()).toBe('Pinned message changed.');
  });

  it('shows a changed message in a notice that stays until it is dismissed', async () => {
    const notice = () => el.querySelector('app-page-notice');
    await open('Old');
    expect(notice()).toBeNull();

    await refresh(answerWith('New'));
    // The next refresh empties the hidden region; the notice is for reading, so it stays.
    await refresh(answerWith('New'));
    expect(notice()?.textContent).toContain('Pinned message changed.');
    // Among the notices under the header, so it cannot lie on the banners; the undo bar is not.
    expect(notice()!.parentElement?.classList).toContain('notices');

    notice()!.querySelector('button')!.click();
    await fixture.whenStable();
    expect(notice()).toBeNull();
  });

  it('does not replace a warning that says more', async () => {
    await open('Old');
    fixture.componentInstance['warn']('Add 12 min by hand.');

    await refresh(answerWith('New'));

    expect(shown()).toBe('New');
    expect(el.querySelector('app-page-notice')?.textContent).toContain('Add 12 min by hand.');
    expect(announced()).toBe('Add 12 min by hand.');
  });

  it('keeps a message pinned here when an older refresh answers after it', async () => {
    await open('Old');
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushRest();
    const old = http.expectOne('/api/events/1/pin');
    fixture.componentInstance['savePin']('New');
    http.expectOne((request) => request.method === 'PUT').flush(pin('New'));

    old.flush(pin('Old'));
    answerWith('New')('/api/events/1/pin');
    await fixture.whenStable();

    expect(shown()).toBe('New');
    expect(el.querySelector('app-page-notice')).toBeNull();
  });

  it('keeps the message and says nothing when it cannot be loaded', async () => {
    await open('Keep me');

    for (const status of [500, 502]) {
      await refresh((url) => http.expectOne(url).flush('broken', { status, statusText: 'Error' }));
    }

    expect(shown()).toBe('Keep me');
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(el.querySelector('.offline')).toBeNull();
    expect(announced()).toBe('');
  });

  it('pins as the "I am" player and removes it again, from the admin panel', async () => {
    await open(null);
    const me = el.querySelector<HTMLSelectElement>('.me-picker')!;
    me.value = 'Maya';
    me.dispatchEvent(new Event('change'));
    el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
    await fixture.whenStable();

    const area = el.querySelector<HTMLTextAreaElement>('app-admin-panel [name=pin]')!;
    area.value = 'Meet at 14:00';
    area.dispatchEvent(new Event('input'));
    el.querySelector('app-admin-panel .pin-form')!.dispatchEvent(new Event('submit'));
    const save = http.expectOne('/api/events/1/pin');
    expect(save.request.method).toBe('PUT');
    expect(save.request.body).toEqual({ text: 'Meet at 14:00', author: 'Maya', expected: null });
    save.flush(pin('Meet at 14:00'));
    await fixture.whenStable();
    expect(shown()).toBe('Meet at 14:00');
    expect(announced()).toBe('Message pinned.');

    el.querySelector<HTMLButtonElement>('app-admin-panel .unpin')!.click();
    const remove = http.expectOne('/api/events/1/pin');
    expect(remove.request.body).toEqual({ text: '', author: 'Maya', expected: null });
    remove.flush(...nothing());
    await fixture.whenStable();
    expect(shown()).toBeUndefined();
    expect(announced()).toBe('Pin removed.');
  });

  describe('when a teammate pins something else meanwhile', () => {
    const stamped = (text: string, minute: number, author: string | null = 'Maya') => ({
      text,
      author,
      updatedAt: `2027-01-16T10:0${minute}:00.123456789Z`,
    });
    const area = () => el.querySelector<HTMLTextAreaElement>('app-admin-panel [name=pin]')!;
    const notice = () => el.querySelector('app-page-notice')?.textContent;
    const type = (text: string) => {
      area().value = text;
      area().dispatchEvent(new Event('input'));
    };
    const submit = () => {
      el.querySelector('app-admin-panel .pin-form')!.dispatchEvent(new Event('submit'));
      return http.expectOne((request) => request.method === 'PUT');
    };
    const refuse = async (save: TestRequest, current: Pin) => {
      save.flush(
        { detail: 'Maya pinned something else meanwhile, so nothing was changed.', pin: current },
        { status: 409, statusText: 'Conflict' },
      );
      await fixture.whenStable();
    };

    beforeEach(async () => {
      await open('Old');
      await refresh((url) => http.expectOne(url).flush(stamped('Old', 1)));
      el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
      await fixture.whenStable();
    });

    it('keeps the text, shows the other one, and replaces it with a second save', async () => {
      type('Mine');
      const first = submit();
      expect(first.request.body.expected).toBe(stamped('Old', 1).updatedAt);
      await refuse(first, stamped('From Maya', 2));

      expect(shown()).toBe('From Maya');
      expect(area().value).toBe('Mine');
      expect(notice()).toContain(
        'Maya pinned something else while you were typing. ' +
          'Your text is still in the field: save again to replace it.',
      );
      expect(el.querySelector('[role=alert]')).toBeNull();

      // The next refresh brings the same message and leaves both alone.
      await refresh((url) => http.expectOne(url).flush(stamped('From Maya', 2)));
      expect(area().value).toBe('Mine');

      const second = submit();
      expect(second.request.body).toEqual({
        text: 'Mine',
        expected: stamped('From Maya', 2).updatedAt,
      });
      second.flush(stamped('Mine', 3));
      await fixture.whenStable();
      expect(shown()).toBe('Mine');
      expect(notice()).toBeUndefined();
    });

    it('keeps what was typed after the save was sent', async () => {
      type('Mine');
      const save = submit();
      type('Mine and more');
      await refuse(save, stamped('From Maya', 2));

      expect(area().value).toBe('Mine and more');
    });

    it('brings the text back when a refresh showed the other one first', async () => {
      type('Mine');
      const save = submit();
      await refresh((url) => http.expectOne(url).flush(stamped('From Maya', 2)));
      expect(area().value).toBe('From Maya');
      await refuse(save, stamped('From Maya', 2));

      expect(area().value).toBe('Mine');
    });

    it('still lets a later message replace the kept text', async () => {
      type('Mine');
      await refuse(submit(), stamped('From Maya', 2));
      await refresh((url) => http.expectOne(url).flush(stamped('Newer', 3)));

      expect(area().value).toBe('Newer');
    });

    it('no longer says that the text is in the field once a later message replaced it', async () => {
      type('Mine');
      await refuse(submit(), stamped('From Maya', 2));
      await refresh((url) => http.expectOne(url).flush(stamped('Newer', 3)));

      expect(notice()).toContain('Pinned message changed.');
      expect(notice()).not.toContain('Your text is still in the field');
    });

    it('does not remove a message that was not seen yet', async () => {
      el.querySelector<HTMLButtonElement>('app-admin-panel .unpin')!.click();
      const remove = http.expectOne('/api/events/1/pin');
      expect(remove.request.body.expected).toBe(stamped('Old', 1).updatedAt);
      await refuse(remove, stamped('New', 2, null));

      expect(shown()).toBe('New');
      expect(area().value).toBe('New');
      expect(notice()).toContain('Somebody pinned something else, so nothing was removed.');
    });
  });
});

describe('warnings that must be seen, and "I am" before the players are known', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const notice = () => el.querySelector<HTMLElement>('app-page-notice');
  const event = (id: number) => ({
    id,
    name: `CTF ${id}`,
    start: '2027-01-16T09:00:00Z',
    end: '2027-01-17T09:00:00Z',
  });
  const flushBoard = (id: number) => {
    http.expectOne(`/api/events/${id}/challenges`).flush([challenge(3, 'Stack Smash', {})]);
    http.expectOne(`/api/events/${id}/capacity`).flush(capacity);
    http.expectOne(`/api/events/${id}/progress`).flush(progress(0));
    http.expectOne(`/api/events/${id}/game`).flush(game);
    http.expectOne(`/api/events/${id}/notes`).flush({});
    http.expectOne(`/api/events/${id}/activity`).flush([]);
    http.expectOne(`/api/events/${id}/attention`).flush([]);
    http.expectOne(`/api/events/${id}/plan`).flush(noPlan);
  };
  const flushPlayers = () =>
    http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
  const open = async () => {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    http.expectOne('/api/events').flush([event(1), event(2)]);
    flushBoard(1);
    await fixture.whenStable();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(withInterceptors([nothingPinned, noTimers, savingFine])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    localStorage.clear();
    http.verify();
  });

  it('gives the assistant the stored name only once it is a known player', async () => {
    localStorage.setItem('ctfhub.me', 'Maya');
    await open();
    const line = () => el.querySelector('app-assistant-panel .asking')?.textContent?.trim();
    expect(line()).toBe('Set "I am" to ask about your own work.');

    flushPlayers();
    await fixture.whenStable();

    expect(line()).toBe('Asking as Maya.');
  });

  it('drops a notice when the event is switched', async () => {
    await open();
    flushPlayers();
    fixture.componentInstance['warn']('Something to see.');
    await fixture.whenStable();
    // Read out once: by the hidden region, not by the notice as well.
    expect(notice()!.closest('[aria-live], [role=alert], [role=status]')).toBeNull();
    expect(notice()!.querySelector('[aria-live], [role]')).toBeNull();

    const picker = el.querySelector<HTMLSelectElement>('.event-picker')!;
    picker.value = '2';
    picker.dispatchEvent(new Event('change'));
    flushBoard(2);
    await fixture.whenStable();

    expect(notice()).toBeNull();
  });
});

describe('work timers on the server', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const NOW = Date.parse('2027-01-16T12:00:00Z');
  const ago = (ms: number, player: string | null = 'Maya') => ({
    player,
    startedAt: new Date(NOW - ms).toISOString(),
  });
  const URL = '/api/challenges/2/timer';
  /** The stop that counts; without the limit once the user agreed to a very long time. */
  const COUNT_ALL = `${URL}?count=true`;
  const COUNT = `${COUNT_ALL}&maxHours=8`;
  const COUNT_AND_SOLVE = `${COUNT}&solve=true`;
  const card = () => el.querySelector<HTMLElement>('app-challenge-card article[data-id="2"]')!;
  const button = () => card().querySelector<HTMLButtonElement>('.timer-toggle')!;
  const running = () => card().querySelector('.elapsed')?.textContent;
  const alert = () => el.querySelector('[role=alert]')?.textContent;
  const baby = (extra: Partial<Challenge> = {}) =>
    challenge(2, 'Baby RSA', {
      status: 'IN_PROGRESS',
      assignee: 'Sheldon',
      hoursSpent: 1,
      ...extra,
    });

  const flushBoard = (timers: object) => {
    http.expectOne('/api/events/1/challenges').flush([baby()]);
    http.expectOne('/api/events/1/timers').flush(timers);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(0));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush({});
    http.expectOne('/api/events/1/activity').flush([]);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
  };
  /** Checks what a save sends, and answers it with these hours and the numbers asked after it. */
  const flushSave = (
    sent: ChallengePatch,
    hoursSpent: number,
    status: Challenge['status'] = 'IN_PROGRESS',
  ) => {
    const save = http.expectOne('/api/challenges/2');
    expect(save.request.method).toBe('PATCH');
    expect(save.request.body).toEqual(sent);
    save.flush(baby({ status, hoursSpent }));
    flushNumbers();
  };
  const flushNumbers = () => {
    for (const path of [
      'capacity',
      'progress',
      'game',
      'notes',
      'activity',
      'attention',
      'plan',
      'timers',
    ]) {
      const flushed = { capacity, progress: progress(0), game, plan: noPlan }[path];
      const empty = path === 'notes' || path === 'timers' ? {} : [];
      http.expectOne(`/api/events/1/${path}`).flush(flushed ?? empty);
    }
  };
  const open = async (timers: object = {}) => {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    http
      .expectOne('/api/events')
      .flush([{ id: 1, name: 'CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' }]);
    http.expectOne('/api/players').flush([
      { name: 'Sheldon', availableHours: 10 },
      { name: 'Maya', availableHours: 8 },
    ]);
    flushBoard(timers);
    await fixture.whenStable();
  };
  const click = async () => {
    button().click();
    await fixture.whenStable();
  };
  /** Answers the one request of a stop: what it added, and the card as the server has it now. */
  const flushCount = (
    url: string,
    added: number,
    hoursSpent: number,
    status: Challenge['status'] = 'IN_PROGRESS',
  ) => {
    const request = http.expectOne(url);
    expect(request.request.method).toBe('DELETE');
    request.flush({ challenge: baby({ hoursSpent, status }), added });
  };
  const stop = async (added: number, hoursSpent: number, url = COUNT) => {
    await click();
    flushCount(url, added, hoursSpent);
    await fixture.whenStable();
  };
  /** The timer goes without being counted. */
  const flushDrop = (stopped: object) => {
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('DELETE');
    request.flush(stopped);
  };
  /** A backend from before the counting stop only returns the timer; the page then reads the board. */
  const flushOldStop = (url: string, stopped: object) => {
    http.expectOne(url).flush(stopped);
    http.expectOne('/api/events/1/challenges').flush([baby()]);
  };
  const press = (key: string) => {
    card().focus();
    card().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  };

  beforeEach(() => {
    localStorage.clear();
    // Only the clock is faked, so whenStable keeps working.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(withInterceptors([nothingPinned, savingFine])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
    http.verify();
  });

  it('asks for the events, and shows nothing, when the timers of a deleted event are gone', async () => {
    await open();

    fixture.componentInstance['loadTimers'](1);
    http.expectOne('/api/events/1/timers').flush('gone', { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();

    sameEvents(http, fixture);
    expect(alert()).toBeUndefined();
  });

  it('shows a running timer after a load, and in "My work"', async () => {
    localStorage.setItem('ctfhub.me', 'Sheldon');
    await open({ 2: ago(42 * 60_000) });

    expect(running()).toBe('Maya · running 42 min');
    expect(el.querySelector('app-my-work-panel .facts')!.textContent).toContain('timer running');
  });

  it('tells "My work" whether the event has started or ended', async () => {
    localStorage.setItem('ctfhub.me', 'Sheldon');
    vi.setSystemTime(Date.parse('2027-01-16T08:00:00Z'));
    await open();
    const hint = () => el.querySelector('app-my-work-panel .hint')?.textContent;
    const at = async (time: string) => {
      vi.setSystemTime(Date.parse(time));
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      flushBoard({});
      await fixture.whenStable();
    };
    expect(hint()).toBe('The event has not started yet.');

    await at('2027-01-16T09:00:00Z');
    expect(hint()).toBeUndefined();

    await at('2027-01-17T09:00:00Z');
    expect(hint()).toBe('The event has ended: this is what you did.');
  });

  it('tells the plan and attention panels whether the event has started or ended', async () => {
    vi.setSystemTime(Date.parse('2027-01-16T08:00:00Z'));
    await open();
    const empty = (panel: string) => el.querySelector(`${panel} .empty`)?.textContent?.trim();
    const sentences = () => [empty('app-plan-panel'), empty('app-attention-panel')];
    const at = async (time: string) => {
      vi.setSystemTime(Date.parse(time));
      fixture.componentInstance.refresh();
      samePlayers(http, fixture);
      flushBoard({});
      await fixture.whenStable();
    };
    expect(sentences()).toEqual([
      'The event has not started yet. The plan appears once it does.',
      'The event has not started yet.',
    ]);

    await at('2027-01-16T09:00:00Z');
    expect(sentences()).toEqual([
      'No open challenges to plan.',
      'Nothing needs attention right now.',
    ]);

    await at('2027-01-17T09:00:00Z');
    expect(sentences()).toEqual([
      'The event has ended: there is nothing left to plan.',
      'The event has ended.',
    ]);
  });

  it('knows that the event has ended when only the board failed to load', async () => {
    vi.setSystemTime(Date.parse('2027-01-17T09:00:00Z'));
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    http
      .expectOne('/api/events')
      .flush([{ id: 1, name: 'CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' }]);
    http.expectOne('/api/players').flush([{ name: 'Sheldon', availableHours: 10 }]);
    http
      .expectOne('/api/events/1/challenges')
      .flush('broken', { status: 500, statusText: 'Server Error' });
    flushNumbers();
    await fixture.whenStable();

    const text = (panel: string) => el.querySelector(panel)!.textContent;
    expect(text('app-plan-panel')).toContain('The event has ended');
    expect(text('app-attention-panel')).toContain('The event has ended');
    expect(text('app-capacity-panel')).toContain('The event has ended');
    expect(el.querySelector('app-event-summary')).toBeNull();
  });

  it('does not say that nothing is open when the plan is empty but the board is not', async () => {
    await open();
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    http.expectOne('/api/events/1/challenges').flush([challenge(3, 'Warmup', {})]);
    flushNumbers();
    await fixture.whenStable();

    expect(el.querySelector('app-plan-panel .empty')?.textContent?.trim()).toBe(
      'The plan is empty right now.',
    );
  });

  it('names the running timers and stops the own one once the end passes', async () => {
    localStorage.setItem('ctfhub.me', 'Sheldon');
    await open({ 2: ago(60 * 60_000, 'Sheldon') });
    const summary = () => el.querySelector('app-event-summary');
    const capacityText = () => el.querySelector('app-capacity-panel')!.textContent;
    expect(summary()).toBeNull();
    expect(capacityText()).toContain('h planned');

    vi.setSystemTime(Date.parse('2027-01-17T09:00:00Z'));
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushBoard({ 2: ago(60 * 60_000, 'Sheldon') });
    await fixture.whenStable();
    expect(summary()!.textContent).toContain('1 timer is still running: Sheldon on Baby RSA.');
    expect(capacityText()).toContain('The event has ended');
    expect(capacityText()).not.toContain('h planned');

    // It ran for over 8 hours by now, so the same question as on the card comes first.
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    summary()!.querySelector<HTMLButtonElement>('.stop')!.click();
    flushCount(COUNT_ALL, 22, 23);
    flushNumbers();
    await fixture.whenStable();
    expect(summary()!.querySelector('.running, .stop')).toBeNull();
  });

  it('shows the timer a teammate started after a refresh', async () => {
    await open();
    expect(running()).toBeUndefined();

    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushBoard({ 2: ago(60_000) });
    await fixture.whenStable();

    expect(running()).toBe('Maya · running 1 min');
  });

  it('starts a timer under the "I am" name', async () => {
    localStorage.setItem('ctfhub.me', 'Sheldon');
    await open();
    await click();
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ player: 'Sheldon' });
    request.flush(ago(0, 'Sheldon'));
    await fixture.whenStable();

    expect(running()).toBe('You · running 0 min');
  });

  it('adds the elapsed hours, rounded, when the timer is stopped', async () => {
    await open({ 2: ago(725_000) });
    await stop(0.2, 1.2);

    flushNumbers();
    await fixture.whenStable();
    expect(button().textContent).toContain('Start timer');
  });

  it('saves nothing for less than 36 seconds', async () => {
    await open({ 2: ago(35_000) });
    await stop(0, 1);

    expect(button().textContent).toContain('Start timer');
  });

  it('adds nothing when somebody else stopped the timer first', async () => {
    await open({ 2: ago(3_600_000) });
    await stop(0, 1);

    expect(button().textContent).toContain('Start timer');
  });

  const tooLong = { status: 409, statusText: 'Conflict' };
  const question = 'This timer ran for 13 h 20 min. Add all of it to the hours spent?';

  it('adds a very long time on stop after OK', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await open({ 2: ago(48_000_000) });
    await stop(13.33, 14.33, COUNT_ALL);

    expect(confirm).toHaveBeenCalledExactlyOnceWith(question);
    flushNumbers();
  });

  it('drops a very long timer on stop after Cancel', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await open({ 2: ago(48_000_000) });
    await click();
    flushDrop(ago(48_000_000));
    await fixture.whenStable();

    expect(running()).toBeUndefined();
  });

  it('counts the timer when the "s" key solves the card', async () => {
    await open({ 2: ago(30 * 60_000) });
    press('s');

    flushCount(COUNT_AND_SOLVE, 0.5, 1.5, 'SOLVED');
    flushNumbers();
  });

  it('stops a refused long timer when the "s" key solves the card', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await open({ 2: ago(48_000_000) });
    press('s');

    flushDrop(ago(48_000_000));
    flushSave({ status: 'SOLVED' }, 1, 'SOLVED');
  });

  const pickSolved = () => {
    const select = card().querySelector<HTMLSelectElement>('select.status')!;
    select.value = 'SOLVED';
    select.dispatchEvent(new Event('change'));
  };
  /** Sets the card to solved; the server counts the timer in the same request. */
  const solve = async (added: number, hoursSpent: number) => {
    pickSolved();
    flushCount(COUNT_AND_SOLVE, added, hoursSpent, 'SOLVED');
    await fixture.whenStable();
  };

  it("keeps the server's hours when a teammate stopped the timer before the solve", async () => {
    await open({ 2: ago(3_600_000) });
    await solve(0, 2);

    flushNumbers();
    await fixture.whenStable();
    expect(card().textContent).toContain('2 h spent');
  });

  it('counts the time from the start the server returns, on top of its hours', async () => {
    await open({ 2: ago(3_600_000) });
    // A teammate restarted the timer and changed the hours since the last refresh.
    await solve(0.5, 3.5);

    flushNumbers();
    await fixture.whenStable();
    expect(card().textContent).toContain('3.5 h spent');
  });

  it('does not ask about a long timer of a card that is no longer on the page', async () => {
    const confirm = vi.spyOn(window, 'confirm');
    await open({ 2: ago(60_000) });
    await click();
    fixture.componentInstance['selectedEventId'].set(7);
    http.expectOne(COUNT).flush({ elapsedHours: 48_000 / 3600 }, tooLong);
    await fixture.whenStable();

    // afterEach verifies that the timer was neither counted nor dropped.
    expect(confirm).not.toHaveBeenCalled();
    expect(el.textContent).toContain('The timer on "Baby RSA" ran very long and is still running.');
  });

  it('also says that the solve was lost when the long timer refused one', async () => {
    await open({ 2: ago(60_000) });
    pickSolved();
    fixture.componentInstance['selectedEventId'].set(7);
    http.expectOne(COUNT_AND_SOLVE).flush({ elapsedHours: 48_000 / 3600 }, tooLong);
    await fixture.whenStable();

    expect(el.textContent).toContain(
      'The timer on "Baby RSA" ran very long and is still running. It was not marked solved.',
    );
  });

  it('asks about a long timer that only the server knows, and adds nothing after Cancel', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await open({ 2: ago(60_000) });
    pickSolved();
    http.expectOne(COUNT_AND_SOLVE).flush({ elapsedHours: 48_000 / 3600 }, tooLong);
    flushDrop(ago(48_000_000));
    await fixture.whenStable();

    expect(confirm).toHaveBeenCalledExactlyOnceWith(question);
    flushSave({ status: 'SOLVED' }, 1, 'SOLVED');
  });

  it('does not solve when the timer cannot be stopped', async () => {
    await open({ 2: ago(60_000) });
    press('s');
    // A second try while the first waits sends nothing.
    press('s');
    http.expectOne(COUNT_AND_SOLVE).flush({}, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(alert()).toContain('Baby RSA: could not save the change');
    expect(running()).toBe('Maya · running 1 min');
    expect(card().querySelector<HTMLSelectElement>('select.status')!.value).toBe('IN_PROGRESS');
  });

  it('takes the timer hours back with an undo of the solve', async () => {
    await open({ 2: ago(30 * 60_000) });
    await solve(0.5, 2.5);
    flushNumbers();
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();

    const undo = http.expectOne('/api/challenges/2');
    expect(undo.request.body).toEqual({ status: 'IN_PROGRESS', hoursSpent: 2 });
    undo.flush(baby({ hoursSpent: 2 }));
    for (const request of http.match((r) => r.method === 'GET')) {
      request.flush(request.request.url.endsWith('/plan') ? noPlan : null);
    }
  });

  it('says why a timer could not be started or stopped, and keeps the card as it was', async () => {
    await open();
    await click();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(alert()).toContain('Baby RSA: could not start the timer');
    expect(button().textContent).toContain('Start timer');

    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushBoard({ 2: ago(60_000) });
    await fixture.whenStable();
    await click();
    http.expectOne(COUNT).error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(alert()).toContain('Baby RSA: could not stop the timer');
    expect(running()).toBe('Maya · running 1 min');
  });

  it("adds the time to the server's hours when a teammate changed them before the stop", async () => {
    await open({ 2: ago(30 * 60_000) });
    await stop(0.5, 3.5);

    flushNumbers();
    expect(card().textContent).toContain('3.5 h spent');
  });

  const lost = 'Could not save 42 min on Baby RSA. Add it by hand.';
  const notice = () => el.querySelector('app-page-notice')?.textContent;
  const refused = { status: 500, statusText: 'Error' };
  /** Takes the request that starts the stopped timer again, with its old start. */
  const restart = () => {
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(ago(42 * 60_000));
    return request;
  };
  const failSave = async () => {
    await open({ 2: ago(42 * 60_000) });
    await click();
    flushOldStop(COUNT, ago(42 * 60_000));
    await fixture.whenStable();
    http.expectOne('/api/challenges/2').flush({}, refused);
  };

  it('starts the timer again with its old start when the save after a stop fails', async () => {
    await failSave();
    restart().flush(ago(42 * 60_000));
    await fixture.whenStable();

    expect(running()).toBe('Maya · running 42 min');
    expect(card().textContent).toContain('1 h spent');
    expect(alert()).toContain('Baby RSA: could not save the change');
    expect(notice()).toBeUndefined();
  });

  it('says how much time was not saved when the server starts the timer "now"', async () => {
    await failSave();
    restart().flush(ago(0));
    await fixture.whenStable();

    expect(running()).toBe('Maya · running 0 min');
    expect(notice()).toContain(lost);
  });

  it('says how much time was not saved when the timer cannot be started again', async () => {
    await failSave();
    restart().flush({}, refused);
    await fixture.whenStable();

    expect(running()).toBeUndefined();
    expect(notice()).toContain(lost);
  });

  it('starts the timer again when the board cannot be read after a stop', async () => {
    await open({ 2: ago(42 * 60_000) });
    await click();
    http.expectOne(COUNT).flush(ago(42 * 60_000));
    http.expectOne('/api/events/1/challenges').flush({}, refused);
    restart().flush(ago(42 * 60_000));
    await fixture.whenStable();

    expect(running()).toBe('Maya · running 42 min');
    expect(alert()).toContain('Baby RSA: could not save the change');
  });

  it('starts the timer again when a solve cannot be saved', async () => {
    await open({ 2: ago(42 * 60_000) });
    pickSolved();
    flushOldStop(COUNT_AND_SOLVE, ago(42 * 60_000));
    await fixture.whenStable();
    http.expectOne('/api/challenges/2').flush({}, refused);
    restart().flush(ago(42 * 60_000));
    await fixture.whenStable();

    expect(running()).toBe('Maya · running 42 min');
    expect(card().querySelector<HTMLSelectElement>('select.status')!.value).toBe('IN_PROGRESS');
  });

  it('does not bring back refused hours when the solve cannot be saved', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    await open({ 2: ago(48_000_000) });
    pickSolved();
    flushDrop(ago(48_000_000));
    await fixture.whenStable();

    // afterEach verifies that no timer is started.
    http.expectOne('/api/challenges/2').flush({}, refused);
  });

  it('starts and stops the timer with the "t" key', async () => {
    await open();
    press('t');
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    request.flush(ago(30 * 60_000));
    await fixture.whenStable();

    press('t');
    // A second press while the first waits sends nothing.
    press('t');
    flushCount(COUNT, 0.5, 1.5);
    flushNumbers();
  });

  it('solves the card when "s" follows "t" before the timer has stopped', async () => {
    await open({ 2: ago(30 * 60_000) });
    press('t');
    press('s');

    flushCount(COUNT, 0.5, 1.5);
    flushNumbers();
    flushCount(COUNT_AND_SOLVE, 0, 1.5, 'SOLVED');
    flushNumbers();
    await fixture.whenStable();

    // One undo takes back both.
    el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
    flushSave({ status: 'IN_PROGRESS', hoursSpent: 1 }, 1);
  });

  it('does not count twice when the answer to a stop was lost', async () => {
    await open({ 2: ago(30 * 60_000) });
    await click();
    http.expectOne(COUNT).error(new ProgressEvent('error'));
    await fixture.whenStable();
    expect(running()).toBe('Maya · running 30 min');

    // The server had counted it, so now no timer runs there.
    await stop(0, 1.5);

    expect(card().textContent).toContain('1.5 h spent');
    expect(button().textContent).toContain('Start timer');
  });

  it('counts a long timer that only the server knows after OK, without a limit', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await open({ 2: ago(60_000) });
    await click();
    http.expectOne(COUNT).flush({ elapsedHours: 48_000 / 3600 }, tooLong);
    flushCount(COUNT_ALL, 13.33, 14.33);
    flushNumbers();
    await fixture.whenStable();

    expect(confirm).toHaveBeenCalledExactlyOnceWith(question);
    expect(card().textContent).toContain('14.33 h spent');
  });

  it('shows why the server refused a stop, and leaves the timer running', async () => {
    await open({ 2: ago(60_000) });
    press('s');
    http
      .expectOne(COUNT_AND_SOLVE)
      .flush(
        { detail: 'Hours spent must be a number from 0 to 1000.' },
        { ...tooLong, status: 400 },
      );
    await fixture.whenStable();

    expect(alert()).toContain('Baby RSA: Hours spent must be a number from 0 to 1000.');
    expect(running()).toBe('Maya · running 1 min');
  });

  it('sends a change made during a stop after it, so no older answer replaces a newer one', async () => {
    await open({ 2: ago(30 * 60_000) });
    press('t');
    press('x');
    http.expectNone('/api/challenges/2');

    flushCount(COUNT, 0.5, 1.5);
    flushNumbers();
    flushSave({ status: 'STUCK' }, 1.5, 'STUCK');
  });

  it('solves last when something else was changed between the stop and the solve', async () => {
    await open({ 2: ago(30 * 60_000) });
    press('t');
    press('x');
    press('s');

    flushCount(COUNT, 0.5, 1.5);
    flushNumbers();
    flushSave({ status: 'STUCK' }, 1.5, 'STUCK');
    flushCount(COUNT_AND_SOLVE, 0, 1.5, 'SOLVED');
    flushNumbers();
  });

  it('leaves the hours alone in an undo when the timer added nothing', async () => {
    await open({ 2: ago(10_000) });
    await solve(0, 1.333);
    flushNumbers();
    await fixture.whenStable();

    el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
    flushSave({ status: 'IN_PROGRESS' }, 1.333);
  });

  it('keeps the focus on the timer button when it changes', async () => {
    await open();
    document.body.append(el);
    const later = () => new Promise((done) => setTimeout(done));
    button().focus();
    await click();
    http.expectOne(URL).flush(ago(0));
    await fixture.whenStable();
    await later();
    expect(button().textContent).toContain('Stop timer');
    expect(document.activeElement).toBe(button());

    await stop(0, 1);
    await later();
    expect(button().textContent).toContain('Start timer');
    expect(document.activeElement).toBe(button());
    el.remove();
  });

  it('still adds the time itself for a backend that only stops the timer', async () => {
    await open({ 2: ago(30 * 60_000) });
    await click();
    flushOldStop(COUNT, ago(30 * 60_000));

    flushSave({ addHours: 0.5 }, 1.5);
  });

  it('keeps a started timer when an older refresh answers after it', async () => {
    await open();
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    const old = http.expectOne('/api/events/1/timers');
    http.match((request) => request.url.startsWith('/api/events/1/'));
    press('t');
    http.expectOne(URL).flush(ago(0));

    old.flush({});
    await fixture.whenStable();
    expect(running()).toBe('Maya · running 0 min');
    http.expectOne('/api/events/1/timers').flush({ 2: ago(0) });
  });

  it('ignores a timer that was started on an event that was left', async () => {
    await open();
    press('t');
    fixture.componentInstance['selectedEventId'].set(7);
    http.expectOne(URL).flush(ago(0));

    expect(fixture.componentInstance['timers']()).toEqual({});
  });

  it('ignores "t" while typing in a field', async () => {
    await open();
    const hours = card().querySelector<HTMLInputElement>('input.hours')!;
    hours.focus();
    hours.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));

    // afterEach verifies that nothing was sent.
    expect(button().textContent).toContain('Start timer');
  });

  it('ignores "t" when the shortcuts are off', async () => {
    localStorage.setItem('ctfhub.shortcuts', 'off');
    await open();
    press('t');

    expect(button().textContent).toContain('Start timer');
  });

  it('puts the old hours back with an undo after a stop, and leaves the timer stopped', async () => {
    await open({ 2: ago(30 * 60_000) });
    await stop(0.5, 2.5);
    flushNumbers();
    await fixture.whenStable();
    expect(el.querySelector('app-undo-bar')!.textContent).toContain('Baby RSA hours set to 2.5.');

    el.querySelector<HTMLButtonElement>('app-undo-bar .undo')!.click();
    flushSave({ hoursSpent: 2 }, 2);
    await fixture.whenStable();

    expect(button().textContent).toContain('Start timer');
  });

  it('moves a timer from the old browser storage to the server, once', async () => {
    localStorage.setItem('ctfhub.me', 'Maya');
    localStorage.setItem('ctfhub.timers', JSON.stringify({ 2: NOW - 60_000 }));
    fixture = TestBed.createComponent(App);
    http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);

    const request = http.expectOne(URL);
    expect(request.request.body).toEqual(ago(60_000));
    expect(localStorage.getItem('ctfhub.timers')).toBeNull();
    request.flush(ago(60_000));
    http.expectOne('/api/events').flush([]);
  });
});

describe('the save status on the page', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const URL = '/api/state/status';
  const warning = () => el.querySelector('app-save-status .warning')?.textContent?.trim();
  const hint = () => el.querySelector('main > .note')?.textContent?.replace(/\s+/g, ' ').trim();
  const failing = { file: true, lastSaved: null, lastError: 'Disk full.' };

  /** Answers the board and its numbers, all but the save status. */
  const flushBoard = (challenges: Challenge[]) => {
    http.expectOne('/api/events/1/challenges').flush(challenges);
    http.expectOne('/api/events/1/capacity').flush(capacity);
    http.expectOne('/api/events/1/progress').flush(progress(0));
    http.expectOne('/api/events/1/game').flush(game);
    http.expectOne('/api/events/1/notes').flush({});
    http.expectOne('/api/events/1/activity').flush([]);
    http.expectOne('/api/events/1/attention').flush([]);
    http.expectOne('/api/events/1/plan').flush(noPlan);
  };
  const open = async (challenges: Challenge[] = []) => {
    fixture = TestBed.createComponent(App);
    el = fixture.nativeElement as HTMLElement;
    http
      .expectOne('/api/events')
      .flush([{ id: 1, name: 'CTF', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' }]);
    http.expectOne('/api/players').flush([]);
    flushBoard(challenges);
    await fixture.whenStable();
  };
  const refresh = () => {
    fixture.componentInstance.refresh();
    samePlayers(http, fixture);
    flushBoard([]);
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(withInterceptors([nothingPinned, noTimers])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    localStorage.clear();
    http.verify();
  });

  it('asks on load and on every refresh, and drops the warning when saving works', async () => {
    await open();
    http.expectOne(URL).flush(failing);
    await fixture.whenStable();
    expect(warning()).toContain('Changes are not being saved to disk. Disk full.');

    refresh();
    http.expectOne(URL).flush({ file: true, lastSaved: '2027-01-16T10:00:00Z', lastError: null });
    await fixture.whenStable();

    expect(warning()).toBeUndefined();
    expect(el.querySelector('app-save-status')?.textContent).toContain('Saving works again.');
  });

  it('shows nothing for a failed status request and keeps what it knew', async () => {
    await open();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    await fixture.whenStable();
    expect(el.querySelector('app-save-status')?.textContent?.trim()).toBe('');
    expect(el.querySelector('[role=alert]')).toBeNull();

    refresh();
    http.expectOne(URL).flush(failing);
    refresh();
    http.expectOne(URL).flush({}, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(warning()).toContain('Disk full.');
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('says how to add challenges to an event without any, in both modes', async () => {
    await open();
    http.expectOne(URL).flush({ file: false, lastSaved: null, lastError: null });
    expect(hint()).toBe('This event has no challenges yet. Switch on Admin mode to add them.');

    el.querySelector<HTMLInputElement>('.admin-toggle input')!.click();
    await fixture.whenStable();

    expect(hint()).toBe('This event has no challenges yet. Add them in the Admin panel below.');
  });

  it('has no such sentence when the event has challenges', async () => {
    await open([challenge(1, 'Baby RSA', {})]);
    http.expectOne(URL).flush({ file: false, lastSaved: null, lastError: null });

    expect(hint()).toBeUndefined();
  });
});
