import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GettingStarted, doneSteps } from './getting-started';
import { Challenge, Status } from './hub.service';

const card = (status: Status, assignee: string | null): Challenge => ({
  id: 1,
  eventId: 1,
  name: 'Baby RSA',
  category: 'MISC',
  points: 100,
  status,
  assignee,
  estimateHours: 1,
  hoursSpent: 0,
  solvedAt: null,
  firstBlood: false,
});

describe('doneSteps', () => {
  it('has nothing done without a name', () => {
    expect(doneSteps('', [card('IN_PROGRESS', null)])).toEqual({ name: false, pickedUp: false });
  });

  it('counts a challenge of this player that is in progress or stuck', () => {
    expect(doneSteps('Maya', [card('IN_PROGRESS', 'Maya')]).pickedUp).toBe(true);
    expect(doneSteps('Maya', [card('STUCK', 'Maya')]).pickedUp).toBe(true);
  });

  it('does not count open, solved or somebody else’s challenges', () => {
    const others = [card('OPEN', 'Maya'), card('SOLVED', 'Maya'), card('STUCK', 'Sheldon')];

    expect(doneSteps('Maya', others)).toEqual({ name: true, pickedUp: false });
  });
});

describe('GettingStarted', () => {
  let fixture: ComponentFixture<GettingStarted>;
  let el: HTMLElement;

  const render = async (me: string, challenges: Challenge[]) => {
    fixture.componentRef.setInput('me', me);
    fixture.componentRef.setInput('challenges', challenges);
    await fixture.whenStable();
  };
  const states = () => [...el.querySelectorAll('li strong')].map((s) => s.textContent);

  beforeEach(() => {
    fixture = TestBed.createComponent(GettingStarted);
    el = fixture.nativeElement as HTMLElement;
  });

  it('says each state in words and does not announce itself', async () => {
    await render('', []);
    expect(states()).toEqual(['To do', 'To do']);

    await render('Maya', []);
    expect(states()).toEqual(['Done', 'To do']);
    expect(el.querySelector('[role=status], [role=alert], [aria-live]')).toBeNull();
  });

  it('reports each button', async () => {
    await render('', []);
    const asked: string[] = [];
    fixture.componentInstance.chooseName.subscribe(() => asked.push('name'));
    fixture.componentInstance.showShortcuts.subscribe(() => asked.push('shortcuts'));
    fixture.componentInstance.dismiss.subscribe(() => asked.push('dismiss'));

    for (const selector of ['.choose-name', '.show-shortcuts', '.close-welcome']) {
      el.querySelector<HTMLButtonElement>(selector)!.click();
    }

    expect(asked).toEqual(['name', 'shortcuts', 'dismiss']);
  });

  it('collapses to one line with Dismiss when both steps are done', async () => {
    await render('Maya', [card('IN_PROGRESS', 'Maya')]);

    expect(el.querySelector('.summary')?.textContent).toBe('Getting started: 2 of 2 done.');
    expect(el.querySelector('ol')).toBeNull();
    expect([...el.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Dismiss']);
  });
});
