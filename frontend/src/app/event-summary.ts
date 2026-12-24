import { Component, computed, input } from '@angular/core';
import { CATEGORIES } from './admin-panel';
import { Category, Challenge, CtfEvent } from './hub.service';

export interface CategoryRow {
  category: Category;
  solved: number;
  total: number;
  points: number;
}

export interface PlayerRow {
  name: string;
  solves: number;
  points: number;
  /** Hours logged on the solved challenges, and what was estimated for them. */
  hours: number;
  estimate: number;
}

export interface Summary {
  solved: number;
  total: number;
  solvedPoints: number;
  totalPoints: number;
  /** Only categories that have a challenge in this event. */
  categories: CategoryRow[];
  /** Only players with a solve, most points first. */
  players: PlayerRow[];
}

/** Adds up how an event went. It counts what is on the board, so it needs no extra request. */
export function summarize(challenges: Challenge[]): Summary {
  const solved = challenges.filter((c) => c.status === 'SOLVED');
  const sum = (list: Challenge[], pick: (c: Challenge) => number) =>
    list.reduce((total, c) => total + pick(c), 0);

  const categories = CATEGORIES.map((category) => {
    const inCategory = challenges.filter((c) => c.category === category);
    const done = inCategory.filter((c) => c.status === 'SOLVED');
    return {
      category,
      solved: done.length,
      total: inCategory.length,
      points: sum(done, (c) => c.points),
    };
  }).filter((row) => row.total > 0);

  const names = [...new Set(solved.map((c) => c.assignee).filter((name) => name !== null))];
  const players = names
    .map((name) => {
      const mine = solved.filter((c) => c.assignee === name);
      return {
        name,
        solves: mine.length,
        points: sum(mine, (c) => c.points),
        hours: sum(mine, (c) => c.hoursSpent),
        estimate: sum(mine, (c) => c.estimateHours),
      };
    })
    .sort((a, b) => b.points - a.points);

  return {
    solved: solved.length,
    total: challenges.length,
    solvedPoints: sum(solved, (c) => c.points),
    totalPoints: sum(challenges, (c) => c.points),
    categories,
    players,
  };
}

/** How a finished event went: per category and per player. Shown once the event has ended. */
@Component({
  selector: 'app-event-summary',
  styleUrl: './event-summary.css',
  templateUrl: './event-summary.html',
})
export class EventSummary {
  readonly event = input.required<CtfEvent>();
  readonly challenges = input.required<Challenge[]>();

  protected readonly summary = computed(() => summarize(this.challenges()));
}
