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

  const show = async (value: Capacity) => {
    const fixture = TestBed.createComponent(CapacityPanel);
    fixture.componentRef.setInput('capacity', value);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  };
  const none = {
    name: 'Team',
    availableHours: 0,
    spentHours: 0,
    plannedHours: 0,
    remainingHours: 0,
    overloaded: false,
  };

  it('says so, without zero lines, when there are no players', async () => {
    const el = await show({ players: [], team: none });

    expect(el.querySelector('.empty')?.textContent).toBe(
      'No players yet, so there are no hours to plan.',
    );
    expect(el.querySelector('li')).toBeNull();
  });

  it('says who can set the hours when nobody has any', async () => {
    const el = await show({ players: [{ ...none, name: 'Jax' }], team: none });

    expect(el.querySelector('.empty')?.textContent).toContain('set them in the Admin panel');
    expect(el.querySelector('li')).toBeNull();
  });

  it('keeps the lines when there is planned work but no available hours', async () => {
    const planned = { ...none, plannedHours: 2, overloaded: true };
    const el = await show({ players: [{ ...planned, name: 'Jax' }], team: planned });

    expect(el.querySelector('.empty')).not.toBeNull();
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.textContent).not.toMatch(/NaN|Infinity/);
  });

  it('gives the team line no level, also when a player is called Team', async () => {
    const fixture = TestBed.createComponent(CapacityPanel);
    fixture.componentRef.setInput('capacity', {
      players: [{ ...capacity.players[0], name: 'Team' }],
      team: capacity.team,
    });
    fixture.componentRef.setInput('levels', { Team: 3 });
    await fixture.whenStable();
    const [team, player] = (fixture.nativeElement as HTMLElement).querySelectorAll('li');

    expect(team.querySelector('.level')).toBeNull();
    expect(player.querySelector('.level')?.textContent).toBe('Lv 3');
  });

  it('keeps the plan and the warning while the event runs', async () => {
    const el = await show(capacity);

    expect(el.querySelector('.hint')?.textContent).toContain('Planned is the work left');
    expect(el.textContent).toContain('3 h planned');
    expect(el.querySelectorAll('li.overloaded')).toHaveLength(1);
    expect(el.textContent).toContain('Overloaded by 2.5 h');
  });

  it('shows only the spent hours, without a warning, once the event has ended', async () => {
    const fixture = TestBed.createComponent(CapacityPanel);
    fixture.componentRef.setInput('capacity', capacity);
    fixture.componentRef.setInput('ended', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const [team, jax] = el.querySelectorAll('li');

    expect(el.querySelector('.hint')?.textContent).toBe(
      'The event has ended: this is the time the team spent.',
    );
    expect(team.textContent).toContain('8.5 h spent');
    expect(jax.textContent).toContain('5.5 h spent');
    expect(el.textContent).not.toMatch(/Overloaded|⚠|planned|left/i);
    expect(el.querySelector('.overloaded, .bar, .empty')).toBeNull();
  });

  it('says so when an ended event has no hours at all', async () => {
    const none = { availableHours: 0, spentHours: 0, plannedHours: 0, remainingHours: 0 };
    const fixture = TestBed.createComponent(CapacityPanel);
    fixture.componentRef.setInput('capacity', {
      players: [{ name: 'Jax', ...none, overloaded: false }],
      team: { name: 'Team', ...none, overloaded: false },
    });
    fixture.componentRef.setInput('ended', true);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('.empty')?.textContent).toBe(
      'The event has ended. The players have no hours logged.',
    );
    expect(el.querySelector('.hint')).toBeNull();
  });

  it('lets a long name without spaces wrap', async () => {
    const el = await show(capacity);

    expect(getComputedStyle(el.querySelector('aside')!).overflowWrap).toBe('anywhere');
  });
});
