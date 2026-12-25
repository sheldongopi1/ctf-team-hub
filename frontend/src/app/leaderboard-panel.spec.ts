import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_CHANGES } from './game-changes';
import { Game } from './hub.service';
import { LeaderboardPanel } from './leaderboard-panel';

const game: Game = {
  leaderboard: [
    {
      rank: 1,
      name: 'Jax',
      xp: 250,
      level: 2,
      xpIntoLevel: 50,
      xpForNextLevel: 200,
      solves: 1,
      firstBloods: 0,
      badges: [{ code: 'SPEEDRUNNER', title: 'Speedrunner', description: 'Faster than estimated' }],
    },
    {
      rank: 2,
      name: 'Maya',
      xp: 0,
      level: 1,
      xpIntoLevel: 0,
      xpForNextLevel: 200,
      solves: 0,
      firstBloods: 0,
      badges: [],
    },
  ],
  milestones: [],
};

describe('LeaderboardPanel', () => {
  let fixture: ComponentFixture<LeaderboardPanel>;
  let el: HTMLElement;
  const rows = () => [...el.querySelectorAll<HTMLElement>('ol > li')];

  beforeEach(async () => {
    fixture = TestBed.createComponent(LeaderboardPanel);
    fixture.componentRef.setInput('game', game);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('counts first bloods in the plural, except one', async () => {
    const [jax, maya] = game.leaderboard;
    fixture.componentRef.setInput('game', {
      ...game,
      leaderboard: [
        { ...jax, firstBloods: 2 },
        { ...maya, firstBloods: 1 },
      ],
    });
    await fixture.whenStable();

    expect(rows()[0].textContent).toContain('first bloods');
    expect(rows()[1].textContent).not.toContain('first bloods');
  });

  it('lists the players in order with rank, XP and level', () => {
    expect(rows()).toHaveLength(2);
    expect(rows()[0].querySelector('.rank')?.textContent).toBe('1');
    expect(rows()[0].textContent).toContain('Jax');
    expect(rows()[0].textContent).toContain('Level 2');
    expect(rows()[0].textContent).toContain('250 XP · 50 of 200 to level 3');
    expect(rows()[1].textContent).toContain('Maya');
  });

  it('draws the XP bar as the share of the current level', () => {
    const bars = [...el.querySelectorAll<HTMLElement>('.xpbar span')].map((bar) => bar.style.width);

    expect(bars).toEqual(['25%', '0%']);
  });

  it('shows badges with their meaning as text, and no badge list for a player without any', () => {
    const badge = rows()[0].querySelector('.badges li')!;

    expect(badge.textContent).toContain('Speedrunner');
    expect(badge.textContent).toContain('Faster than estimated');
    expect(rows()[1].querySelector('.badges')).toBeNull();
  });

  it('marks what was just gained, so only those parts animate', async () => {
    expect(el.querySelector('.level-up, .moved-up, .new')).toBeNull();

    fixture.componentRef.setInput('changes', {
      levelUps: [{ name: 'Jax', level: 2 }],
      badges: [{ name: 'Jax', code: 'SPEEDRUNNER', title: 'Speedrunner' }],
      milestones: [],
      movedUp: ['Jax'],
    });
    await fixture.whenStable();

    expect(rows()[0].classList).toContain('level-up');
    expect(rows()[0].classList).toContain('moved-up');
    expect(rows()[0].querySelector('.badges li')?.classList).toContain('new');
    expect(rows()[1].className).toBe('');
  });

  it('says "New" on a new badge and drops the word with the state', async () => {
    const badge = () => rows()[0].querySelector('.badges li')!.textContent!.trim();
    expect(badge()).not.toContain('New');

    fixture.componentRef.setInput('changes', {
      ...NO_CHANGES,
      badges: [{ name: 'Jax', code: 'SPEEDRUNNER', title: 'Speedrunner' }],
    });
    await fixture.whenStable();
    expect(badge()).toMatch(/^New\s+Speedrunner/);

    fixture.componentRef.setInput('changes', NO_CHANGES);
    await fixture.whenStable();
    expect(badge()).toMatch(/^Speedrunner/);
  });

  it('says so when there are no players', async () => {
    fixture.componentRef.setInput('game', { leaderboard: [], milestones: [] });
    await fixture.whenStable();

    expect(el.querySelector('.empty')?.textContent).toBe('No players yet.');
    expect(rows()).toHaveLength(0);
  });

  it('lets a long name without spaces wrap', () => {
    expect(getComputedStyle(el.querySelector('.details')!).overflowWrap).toBe('anywhere');
  });
});
