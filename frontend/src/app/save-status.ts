import { Component, input, linkedSignal } from '@angular/core';

/**
 * Warns everybody while the hub cannot save: without it a team works on for hours and loses it
 * all at the next restart. It cannot be dismissed, it goes when saving works.
 */
@Component({
  selector: 'app-save-status',
  templateUrl: './save-status.html',
  styleUrl: './save-status.css',
})
export class SaveStatus {
  /** The server's lastError; null when nothing is wrong. */
  readonly error = input<string | null>(null);

  /** True from the moment an error goes away, until there is a new one. */
  protected readonly recovered = linkedSignal<string | null, boolean>({
    source: this.error,
    computation: (error, previous) => !error && !!(previous?.source || previous?.value),
  });
}
