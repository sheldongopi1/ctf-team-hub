import { Component, computed, input, output } from '@angular/core';
import { CATEGORIES } from './admin-panel';
import { Category, Challenge, CtfEvent, Timer } from './hub.service';
import { formatHours, oneLine, writeupMarkdown } from './writeup';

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

/** How the solved work compared with its estimates, as the sentences to show. */
export function estimateSentences(challenges: Challenge[]): string[] {
  const solved = challenges.filter((c) => c.status === 'SOLVED');
  // Without logged hours there is nothing to hold against the estimate.
  const logged = solved.filter((c) => c.hoursSpent > 0);
  if (logged.length === 0) {
    return ['No hours were logged on solved challenges, so there is nothing to compare.'];
  }

  const estimate = logged.reduce((total, c) => total + c.estimateHours, 0);
  const spent = logged.reduce((total, c) => total + c.hoursSpent, 0);
  const off = spent - estimate;
  // The small extra keeps exactly 5% "on the estimate" despite floating point sums.
  const verdict =
    Math.abs(off) <= estimate * 0.05 + 1e-9
      ? 'right on the estimate'
      : `${Math.round((Math.abs(off) / estimate) * 100)}% ${off > 0 ? 'over' : 'under'}`;
  const sentences = [
    `Solved work took ${formatHours(spent)} against an estimate of ` +
      `${formatHours(estimate)} (${verdict}).`,
  ];

  const miss = (c: Challenge) => c.hoursSpent - c.estimateHours;
  const byMiss = [...logged].sort((a, b) => miss(b) - miss(a));
  const describe = (label: string, c: Challenge) =>
    `${label}: ${c.name}, ${formatHours(c.hoursSpent)} against ${formatHours(c.estimateHours)}.`;
  // A few minutes off can round to the same number: "2 h against 2 h" is not worth a sentence.
  const visible = (c: Challenge) => formatHours(c.hoursSpent) !== formatHours(c.estimateHours);
  const [over, under] = [byMiss[0], byMiss[byMiss.length - 1]];
  if (miss(over) > 0 && visible(over)) {
    sentences.push(describe('Biggest overrun', over));
  }
  if (miss(under) < 0 && visible(under)) {
    sentences.push(describe('Biggest saving', under));
  }

  const unlogged = solved.length - logged.length;
  if (unlogged > 0) {
    sentences.push(
      unlogged === 1
        ? '1 solved challenge has no hours logged.'
        : `${unlogged} solved challenges have no hours logged.`,
    );
  }
  return sentences;
}

/**
 * Everyone with a challenge in this event, solved or not, most points first. Unlike the players of
 * `summarize`, the hours include unsolved work, so points per hour counts the time that got stuck.
 */
export function playerFigures(challenges: Challenge[]) {
  const names = [...new Set(challenges.map((c) => c.assignee).filter((name) => name !== null))];
  return names
    .map((name) => {
      const mine = challenges.filter((c) => c.assignee === name);
      const solved = mine.filter((c) => c.status === 'SOLVED');
      const points = solved.reduce((total, c) => total + c.points, 0);
      const spent = mine.reduce((total, c) => total + c.hoursSpent, 0);
      return {
        name,
        solves: solved.length,
        points,
        hours: formatHours(spent),
        estimate: formatHours(mine.reduce((total, c) => total + c.estimateHours, 0)),
        perHour: spent > 0 ? (points / spent).toFixed(1) : '–',
        firstBloods: solved.filter((c) => c.firstBlood).length,
      };
    })
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
}

/** The categories of `summarize`, with the points that could have been earned. */
export function categoryFigures(challenges: Challenge[]) {
  return summarize(challenges).categories.map((row) => ({
    ...row,
    available: challenges
      .filter((c) => c.category === row.category)
      .reduce((total, c) => total + c.points, 0),
  }));
}

/** For example "2026-12-10 09:00", in the local time of the browser. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `${day} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

const tableRow = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;

/** The summary as a Markdown file. The period comes in formatted: it depends on the time zone. */
export function toMarkdown(event: CtfEvent, challenges: Challenge[], period: string): string {
  const summary = summarize(challenges);
  const lines = [`# ${oneLine(event.name)}`, '', period, ''];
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
          oneLine(row.name),
          row.solves,
          row.points,
          `${formatHours(row.hours)} (${formatHours(row.estimate)})`,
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
        `- ${oneLine(c.name)} (${c.category}, ${c.points} points), ` +
        `solved by ${oneLine(c.assignee ?? 'nobody assigned')}`,
    ),
    '',
  );
  return lines.join('\n');
}

/** The blocks that follow the summary in the download. */
export function figuresMarkdown(challenges: Challenge[]): string {
  if (challenges.length === 0) {
    return '';
  }
  const players = playerFigures(challenges);
  return [
    '',
    '## Estimates against reality',
    '',
    ...estimateSentences(challenges).flatMap((sentence) => [oneLine(sentence), '']),
    '## Player figures',
    '',
    ...(players.length === 0
      ? ['Nobody was assigned a challenge.']
      : [
          '| Player | Solved | Points | Hours spent | Points per hour | First bloods |',
          '| --- | ---: | ---: | ---: | ---: | ---: |',
          ...players.map((row) =>
            tableRow([
              oneLine(row.name),
              row.solves,
              row.points,
              row.hours,
              row.perHour,
              row.firstBloods,
            ]),
          ),
        ]),
    '',
    '## Points per category',
    '',
    '| Category | Solved | Points earned |',
    '| --- | ---: | ---: |',
    ...categoryFigures(challenges).map((row) =>
      tableRow([
        row.category,
        `${row.solved} of ${row.total}`,
        `${row.points} of ${row.available}`,
      ]),
    ),
    '',
  ].join('\n');
}

/** "Winter Warmup CTF" becomes "winter-warmup-ctf-summary.md". */
export function summaryFileName(eventName: string, kind = 'summary'): string {
  const slug = eventName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'event'}-${kind}.md`;
}

/** How many running timers the line names before it counts the rest. */
const NAMED_TIMERS = 3;

/** How a finished event went: per category and per player. Shown once the event has ended. */
@Component({
  selector: 'app-event-summary',
  styleUrl: './event-summary.css',
  templateUrl: './event-summary.html',
})
export class EventSummary {
  readonly event = input.required<CtfEvent>();
  readonly challenges = input.required<Challenge[]>();
  /** Card notes by challenge id, for the write-up starter. */
  readonly notes = input<Record<number, string>>({});
  /** Running work timers per challenge id. */
  readonly timers = input<Record<number, Timer>>({});
  /** The name picked as "I am"; empty when none is. */
  readonly me = input('');
  readonly timerStopped = output<Challenge>();

  /** The challenges with a running timer, longest running first. */
  private readonly running = computed(() => {
    const timers = this.timers();
    return this.challenges()
      .filter((c) => timers[c.id])
      .sort((a, b) => Date.parse(timers[a.id].startedAt) - Date.parse(timers[b.id].startedAt));
  });
  /** Only the own timers get a button: stopping a teammate's is left to their card. */
  protected readonly mine = computed(() =>
    this.running().filter((c) => this.me() !== '' && this.timers()[c.id].player === this.me()),
  );
  /** Empty while no timer runs. The hours below are not final then, so the page says why. */
  protected readonly stillRunning = computed(() => {
    const running = this.running();
    if (running.length === 0) {
      return '';
    }
    const names = running
      .slice(0, NAMED_TIMERS)
      .map((c) => `${this.timers()[c.id].player ?? 'Somebody'} on ${c.name}`);
    const more = running.length - names.length;
    if (more > 0) {
      names.push(`and ${more} more`);
    }
    const one = running.length === 1;
    return (
      `${running.length} ${one ? 'timer is' : 'timers are'} still running: ${names.join(', ')}. ` +
      `Hours keep counting until ${one ? 'it is' : 'they are'} stopped.`
    );
  });

  protected readonly summary = computed(() => summarize(this.challenges()));
  protected readonly categories = computed(() => categoryFigures(this.challenges()));
  protected readonly players = computed(() => playerFigures(this.challenges()));
  protected readonly estimates = computed(() => estimateSentences(this.challenges()));

  protected download(): void {
    const text =
      toMarkdown(this.event(), this.challenges(), this.period()) +
      figuresMarkdown(this.challenges());
    this.save(text, summaryFileName(this.event().name));
  }

  protected downloadWriteup(): void {
    const text = writeupMarkdown(this.event(), this.challenges(), this.period(), this.notes());
    this.save(text, summaryFileName(this.event().name, 'writeups'));
  }

  private period(): string {
    return `${formatDateTime(this.event().start)} to ${formatDateTime(this.event().end)}`;
  }

  private save(text: string, fileName: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  }
}
