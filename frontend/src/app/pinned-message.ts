import { Component, computed, input } from '@angular/core';
import { formatNoteTime } from './challenge-card';
import { Pin } from './hub.service';

/**
 * The one message the admin pinned for the team. No live region of its own: the page
 * announces a change once, instead of the whole text being read on every update.
 */
@Component({
  selector: 'app-pinned-message',
  styleUrl: './pinned-message.css',
  templateUrl: './pinned-message.html',
})
export class PinnedMessage {
  /** null when nothing is pinned; the component then shows nothing. */
  readonly pin = input<Pin | null>(null);

  /** "by Maya at 14:05", with only the parts that are known. */
  protected readonly byline = computed(() => {
    const { author, updatedAt } = this.pin() ?? {};
    const parts = [author && `by ${author}`, updatedAt && `at ${formatNoteTime(updatedAt)}`];
    return parts.filter(Boolean).join(' ');
  });
}
