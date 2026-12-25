import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CapacityLine, Challenge, Plan } from './hub.service';
import { MyWorkPanel, myWork } from './my-work-panel';

const challenge = (id: number, extra: Partial<Challenge>): Challenge => ({
  id,
  eventId: 1,
  name: `Challenge ${id}`,
  category: 'MISC',
  points: 100,
  status: 'OPEN',
  assignee: 'Maya',
  estimateHours: 3,
  hoursSpent: 0,
  solvedAt: null,
  firstBlood: false,
  ...extra,
});

const line: CapacityLine = {
  name: 'Maya',
  availableHours: 8,
  spentHours: 2,
  plannedHours: 0.5,
  remainingHours: 6,
  overloaded: false,
};

const challenges = [
  challenge(1, { status: 'IN_PROGRESS', points: 200, hoursSpent: 1.5 }),
  challenge(2, { status: 'STUCK' }),
  challenge(3, { status: 'SOLVED', points: 300 }),
  challenge(4, { status: 'SOLVED', points: 150 }),
  challenge(5, { status: 'IN_PROGRESS', assignee: 'Sheldon' }),
  challenge(6, { status: 'SOLVED', assignee: 'Sheldon' }),
];

const suggestion = (challengeId: number, player: string) => ({
  challengeId,
  challenge: `Challenge ${challengeId}`,
  player,
  points: 100,
  estimateHours: 1,
  reason: `${player} has the most time free.`,
});

const plan: Plan = {
  suggestions: [suggestion(7, 'Sheldon'), suggestion(8, 'Maya')],
  leftOver: [],
};

const noPlan: Plan = { suggestions: [], leftOver: [] };

describe('myWork', () => {
  it('puts my stuck challenges before the ones in progress', () => {
    expect(myWork(line, challenges, plan).plate.map((c) => c.id)).toEqual([2, 1]);
  });

  it('counts only what is mine', () => {
    const work = myWork(line, challenges, plan);

    expect(work.solvedCount).toBe(2);
    expect(work.solvedPoints).toBe(450);
    expect(work.suggestions.map((s) => s.challengeId)).toEqual([8]);
    expect(work.free).toBe(5.5);
    expect(work.overBy).toBe(0);
  });

  it('never shows free hours below zero and says how far over capacity I am', () => {
    const over = { ...line, plannedHours: 7.5, overloaded: true };
    const work = myWork(over, challenges, plan);

    expect(work.free).toBe(0);
    expect(work.overBy).toBe(1.5);
  });

  it('is empty for a player without work', () => {
    const work = myWork({ ...line, name: 'Nobody' }, challenges, plan);

    expect(work).toMatchObject({ plate: [], suggestions: [], solvedCount: 0, solvedPoints: 0 });
  });
});

describe('MyWorkPanel', () => {
  let fixture: ComponentFixture<MyWorkPanel>;
  let el: HTMLElement;

  const text = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

  const show = async (inputs: Record<string, unknown> = {}) => {
    const all = { line, challenges, plan, notes: { 1: 'Try a padding attack.' }, ...inputs };
    for (const [name, value] of Object.entries(all)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(MyWorkPanel);
    el = fixture.nativeElement as HTMLElement;
  });

  it('shows my hours, and warns in words when I am over capacity', async () => {
    await show();
    expect(text('.headline')).toBe('Maya: 2 h spent, 0.5 h planned, 5.5 h free');
    expect(el.querySelector('.warning')).toBeNull();

    await show({ line: { ...line, plannedHours: 7.5, overloaded: true } });
    expect(text('.warning')).toContain('over capacity by 1.5 h');
  });

  it('lists my plate with status, points, hours and the note marker', async () => {
    await show();

    const rows = [...el.querySelectorAll('.plate li')].map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(rows).toEqual([
      'Challenge 2 Stuck · 100 points · 0 of 3 h',
      'Challenge 1 In progress · 200 points · 1.5 of 3 h · has a note',
    ]);
  });

  it('asks to open a challenge when its name is pressed', async () => {
    const opened = vi.fn();
    fixture.componentInstance.open.subscribe(opened);
    await show();

    el.querySelector<HTMLButtonElement>('.plate button')!.click();

    expect(opened).toHaveBeenCalledExactlyOnceWith(2);
  });

  it('shows my suggestion with the reason and asks to assign it to me', async () => {
    const asked = vi.fn();
    fixture.componentInstance.assign.subscribe(asked);
    await show();

    expect(el.querySelectorAll('.suggested li')).toHaveLength(1);
    expect(text('.suggested li')).toContain('Maya has the most time free.');
    el.querySelector<HTMLButtonElement>('.suggested button')!.click();

    expect(asked).toHaveBeenCalledExactlyOnceWith({ challengeId: 8, player: 'Maya' });
  });

  it('counts what I solved', async () => {
    await show();

    expect(text('.solved')).toBe('2 solved, 450 points');
  });

  it('says so when I have nothing on my plate and no suggestion', async () => {
    await show({ challenges: [], plan: noPlan });

    expect([...el.querySelectorAll('.empty')].map((p) => p.textContent)).toEqual([
      'Nothing in progress. Pick something from the plan.',
      'The plan has nothing for you right now.',
    ]);
    expect(el.querySelector('ul')).toBeNull();
    expect(text('.solved')).toBe('0 solved, 0 points');
  });

  it('does not send me to the plan when everything is solved', async () => {
    await show({ challenges: [challenge(3, { status: 'SOLVED' })], plan: noPlan });

    expect(text('.empty')).toBe('Nothing in progress: every challenge is solved.');
  });

  const headings = () => [...el.querySelectorAll('h3')].map((h) => h.textContent);
  const over = { ...line, plannedHours: 7.5, overloaded: true };

  it('keeps the plan, the warning and the suggestions while the event runs', async () => {
    await show({ line: over });

    expect(el.querySelector('.hint')).toBeNull();
    expect(text('.headline')).toContain('7.5 h planned');
    expect(text('.warning')).toContain('over capacity');
    expect(headings()).toEqual(['On your plate', 'Suggested for you', 'Solved by you']);
    expect(text('.plate li:last-child')).toContain('1.5 of 3 h');
  });

  it('shows only what I did once the event has ended', async () => {
    await show({ line: over, ended: true, timers: { 2: { player: 'Maya', startedAt: '' } } });

    expect(text('.hint')).toBe('The event has ended: this is what you did.');
    expect(text('.headline')).toBe('Maya: 2 h spent');
    expect(headings()).toEqual(['Left unfinished', 'Solved by you']);
    expect(text('.plate li')).toBe('Challenge 2 Stuck · 100 points · 0 h spent · timer running');
    expect(text('.solved')).toBe('2 solved, 450 points');
    expect(el.textContent).not.toMatch(/planned|free|over capacity|⚠|Assign to me/);
  });

  it('asks nothing of me after the end when I left nothing unfinished', async () => {
    await show({ challenges: [], plan: noPlan, ended: true });

    expect(headings()).toEqual(['Solved by you']);
    expect(el.querySelector('.empty')).toBeNull();
  });

  it('does not send me to an empty plan before the start', async () => {
    await show({ challenges: [], plan: noPlan, line: over, notStarted: true });

    expect(text('.hint')).toBe('The event has not started yet.');
    expect(text('.empty')).toBe('Nothing in progress.');
    expect(headings()).toEqual(['On your plate', 'Solved by you']);
    // Planning ahead is real, so the hours and the warning stay.
    expect(text('.warning')).toContain('over capacity by 1.5 h');
  });
});
