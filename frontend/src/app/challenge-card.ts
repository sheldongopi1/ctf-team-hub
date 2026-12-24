import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { Challenge, ChallengeUpdate, NoteDetails, Player, Status } from './hub.service';
import {
  addElapsed,
  confirmLongTimer,
  dropTimer,
  formatElapsed,
  ranTooLong,
  solvedChange,
  readTimers,
  startTimer,
} from './work-timer';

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
  styleUrl: './challenge-card.css',
  templateUrl: './challenge-card.html',
})
export class ChallengeCard implements OnInit {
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
  /** Admin mode adds an edit and a delete button to the card. */
  readonly admin = input(false);
  readonly edit = output<void>();
  readonly remove = output<void>();

  protected readonly statuses = STATUSES;
  protected readonly href = computed(() => webLink(this.challenge().link));
  /** The category art lives in public/art, one file per category. */
  protected readonly iconUrl = computed(
    () => `art/cat-${this.challenge().category.toLowerCase()}.png`,
  );
  /** Twelve first-blood sprites, one every 30 degrees. */
  protected readonly pieces = Array.from({ length: 12 }, (_, i) => i);

  /** When the work timer of this card was started; null while it is not running. */
  protected readonly startedAt = signal<number | null>(null);
  private readonly now = signal(Date.now());
  protected readonly elapsed = computed(() => {
    const start = this.startedAt();
    return start === null ? '' : formatElapsed(this.now() - start);
  });
  protected readonly tooLong = computed(() => {
    const start = this.startedAt();
    return start !== null && ranTooLong(start, this.now());
  });

  constructor() {
    // Only redraws the text; the saved time is computed from the start time.
    const tick = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  ngOnInit(): void {
    const { id, status } = this.challenge();
    // A solved card moves to another column and is created anew, so this also runs on a solve.
    if (status === 'SOLVED') {
      dropTimer(id);
    } else {
      this.now.set(Date.now());
      this.startedAt.set(readTimers()[id] ?? null);
    }
  }

  protected onTimer(): void {
    const { id, hoursSpent } = this.challenge();
    const now = Date.now();
    this.now.set(now);
    if (this.startedAt() === null) {
      this.startedAt.set(startTimer(id, now));
      return;
    }
    // Read the storage again: another tab may have stopped this timer and counted it already.
    const start = readTimers()[id];
    dropTimer(id);
    this.startedAt.set(null);
    const total =
      start === undefined || !this.mayAdd(start, now) ? null : addElapsed(hoursSpent, start, now);
    if (total !== null) {
      this.changed.emit({ hoursSpent: total });
    }
  }

  protected onStatus(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const status = select.value as Status;
    select.value = this.challenge().status;
    if (status !== 'SOLVED') {
      this.changed.emit({ status });
      return;
    }
    const change = solvedChange(this.challenge(), Date.now(), (start, now) =>
      this.mayAdd(start, now),
    );
    if (readTimers()[this.challenge().id] === undefined) {
      // The hours were refused, so the timer is gone; show that at once.
      this.startedAt.set(null);
    }
    this.changed.emit(change);
  }

  /** A timer that ran very long is only counted when the user says so. */
  private mayAdd(start: number, now: number): boolean {
    return confirmLongTimer(start, now);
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
