import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { Activity, HubService, otherActor } from './hub.service';

/** The activity endpoint returns only this many entries per event (EventStore.FEED_SIZE). */
const FEED_SIZE = 50;

/** How many entries show before the visitor asks for all of them. */
const SHORT_LIST = 8;

export interface ChallengeHistory {
  /** Newest first, as the backend sends them. */
  entries: Activity[];
  /** The feed is full, so entries of this challenge may have fallen off its end. */
  older: boolean;
  /** All of them may have: the section shows without entries, so they can be asked for. */
  unlisted?: boolean;
}

const UNLISTED: ChallengeHistory = { entries: [], older: true, unlisted: true };

/** A full feed says nothing about a challenge it has no entry of, so that card must be able to ask. */
class FullFeedHistories extends Map<number, ChallengeHistory> {
  override get(challengeId: number): ChallengeHistory {
    return super.get(challengeId) ?? UNLISTED;
  }
}

/** Splits the feed of an event per challenge id, keeping the order. */
export function historyByChallenge(activities: Activity[]): Map<number, ChallengeHistory> {
  const older = activities.length >= FEED_SIZE;
  const histories = new Map<number, ChallengeHistory>();
  for (const activity of activities) {
    const history = histories.get(activity.challengeId);
    if (history) {
      history.entries.push(activity);
    } else {
      histories.set(activity.challengeId, { entries: [activity], older });
    }
  }
  return older ? new FullFeedHistories(histories) : histories;
}

/** The time as the Activity panel writes it, with the date for another day. */
function formatEntryTime(iso: string): string {
  const today = new Date(iso).toDateString() === new Date().toDateString();
  return formatDate(iso, today ? 'EEE HH:mm' : 'EEE d MMM HH:mm', 'en-US');
}

/** What happened to one challenge so far, closed until asked for. */
@Component({
  selector: 'app-card-history',
  styleUrl: './card-history.css',
  templateUrl: './card-history.html',
})
export class CardHistory {
  /** Undefined when the feed has nothing about this challenge; then nothing is rendered. */
  readonly history = input<ChallengeHistory>();
  /** The challenge name, so the controls say which card they belong to. */
  readonly name = input.required<string>();
  readonly challengeId = input.required<number>();

  private readonly hub = inject(HubService);
  private readonly destroyRef = inject(DestroyRef);
  /** The whole history as last fetched; null while the feed is all there is. */
  private readonly fetched = signal<Activity[] | null>(null);
  /** The last fetch worked, so nothing is missing from the list. */
  protected readonly complete = signal(false);
  private open = false;
  /** The newest feed entry at the last fetch, so one change is asked for only once. */
  private askedFor = 0;
  private request?: Subscription;

  private readonly entries = computed(() => {
    const feed = this.history()?.entries ?? [];
    const fetched = this.fetched();
    // A feed that is not full has everything itself.
    if (!this.history()?.older || !fetched) {
      return feed;
    }
    const newest = fetched[0]?.id ?? 0;
    return [...feed.filter((entry) => entry.id > newest), ...fetched];
  });
  protected readonly showAll = signal(false);
  protected readonly count = computed(() => this.entries().length);
  protected readonly long = computed(() => this.count() > SHORT_LIST);
  protected readonly visible = computed(() => {
    const entries = this.entries();
    const shown = this.showAll() ? entries : entries.slice(0, SHORT_LIST);
    return shown.map((entry) => ({
      ...entry,
      label: formatEntryTime(entry.time),
      by: otherActor(entry),
    }));
  });

  constructor() {
    // An open section asks again when the feed has something newer than it got.
    effect(() => {
      const history = this.history();
      untracked(() => {
        const newest = history?.entries[0]?.id ?? 0;
        const known = Math.max(this.askedFor, this.fetched()?.[0]?.id ?? 0);
        if (this.open && history?.older && newest > known) {
          this.load();
        }
      });
    });
  }

  protected onToggle(event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open === this.open) {
      return;
    }
    this.open = open;
    if (open && this.history()?.older) {
      this.load();
    }
  }

  private load(): void {
    this.askedFor = this.history()?.entries[0]?.id ?? 0;
    this.request?.unsubscribe();
    this.request = this.hub
      .getChallengeActivity(this.challengeId())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (entries) => {
          this.fetched.set(entries);
          this.complete.set(true);
        },
        // What is shown stays, with the line that it may not be all.
        error: () => this.complete.set(false),
      });
  }
}
