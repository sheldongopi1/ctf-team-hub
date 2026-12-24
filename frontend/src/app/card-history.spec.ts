import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CardHistory, ChallengeHistory, historyByChallenge } from './card-history';
import { Activity } from './hub.service';

/** Entry `id` happened on this day of December 2026 at 14:05 local time. */
const entry = (id: number, day = 24, challengeId = 7): Activity => ({
  id,
  eventId: 1,
  time: new Date(2026, 11, day, 14, 5).toISOString(),
  kind: 'EDITED',
  challengeId,
  challengeName: 'Baby RSA',
  player: null,
  text: `Entry ${id}`,
});

/** Newest first, like the feed. */
const entries = (count: number) => Array.from({ length: count }, (_, i) => entry(count - i));

describe('historyByChallenge', () => {
  it('splits the feed per challenge and keeps its order', () => {
    const histories = historyByChallenge([entry(3), entry(2, 24, 8), entry(1)]);

    expect(histories.get(7)!.entries.map((a) => a.id)).toEqual([3, 1]);
    expect(histories.get(8)!.entries.map((a) => a.id)).toEqual([2]);
    expect(histories.get(9)).toBeUndefined();
  });

  it('says older entries may be missing once the feed is full', () => {
    expect(historyByChallenge(entries(49)).get(7)!.older).toBe(false);
    expect(historyByChallenge(entries(50)).get(7)!.older).toBe(true);
  });
});

describe('CardHistory', () => {
  let fixture: ComponentFixture<CardHistory>;

  const render = async (history: ChallengeHistory | undefined) => {
    fixture = TestBed.createComponent(CardHistory);
    fixture.componentRef.setInput('name', 'Baby RSA');
    fixture.componentRef.setInput('history', history);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const items = (el: HTMLElement) =>
    [...el.querySelectorAll('li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 18, 0));
  });

  afterEach(() => vi.useRealTimers());

  it('renders nothing without entries', async () => {
    expect((await render(undefined)).querySelector('details')).toBeNull();
    expect((await render({ entries: [], older: true })).textContent!.trim()).toBe('');
  });

  it('is closed, counts the entries and names the challenge', async () => {
    const el = await render({ entries: entries(4), older: false });

    expect(el.querySelector('details')!.open).toBe(false);
    const summary = el.querySelector('summary')!;
    expect(summary.textContent!.trim()).toBe('History · 4');
    expect(summary.getAttribute('aria-label')).toBe('History of Baby RSA, 4 entries');
    expect(el.querySelector('button')).toBeNull();
    expect(el.querySelector('p')).toBeNull();
  });

  it('lists newest first, with the date for another day', async () => {
    const el = await render({ entries: [entry(2), entry(1, 23)], older: false });

    expect(items(el)).toEqual(['Thu 14:05 Entry 2', 'Wed 23 Dec 14:05 Entry 1']);
  });

  it('names who made a change when that is not the player of the entry', async () => {
    const list = [
      { ...entry(3), player: 'Maya', actor: 'Jax' },
      { ...entry(2), player: 'Maya', actor: 'Maya' },
      { ...entry(1), player: 'Maya', actor: null },
    ];
    const el = await render({ entries: list, older: false });

    expect(items(el)).toEqual([
      'Thu 14:05 Entry 3 · by Jax',
      'Thu 14:05 Entry 2',
      'Thu 14:05 Entry 1',
    ]);
    expect(el.querySelector('.actor')?.textContent).toBe('· by Jax');
  });

  it('shows 8 entries until all are asked for', async () => {
    const el = await render({ entries: entries(14), older: false });
    expect(items(el)).toHaveLength(8);
    const button = el.querySelector('button')!;
    expect(button.textContent!.replace(/\s+/g, ' ').trim()).toBe('Show all 14 entries of Baby RSA');

    button.click();
    await fixture.whenStable();

    expect(items(el)).toHaveLength(14);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('says when older entries may be missing', async () => {
    const el = await render({ entries: entries(1), older: true });

    expect(el.querySelector('p')!.textContent).toBe('Older entries may not be shown here.');
  });
});

describe('CardHistory with a full feed', () => {
  const URL = '/api/challenges/7/activity';
  const LINE = 'Older entries may not be shown here.';
  let fixture: ComponentFixture<CardHistory>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const feed = (history: ChallengeHistory | undefined) => {
    fixture.componentRef.setInput('history', history);
    return fixture.whenStable();
  };
  const full = (...ids: number[]): ChallengeHistory => ({
    entries: ids.map((id) => entry(id)),
    older: true,
  });
  const render = async (history: ChallengeHistory | undefined) => {
    fixture = TestBed.createComponent(CardHistory);
    fixture.componentRef.setInput('name', 'Baby RSA');
    fixture.componentRef.setInput('challengeId', 7);
    el = fixture.nativeElement as HTMLElement;
    await feed(history);
  };
  const toggle = async (open = true) => {
    const details = el.querySelector('details')!;
    details.open = open;
    details.dispatchEvent(new Event('toggle'));
    await fixture.whenStable();
  };
  const answer = async (...ids: number[]) => {
    http.expectOne(URL).flush(ids.map((id) => entry(id)));
    await fixture.whenStable();
  };
  const summary = () => el.querySelector('summary')!.textContent!.replace(/\s+/g, ' ').trim();
  const line = () => el.querySelector('p')?.textContent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks nothing while closed', async () => {
    await render(full(3, 2));
    await feed(full(4, 3, 2));

    http.expectNone(URL);
  });

  it('asks nothing when the feed is not full', async () => {
    await render({ entries: entries(2), older: false });
    await toggle();

    http.expectNone(URL);
  });

  it('shows the whole history once opened, and counts it', async () => {
    await render(full(5, 4));
    await toggle();
    expect(summary()).toBe('History · 2');
    expect(line()).toBe(LINE);

    await answer(5, 4, 3, 2, 1);

    expect(summary()).toBe('History · 5');
    expect(el.querySelectorAll('li')).toHaveLength(5);
    expect(line()).toBeUndefined();
  });

  it('keeps what it has when the request fails', async () => {
    await render(full(5, 4));
    await toggle();
    http.expectOne(URL).flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(line()).toBe(LINE);
  });

  it('does not ask again on a refresh, only after closing', async () => {
    await render(full(5, 4));
    await toggle();
    await answer(5, 4, 3);

    await feed(full(5, 4));
    http.expectNone(URL);
    expect(summary()).toBe('History · 3');

    await toggle(false);
    await toggle();
    await answer(5, 4, 3);
  });

  it('asks once more when the feed has a newer entry', async () => {
    await render(full(5));
    await toggle();
    await answer(5, 4);

    await feed(full(6, 5));
    expect(summary()).toBe('History · 3');
    await feed(full(6, 5));

    await answer(6, 5, 4);
    await feed(full(6, 5));
    http.expectNone(URL);
  });

  it('counts a newer entry while closed, without asking', async () => {
    await render(full(5));
    await toggle();
    await answer(5, 4);
    await toggle(false);

    await feed(full(6, 5));

    expect(summary()).toBe('History · 3');
    http.expectNone(URL);
  });

  it('offers the history of a challenge the feed has nothing about', async () => {
    const other = Array.from({ length: 50 }, (_, i) => entry(50 - i, 24, 8));
    await render(historyByChallenge(other).get(7));
    expect(summary()).toBe('History');
    expect(el.querySelector('summary')!.getAttribute('aria-label')).toBe('History of Baby RSA');
    http.expectNone(URL);

    await toggle();
    await answer();

    expect(summary()).toBe('History');
    expect(line()).toBe('The log has nothing about this challenge.');
  });

  it('drops the request with the card', async () => {
    await render(full(5));
    await toggle();
    const request = http.expectOne(URL);

    fixture.destroy();

    expect(request.cancelled).toBe(true);
  });
});
