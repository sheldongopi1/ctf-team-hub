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

/** For example "2026-12-10 09:00", in the local time of the browser. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** A name with a pipe in it would start a new table column. */
const escapeCell = (text: string) => text.replace(/[\\|]/g, '\\$&');

const tableRow = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;

/** The summary as a Markdown file. The period comes in formatted: it depends on the time zone. */
export function toMarkdown(event: CtfEvent, challenges: Challenge[], period: string): string {
  const summary = summarize(challenges);
  const lines = [`# ${event.name}`, '', period, ''];
  if (summary.total === 0) {
    return [...lines, 'This event had no challenges.', ''].join('\n');
  }

  lines.push(
    `${summary.solvedPoints} of ${summary.totalPoints} points · ` +
      `${summary.solved} of ${summary.total} challenges solved`,
    '',
    '## Per category',
    '',
    '| Category | Solved | Points |',
    '| --- | ---: | ---: |',
    ...summary.categories.map((row) =>
      tableRow([row.category, `${row.solved} of ${row.total}`, row.points]),
    ),
    '',
  );
  if (summary.solved === 0) {
    return [...lines, 'Nobody solved a challenge.', ''].join('\n');
  }

  const solved = challenges
    .filter((c) => c.status === 'SOLVED')
    .sort((a, b) => b.points - a.points);
  // Empty when none of the solved challenges has a solver.
  if (summary.players.length > 0) {
    lines.push(
      '## Per player',
      '',
      '| Player | Solves | Points | Hours (estimate) |',
      '| --- | ---: | ---: | ---: |',
      ...summary.players.map((row) =>
        tableRow([
          escapeCell(row.name),
          row.solves,
          row.points,
          `${row.hours} h (${row.estimate} h)`,
        ]),
      ),
      '',
    );
  }
  lines.push(
    '## Solved challenges',
    '',
    ...solved.map(
      (c) =>
        `- ${escapeCell(c.name)} (${c.category}, ${c.points} points), ` +
        `solved by ${escapeCell(c.assignee ?? 'nobody assigned')}`,
    ),
    '',
  );
  return lines.join('\n');
}

/** "Winter Warmup CTF" becomes "winter-warmup-ctf-summary.md". */
export function summaryFileName(eventName: string): string {
  const slug = eventName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'event'}-summary.md`;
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

  protected download(): void {
    const event = this.event();
    const period = `${formatDateTime(event.start)} to ${formatDateTime(event.end)}`;
    const url = URL.createObjectURL(
      new Blob([toMarkdown(event, this.challenges(), period)], { type: 'text/markdown' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = summaryFileName(event.name);
    link.click();
    URL.revokeObjectURL(url);
  }
}
