import { DatePipe } from '@angular/common';
import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Answer, HubService } from './hub.service';

interface Exchange {
  question: string;
  /** null while waiting for the answer. */
  answer: Answer | null;
  failed: boolean;
  /** When the answer arrived, as an ISO string. */
  time?: string;
}

/** The exchanges per event id. */
type Logs = Record<string, Exchange[]>;

const LOG_KEY = 'ctfhub.assistant';
const KEPT_EXCHANGES = 20;
export const COLLAPSED_LINES = 12;

function isAnswered(value: unknown): value is Exchange & { answer: Answer; time: string } {
  const exchange = value as Exchange | null;
  const answer = exchange?.answer;
  return (
    typeof exchange?.question === 'string' &&
    typeof exchange.time === 'string' &&
    !Number.isNaN(Date.parse(exchange.time)) &&
    typeof answer?.text === 'string' &&
    typeof answer.adapter === 'string' &&
    Array.isArray(answer.sources) &&
    answer.sources.every((source) => typeof source === 'string')
  );
}

/** Anything unreadable counts as empty: an old log is never worth an error. */
export function readLogs(): Logs {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(LOG_KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(stored ?? {}).map(([eventId, list]) => [
        eventId,
        Array.isArray(list) ? list.filter(isAnswered).map((e) => ({ ...e, failed: false })) : [],
      ]),
    );
  } catch {
    return {};
  }
}

/** Only answered exchanges are kept: a waiting one would never finish after a reload. */
export function writeLogs(logs: Logs): void {
  const kept = Object.entries(logs).map(([eventId, list]) => [
    eventId,
    list
      .filter((e) => e.answer)
      .slice(-KEPT_EXCHANGES)
      .map(({ question, answer, time }) => ({ question, answer, time })),
  ]);
  try {
    sessionStorage.setItem(LOG_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage full or blocked: the log still works, it just does not survive a reload.
  }
}

/**
 * Chat panel for questions about the current event. It only knows the Answer shape, so it
 * works the same for every assistant adapter behind the API.
 */
@Component({
  selector: 'app-assistant-panel',
  imports: [DatePipe],
  styleUrl: './assistant-panel.css',
  templateUrl: './assistant-panel.html',
})
export class AssistantPanel {
  private readonly hub = inject(HubService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly eventId = input.required<number>();
  /** The "I am" name, empty when not set. */
  readonly asker = input('');

  protected readonly examples = computed(() => [
    'Who still has capacity?',
    'Which crypto challenges are stuck?',
    'What should we pick next?',
    'Which challenges have notes?',
    'How did the event go?',
    'Who is leading?',
    // Without a name this would only get the team-wide answer.
    ...(this.asker() ? ['What should I do next?'] : []),
  ]);
  private readonly logs = signal<Logs>(readLogs());
  protected readonly exchanges = computed(() => this.logs()[this.eventId()] ?? []);
  private readonly expanded = signal<ReadonlySet<Exchange>>(new Set());
  protected readonly waiting = signal(false);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  /** Lets the page move the keyboard focus to the question box. */
  focus(): void {
    this.box().nativeElement.focus();
  }

  protected isLong(text: string): boolean {
    return text.split('\n').length > COLLAPSED_LINES;
  }

  protected isExpanded(exchange: Exchange): boolean {
    return this.expanded().has(exchange);
  }

  protected toggle(exchange: Exchange): void {
    this.expanded.update((set) => {
      const next = new Set(set);
      if (!next.delete(exchange)) {
        next.add(exchange);
      }
      return next;
    });
  }

  protected clear(): void {
    this.change(this.eventId(), () => []);
    this.focus();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    // Keeps what was typed until the previous answer is in.
    if (this.waiting()) {
      return;
    }
    const box = this.box().nativeElement;
    if (!box.value.trim()) {
      this.focus();
    }
    this.ask(box.value);
    box.value = '';
  }

  /** The same question again, asking for the whole list. */
  protected showAll(question: string): void {
    this.ask(`${question} show all`, true);
  }

  protected ask(text: string, reveal = false): void {
    const question = text.trim();
    if (!question || this.waiting()) {
      return;
    }
    const exchange: Exchange = { question, answer: null, failed: false };
    // Kept by id, so an answer that arrives after switching events lands in the right log.
    const eventId = this.eventId();
    this.change(eventId, (list) => [...list, exchange]);
    this.waiting.set(true);
    const finish = (change: Partial<Exchange>) => {
      const answered = { ...exchange, ...change };
      this.change(eventId, (list) => list.map((e) => (e === exchange ? answered : e)));
      // Asked for the whole list: folding it again behind a second button would undo that.
      if (reveal) {
        this.expanded.update((set) => new Set(set).add(answered));
      }
      this.waiting.set(false);
      // The button sits under an older answer, so the new one can start out of sight.
      // "nearest" puts the start of a tall answer at the top and moves no more than needed.
      if (reveal && eventId === this.eventId()) {
        afterNextRender(
          () => {
            const newest = this.host.nativeElement.querySelector('.log > li:last-child');
            newest?.scrollIntoView?.({ block: 'nearest' });
          },
          { injector: this.injector },
        );
      }
    };
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    this.hub.askAssistant(eventId, question, this.asker(), timeZone).subscribe({
      next: (answer) => finish({ answer, time: new Date().toISOString() }),
      error: () => finish({ failed: true }),
    });
  }

  private change(eventId: number, update: (list: Exchange[]) => Exchange[]): void {
    this.logs.update((logs) => ({ ...logs, [eventId]: update(logs[eventId] ?? []) }));
    writeLogs(this.logs());
  }
}
