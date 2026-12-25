import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  BoardFilter,
  BoardFilterBar,
  NO_FILTER,
  isFiltering,
  matches,
  sorted,
  usableFilter,
} from './board-filter';
import { Challenge } from './hub.service';

const challenge = (extra: Partial<Challenge>): Challenge => ({
  id: 1,
  eventId: 1,
  name: 'Baby RSA',
  category: 'CRYPTO',
  points: 200,
  status: 'IN_PROGRESS',
  assignee: 'Sheldon',
  estimateHours: 3,
  hoursSpent: 1,
  solvedAt: null,
  firstBlood: false,
  ...extra,
});

describe('matches', () => {
  it('shows everything without a filter', () => {
    expect(matches(challenge({}), NO_FILTER, '')).toBe(true);
    expect(isFiltering(NO_FILTER)).toBe(false);
  });

  it('filters on category', () => {
    expect(matches(challenge({}), { ...NO_FILTER, category: 'CRYPTO' }, '')).toBe(true);
    expect(matches(challenge({}), { ...NO_FILTER, category: 'WEB' }, '')).toBe(false);
  });

  it('filters on my own challenges, and shows none while "I am" is not set', () => {
    const mine = { ...NO_FILTER, onlyMine: true };

    expect(matches(challenge({}), mine, 'Sheldon')).toBe(true);
    expect(matches(challenge({}), mine, 'Maya')).toBe(false);
    expect(matches(challenge({ assignee: null }), mine, 'Maya')).toBe(false);
    expect(matches(challenge({ assignee: null }), mine, '')).toBe(false);
  });

  it('searches in the name, ignoring case and spaces around the words', () => {
    expect(matches(challenge({}), { ...NO_FILTER, search: '  rsa ' }, '')).toBe(true);
    expect(matches(challenge({}), { ...NO_FILTER, search: 'heap' }, '')).toBe(false);
    expect(isFiltering({ ...NO_FILTER, search: '   ' })).toBe(false);
  });

  it('needs every part of the filter to match', () => {
    const filter: BoardFilter = { category: 'CRYPTO', onlyMine: true, search: 'baby' };

    expect(matches(challenge({}), filter, 'Sheldon')).toBe(true);
    expect(matches(challenge({ category: 'WEB' }), filter, 'Sheldon')).toBe(false);
  });
});

describe('matches on assignee and solved', () => {
  it('filters on a player or on nobody', () => {
    expect(matches(challenge({}), { ...NO_FILTER, assignee: 'Sheldon' }, '')).toBe(true);
    expect(matches(challenge({}), { ...NO_FILTER, assignee: 'Maya' }, '')).toBe(false);
    expect(matches(challenge({}), { ...NO_FILTER, assignee: null }, '')).toBe(false);
    expect(matches(challenge({ assignee: null }), { ...NO_FILTER, assignee: null }, '')).toBe(true);
    expect(isFiltering({ ...NO_FILTER, assignee: null })).toBe(true);
  });

  it('lets "only mine" win over the assignee choice', () => {
    const filter = { ...NO_FILTER, onlyMine: true, assignee: 'Maya' };

    expect(matches(challenge({}), filter, 'Sheldon')).toBe(true);
  });

  it('hides solved challenges, also combined with the other parts', () => {
    const filter = { ...NO_FILTER, hideSolved: true };

    expect(matches(challenge({ status: 'SOLVED' }), filter, '')).toBe(false);
    expect(matches(challenge({}), filter, '')).toBe(true);
    expect(matches(challenge({}), { ...filter, assignee: 'Sheldon' }, '')).toBe(true);
    expect(matches(challenge({}), { ...filter, assignee: null }, '')).toBe(false);
    expect(isFiltering(filter)).toBe(true);
  });
});

describe('usableFilter', () => {
  const players = [{ name: 'Maya', availableHours: 8 }];

  it('drops a player who no longer exists, once the players are known', () => {
    const filter = { ...NO_FILTER, assignee: 'Ghost' };

    expect(usableFilter(filter, players, '')).toEqual(NO_FILTER);
    expect(usableFilter(filter, [], '')).toEqual(filter);
    expect(usableFilter({ ...NO_FILTER, assignee: null }, players, '').assignee).toBeNull();
  });

  it('drops "only mine" while "I am" is not set', () => {
    const filter = { ...NO_FILTER, onlyMine: true };

    expect(usableFilter(filter, players, '').onlyMine).toBe(false);
    expect(usableFilter(filter, players, 'Maya').onlyMine).toBe(true);
  });
});

describe('sorted', () => {
  const small = challenge({ id: 1, name: 'Small', points: 100, estimateHours: 1 });
  const big = challenge({ id: 2, name: 'Big', points: 400, estimateHours: 8 });
  const middle = challenge({ id: 3, name: 'Middle', points: 300, estimateHours: 0 });
  const names = (list: Challenge[]) => list.map((c) => c.name);

  it('keeps the board order by default and does not change the list it was given', () => {
    const list = [small, big, middle];
    expect(sorted(list, 'BOARD')).toBe(list);
    sorted(list, 'POINTS');
    expect(names(list)).toEqual(['Small', 'Big', 'Middle']);
  });

  it('puts the most points first', () => {
    expect(names(sorted([small, big, middle], 'POINTS'))).toEqual(['Big', 'Middle', 'Small']);
  });

  it('takes an estimate under one hour as it is', () => {
    const quick = challenge({ id: 4, name: 'Quick', points: 60, estimateHours: 0.5 });

    expect(names(sorted([small, quick], 'VALUE'))).toEqual(['Quick', 'Small']);
  });

  it('puts the most points per estimated hour first, counting no estimate as one hour', () => {
    // Middle: 300 per hour, Small: 100 per hour, Big: 50 per hour.
    expect(names(sorted([small, big, middle], 'VALUE'))).toEqual(['Middle', 'Small', 'Big']);
  });
});

describe('BoardFilterBar', () => {
  let fixture: ComponentFixture<BoardFilterBar>;
  let el: HTMLElement;
  let changes: BoardFilter[];

  beforeEach(async () => {
    fixture = TestBed.createComponent(BoardFilterBar);
    fixture.componentRef.setInput('filter', NO_FILTER);
    fixture.componentRef.setInput('total', 12);
    fixture.componentRef.setInput('shown', 12);
    changes = [];
    fixture.componentInstance.changed.subscribe((filter) => changes.push(filter));
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('reports each change as a whole new filter', () => {
    const search = el.querySelector<HTMLInputElement>('.search')!;
    search.value = 'rsa';
    search.dispatchEvent(new Event('input'));
    const category = el.querySelector<HTMLSelectElement>('.category')!;
    category.value = 'PWN';
    category.dispatchEvent(new Event('change'));

    expect(changes).toEqual([
      { category: 'ALL', onlyMine: false, search: 'rsa' },
      { category: 'PWN', onlyMine: false, search: '' },
    ]);
  });

  it('explains why "only mine" is off while "I am" is not set', async () => {
    expect(el.querySelector<HTMLInputElement>('.mine')!.disabled).toBe(true);
    expect(el.querySelector('.why')?.textContent).toContain('set "I am" first');

    fixture.componentRef.setInput('hasMe', true);
    await fixture.whenStable();

    expect(el.querySelector<HTMLInputElement>('.mine')!.disabled).toBe(false);
    expect(el.querySelector('.why')).toBeNull();
  });

  it('shows the count and a clear button only while a filter is on', async () => {
    expect(el.querySelector('.count')).toBeNull();
    expect(el.querySelector('.clear')).toBeNull();

    fixture.componentRef.setInput('filter', { ...NO_FILTER, category: 'WEB' });
    fixture.componentRef.setInput('shown', 2);
    await fixture.whenStable();

    expect(el.querySelector('.count')?.textContent).toBe('Showing 2 of 12');
    el.querySelector<HTMLButtonElement>('.clear')!.click();
    expect(changes).toEqual([NO_FILTER]);
  });

  it('offers everybody, nobody and each player as assignee', async () => {
    fixture.componentRef.setInput('players', [{ name: 'Maya', availableHours: 8 }]);
    await fixture.whenStable();
    const select = el.querySelector<HTMLSelectElement>('.assignee')!;
    expect([...select.options].map((o) => o.textContent?.trim())).toEqual([
      'All',
      'Nobody',
      'Maya',
    ]);

    for (const value of ['NOBODY', '=Maya']) {
      select.value = value;
      select.dispatchEvent(new Event('change'));
    }
    fixture.componentRef.setInput('filter', { ...NO_FILTER, assignee: 'Maya' });
    await fixture.whenStable();
    expect(select.value).toBe('=Maya');
    select.value = 'ALL';
    select.dispatchEvent(new Event('change'));

    expect(changes.map((c) => c.assignee)).toEqual([null, 'Maya', undefined]);
  });

  it('disables the assignee under "only mine" and shows who I am', async () => {
    fixture.componentRef.setInput('players', [
      { name: 'Maya', availableHours: 8 },
      { name: 'Sheldon', availableHours: 10 },
    ]);
    fixture.componentRef.setInput('hasMe', true);
    fixture.componentRef.setInput('me', 'Sheldon');
    fixture.componentRef.setInput('filter', { ...NO_FILTER, onlyMine: true, assignee: 'Maya' });
    await fixture.whenStable();
    const select = el.querySelector<HTMLSelectElement>('.assignee')!;

    expect(select.disabled).toBe(true);
    expect(select.value).toBe('=Sheldon');
  });

  it('says how many challenges are left and clears every part', async () => {
    const status = el.querySelector('[role=status]')!;
    expect(status.textContent?.trim()).toBe('');

    fixture.componentRef.setInput('filter', { ...NO_FILTER, hideSolved: true });
    fixture.componentRef.setInput('shown', 5);
    await fixture.whenStable();

    expect(status.textContent?.trim()).toBe('Showing 5 of 12 challenges.');
    el.querySelector<HTMLButtonElement>('.clear')!.click();
    expect(changes).toEqual([NO_FILTER]);
  });

  it('uses the singular for an event with one challenge', async () => {
    fixture.componentRef.setInput('filter', { ...NO_FILTER, hideSolved: true });
    fixture.componentRef.setInput('total', 1);
    fixture.componentRef.setInput('shown', 1);
    await fixture.whenStable();

    expect(el.querySelector('[role=status]')!.textContent?.trim()).toBe(
      'Showing 1 of 1 challenge.',
    );
  });

  it('reports a new sort order', () => {
    let order = '';
    fixture.componentInstance.sortChanged.subscribe((sort) => (order = sort));
    const select = el.querySelector<HTMLSelectElement>('.sort')!;
    select.value = 'VALUE';
    select.dispatchEvent(new Event('change'));

    expect(order).toBe('VALUE');
  });

  it('ticks compact cards by itself above 20 challenges, until there is a choice', async () => {
    const box = el.querySelector<HTMLInputElement>('.compact-cards')!;
    const show = async (total: number, filter: BoardFilter = NO_FILTER) => {
      fixture.componentRef.setInput('total', total);
      fixture.componentRef.setInput('filter', filter);
      await fixture.whenStable();
      return box.checked;
    };

    expect(box.parentElement!.textContent!.trim()).toBe('Compact cards');
    expect(await show(20)).toBe(false);
    expect(await show(21)).toBe(true);
    expect(await show(55, { ...NO_FILTER, compact: false })).toBe(false);
    expect(await show(2, { ...NO_FILTER, compact: true })).toBe(true);

    box.click();
    expect(changes).toEqual([{ ...NO_FILTER, compact: false }]);
  });
});
