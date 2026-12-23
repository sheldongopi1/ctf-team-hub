import { Component, input } from '@angular/core';
import { GameChanges, NO_CHANGES } from './game-changes';
import { Game, PlayerScore } from './hub.service';

/** Ranks the players by XP and shows their level and badges. */
@Component({
  selector: 'app-leaderboard-panel',
  styleUrl: './leaderboard-panel.css',
  templateUrl: './leaderboard-panel.html',
})
export class LeaderboardPanel {
  readonly game = input.required<Game>();
  /** What was just gained; those parts play an animation for a moment. */
  readonly changes = input<GameChanges>(NO_CHANGES);

  protected levelProgress(score: PlayerScore): number {
    return (score.xpIntoLevel / score.xpForNextLevel) * 100;
  }

  protected leveledUp(name: string): boolean {
    return this.changes().levelUps.some((levelUp) => levelUp.name === name);
  }

  protected movedUp(name: string): boolean {
    return this.changes().movedUp.includes(name);
  }

  protected isNew(name: string, code: string): boolean {
    return this.changes().badges.some((badge) => badge.name === name && badge.code === code);
  }
}
