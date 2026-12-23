import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Answer, HubService } from './hub.service';

interface Exchange {
  question: string;
  /** null while waiting for the answer. */
  answer: Answer | null;
  failed: boolean;
}

/**
 * Chat panel for questions about the current event. It only knows the Answer shape, so it
 * works the same for every assistant adapter behind the API.
 */
@Component({
  selector: 'app-assistant-panel',
  styleUrl: './assistant-panel.css',
  templateUrl: './assistant-panel.html',
})
export class AssistantPanel {
  private readonly hub = inject(HubService);

  readonly eventId = input.required<number>();

  protected readonly examples = [
    'Who still has capacity?',
    'Which crypto challenges are stuck?',
    'What should we pick next?',
  ];
  protected readonly exchanges = signal<Exchange[]>([]);
  protected readonly waiting = signal(false);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');

  /** Lets the page move the keyboard focus to the question box. */
  focus(): void {
    this.box().nativeElement.focus();
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const box = this.box().nativeElement;
    this.ask(box.value);
    box.value = '';
  }

  protected ask(text: string): void {
    const question = text.trim();
    if (!question || this.waiting()) {
      return;
    }
    const exchange: Exchange = { question, answer: null, failed: false };
    this.exchanges.update((list) => [...list, exchange]);
    this.waiting.set(true);
    const finish = (change: Partial<Exchange>) => {
      this.exchanges.update((list) => list.map((e) => (e === exchange ? { ...e, ...change } : e)));
      this.waiting.set(false);
    };
    this.hub.askAssistant(this.eventId(), question).subscribe({
      next: (answer) => finish({ answer }),
      error: () => finish({ failed: true }),
    });
  }
}
