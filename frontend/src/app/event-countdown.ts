import { Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { CtfEvent } from './hub.service';

/** Says in words how far the event is: "Starts in 2 h 5 min", "Ends in 45 min" or "Ended". */
export function timeLeft(event: Pick<CtfEvent, 'start' | 'end'>, now: number): string {
  const start = Date.parse(event.start);
  const end = Date.parse(event.end);
  if (now >= end) {
    return 'Ended';
  }
  return now < start ? `Starts in ${duration(start - now)}` : `Ends in ${duration(end - now)}`;
}

function duration(ms: number): string {
  // Round up, so the last half minute still reads "1 min" and not "0 min".
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days} d ${hours} h` : `${days} d`;
  }
  if (hours > 0) {
    return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
  }
  return `${rest} min`;
}

/** A small label next to the event dates that counts down by itself. */
@Component({
  selector: 'app-event-countdown',
  template: `<span class="countdown" [class.soon]="soon()">{{ label() }}</span>`,
  styles: `
    .countdown {
      padding: 0.125rem 0.5rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      color: var(--text);
      font-size: 0.8125rem;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /* The last hour: the words already say how little is left, the color only adds urgency. */
    .soon {
      border-color: var(--danger);
      color: var(--danger);
    }
  `,
})
export class EventCountdown {
  readonly event = input.required<CtfEvent>();

  private readonly now = signal(Date.now());
  protected readonly label = computed(() => timeLeft(this.event(), this.now()));
  protected readonly soon = computed(() => {
    const left = Date.parse(this.event().end) - this.now();
    return this.now() >= Date.parse(this.event().start) && left > 0 && left <= 3_600_000;
  });

  constructor() {
    // Minutes are the smallest unit shown, so twice a minute is often enough.
    const timer = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
