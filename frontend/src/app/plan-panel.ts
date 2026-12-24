import { Component, input, output } from '@angular/core';
import { Plan } from './hub.service';

/** Who could take which open challenge, as the backend suggests it. */
@Component({
  selector: 'app-plan-panel',
  styleUrl: './plan-panel.css',
  templateUrl: './plan-panel.html',
})
export class PlanPanel {
  readonly plan = input.required<Plan>();
  readonly assign = output<{ challengeId: number; player: string }>();
}
