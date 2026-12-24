import { formatDate } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Activity } from './hub.service';

/** The activity endpoint returns only this many entries per event (EventStore.FEED_SIZE). */
const FEED_SIZE = 50;

/** How many entries show before the visitor asks for all of them. */
const SHORT_LIST = 8;

export interface ChallengeHistory {
  /** Newest first, as the backend sends them. */
  entries: Activity[];
  /** The feed is full, so entries of this challenge may have fallen off its end. */
  older: boolean;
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
  return histories;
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

  protected readonly showAll = signal(false);
  protected readonly count = computed(() => this.history()?.entries.length ?? 0);
  protected readonly long = computed(() => this.count() > SHORT_LIST);
  protected readonly visible = computed(() => {
    const entries = this.history()?.entries ?? [];
    const shown = this.showAll() ? entries : entries.slice(0, SHORT_LIST);
    return shown.map(({ id, time, text }) => ({ id, time, text, label: formatEntryTime(time) }));
  });
}
