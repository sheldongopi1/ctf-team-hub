import { Component, ElementRef, inject, input, output } from '@angular/core';
import { CATEGORIES } from './admin-panel';
import { Category, Challenge, Player } from './hub.service';

/** What the visitor wants to see on the board. The default shows everything. */
export interface BoardFilter {
  category: Category | 'ALL';
  onlyMine: boolean;
  search: string;
  /** A player's name, or null for unassigned cards; left out means everybody. */
  assignee?: string | null;
  hideSolved?: boolean;
  /** Short cards on the board; left out until the visitor has chosen. */
  compact?: boolean;
}

export const NO_FILTER: BoardFilter = { category: 'ALL', onlyMine: false, search: '' };

export function isFiltering(filter: BoardFilter): boolean {
  return (
    filter.category !== 'ALL' ||
    filter.onlyMine ||
    filter.search.trim() !== '' ||
    filter.assignee !== undefined ||
    filter.hideSolved === true
  );
}

/** A board larger than this starts with compact cards. */
const COMPACT_ABOVE = 20;

/** @param total every challenge of the event, so filtering never changes the size of the cards */
export function isCompact(filter: BoardFilter, total: number): boolean {
  return filter.compact ?? total > COMPACT_ABOVE;
}

/** @param me the player picked under "I am"; "only mine" shows nothing while it is not set */
export function matches(challenge: Challenge, filter: BoardFilter, me: string): boolean {
  const search = filter.search.trim().toLowerCase();
  return (
    (filter.category === 'ALL' || challenge.category === filter.category) &&
    // "Only mine" replaces the assignee choice, so the two cannot contradict each other.
    (filter.onlyMine
      ? me !== '' && challenge.assignee === me
      : filter.assignee === undefined || challenge.assignee === filter.assignee) &&
    (!filter.hideSolved || challenge.status !== 'SOLVED') &&
    (search === '' || challenge.name.toLowerCase().includes(search))
  );
}

/**
 * A remembered choice can outlive what it points at: drops a player who is gone, and "only
 * mine" without an "I am", which would hide every card behind a disabled checkbox.
 */
export function usableFilter(filter: BoardFilter, players: Player[], me: string): BoardFilter {
  const { assignee, ...rest } = filter;
  // An empty list means the players have not arrived yet, so nothing can be judged.
  const gone =
    typeof assignee === 'string' && players.length > 0 && !players.some((p) => p.name === assignee);
  const onlyMine = filter.onlyMine && me !== '';
  return { ...(gone ? rest : filter), onlyMine };
}

/** The order of the cards inside a column. BOARD is the order the backend gives. */
export type BoardSort = 'BOARD' | 'POINTS' | 'VALUE';

/** Points per estimated hour; a challenge without an estimate counts as one hour. */
function value(challenge: Challenge): number {
  return challenge.points / (challenge.estimateHours || 1);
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
  /** The "I am" player, shown as the assignee while "only mine" is on. */
  readonly me = input('');
  readonly players = input<Player[]>([]);
  /** How many challenges the filter shows, and how many there are. */
  readonly shown = input(0);
  readonly total = input(0);
  readonly changed = output<BoardFilter>();
  readonly sort = input<BoardSort>('BOARD');
  readonly sortChanged = output<BoardSort>();

  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  protected readonly categories = CATEGORIES;
  protected readonly isFiltering = isFiltering;
  protected readonly isCompact = isCompact;

  protected set(change: Partial<BoardFilter>): void {
    this.changed.emit({ ...this.filter(), ...change });
  }

  /** The prefix keeps a player who is called "ALL" or "NOBODY" apart from those choices. */
  protected assigneeValue(): string {
    const assignee = this.filter().onlyMine ? this.me() : this.filter().assignee;
    if (assignee === undefined) {
      return 'ALL';
    }
    return assignee === null ? 'NOBODY' : `=${assignee}`;
  }

  protected setAssignee(value: string): void {
    const { assignee, ...rest } = this.filter();
    if (value === 'ALL') {
      this.changed.emit(rest);
    } else {
      this.set({ assignee: value === 'NOBODY' ? null : value.slice(1) });
    }
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected checked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  protected clear(): void {
    // The button is about to go. Not the search field: a focused field pauses the refresh.
    this.host.querySelector<HTMLElement>('.filter')?.focus();
    this.changed.emit(NO_FILTER);
  }
}
