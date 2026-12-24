import { Component, input, output } from '@angular/core';
import { STATUSES } from './challenge-card';
import { Challenge, ChallengePatch, ChallengeUpdate, nextUpdate } from './hub.service';

/**
 * The saved card with only this change taken back. The answer can also bring what a teammate
 * changed since the last refresh; that is not part of the step, so an undo must leave it alone.
 */
export function withoutChange(
  before: Challenge,
  { addHours, ...change }: ChallengePatch,
  after: Challenge,
): Challenge {
  const step = nextUpdate(
    before,
    addHours === undefined ? change : { ...change, hoursSpent: after.hoursSpent },
  );
  return {
    ...after,
    status: step.status === before.status ? after.status : before.status,
    assignee: step.assignee === before.assignee ? after.assignee : before.assignee,
    hoursSpent: step.hoursSpent === before.hoursSpent ? after.hoursSpent : before.hoursSpent,
    firstBlood: step.firstBlood === before.firstBlood ? after.firstBlood : before.firstBlood,
  };
}

/**
 * The fields that differ, with their old values. Hours go back to the old total, also after a
 * timer: hours a teammate typed since then are overwritten. The bar is there for 15 seconds only,
 * and the server has no way to subtract.
 */
export function undoPatch(before: Challenge, after: Challenge): Partial<ChallengeUpdate> {
  return {
    ...(before.status !== after.status && { status: before.status }),
    ...(before.assignee !== after.assignee && { assignee: before.assignee }),
    ...(before.hoursSpent !== after.hoursSpent && { hoursSpent: before.hoursSpent }),
    ...(before.firstBlood !== after.firstBlood && { firstBlood: before.firstBlood }),
  };
}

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
