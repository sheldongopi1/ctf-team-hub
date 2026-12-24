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

  protected readonly columns = computed(() =>
    STATUSES.map(({ status, title }) => {
      const all = (this.board()?.challenges ?? []).filter((c) => c.status === status);
      const shown =
        status === 'SOLVED'
          ? [...all]
              .sort((a, b) => (b.solvedAt ?? '').localeCompare(a.solvedAt ?? ''))
              .slice(0, SOLVED_SHOWN)
          : all;
      return { status, title, count: all.length, shown, more: all.length - shown.length };
    }),
  );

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
    inject(DestroyRef).onDestroy(() => {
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
    }).pipe(map((parts) => ({ event, ...parts, at: new Date() })));
  }
}
