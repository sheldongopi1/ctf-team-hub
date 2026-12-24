import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Plan } from './hub.service';
import { PlanPanel } from './plan-panel';

const plan: Plan = {
  suggestions: [
    {
      challengeId: 12,
      challenge: 'Lattice Lunch',
      player: 'Sheldon',
      points: 450,
      estimateHours: 6,
      reason: 'Sheldon has the most time free (6 h).',
    },
  ],
  leftOver: [
    {
      challengeId: 10,
      challenge: 'Stack Smash',
      reason: 'Needs 5 h; nobody has that much free.',
    },
  ],
};

describe('PlanPanel', () => {
  let fixture: ComponentFixture<PlanPanel>;
  let el: HTMLElement;

  const show = async (value: Plan) => {
    fixture.componentRef.setInput('plan', value);
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(PlanPanel);
    el = fixture.nativeElement as HTMLElement;
  });

  it('lists who could take what, with the reason', async () => {
    await show(plan);

    const row = el.querySelector('.suggestions li')!;
    expect(row.querySelector('.who')?.textContent).toBe('Lattice Lunch → Sheldon');
    expect(row.querySelector('.reason')?.textContent).toBe('Sheldon has the most time free (6 h).');
    expect(el.querySelector('.empty')).toBeNull();
  });

  it('lists what is left over under its own heading', async () => {
    await show(plan);

    expect(el.querySelector('h3')?.textContent).toBe('Left over');
    expect(el.querySelector('.left-over li')?.textContent).toContain('Stack Smash');
    expect(el.querySelector('.left-over li')?.textContent).toContain('nobody has that much free');
  });

  it('says so when there is nothing to plan', async () => {
    await show({ suggestions: [], leftOver: [] });

    expect(el.querySelector('.empty')?.textContent).toContain('No open challenges to plan.');
    expect(el.querySelector('ol, ul, h3')).toBeNull();
  });

  it('asks to assign the suggested player when Assign is pressed', async () => {
    const asked = vi.fn();
    fixture.componentInstance.assign.subscribe(asked);
    await show(plan);

    el.querySelector<HTMLButtonElement>('button')!.click();

    expect(asked).toHaveBeenCalledExactlyOnceWith({ challengeId: 12, player: 'Sheldon' });
  });

  it('lets a long name without spaces wrap', async () => {
    await show(plan);

    expect(getComputedStyle(el.querySelector('aside')!).overflowWrap).toBe('anywhere');
  });

  it('keeps the Assign button whole next to a long name', async () => {
    await show(plan);

    expect(getComputedStyle(el.querySelector('button')!).flexShrink).toBe('0');
  });
});
