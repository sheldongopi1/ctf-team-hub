import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BoardFilter, BoardFilterBar, NO_FILTER, isFiltering, matches } from './board-filter';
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
});
