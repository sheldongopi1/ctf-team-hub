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
