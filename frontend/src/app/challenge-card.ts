import { formatDate } from '@angular/common';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { CardHistory, ChallengeHistory } from './card-history';
import { Challenge, ChallengeUpdate, NoteDetails, Player, Status, Timer } from './hub.service';
import { confirmLongTimer, formatRunning, ranTooLong, solvedChange } from './work-timer';

export const STATUSES: { status: Status; title: string }[] = [
  { status: 'OPEN', title: 'Open' },
  { status: 'IN_PROGRESS', title: 'In progress' },
  { status: 'STUCK', title: 'Stuck' },
  { status: 'SOLVED', title: 'Solved' },
];

export type Celebration = 'solved' | 'first-blood';

export interface NoteChange {
  text: string;
  /** The change time on screen when typing started; undefined when it was not loaded. */
  seen: string | null | undefined;
}

/** "14:05" for today, "23 Dec 14:05" for another day. */
export function formatNoteTime(iso: string): string {
  const today = new Date(iso).toDateString() === new Date().toDateString();
  return formatDate(iso, today ? 'HH:mm' : 'd MMM HH:mm', 'en-US');
}

/**
 * The link only when it is a web address, else null. The server checks this too; this keeps a
 * `javascript:` value out of an href even when bad data gets past it.
 */
export function webLink(link: string | null | undefined): string | null {
  return link && /^https?:\/\//i.test(link) ? link : null;
}

/**
 * One card on the board. It only reports what the user changed; the parent saves it.
 * Each control jumps back to the saved value right after a change, so the card never
 * shows something the server did not accept.
 */
@Component({
  selector: 'app-challenge-card',
  imports: [CardHistory],
  styleUrl: './challenge-card.css',
  templateUrl: './challenge-card.html',
})
export class ChallengeCard {
  readonly challenge = input.required<Challenge>();
  readonly players = input.required<Player[]>();
  /** Set for a moment right after this card was solved, to play the animation. */
  readonly celebrate = input<Celebration | null>(null);
  readonly changed = output<Partial<ChallengeUpdate>>();
  /** What the team wrote down about this challenge; empty when there is no note. */
  readonly note = input('');
  readonly noteChanged = output<NoteChange>();
  /** Who wrote the note and when; undefined while not loaded. */
  readonly details = input<NoteDetails | null>();
  /** Typed text that was not saved; it stays in the field instead of the saved note. */
  readonly draft = input<string | null>(null);
  /** Replaces the hint under a draft, for when reloading the page would lose the typed text. */
  readonly draftHint = input<string | undefined>(undefined);
  readonly notesOpened = output<void>();
  private seen: string | null | undefined;
  protected readonly lastChanged = computed(() => {
    const details = this.details();
    if (!details?.updatedAt) {
      return '';
    }
    const by = details.author ? ` by ${details.author}` : '';
    return `Last changed${by} at ${formatNoteTime(details.updatedAt)}`;
  });
  /** What the activity feed says about this challenge. */
  readonly history = input<ChallengeHistory>();
  /** Admin mode adds an edit and a delete button to the card. */
  readonly admin = input(false);
  readonly edit = output<void>();
  readonly remove = output<void>();

  protected readonly statuses = STATUSES;
  /** A solve keeps the name of a removed player; without an option it would read as "Nobody". */
  protected readonly formerAssignee = computed(() => {
    const { assignee } = this.challenge();
    // An empty list means the players have not arrived yet.
    const gone = this.players().length > 0 && !this.players().some((p) => p.name === assignee);
    return gone ? assignee : null;
  });
  protected readonly href = computed(() => webLink(this.challenge().link));
  /** The category art lives in public/art, one file per category. */
  protected readonly iconUrl = computed(
    () => `art/cat-${this.challenge().category.toLowerCase()}.png`,
  );
  /** Twelve first-blood sprites, one every 30 degrees. */
  protected readonly pieces = Array.from({ length: 12 }, (_, i) => i);

  /** The running work timer of this card, from the server; null while none runs. */
  readonly timer = input<Timer | null>(null);
  /** The name picked as "I am", so an own timer reads as "You". */
  readonly me = input('');
  readonly timerStarted = output<void>();
  readonly timerStopped = output<void>();
  /** The hours of a very long timer were refused on a solve; it goes without being counted. */
  readonly timerDiscarded = output<void>();
  /** False when the parent counts the timer itself, from the server: the one shown can be old. */
  readonly countsTimer = input(true);
  private readonly now = signal(Date.now());
  private readonly start = computed(() => {
    const timer = this.timer();
    return timer ? Date.parse(timer.startedAt) : null;
  });
  private readonly owner = computed(() => {
    const player = this.timer()?.player;
    return player && player === this.me() ? 'You' : (player ?? '');
  });
  protected readonly running = computed(() => {
    const start = this.start();
    if (start === null) {
      return '';
    }
    const time = formatRunning(this.now() - start);
    return this.owner() ? `${this.owner()} · running ${time}` : `Running ${time}`;
  });
  /** Ends the accessible name of the stop button, so it says whose timer it stops. */
  protected readonly startedBy = computed(() => {
    const owner = this.owner();
    return owner ? `, started by ${owner === 'You' ? 'you' : owner}` : '';
  });
  protected readonly tooLong = computed(() => {
    const start = this.start();
    return start !== null && ranTooLong(start, this.now());
  });

  constructor() {
    // Only redraws the text; the saved time is computed from the start time.
    const tick = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  protected onStatus(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const status = select.value as Status;
    select.value = this.challenge().status;
    if (status !== 'SOLVED' || !this.countsTimer()) {
      this.changed.emit({ status });
      return;
    }
    const change = solvedChange(
      this.challenge(),
      this.start(),
      Date.now(),
      () => this.timerDiscarded.emit(),
      confirmLongTimer,
    );
    this.changed.emit(change);
  }

  protected onAssignee(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const assignee = select.value || null;
    select.value = this.challenge().assignee ?? '';
    this.changed.emit({ assignee });
  }

  protected onHours(event: Event): void {
    const input = event.target as HTMLInputElement;
    const hoursSpent = input.valueAsNumber;
    input.value = String(this.challenge().hoursSpent);
    if (Number.isFinite(hoursSpent) && hoursSpent >= 0) {
      this.changed.emit({ hoursSpent });
    }
  }

  protected onNotesToggled(event: Event): void {
    if ((event.target as HTMLDetailsElement).open) {
      this.notesOpened.emit();
    }
  }

  protected onNoteFocus(): void {
    const details = this.details();
    this.seen = details === undefined ? undefined : (details?.updatedAt ?? null);
  }

  protected onNote(event: Event): void {
    const text = (event.target as HTMLTextAreaElement).value.trim();
    // Leaving the field without a change saves nothing.
    if (text !== this.note()) {
      this.noteChanged.emit({ text, seen: this.seen });
    }
  }

  protected onFirstBlood(event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    const firstBlood = checkbox.checked;
    checkbox.checked = this.challenge().firstBlood;
    this.changed.emit({ firstBlood });
  }
}
