import { DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { Capacity, CapacityLine } from './hub.service';

/** Shows planned versus remaining hours per player and for the team, or only spent once over. */
@Component({
  selector: 'app-capacity-panel',
  imports: [DecimalPipe],
  styleUrl: './capacity-panel.css',
  templateUrl: './capacity-panel.html',
})
export class CapacityPanel {
  readonly capacity = input.required<Capacity>();
  /** Level per player name, from the game. The team line has no level. */
  readonly levels = input<Record<string, number>>({});
  /** After the end nothing is left to plan, so only the spent hours say something. */
  readonly ended = input(false);

  /** The team total first, then one line per player. */
  protected readonly lines = computed(() => {
    const { team, players } = this.capacity();
    // Without players, or without any hour anywhere, the lines would only say "0 h of 0 h".
    const nothing = team.availableHours === 0 && team.spentHours === 0 && team.plannedHours === 0;
    return players.length === 0 || nothing ? [] : [team, ...players];
  });

  /** How many hours the planned work is over the hours that are left. */
  protected shortBy(line: CapacityLine): number {
    return line.plannedHours - line.remainingHours;
  }

  /**
   * Width of a bar part in percent. The full bar is the available hours, or spent plus
   * planned when that is more, so an overloaded bar visibly runs past the limit mark.
   */
  protected percent(hours: number, line: CapacityLine): number {
    const scale = Math.max(line.availableHours, line.spentHours + line.plannedHours);
    return scale > 0 ? (Math.max(hours, 0) / scale) * 100 : 0;
  }
}
