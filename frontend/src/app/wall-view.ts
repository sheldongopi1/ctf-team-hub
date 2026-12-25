import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, forkJoin, map, of, switchMap, timeout } from 'rxjs';
import { readStored } from './browser-storage';
import { STATUSES, formatNoteTime } from './challenge-card';
import { timeLeft } from './event-countdown';
import { Activity, Challenge, CtfEvent, Game, HubService, Pin, Timer } from './hub.service';
import { rootFor, wallEvent } from './wall-route';
import { formatRunning } from './work-timer';

const REFRESH_MS = 10_000;
/** A backend that hangs must not leave the wall looking current for ever. */
const TIMEOUT_MS = 30_000;
/** Older solves are only counted, so the wall fits one screen. */
const SOLVED_SHOWN = 5;
/** More running timers are only counted, for the same reason. */
const WORKING_SHOWN = 6;
/** On a bigger board, open challenges that do not fit are summed up per category. */
const BIG_BOARD = 30;

/*
 * The wall cannot be scrolled and CSS cannot count what it clips, so the number of cards is
 * worked out here. All heights are in em and follow wall-view.css: change them together.
 */
const CARD_EM = 2.5;
/** Header, bottom row, footer, gaps, and a column's padding, heading and "more" line. */
const FIXED_EM = 24.3;
const PIN_EM = 4.7;

/** One size for the whole wall, from the screen. */
export function wallFontSize(width: number, height: number): number {
  return Math.min(48, Math.max(16, Math.min(0.0135 * width, 0.023 * height)));
}

export function cardsPerColumn(width: number, height: number, pinned: boolean): number {
  const room = height / wallFontSize(width, height) - FIXED_EM - (pinned ? PIN_EM : 0);
  return Math.max(1, Math.floor(room / CARD_EM));
}

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight });

/** Everything on screen, replaced as a whole so the parts never disagree. */
interface Snapshot {
  event: CtfEvent;
  challenges: Challenge[];
  game: Game;
  activities: Activity[];
  pin: Pin | null;
  /** null when they could not be loaded. */
  timers: Record<number, Timer> | null;
  at: Date;
}

/** Open challenges per category, the most first. */
function tally(challenges: Challenge[]): { category: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { category } of challenges) {
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return [...counts]
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
}

/** A read-only view for a screen on the wall: large, nothing to click, refreshes by itself. */
@Component({
  // The same element as App: main.ts starts one of the two.
  selector: 'app-root',
  imports: [DatePipe],
  styleUrl: './wall-view.css',
  templateUrl: './wall-view.html',
})
export class WallView {
  private readonly hub = inject(HubService);
  private readonly asked: number | null;

  /** The address without the query. */
  protected readonly hubAddress = location.pathname;
  protected readonly board = signal<Snapshot | null>(null);
  /** True when the address names an event the hub does not have. */
  protected readonly missing = signal(false);
  /** Why the last refresh did not arrive; null when it did. */
  protected readonly failure = signal<'away' | 'refused' | null>(null);
  private readonly now = signal(Date.now());

  protected readonly countdown = computed(() => {
    const board = this.board();
    return board ? timeLeft(board.event, this.now()) : '';
  });

  private readonly viewport = signal(viewport());
  protected readonly fontSize = computed(() => {
    const { width, height } = this.viewport();
    return wallFontSize(width, height);
  });

  protected readonly columns = computed(() => {
    const { challenges = [], timers, pin } = this.board() ?? {};
    const { width, height } = this.viewport();
    const fit = cardsPerColumn(width, height, !!pin);
    // What the room cares about first; equal cards keep the order of the server.
    const running = (c: Challenge) => (timers?.[c.id] ? 1 : 0);
    const byPoints = (a: Challenge, b: Challenge) => b.points - a.points;
    return STATUSES.map(({ status, title }) => {
      const all = challenges
        .filter((c) => c.status === status)
        .sort(
          status === 'SOLVED'
            ? (a, b) => (b.solvedAt ?? '').localeCompare(a.solvedAt ?? '')
            : status === 'OPEN'
              ? byPoints
              : (a, b) => running(b) - running(a) || byPoints(a, b),
        );
      const count = all.length;
      if (status === 'OPEN' && challenges.length > BIG_BOARD && count > fit) {
        return { status, title, count, shown: [], more: 0, tally: tally(all) };
      }
      const shown = all.slice(0, status === 'SOLVED' ? Math.min(SOLVED_SHOWN, fit) : fit);
      return { status, title, count, shown, more: count - shown.length, tally: [] };
    });
  });

  /** Running timers, longest first. */
  protected readonly working = computed(() => {
    const { timers, challenges = [] } = this.board() ?? {};
    const all = challenges
      .flatMap(({ id, name }) => {
        const timer = timers?.[id];
        return timer
          ? [{ id, name, player: timer.player, start: Date.parse(timer.startedAt) }]
          : [];
      })
      .sort((a, b) => a.start - b.start);
    const shown = all
      .slice(0, WORKING_SHOWN)
      .map((t) => ({ ...t, time: formatRunning(this.now() - t.start) }));
    return { shown, more: all.length - shown.length };
  });

  protected readonly points = computed(() => {
    const challenges = this.board()?.challenges ?? [];
    const sum = (list: Challenge[]) => list.reduce((total, c) => total + c.points, 0);
    return {
      solved: sum(challenges.filter((c) => c.status === 'SOLVED')),
      total: sum(challenges),
    };
  });

  protected readonly pinByline = computed(() => {
    const { author, updatedAt } = this.board()?.pin ?? {};
    const parts = [author && `by ${author}`, updatedAt && `at ${formatNoteTime(updatedAt)}`];
    return parts.filter(Boolean).join(' ');
  });

  private request?: Subscription;

  constructor() {
    const choice = rootFor(location.search);
    this.asked = choice.view === 'wall' ? choice.eventId : null;
    // Follows the choice made on the normal page; the wall has no switch of its own.
    document.documentElement.dataset['theme'] =
      readStored('local', 'ctfhub.theme') === 'light' ? 'light' : 'dark';
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (!document.hidden) {
        this.load();
      }
    }, REFRESH_MS);
    const resize = () => this.viewport.set(viewport());
    window.addEventListener('resize', resize);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', resize);
      clearInterval(timer);
      this.request?.unsubscribe();
    });
    this.load();
  }

  private load(): void {
    // A slow answer is waited for, not overtaken by the next one.
    if (this.request && !this.request.closed) {
      return;
    }
    this.request = this.hub
      .getEvents()
      .pipe(
        switchMap((events) => this.snapshot(wallEvent(events, this.asked, Date.now()))),
        timeout(TIMEOUT_MS),
      )
      .subscribe({
        next: (board) => {
          this.board.set(board);
          this.missing.set(board === null);
          this.failure.set(null);
          this.now.set(Date.now());
        },
        error: (error: unknown) => {
          // No HTTP answer at all means the timeout above.
          const away =
            !(error instanceof HttpErrorResponse) || [0, 502, 503, 504].includes(error.status);
          this.failure.set(away ? 'away' : 'refused');
        },
      });
  }

  private snapshot(event: CtfEvent | null): Observable<Snapshot | null> {
    if (event === null) {
      return of(null);
    }
    return forkJoin({
      challenges: this.hub.getChallenges(event.id),
      game: this.hub.getGame(event.id),
      activities: this.hub.getActivity(event.id),
      pin: this.hub.getPin(event.id),
      // An extra: when it fails or hangs, the rest of the wall must still come through.
      timers: this.hub.getTimers(event.id).pipe(
        timeout(REFRESH_MS),
        catchError(() => of(null)),
      ),
    }).pipe(
      map(({ activities, ...parts }) => ({
        event,
        ...parts,
        // Everybody in the room can read this screen, so not even that a flag was found.
        activities: activities.filter((a) => a.kind !== 'FLAG_SAVED' && a.kind !== 'FLAG_REMOVED'),
        at: new Date(),
      })),
    );
  }
}
