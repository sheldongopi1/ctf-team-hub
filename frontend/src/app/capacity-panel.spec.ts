import { TestBed } from '@angular/core/testing';
import { CapacityPanel } from './capacity-panel';
import { Capacity } from './hub.service';

const capacity: Capacity = {
  players: [
    {
      name: 'Jax',
      availableHours: 6,
      spentHours: 5.5,
      plannedHours: 3,
      remainingHours: 0.5,
      overloaded: true,
    },
    {
      name: 'Noor',
      availableHours: 12,
      spentHours: 3,
      plannedHours: 3,
      remainingHours: 9,
      overloaded: false,
    },
  ],
  team: {
    name: 'Team',
    availableHours: 18,
    spentHours: 8.5,
    plannedHours: 6,
    remainingHours: 9.5,
    overloaded: false,
  },
};

describe('CapacityPanel', () => {
  const render = async () => {
    const fixture = TestBed.createComponent(CapacityPanel);
    fixture.componentRef.setInput('capacity', capacity);
    await fixture.whenStable();
    return [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
  };
  const width = (li: Element, part: string) => li.querySelector<HTMLElement>(part)!.style.width;

  it('says in text how many hours an overloaded player is short', async () => {
    const [, jax, noor] = await render();

    expect(jax.textContent).toContain('Overloaded by 2.5 h');
    expect(jax.textContent).toContain('0.5 h left of 6 h');
    expect(noor.textContent).not.toContain('Overloaded');
  });

  it('sizes the bar against the available hours when the work fits', async () => {
    const [, , noor] = await render();

    expect(width(noor, '.spent')).toBe('25%');
    expect(width(noor, '.planned')).toBe('25%');
    expect(noor.querySelector('.limit')).toBeNull();
  });

  it('stretches the bar and marks the limit when the work does not fit', async () => {
    const [, jax] = await render();

    // 5.5 spent + 3 planned = 8.5 hours on the bar, with the 6 hour limit marked inside it.
    expect(parseFloat(width(jax, '.spent')) + parseFloat(width(jax, '.planned'))).toBeCloseTo(100);
    expect(parseFloat(jax.querySelector<HTMLElement>('.limit')!.style.left)).toBeCloseTo(
      (6 / 8.5) * 100,
    );
  });
});
