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

export const CATEGORIES: Category[] = ['WEB', 'CRYPTO', 'PWN', 'REVERSING', 'FORENSICS', 'MISC'];

/** Several new challenges; `done` empties the field once the server has taken them. */
export interface BulkRequest {
  challenges: ChallengeDetails[];
  done: () => void;
}

/**
 * The admin's tools: add or edit a challenge, and set how many hours a player has.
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
  private readonly addEventForm = viewChild<ElementRef<HTMLFormElement>>('addEventForm');
  private shownEventId: number | undefined;
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;

  constructor() {
    // After a successful add the page switches to the new event; that is the moment to
    // empty the form. A refused add keeps what was typed, so it can be corrected.
    effect(() => {
      const id = this.event()?.id;
      if (this.shownEventId !== undefined && id !== this.shownEventId) {
        this.addEventForm()?.nativeElement.reset();
      }
      this.shownEventId = id;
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
  protected readonly pinDraft = linkedSignal(() => {
    this.eventId();
    return this.pinnedText();
  });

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
    // The browser checks the fields too; this guards a submit that skipped that check.
    if (!details.name || !(details.points >= 1) || !(details.estimateHours > 0)) {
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
    const text = await file.text();
    // Empty the field, so picking the same file again counts as a change.
    input.value = '';
    this.stateFilePicked.emit(text);
  }

  protected onEventSubmit(event: Event): void {
    const details = this.readEvent(event);
    if (details) {
      this.eventAdded.emit(details);
    }
  }

  protected onEventEditSubmit(event: Event): void {
    const details = this.readEvent(event);
    if (details) {
      this.eventChanged.emit(details);
    }
  }

  /** Reads an event form; null when the name or a date is missing. */
  private readEvent(event: Event): EventDetails | null {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const name = String(data.get('eventName') ?? '').trim();
    // The date fields give local time without a zone; Date reads that as local time.
    const start = new Date(String(data.get('start')));
    const end = new Date(String(data.get('end')));
    if (!name || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      return null;
    }
    // The server checks that the end is after the start, and explains it when it is not.
    return { name, start: start.toISOString(), end: end.toISOString() };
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
