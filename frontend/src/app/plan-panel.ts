import { Component, computed, input, output, signal } from '@angular/core';
import { Plan } from './hub.service';

/** Who could take which open challenge, as the backend suggests it. */
@Component({
  selector: 'app-plan-panel',
  styleUrl: './plan-panel.css',
  templateUrl: './plan-panel.html',
})
export class PlanPanel {
  /** A full board would otherwise make these lists longer than the rest of the page. */
  protected readonly limit = 5;
  // Kept here, so a refresh of the plan leaves an open list open. Changing event makes a new panel.
  protected readonly allSuggestions = signal(false);
  protected readonly allLeftOver = signal(false);
  // The count matters once some are folded away.
  protected readonly leftOverTitle = computed(() => {
    const count = this.plan().leftOver.length;
    return count > this.limit ? `Left over (${count})` : 'Left over';
  });

  readonly plan = input.required<Plan>();
  /** Outside the event's window the backend leaves the plan empty on purpose, so say why. */
  readonly ended = input(false);
  readonly notStarted = input(false);
  /** The server's clock decides when it plans. With another clock here, its empty plan needs other words. */
  readonly openLeft = input(false);
  readonly assign = output<{ challengeId: number; player: string }>();
}
