import { Component, input } from '@angular/core';
import { AttentionItem } from './hub.service';

/** The short label of each kind, so the kind does not depend on color alone. */
const LABELS: Record<AttentionItem['kind'], string> = {
  STUCK_LONG: 'Stuck',
  OVERLOADED: 'Overloaded',
  LONG_TIMER: 'Long timer',
  UNASSIGNED_VALUE: 'Open',
  ENDING_SOON: 'Ending soon',
};

/** What the team should look at now, as the backend worked it out. */
@Component({
  selector: 'app-attention-panel',
  styleUrl: './attention-panel.css',
  templateUrl: './attention-panel.html',
})
export class AttentionPanel {
  readonly items = input.required<AttentionItem[]>();
  /** Outside the event's window the backend reports nothing, which is not an all-clear. */
  readonly ended = input(false);
  readonly notStarted = input(false);

  protected readonly labels = LABELS;
}
