import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  input,
  output,
  signal,
} from '@angular/core';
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
 * The compact cards the visitor opened, by challenge id. Kept outside the card: a card is rebuilt
 * when it changes column or the filter brings it back. A reload starts closed again.
 */
@Injectable({ providedIn: 'root' })
export class ExpandedCards {
  private readonly ids = signal<ReadonlySet<number>>(new Set());

  has(id: number): boolean {
    return this.ids().has(id);
  }

  set(id: number, open: boolean): void {
    this.ids.update((ids) => {
      const next = new Set(ids);
      if (open) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }
}

/**
 * One card on the board. It only reports what the user changed; the parent saves it.
 * Each control jumps back to the saved value right after a change, so the card never
 * shows something the server did not accept.
 */
@Component({
  selector: 'app-challenge-card',
  imports: [CardHistory],
  styleUrls: ['./challenge-card.css', './challenge-card-compact.css'],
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
  /** A half-typed flag from before the card was rebuilt; not saved until the field is left. */
  readonly flagDraft = input<string | null>(null);
  /** The typed flag was reported or dropped, so its draft can go. */
  readonly flagLeft = output<void>();
  /**
   * The flag a teammate saved instead of the draft, null when it was removed. While it is set,
   * leaving the field saves nothing: the two buttons under it decide.
   */
  readonly otherFlag = input<string | null>();
  /** The draft was changed while the question is open. */
  readonly flagEdited = output<string>();
  /** "Save mine": this flag replaces the teammate's. */
  readonly flagForced = output<string | null>();
  readonly notesOpened = output<void>();
  seen: string | null | undefined;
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

  /** Two lines instead of the whole card, until it is opened or needs attention. */
  readonly compact = input(false);
  private readonly opened = inject(ExpandedCards);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  /** Notes or History is open. */
  private readonly sectionOpen = signal(false);
  private readonly controlFocused = signal(false);
  protected readonly collapsed = computed(
    () =>
      this.compact() &&
      !this.opened.has(this.challenge().id) &&
      // What the two lines cannot show keeps the card open by itself.
      this.draft() === null &&
      this.flagDraft() === null &&
      this.draftHint() === undefined &&
      this.celebrate() === null &&
      !this.sectionOpen() &&
      !this.controlFocused(),
  );

  protected readonly statuses = STATUSES;
  /** A solve keeps the name of a removed player; without an option it would read as "Nobody". */
  protected readonly formerAssignee = computed(() => {
    const { assignee } = this.challenge();
    // An empty list means the players have not arrived yet.
    const gone = this.players().length > 0 && !this.players().some((p) => p.name === assignee);
    return gone ? assignee : null;
  });
  protected readonly href = computed(() => webLink(this.challenge().link));
  protected readonly savedFlag = computed(() => this.challenge().flag ?? '');
  /** The saved flag from when typing started: a teammate's flag must not replace what is typed. */
  readonly heldFlag = signal<string | null>(null);
  /** True for a moment after the flag was copied. */
  protected readonly copied = signal(false);
  private copiedTimer?: ReturnType<typeof setTimeout>;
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
  /** The running time without the owner, for the narrow compact line. */
  protected readonly elapsed = computed(() => {
    const start = this.start();
    return start === null ? '' : formatRunning(this.now() - start);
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
    // "toggle" does not bubble, so only a capturing listener sees Notes and History.
    this.host.addEventListener(
      'toggle',
      () => this.sectionOpen.set(this.host.querySelector('details[open]') !== null),
      true,
    );
  }

  protected toggle(): void {
    this.opened.set(this.challenge().id, this.collapsed());
  }

  protected onCardClick(event: Event): void {
    const control = 'a, button, input, select, textarea, label, details';
    // Selecting text on the card is not a wish to close it.
    if (
      this.compact() &&
      !(event.target as HTMLElement).closest(control) &&
      !getSelection()?.toString()
    ) {
      this.toggle();
    }
  }

  /** Enter and Space on the card itself; on a control they keep their own meaning. */
  protected onCardKey(event: KeyboardEvent): void {
    const { key, target, currentTarget, repeat, ctrlKey, altKey, metaKey } = event;
    if (!this.compact() || target !== currentTarget || (key !== 'Enter' && key !== ' ')) {
      return;
    }
    if (!repeat && !ctrlKey && !altKey && !metaKey) {
      event.preventDefault(); // Space would scroll the page
      this.toggle();
    }
  }

  protected onFocusIn(event: FocusEvent): void {
    const target = event.target as HTMLElement;
    // The card and its name button are how it is closed, so they do not hold it open.
    this.controlFocused.set(
      target !== event.currentTarget && !target.classList.contains('name-toggle'),
    );
  }

  protected onFocusOut(event: FocusEvent): void {
    if (!this.host.contains(event.relatedTarget as Node | null)) {
      this.controlFocused.set(false);
    }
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

  protected onFlag(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (this.otherFlag() !== undefined) {
      this.heldFlag.set(null);
      this.flagEdited.emit(input.value);
      return;
    }
    const flag = this.takeFlag(input);
    if (flag !== this.savedFlag()) {
      // Before heldFlag goes: the parent reads there what was in view when typing started.
      this.changed.emit({ flag: flag || null });
    }
    this.heldFlag.set(null);
    this.flagLeft.emit();
  }

  /** The typed flag; the field goes back to the saved one. */
  private takeFlag(field: HTMLInputElement): string {
    const flag = field.value.trim();
    field.value = this.savedFlag();
    return flag;
  }

  protected keepTheirs(field: HTMLInputElement): void {
    this.takeFlag(field);
    this.heldFlag.set(null);
    this.flagLeft.emit();
  }

  protected saveMine(field: HTMLInputElement): void {
    const flag = this.takeFlag(field);
    this.heldFlag.set(null);
    this.flagForced.emit(flag || null);
  }

  /** Enter or leaving: the browser sends no change event for a draft that was filled in by code. */
  protected onFlagDone(event: Event): void {
    if (this.flagDraft() !== null) {
      this.onFlag(event);
    }
  }

  protected onFlagBlur(event: Event): void {
    // Another window was opened, perhaps to look up the rest of the flag: the field is not left.
    if (document.activeElement === event.target) {
      return;
    }
    this.heldFlag.set(null);
    this.onFlagDone(event);
  }

  /** Pressing Copy must not leave the field: that puts the old flag back before the click. */
  protected onCopyPress(event: Event): void {
    if (this.heldFlag() !== null || this.flagDraft() !== null) {
      event.preventDefault();
    }
  }

  protected async copyFlag(field: HTMLInputElement): Promise<void> {
    try {
      // Without https there is no clipboard at all; that lands in the catch too.
      await navigator.clipboard.writeText(field.value.trim() || this.savedFlag());
    } catch {
      // Selected, so Ctrl+C is all that is left to do.
      field.focus();
      field.select();
      return;
    }
    this.copied.set(true);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => this.copied.set(false), 2000);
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
