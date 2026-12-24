import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivityPanel } from './activity-panel';
import { Activity } from './hub.service';

const entry = (id: number, kind: Activity['kind'], text: string): Activity => ({
  id,
  eventId: 1,
  time: `2027-01-16T${String(10 + id).padStart(2, '0')}:00:00Z`,
  kind,
  challengeId: id,
  challengeName: 'c',
  player: 'Maya',
  text,
});

describe('ActivityPanel', () => {
  let fixture: ComponentFixture<ActivityPanel>;
  let el: HTMLElement;
  const texts = () => [...el.querySelectorAll('li .text')].map((li) => li.textContent?.trim());

  const show = async (activities: Activity[]) => {
    fixture.componentRef.setInput('activities', activities);
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(ActivityPanel);
    el = fixture.nativeElement as HTMLElement;
  });

  it('says so when nothing has happened, with the illustration as decoration', async () => {
    await show([]);

    expect(el.querySelector('.empty')?.textContent).toContain('Nothing has happened yet');
    expect(el.querySelector('.empty img')?.getAttribute('alt')).toBe('');
    expect(el.querySelector('ol')).toBeNull();
  });

  it('lists the entries in the order given, with a machine-readable time', async () => {
    await show([
      entry(2, 'FIRST_BLOOD', 'First blood on Cookie Monster by Sheldon'),
      entry(1, 'SOLVED', 'Maya solved Sanity Check (+50 points)'),
    ]);

    expect(texts()).toEqual([
      'First blood on Cookie Monster by Sheldon',
      'Maya solved Sanity Check (+50 points)',
    ]);
    expect(el.querySelector('time')?.getAttribute('datetime')).toBe('2027-01-16T12:00:00Z');
    // Only the first blood entry gets the sprite, and it is decoration.
    expect(el.querySelectorAll('li img')).toHaveLength(1);
    expect(el.querySelector('li[data-kind=FIRST_BLOOD] img')?.getAttribute('alt')).toBe('');
    expect(el.querySelector('button')).toBeNull();
  });

  it('shows six entries first and the rest on request', async () => {
    await show(Array.from({ length: 9 }, (_, i) => entry(9 - i, 'STARTED', `Change ${9 - i}`)));
    const button = el.querySelector<HTMLButtonElement>('button')!;

    expect(texts()).toHaveLength(6);
    expect(button.textContent).toContain('Show 3 more');
    expect(button.getAttribute('aria-expanded')).toBe('false');

    button.click();
    await fixture.whenStable();

    expect(texts()).toHaveLength(9);
    expect(button.textContent).toContain('Show fewer');
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  const filter = (name: string) => el.querySelector<HTMLInputElement>(`input[value="${name}"]`)!;
  const pressed = () =>
    [...el.querySelectorAll<HTMLInputElement>('input[aria-pressed=true]')].map((i) => i.value);

  it('filters on solves, board changes and notes', async () => {
    await show([
      entry(4, 'NOTE_CLEARED', 'Note cleared'),
      entry(3, 'UNASSIGNED', 'Unassigned'),
      entry(2, 'FIRST_BLOOD', 'First blood'),
      entry(1, 'NOTE_CHANGED', 'Note changed'),
    ]);
    expect(pressed()).toEqual(['All']);
    expect(texts()).toHaveLength(4);

    for (const [name, expected] of [
      ['Solves', ['First blood']],
      ['Board changes', ['Unassigned']],
      ['Notes', ['Note cleared', 'Note changed']],
    ] as const) {
      filter(name).click();
      await fixture.whenStable();

      expect(pressed()).toEqual([name]);
      expect(texts()).toEqual(expected);
    }
  });

  it('says so when a filter leaves nothing', async () => {
    await show([entry(1, 'STARTED', 'Started')]);

    filter('Notes').click();
    await fixture.whenStable();

    expect(texts()).toEqual([]);
    expect(el.textContent).toContain('Nothing of this kind yet.');
    expect(el.querySelector('button')).toBeNull();
  });

  it('counts the hidden entries per filter and starts short after switching', async () => {
    await show([
      ...Array.from({ length: 8 }, (_, i) => entry(20 - i, 'STARTED', `Change ${i}`)),
      ...Array.from({ length: 7 }, (_, i) => entry(8 - i, 'SOLVED', `Solve ${i}`)),
    ]);
    const more = () => el.querySelector<HTMLButtonElement>('button')!;
    more().click();

    filter('Solves').click();
    await fixture.whenStable();

    expect(texts()).toHaveLength(6);
    expect(more().textContent).toContain('Show 1 more');

    more().click();
    await fixture.whenStable();

    expect(texts()).toHaveLength(7);
  });
});
