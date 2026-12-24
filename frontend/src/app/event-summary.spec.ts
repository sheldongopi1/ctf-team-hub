import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EventSummary, summarize } from './event-summary';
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

  it('says so when the event had no challenges', async () => {
    fixture.componentRef.setInput('challenges', []);
    await fixture.whenStable();

    expect(el.querySelector('.empty')?.textContent).toContain('no challenges');
    expect(el.querySelector('table')).toBeNull();
  });

  it('says so when nobody solved anything', async () => {
    fixture.componentRef.setInput('challenges', [board[3]]);
    await fixture.whenStable();

    expect(el.textContent).toContain('Nobody solved a challenge.');
    expect(el.querySelectorAll('table').length).toBe(1);
  });
});
