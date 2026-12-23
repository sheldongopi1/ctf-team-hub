import { gameChanges } from './game-changes';
import { Game, PlayerScore } from './hub.service';

const score = (rank: number, name: string, level: number, badges: string[] = []): PlayerScore => ({
  rank,
  name,
  xp: level * 200 - 100,
  level,
  xpIntoLevel: 100,
  xpForNextLevel: 200,
  solves: 1,
  firstBloods: 0,
  badges: badges.map((code) => ({ code, title: code.toLowerCase(), description: '' })),
});

const game = (leaderboard: PlayerScore[], reached: number[] = []): Game => ({
  leaderboard,
  milestones: [25, 50].map((percent) => ({
    percent,
    points: percent * 10,
    reached: reached.includes(percent),
    reachedAt: null,
  })),
});

describe('gameChanges', () => {
  it('finds nothing when nothing changed', () => {
    const same = game([score(1, 'Maya', 2, ['SPEEDRUNNER'])], [25]);

    expect(gameChanges(same, same)).toEqual({
      levelUps: [],
      badges: [],
      milestones: [],
      movedUp: [],
    });
  });

  it('finds a level-up, a new badge, a climb and a reached milestone', () => {
    const before = game([score(1, 'Maya', 2, ['SPEEDRUNNER']), score(2, 'Jax', 1)]);
    const after = game(
      [score(1, 'Jax', 3, ['FIRST_BLOOD']), score(2, 'Maya', 2, ['SPEEDRUNNER'])],
      [25],
    );

    expect(gameChanges(before, after)).toEqual({
      levelUps: [{ name: 'Jax', level: 3 }],
      badges: [{ name: 'Jax', code: 'FIRST_BLOOD', title: 'first_blood' }],
      milestones: [25],
      movedUp: ['Jax'],
    });
  });

  it('reports only gains, so a reopened challenge is not celebrated', () => {
    const before = game([score(1, 'Jax', 3, ['FIRST_BLOOD']), score(2, 'Maya', 2)], [25, 50]);
    const after = game([score(1, 'Maya', 2), score(2, 'Jax', 1)], [25]);

    // Maya did climb, but Jax losing a level, a badge and a milestone is not news.
    expect(gameChanges(before, after)).toEqual({
      levelUps: [],
      badges: [],
      milestones: [],
      movedUp: ['Maya'],
    });
  });
});
