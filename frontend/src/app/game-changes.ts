import { Game } from './hub.service';

/** What a player or the team just gained, used for the toasts and the animations. */
export interface GameChanges {
  levelUps: { name: string; level: number }[];
  badges: { name: string; code: string; title: string }[];
  /** Percentages of the milestones the team just reached. */
  milestones: number[];
  /** Names of the players who climbed on the leaderboard. */
  movedUp: string[];
}

export const NO_CHANGES: GameChanges = { levelUps: [], badges: [], milestones: [], movedUp: [] };

/** Compares the game before and after a change on the board. Only gains are reported. */
export function gameChanges(before: Game, after: Game): GameChanges {
  const changes: GameChanges = { levelUps: [], badges: [], milestones: [], movedUp: [] };
  for (const now of after.leaderboard) {
    const was = before.leaderboard.find((score) => score.name === now.name);
    if (!was) {
      continue;
    }
    if (now.level > was.level) {
      changes.levelUps.push({ name: now.name, level: now.level });
    }
    if (now.rank < was.rank) {
      changes.movedUp.push(now.name);
    }
    for (const badge of now.badges) {
      if (!was.badges.some((old) => old.code === badge.code)) {
        changes.badges.push({ name: now.name, code: badge.code, title: badge.title });
      }
    }
  }
  for (const now of after.milestones) {
    const was = before.milestones.find((milestone) => milestone.percent === now.percent);
    if (now.reached && was && !was.reached) {
      changes.milestones.push(now.percent);
    }
  }
  return changes;
}
