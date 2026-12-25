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

  it('does not say that nothing is open when the server plans nothing yet', async () => {
    fixture.componentRef.setInput('openLeft', true);
    await show({ suggestions: [], leftOver: [] });

    expect(el.querySelector('.empty')?.textContent?.trim()).toBe('The plan is empty right now.');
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

  const none: Plan = { suggestions: [], leftOver: [] };
  const empty = () => el.querySelector('.empty')?.textContent?.trim();

  it('says the plan comes once the event starts', async () => {
    fixture.componentRef.setInput('notStarted', true);
    await show(none);

    expect(empty()).toBe('The event has not started yet. The plan appears once it does.');
  });

  it('says nothing is left to plan once the event has ended', async () => {
    fixture.componentRef.setInput('ended', true);
    await show(none);

    expect(empty()).toBe('The event has ended: there is nothing left to plan.');
  });

  it('shows the entries of a plan even outside the window', async () => {
    fixture.componentRef.setInput('ended', true);
    fixture.componentRef.setInput('notStarted', true);
    await show(plan);

    expect(empty()).toBeUndefined();
    expect(el.querySelectorAll('li')).toHaveLength(2);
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

  describe('with long lists', () => {
    const long = (leftOver: number, suggestions = 0): Plan => ({
      suggestions: Array.from({ length: suggestions }, (_, i) => ({
        ...plan.suggestions[0],
        challengeId: 100 + i,
      })),
      leftOver: Array.from({ length: leftOver }, (_, i) => ({
        challengeId: i,
        challenge: `Challenge ${i + 1}`,
        reason: 'Needs 5 h; nobody has that much free.',
      })),
    });
    const rows = (list = '.left-over') => el.querySelectorAll(`${list} li`).length;
    const more = () => el.querySelector<HTMLButtonElement>('.more')!;
    const press = async () => {
      more().click();
      await fixture.whenStable();
    };

    it('shows the first five left over, with the count', async () => {
      await show(long(17));

      expect(rows()).toBe(5);
      expect(el.querySelector('.left-over li:last-child p')?.textContent).toBe('Challenge 5');
      expect(el.querySelector('h3')?.textContent?.trim()).toBe('Left over (17)');
      expect(more().textContent?.trim()).toBe('Show all 17');
      expect(more().getAttribute('aria-expanded')).toBe('false');
    });

    it('expands and collapses, leaving the focus on the button', async () => {
      document.body.append(el);
      await show(long(17));
      const button = more();
      button.focus();

      await press();
      expect(rows()).toBe(17);
      expect(button.textContent?.trim()).toBe('Show fewer');
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(document.activeElement).toBe(button);

      await press();
      expect(rows()).toBe(5);
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(button);
      el.remove();
    });

    it('stays open when the plan is loaded again', async () => {
      await show(long(17));
      await press();

      await show(long(16));

      expect(rows()).toBe(16);
      expect(more().getAttribute('aria-expanded')).toBe('true');
    });

    // The page removes the panel when the event changes, so the next one is new.
    it('starts closed in a new panel', async () => {
      await show(long(17));
      await press();
      fixture.destroy();
      fixture = TestBed.createComponent(PlanPanel);
      el = fixture.nativeElement as HTMLElement;

      await show(long(17));

      expect(rows()).toBe(5);
    });

    it('has no button at five', async () => {
      await show(long(5, 5));

      expect(rows()).toBe(5);
      expect(rows('.suggestions')).toBe(5);
      expect(more()).toBeNull();
    });

    it('folds the suggestions the same way, apart from the left over', async () => {
      await show(long(6, 8));
      expect(rows('.suggestions')).toBe(5);
      expect(more().textContent?.trim()).toBe('Show all 8');

      await press();

      expect(rows('.suggestions')).toBe(8);
      expect(rows()).toBe(5);
    });
  });
});
