import { Component, input, output } from '@angular/core';
import { STATUSES } from './challenge-card';
import { Challenge } from './hub.service';

/** Says in plain words what a save changed on a card; null when none of the four values moved. */
export function changeSentence(before: Challenge, after: Challenge): string | null {
  const parts: string[] = [];
  if (after.status !== before.status) {
    parts.push(`set to ${STATUSES.find((s) => s.status === after.status)?.title}`);
  }
  if (after.assignee !== before.assignee) {
    parts.push(after.assignee ? `assigned to ${after.assignee}` : 'no longer assigned');
  }
  if (after.hoursSpent !== before.hoursSpent) {
    parts.push(`hours set to ${after.hoursSpent}`);
  }
  if (after.firstBlood !== before.firstBlood) {
    parts.push(after.firstBlood ? 'marked as first blood' : 'first blood removed');
  }
  return parts.length === 0 ? null : `${after.name} ${parts.join(', ')}.`;
}

/**
 * The bar that offers to take back the last change. It has no live role: the page's own
 * announcement region speaks its text, so it is read out once.
 */
@Component({
  selector: 'app-undo-bar',
  templateUrl: './undo-bar.html',
  styleUrl: './undo-bar.css',
})
export class UndoBar {
  readonly text = input.required<string>();
  /** False once the change is taken back: then there is only the message. */
  readonly undoable = input.required<boolean>();
  readonly undo = output<void>();
  readonly dismiss = output<void>();
}
