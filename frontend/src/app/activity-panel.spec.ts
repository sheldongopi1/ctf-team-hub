import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivityPanel } from './activity-panel';
import { SEEN_KEY, writeSeen } from './activity-seen';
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

  const open = () => {
    fixture = TestBed.createComponent(ActivityPanel);
    el = fixture.nativeElement as HTMLElement;
  };

  beforeEach(() => {
    // What one test has seen must not mark entries as new in the next.
    localStorage.removeItem(SEEN_KEY);
    open();
  });
  afterEach(() => vi.restoreAllMocks());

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

  it('names who made a change when the entry does not', async () => {
    const note = entry(5, 'NOTE_CHANGED', 'Note on c changed by Jax');
    await show([
      { ...note, actor: 'Jax' },
      { ...entry(4, 'STUCK', 'Maya is stuck on c'), actor: 'Jax' },
      { ...entry(3, 'STUCK', 'Maya is stuck on c'), actor: 'Maya' },
      { ...entry(2, 'STUCK', 'Maya is stuck on c'), actor: null },
      { ...entry(1, 'ADDED', 'c was added'), player: null, actor: 'Jax' },
    ]);

    expect(texts().map((text) => text?.replace(/\s+/g, ' '))).toEqual([
      'Note on c changed by Jax',
      'Maya is stuck on c · by Jax',
      'Maya is stuck on c',
      'Maya is stuck on c',
      'c was added · by Jax',
    ]);
    expect(el.querySelector('.actor')?.textContent).toBe('· by Jax');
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

  describe('new since your last visit', () => {
    const since = () => el.querySelector('.since')?.textContent?.trim();
    const rows = () =>
      [...el.querySelectorAll('li')].map((li) =>
        (li.querySelector('.text') ?? li).textContent?.trim(),
      );
    /** The last visit ended with this entry on screen. */
    const lastSaw = (id: number, eventId = 1) =>
      writeSeen(eventId, Date.parse(entry(id, 'STARTED', '').time));
    const log = [
      entry(4, 'SOLVED', 'four'),
      entry(3, 'STARTED', 'three'),
      entry(2, 'SOLVED', 'two'),
      entry(1, 'STARTED', 'one'),
    ];

    it('shows no marker on the first visit, but does remember', async () => {
      await show(log);

      expect(since()).toBeUndefined();
      expect(rows()).toEqual(['four', 'three', 'two', 'one']);
      expect(el.querySelector('li.new')).toBeNull();

      TestBed.resetTestingModule();
      open();
      await show([entry(5, 'STARTED', 'five'), ...log]);

      expect(since()).toBe('1 new since your last visit');
      expect(rows()).toEqual(['five', 'Earlier', 'four', 'three', 'two', 'one']);
    });

    it('counts and divides off the new entries, without a live region', async () => {
      lastSaw(2);
      await show(log);

      expect(since()).toBe('2 new since your last visit');
      expect(rows()).toEqual(['four', 'three', 'Earlier', 'two', 'one']);
      expect(el.querySelectorAll('li.new')).toHaveLength(2);
      expect(el.querySelector('[aria-live], [role=status], [role=alert]')).toBeNull();
    });

    it('keeps the marker on a refresh and does not count what arrives meanwhile', async () => {
      lastSaw(2);
      await show(log);
      await show([entry(5, 'STARTED', 'five'), ...log]);

      expect(since()).toBe('2 new since your last visit');
      expect(rows()).toEqual(['five', 'four', 'three', 'Earlier', 'two', 'one']);
      expect(el.querySelectorAll('li.new')).toHaveLength(2);

      // The arrival was seen, so the next page load has nothing new.
      TestBed.resetTestingModule();
      open();
      await show([entry(5, 'STARTED', 'five'), ...log]);
      expect(since()).toBeUndefined();
    });

    it('counts all new entries under a filter and places the divider in the filtered list', async () => {
      lastSaw(2);
      await show(log);

      filter('Solves').click();
      await fixture.whenStable();
      expect(since()).toBe('2 new since your last visit');
      expect(rows()).toEqual(['four', 'Earlier', 'two']);

      // Only old entries, then only new ones: nothing to divide.
      lastSaw(1, 2);
      await show([
        { ...entry(3, 'NOTE_CHANGED', 'note'), eventId: 2 },
        { ...entry(2, 'SOLVED', 'solve'), eventId: 2 },
        { ...entry(1, 'STARTED', 'start'), eventId: 2 },
      ]);
      for (const [name, expected] of [
        ['Notes', ['note']],
        ['Board changes', ['start']],
      ] as const) {
        filter(name).click();
        await fixture.whenStable();
        expect(since()).toBe('2 new since your last visit');
        expect(rows()).toEqual(expected);
      }
    });

    it('shows the divider once "show more" reaches the older entries', async () => {
      lastSaw(2);
      await show(Array.from({ length: 9 }, (_, i) => entry(9 - i, 'STARTED', `${9 - i}`)));

      expect(since()).toBe('7 new since your last visit');
      expect(rows()).toHaveLength(6);
      expect(rows()).not.toContain('Earlier');

      el.querySelector<HTMLButtonElement>('button')!.click();
      await fixture.whenStable();

      expect(rows()).toEqual(['9', '8', '7', '6', '5', '4', '3', 'Earlier', '2', '1']);
    });

    it('marks each event on its own, also after switching back and forth', async () => {
      const other = [
        { ...entry(8, 'STARTED', 'eight'), eventId: 2 },
        { ...entry(7, 'STARTED', 'seven'), eventId: 2 },
      ];
      lastSaw(3);
      lastSaw(7, 2);

      await show(log);
      expect(since()).toBe('1 new since your last visit');

      // The page rebuilds the panel on a switch.
      fixture.destroy();
      open();
      await show(other);
      expect(rows()).toEqual(['eight', 'Earlier', 'seven']);

      fixture.destroy();
      open();
      await show(log);
      expect(since()).toBe('1 new since your last visit');
      expect(rows()).toEqual(['four', 'Earlier', 'three', 'two', 'one']);
    });

    it('shows no marker when the storage is blocked', async () => {
      lastSaw(2);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('full');
      });
      await show(log);

      expect(since()).toBeUndefined();
      expect(rows()).toEqual(['four', 'three', 'two', 'one']);
    });
  });

  it('lets a long name without spaces wrap', async () => {
    await show([]);
    expect(getComputedStyle(el.querySelector('aside')!).overflowWrap).toBe('anywhere');
  });
});
