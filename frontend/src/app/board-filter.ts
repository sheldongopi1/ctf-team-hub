import { Component, input, output } from '@angular/core';
import { CATEGORIES } from './admin-panel';
import { Category, Challenge } from './hub.service';

/** What the visitor wants to see on the board. The default shows everything. */
export interface BoardFilter {
  category: Category | 'ALL';
  onlyMine: boolean;
  search: string;
}

export const NO_FILTER: BoardFilter = { category: 'ALL', onlyMine: false, search: '' };

export function isFiltering(filter: BoardFilter): boolean {
  return filter.category !== 'ALL' || filter.onlyMine || filter.search.trim() !== '';
}

/** @param me the player picked under "I am"; "only mine" shows nothing while it is not set */
export function matches(challenge: Challenge, filter: BoardFilter, me: string): boolean {
  const search = filter.search.trim().toLowerCase();
  return (
    (filter.category === 'ALL' || challenge.category === filter.category) &&
    (!filter.onlyMine || (me !== '' && challenge.assignee === me)) &&
    (search === '' || challenge.name.toLowerCase().includes(search))
  );
}

/** The order of the cards inside a column. BOARD is the order the backend gives. */
export type BoardSort = 'BOARD' | 'POINTS' | 'VALUE';

/** Points per estimated hour; a challenge without an estimate counts as one hour. */
function value(challenge: Challenge): number {
  return challenge.points / Math.max(challenge.estimateHours, 1);
}

/** Returns a sorted copy, highest first; equal cards keep the order they had. */
export function sorted(challenges: Challenge[], sort: BoardSort): Challenge[] {
  if (sort === 'BOARD') {
    return challenges;
  }
  const score = sort === 'POINTS' ? (c: Challenge) => c.points : value;
  return [...challenges].sort((a, b) => score(b) - score(a));
}

/** The row of filter controls above the board. It only reports the filter; the parent applies it. */
@Component({
  selector: 'app-board-filter',
  styleUrl: './board-filter.css',
  templateUrl: './board-filter.html',
})
export class BoardFilterBar {
  readonly filter = input.required<BoardFilter>();
  /** Whether "I am" is set; without it "only mine" cannot work. */
  readonly hasMe = input(false);
  /** How many challenges the filter shows, and how many there are. */
  readonly shown = input(0);
  readonly total = input(0);
  readonly changed = output<BoardFilter>();
  readonly sort = input<BoardSort>('BOARD');
  readonly sortChanged = output<BoardSort>();

  protected readonly categories = CATEGORIES;
  protected readonly isFiltering = isFiltering;

  protected set(change: Partial<BoardFilter>): void {
    this.changed.emit({ ...this.filter(), ...change });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected clear(): void {
    this.changed.emit(NO_FILTER);
  }
}
