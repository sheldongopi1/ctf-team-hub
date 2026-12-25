import { DecimalPipe } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { CapacityLine, Challenge, Plan, Timer } from './hub.service';

/** What one player is doing, could do next and has done in this event. */
export function myWork(line: CapacityLine, challenges: Challenge[], plan: Plan) {
  const mine = challenges.filter((c) => c.assignee === line.name);
  const solved = mine.filter((c) => c.status === 'SOLVED');
  return {
    // Stuck first, because that is where help is needed; the rest keeps the board order.
    plate: mine
      .filter((c) => c.status === 'STUCK' || c.status === 'IN_PROGRESS')
      .sort((a, b) => Number(b.status === 'STUCK') - Number(a.status === 'STUCK')),
    suggestions: plan.suggestions.filter((s) => s.player === line.name),
    free: Math.max(line.remainingHours - line.plannedHours, 0),
    overBy: line.overloaded ? line.plannedHours - line.remainingHours : 0,
    solvedCount: solved.length,
    solvedPoints: solved.reduce((sum, c) => sum + c.points, 0),
  };
}

/** The "My work" panel of the player picked as "I am". */
@Component({
  selector: 'app-my-work-panel',
  imports: [DecimalPipe],
  styleUrl: './my-work-panel.css',
  templateUrl: './my-work-panel.html',
})
export class MyWorkPanel {
  /** The capacity line of the player; it also says who that is. */
  readonly line = input.required<CapacityLine>();
  readonly challenges = input.required<Challenge[]>();
  readonly plan = input.required<Plan>();
  /** Notes per challenge id. Missing or empty means no note. */
  readonly notes = input<Record<number, string>>({});
  /** Running work timers per challenge id. */
  readonly timers = input<Record<number, Timer>>({});
  /** After the end there is nothing left to plan or pick up, only what was done. */
  readonly ended = input(false);
  /** Before the start there is nothing to pick up yet; planned hours still count. */
  readonly notStarted = input(false);
  readonly open = output<number>();
  readonly assign = output<{ challengeId: number; player: string }>();

  protected readonly work = computed(() => myWork(this.line(), this.challenges(), this.plan()));
  /** Then there is nothing in the plan to point at. */
  protected readonly allSolved = computed(
    () => this.challenges().length > 0 && this.challenges().every((c) => c.status === 'SOLVED'),
  );
}
