import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { parseBulk } from './bulk-challenges';
import {
  Category,
  Challenge,
  ChallengeDetails,
  CtfEvent,
  EventDetails,
  Pin,
  Player,
} from './hub.service';

/** An ISO time as the value a datetime-local field wants: local time, to the minute. */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/**
 * Puts the values of another challenge or event in its form. The bindings only write a value that
 * differs from the one before, so what was typed for the previous one could stay in the form.
 */
function fill(form: HTMLFormElement | undefined, values: Record<string, string>): void {
  for (const [name, value] of Object.entries(values)) {
    const field = form?.querySelector<HTMLInputElement | HTMLSelectElement>(`[name=${name}]`);
    if (field) {
      field.value = value;
    }
  }
}

/** The years an event can be in; the date fields go blank on a year of five or more digits. */
const FIRST_YEAR = 2000;
const LAST_YEAR = 2099;

/** The server's own texts for a refused name, so the form says the same before asking it. */
const NAME_PROBLEMS = {
  challenge: 'Give the challenge a name of at most 80 characters.',
  newEvent: 'Give the event a name of at most 60 characters.',
  editEvent: 'Give the event a name of at most 60 characters.',
  player:
    'Give the player a name of 1 to 40 characters, without line breaks or slashes and not just dots.',
  rename:
    'Give the player a name of 1 to 40 characters, without line breaks or slashes and not just dots.',
};

type NameForm = keyof typeof NAME_PROBLEMS;

export const CATEGORIES: Category[] = ['WEB', 'CRYPTO', 'PWN', 'REVERSING', 'FORENSICS', 'MISC'];

/** Several new challenges; `done` empties the field once the server has taken them. */
export interface BulkRequest {
  challenges: ChallengeDetails[];
  done: () => void;
}

/** A change to the team; `done` closes or empties its form once the server has taken it. */
export interface PlayerRequest<T = Player> {
  value: T;
  done: () => void;
}

/**
 * The admin's tools: add or edit a challenge, and manage the events and the players.
 * Like the cards, it only reports what the admin wants; the parent saves it.
 */
@Component({
  selector: 'app-admin-panel',
  styleUrl: './admin-panel.css',
  templateUrl: './admin-panel.html',
})
export class AdminPanel {
  readonly players = input.required<Player[]>();
  /** The challenge that is being edited; null means the form adds a new one. */
  readonly editing = input<Challenge | null>(null);
  readonly saved = output<ChallengeDetails>();
  readonly cancelled = output<void>();
  readonly bulkAdded = output<BulkRequest>();
  readonly hoursChanged = output<Player>();
  readonly playerAdded = output<PlayerRequest>();
  readonly playerRenamed = output<PlayerRequest<{ name: string; newName: string }>>();
  readonly playerRemoved = output<PlayerRequest>();
  readonly eventAdded = output<EventDetails>();
  /** The event on screen, for the form that changes or deletes it. */
  readonly event = input<CtfEvent | null>(null);
  /** False for the last event: the page always needs one to show. */
  readonly canDeleteEvent = input(true);
  readonly eventChanged = output<EventDetails>();
  readonly eventDeleted = output<void>();
  /** What is pinned on the event on screen; null when nothing is. */
  readonly pin = input<Pin | null>(null);
  /** The new message; an empty text removes it. */
  readonly pinSaved = output<string>();
  readonly stateSaveAsked = output<void>();
  /** The text of the file the admin picked; the page checks and loads it. */
  readonly stateFilePicked = output<string>();

  protected readonly toLocalInput = toLocalInput;
  protected readonly firstMoment = `${FIRST_YEAR}-01-01T00:00`;
  protected readonly lastMoment = `${LAST_YEAR}-12-31T23:59`;
  protected readonly nameProblems = NAME_PROBLEMS;
  /** The form that was sent without a name; null when none. */
  protected readonly nameless = signal<NameForm | null>(null);
  private readonly challengeForm = viewChild<ElementRef<HTMLFormElement>>('challengeForm');
  private readonly editEventForm = viewChild<ElementRef<HTMLFormElement>>('editEventForm');
  private readonly addEventForm = viewChild<ElementRef<HTMLFormElement>>('addEventForm');
  // null = seen with no event, so the first event of an empty hub also resets the add form.
  private shownEventId: number | null | undefined;
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  constructor() {
    effect(() => {
      const event = this.event();
      if (event && this.shownEventId !== undefined && event.id !== this.shownEventId) {
        // After a successful add the page switches to the new event; that is the moment to
        // empty the form. A refused add, or a look at another event, keeps what was typed.
        const form = this.addEventForm()?.nativeElement;
        const typed = form?.querySelector<HTMLInputElement>('[name=eventName]')?.value.trim();
        if (typed === event.name) {
          form?.reset();
        }
        this.nameless.set(null);
        fill(this.editEventForm()?.nativeElement, {
          eventName: event.name,
          start: toLocalInput(event.start),
          end: toLocalInput(event.end),
        });
      }
      this.shownEventId = event?.id ?? null;
    });
    effect(() => {
      this.editingId();
      const challenge = untracked(this.editing);
      this.nameless.set(null);
      fill(untracked(this.challengeForm)?.nativeElement, {
        name: challenge?.name ?? '',
        category: challenge?.category ?? 'WEB',
        points: String(challenge?.points ?? 100),
        estimateHours: String(challenge?.estimateHours ?? 2),
      });
    });
  }

  protected readonly categories = CATEGORIES;

  // Unlike the other fields, the link is often empty on both sides of a switch to another
  // challenge; a plain value binding would then keep what was typed for the previous one.
  private readonly editingId = computed(() => this.editing()?.id);
  private readonly editingLink = computed(() => this.editing()?.link ?? '');
  protected readonly linkDraft = linkedSignal(() => {
    this.editingId();
    return this.editingLink();
  });

  // Two plain values, so a refresh that brings the same message leaves a half-typed one alone.
  private readonly eventId = computed(() => this.event()?.id);
  private readonly pinnedText = computed(() => this.pin()?.text ?? '');
  /** The teammate's message that refused a save here; it does not replace what was typed. */
  private readonly refusedBy = signal<Pin | null>(null);
  protected readonly pinDraft = linkedSignal<{ eventId?: number; text: string }, string>({
    source: () => ({ eventId: this.eventId(), text: this.pinnedText() }),
    computation: ({ eventId, text }, before) => {
      const kept = untracked(() => this.pin() !== null && this.pin() === this.refusedBy());
      return before && kept && before.source.eventId === eventId ? before.value : text;
    },
  });

  /**
   * Another message was pinned while this one was typed. The page shows that one from now on, and
   * the text stays in the field for a second try.
   */
  keepPinDraft(current: Pin, sent: string): void {
    this.refusedBy.set(current);
    // A refresh can have brought the message, and put it in the field, before the refusal came.
    if (this.pinDraft() === current.text) {
      this.pinDraft.set(sent);
    }
  }

  protected onPinSubmit(event: Event): void {
    event.preventDefault();
    const text = this.pinDraft().trim();
    if (text) {
      this.pinSaved.emit(text);
    }
  }

  protected cancel(event: Event): void {
    // Cancel is about to go; the submit button next to it stays.
    const form = (event.target as HTMLElement).closest('form')!;
    form.querySelector<HTMLElement>('[type=submit]')!.focus();
    this.cancelled.emit();
  }

  protected removePin(event: Event): void {
    // The button goes once the server agrees; the form stays.
    (event.target as HTMLElement).closest('form')!.focus();
    this.pinSaved.emit('');
  }

  protected readonly bulkText = signal('');
  protected readonly bulkErrors = signal<string[]>([]);
  protected readonly bulkReady = computed(() => parseBulk(this.bulkText()).challenges.length);

  protected onBulkSubmit(event: Event): void {
    event.preventDefault();
    const { challenges, errors } = parseBulk(this.bulkText());
    if (errors.length === 0 && challenges.length === 0) {
      errors.push('Type at least one challenge.');
    }
    this.bulkErrors.set(errors);
    if (errors.length > 0) {
      return;
    }
    // The server counts challenges, not lines, so drop empty lines to make its numbers match.
    this.bulkText.update((text) =>
      text
        .split('\n')
        .filter((line) => line.trim())
        .join('\n'),
    );
    this.bulkAdded.emit({ challenges, done: () => this.bulkText.set('') });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const details: ChallengeDetails = {
      name: String(data.get('name') ?? '').trim(),
      category: data.get('category') as Category,
      points: Number(data.get('points')),
      estimateHours: Number(data.get('estimateHours')),
    };
    const link = String(data.get('link') ?? '').trim();
    if (link) {
      details.link = link;
    }
    if (!this.hasName(form, 'name', details.name, 'challenge')) {
      return;
    }
    // The browser checks the fields too; this guards a submit that skipped that check.
    if (!(details.points >= 1) || !(details.estimateHours > 0)) {
      return;
    }
    this.saved.emit(details);
    if (!this.editing()) {
      // Ready for the next challenge; category, points and estimate often stay the same.
      form.querySelector<HTMLInputElement>('[name=name]')!.value = '';
      // A link belongs to one challenge, so it must not move on to the next.
      form.querySelector<HTMLInputElement>('[name=link]')!.value = '';
      this.linkDraft.set('');
    }
  }

  /**
   * Puts back what a refused add had cleared, so it can be corrected. Not over newer typing,
   * and not into the form of a challenge that was opened for editing meanwhile.
   */
  restore({ name, link }: ChallengeDetails): void {
    const field = (key: string) => this.host.querySelector<HTMLInputElement>(`form [name=${key}]`)!;
    if (this.editing() || field('name').value || field('link').value) {
      return;
    }
    field('name').value = name;
    field('link').value = link ?? '';
    this.linkDraft.set(link ?? '');
  }

  protected async onStateFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    // Unreadable, for example moved or far too large: the page then says it is not a saved state.
    const text = await file.text().catch(() => '');
    // Empty the field, so picking the same file again counts as a change.
    input.value = '';
    this.stateFilePicked.emit(text);
  }

  protected onEventSubmit(event: Event): void {
    const details = this.readEvent(event, 'newEvent');
    if (details) {
      this.eventAdded.emit(details);
    }
  }

  protected onEventEditSubmit(event: Event): void {
    const details = this.readEvent(event, 'editEvent');
    const current = this.event();
    if (details && current) {
      // The fields have no seconds and cannot tell the repeated hour of a clock change apart, so
      // a date that was not touched keeps the exact time it had.
      const exact = (typed: string, saved: string) =>
        toLocalInput(typed) === toLocalInput(saved) ? new Date(saved).toISOString() : typed;
      this.eventChanged.emit({
        ...details,
        start: exact(details.start, current.start),
        end: exact(details.end, current.end),
      });
    }
  }

  /** Says so and puts the cursor back when a name is missing; `required` lets spaces through. */
  private hasName(form: HTMLFormElement, field: string, name: string, which: NameForm): boolean {
    this.nameless.set(name ? null : which);
    if (!name) {
      form.querySelector<HTMLInputElement>(`[name=${field}]`)!.focus();
    }
    return !!name;
  }

  /** Reads an event form; null when the name or a date is missing or out of bounds. */
  private readEvent(event: Event, which: NameForm): EventDetails | null {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const name = String(data.get('eventName') ?? '').trim();
    // The date fields give local time without a zone; Date reads that as local time.
    const start = new Date(String(data.get('start')));
    const end = new Date(String(data.get('end')));
    // The browser explains a year outside the bounds; this guards a submit that skipped that.
    const usable = (date: Date) =>
      date.getFullYear() >= FIRST_YEAR && date.getFullYear() <= LAST_YEAR;
    if (!this.hasName(form, 'eventName', name, which) || !usable(start) || !usable(end)) {
      return null;
    }
    // The server checks that the end is after the start, and explains it when it is not.
    return { name, start: start.toISOString(), end: end.toISOString() };
  }

  /** The player whose new name is being typed; null when nobody is being renamed. */
  protected readonly renaming = signal<string | null>(null);

  protected startRenaming(player: Player): void {
    this.nameless.set(null);
    this.renaming.set(player.name);
    this.focusWhenLost(() => this.host.querySelector('[name=newName]'));
  }

  protected onRename(event: Event, { name }: Player, index: number): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const newName = String(new FormData(form).get('newName') ?? '').trim();
    if (this.hasName(form, 'newName', newName, 'rename')) {
      this.playerRenamed.emit({
        value: { name, newName },
        // Not the form of another player that was opened meanwhile.
        done: () => {
          if (this.renaming() === name) {
            this.stopRenaming(index);
          }
        },
      });
    }
  }

  protected stopRenaming(index: number): void {
    this.renaming.set(null);
    this.focusPlayer(index);
  }

  protected onRemove(player: Player, index: number): void {
    this.playerRemoved.emit({ value: player, done: () => this.focusPlayer(index) });
  }

  protected onAddPlayer(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const field = (key: string) => form.querySelector<HTMLInputElement>(`[name=${key}]`)!;
    const name = field('playerName').value.trim();
    const availableHours = field('playerHours').valueAsNumber;
    // The browser checks the fields too; the server explains what is wrong with the rest.
    if (this.hasName(form, 'playerName', name, 'player') && Number.isFinite(availableHours)) {
      this.playerAdded.emit({ value: { name, availableHours }, done: () => form.reset() });
    }
  }

  /** The player at this place in the list, or the last one when the list got shorter. */
  private focusPlayer(index: number): void {
    this.focusWhenLost(() => {
      const buttons = this.host.querySelectorAll<HTMLElement>('.rename');
      return buttons[Math.min(index, buttons.length - 1)];
    });
  }

  /** The control that was used is about to go. Not when the user went somewhere else meanwhile. */
  private focusWhenLost(target: () => HTMLElement | null | undefined): void {
    setTimeout(() => {
      if (document.activeElement === null || document.activeElement === document.body) {
        target()?.focus();
      }
    });
  }

  protected onHours(player: Player, event: Event): void {
    const input = event.target as HTMLInputElement;
    const availableHours = input.valueAsNumber;
    // Show the saved value again until the server accepted the new one.
    input.value = String(player.availableHours);
    if (Number.isFinite(availableHours) && availableHours >= 0 && availableHours <= 48) {
      this.hoursChanged.emit({ name: player.name, availableHours });
    }
  }
}
