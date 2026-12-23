import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminPanel } from './admin-panel';
import { Challenge, ChallengeDetails, Player } from './hub.service';

const players: Player[] = [
  { name: 'Sheldon', availableHours: 10 },
  { name: 'Maya', availableHours: 8 },
];

const babyRsa: Challenge = {
  id: 5,
  eventId: 1,
  name: 'Baby RSA',
  category: 'CRYPTO',
  points: 200,
  status: 'IN_PROGRESS',
  assignee: 'Sheldon',
  estimateHours: 3,
  hoursSpent: 1,
  solvedAt: null,
  firstBlood: false,
};

describe('AdminPanel', () => {
  let fixture: ComponentFixture<AdminPanel>;
  let el: HTMLElement;
  let saved: ChallengeDetails[];
  let hours: Player[];

  const field = (name: string) =>
    el.querySelector<HTMLInputElement | HTMLSelectElement>(`[name=${name}]`)!;
  const submit = () => el.querySelector('form')!.dispatchEvent(new Event('submit'));

  beforeEach(async () => {
    fixture = TestBed.createComponent(AdminPanel);
    fixture.componentRef.setInput('players', players);
    saved = [];
    hours = [];
    fixture.componentInstance.saved.subscribe((details) => saved.push(details));
    fixture.componentInstance.hoursChanged.subscribe((player) => hours.push(player));
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('says plainly that admin mode is not security', () => {
    expect(el.querySelector('.hint')?.textContent).toContain('not security');
  });

  it('reports a new challenge and clears the name for the next one', () => {
    field('name').value = '  Flag Factory ';
    field('category').value = 'PWN';
    field('points').value = '300';
    field('estimateHours').value = '4.5';
    submit();

    expect(saved).toEqual([
      { name: 'Flag Factory', category: 'PWN', points: 300, estimateHours: 4.5 },
    ]);
    expect(field('name').value).toBe('');
    expect(el.querySelector('button[type=submit]')?.textContent).toContain('Add challenge');
  });

  it('does not report a challenge without a name or with zero points', () => {
    submit();
    field('name').value = 'No points';
    field('points').value = '0';
    submit();

    expect(saved).toEqual([]);
  });

  it('fills the form with the challenge that is being edited, and can cancel', async () => {
    let cancelled = 0;
    fixture.componentInstance.cancelled.subscribe(() => cancelled++);
    fixture.componentRef.setInput('editing', babyRsa);
    await fixture.whenStable();

    expect(el.querySelector('form h3')?.textContent).toContain('Edit Baby RSA');
    expect(field('name').value).toBe('Baby RSA');
    expect(field('category').value).toBe('CRYPTO');
    expect(field('points').value).toBe('200');
    expect(field('estimateHours').value).toBe('3');

    field('points').value = '250';
    submit();
    expect(saved[0]).toEqual({
      name: 'Baby RSA',
      category: 'CRYPTO',
      points: 250,
      estimateHours: 3,
    });
    // While editing, the name stays, because the parent closes the form after the save.
    expect(field('name').value).toBe('Baby RSA');

    el.querySelector<HTMLButtonElement>('.cancel')!.click();
    expect(cancelled).toBe(1);
  });

  it('reports a new event with its dates as ISO strings', () => {
    let added: unknown;
    fixture.componentInstance.eventAdded.subscribe((details) => (added = details));
    const form = el.querySelector<HTMLFormElement>('.event-form')!;
    field('eventName').value = ' Spring Fling CTF ';
    field('start').value = '2027-03-01T09:00';
    field('end').value = '2027-03-02T09:00';
    form.dispatchEvent(new Event('submit'));

    expect(added).toEqual({
      name: 'Spring Fling CTF',
      start: new Date('2027-03-01T09:00').toISOString(),
      end: new Date('2027-03-02T09:00').toISOString(),
    });
  });

  it('does not report an event without a name or without dates', () => {
    let count = 0;
    fixture.componentInstance.eventAdded.subscribe(() => count++);
    const form = el.querySelector<HTMLFormElement>('.event-form')!;
    form.dispatchEvent(new Event('submit'));
    field('eventName').value = 'No dates';
    form.dispatchEvent(new Event('submit'));

    expect(count).toBe(0);
  });

  it('reports new hours for a player and ignores a value outside 0 to 48', () => {
    const maya = el.querySelector<HTMLInputElement>('[data-player=Maya]')!;
    maya.value = '9.5';
    maya.dispatchEvent(new Event('change'));
    maya.value = '80';
    maya.dispatchEvent(new Event('change'));

    expect(hours).toEqual([{ name: 'Maya', availableHours: 9.5 }]);
    // The field shows the saved value until the parent passes the new one in.
    expect(maya.value).toBe('8');
  });
});
