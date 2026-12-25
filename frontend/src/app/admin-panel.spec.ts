import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminPanel, BulkRequest, PlayerRequest } from './admin-panel';
import { Challenge, ChallengeDetails, EventDetails, Player } from './hub.service';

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

  it('shows the values of the edited challenge, also where they equal the ones before', async () => {
    // Typed for a new challenge; the edited one has exactly the values the form started with.
    field('category').value = 'PWN';
    field('points').value = '300';
    field('estimateHours').value = '5';
    const plain: Challenge = { ...babyRsa, category: 'WEB', points: 100, estimateHours: 2 };
    fixture.componentRef.setInput('editing', plain);
    await fixture.whenStable();

    submit();
    expect(saved[0]).toEqual({
      name: 'Baby RSA',
      category: 'WEB',
      points: 100,
      estimateHours: 2,
    });

    // The same between two edited challenges.
    field('points').value = '900';
    fixture.componentRef.setInput('editing', { ...plain, id: 6 });
    await fixture.whenStable();
    expect(field('points').value).toBe('100');
  });

  it('keeps what is typed when the edited challenge itself is refreshed', async () => {
    fixture.componentRef.setInput('editing', babyRsa);
    await fixture.whenStable();
    field('points').value = '250';
    fixture.componentRef.setInput('editing', { ...babyRsa });
    await fixture.whenStable();

    expect(field('points').value).toBe('250');
  });

  it('sends the typed link, leaves it out when empty, and never carries it over', async () => {
    field('name').value = 'Linked';
    field('link').value = '  https://ctf.example.org/x  ';
    submit();

    expect(saved[0].link).toBe('https://ctf.example.org/x');
    expect(field('link').value).toBe('');
    expect(field('link').getAttribute('type')).toBe('url');

    field('name').value = 'Plain';
    submit();
    expect('link' in saved[1]).toBe(false);

    // Typed for a new challenge, then another one is opened that has no link.
    field('link').value = 'https://ctf.example.org/typed';
    field('link').dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.componentRef.setInput('editing', babyRsa);
    await fixture.whenStable();
    expect(field('link').value).toBe('');

    fixture.componentRef.setInput('editing', { ...babyRsa, link: 'https://ctf.example.org/y' });
    await fixture.whenStable();
    expect(field('link').value).toBe('https://ctf.example.org/y');
    submit();
    expect(saved[2].link).toBe('https://ctf.example.org/y');
  });

  it('puts a refused name and link back, but never over newer typing', () => {
    const refused: ChallengeDetails = {
      name: 'Flag Factory',
      category: 'WEB',
      points: 100,
      estimateHours: 2,
      link: 'ftp://ctf.example.org/x',
    };
    fixture.componentInstance.restore(refused);
    expect(field('name').value).toBe('Flag Factory');
    expect(field('link').value).toBe('ftp://ctf.example.org/x');

    field('name').value = 'Next one';
    field('link').value = '';
    fixture.componentInstance.restore(refused);
    expect(field('name').value).toBe('Next one');
    expect(field('link').value).toBe('');
  });

  it('leaves the edit form alone when an earlier add is refused', async () => {
    fixture.componentRef.setInput('editing', { ...babyRsa, name: '' });
    await fixture.whenStable();

    fixture.componentInstance.restore({
      name: 'Flag Factory',
      category: 'WEB',
      points: 100,
      estimateHours: 2,
    });

    expect(field('name').value).toBe('');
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

  describe('the event on screen', () => {
    const current = {
      id: 1,
      name: 'Nebula Nights CTF',
      start: '2026-12-23T11:00:00Z',
      end: '2026-12-24T11:00:00Z',
    };
    const editForm = () => el.querySelector<HTMLFormElement>('.event-edit-form')!;
    const editField = (name: string) =>
      editForm().querySelector<HTMLInputElement>(`[name=${name}]`)!;

    beforeEach(async () => {
      fixture.componentRef.setInput('event', current);
      await fixture.whenStable();
    });

    it('fills the form with the event and reports a change', () => {
      let changed: unknown;
      fixture.componentInstance.eventChanged.subscribe((details) => (changed = details));
      expect(editField('eventName').value).toBe('Nebula Nights CTF');
      // Shown in local time, so reading it back gives the same moment.
      expect(new Date(editField('start').value).toISOString()).toBe('2026-12-23T11:00:00.000Z');

      editField('eventName').value = 'Nebula Nights II';
      editForm().dispatchEvent(new Event('submit'));

      expect(changed).toEqual({
        name: 'Nebula Nights II',
        start: '2026-12-23T11:00:00.000Z',
        end: '2026-12-24T11:00:00.000Z',
      });
    });

    it('empties the add form when another event comes on screen', async () => {
      field('eventName').value = 'Spring Fling CTF';
      fixture.componentRef.setInput('event', { ...current, id: 3, name: 'Spring Fling CTF' });
      await fixture.whenStable();

      expect(field('eventName').value).toBe('');
    });

    it('keeps a half-typed new event when the admin only looks at another event', async () => {
      field('eventName').value = 'Spring Fling CTF';
      fixture.componentRef.setInput('event', { ...current, id: 3, name: 'Winter Warmup CTF' });
      await fixture.whenStable();

      expect(field('eventName').value).toBe('Spring Fling CTF');
    });

    it('does not carry a typed date over to another event with the same dates', async () => {
      const start = editField('start').value;
      editField('start').value = '2026-12-01T10:00';
      fixture.componentRef.setInput('event', { ...current, id: 3 });
      await fixture.whenStable();

      expect(editField('start').value).toBe(start);
    });

    it('leaves the exact time of a date that was not touched', async () => {
      const changes: EventDetails[] = [];
      fixture.componentInstance.eventChanged.subscribe((details) => changes.push(details));
      fixture.componentRef.setInput('event', { ...current, start: '2026-12-23T11:00:42Z' });
      await fixture.whenStable();
      editField('eventName').value = 'Nebula Nights II';
      editForm().dispatchEvent(new Event('submit'));

      expect(changes[0].start).toBe('2026-12-23T11:00:42.000Z');
    });

    it('reports a delete, but not for the last event', async () => {
      let deleted = 0;
      fixture.componentInstance.eventDeleted.subscribe(() => deleted++);
      const button = () => editForm().querySelector<HTMLButtonElement>('.danger')!;
      button().click();
      expect(deleted).toBe(1);

      fixture.componentRef.setInput('canDeleteEvent', false);
      await fixture.whenStable();
      expect(button().disabled).toBe(true);
      expect(editForm().textContent).toContain('The last event cannot be deleted.');
    });
  });

  it('asks for a save, and reports the text of a picked file', async () => {
    let asked = 0;
    let picked = '';
    fixture.componentInstance.stateSaveAsked.subscribe(() => asked++);
    fixture.componentInstance.stateFilePicked.subscribe((text) => (picked = text));

    el.querySelector<HTMLButtonElement>('.save-state')!.click();
    expect(asked).toBe(1);

    const input = el.querySelector<HTMLInputElement>('.load-state input')!;
    const file = new File(['{"version":1}'], 'state.json', { type: 'application/json' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(picked).toBe('{"version":1}'));
  });

  it('reports an unreadable file as empty, and can pick it again', async () => {
    const picked: string[] = [];
    fixture.componentInstance.stateFilePicked.subscribe((text) => picked.push(text));
    const input = el.querySelector<HTMLInputElement>('.load-state input')!;
    const file = { text: () => Promise.reject(new Error('NotReadableError')) };
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));

    await vi.waitFor(() => expect(picked).toEqual(['']));
  });

  describe('adding several at once', () => {
    const area = () => el.querySelector<HTMLTextAreaElement>('[name=bulk]')!;
    let requests: BulkRequest[];

    const send = async (text: string) => {
      area().value = text;
      area().dispatchEvent(new Event('input'));
      el.querySelector('.bulk-form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    };

    beforeEach(() => {
      requests = [];
      fixture.componentInstance.bulkAdded.subscribe((request) => requests.push(request));
    });

    it('shows every bad line under the field and reports nothing', async () => {
      await send('Good, web, 100, 1\nbad\nworse');

      const errors = el.querySelector('#bulk-errors')!;
      expect(errors.textContent).toContain('Line 2: expected name, category, points');
      expect(errors.textContent).toContain('Line 3:');
      expect(area().getAttribute('aria-describedby')).toBe('bulk-errors');
      expect(el.querySelector('.bulk-count')?.textContent).toContain('1 challenge ready to add');
      expect(requests).toEqual([]);
    });

    it('reports the good lines and empties the field only when they are taken', async () => {
      await send('A, web, 100, 1\n\nB, pwn, 200, 2');

      expect(el.querySelector('.bulk-count')?.textContent).toContain('2 challenges ready to add');
      expect(requests[0].challenges.map((c) => c.name)).toEqual(['A', 'B']);
      // Without the empty line, so the server's line numbers point at the right line.
      expect(area().value).toBe('A, web, 100, 1\nB, pwn, 200, 2');

      requests[0].done();
      await fixture.whenStable();
      expect(area().value).toBe('');
    });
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

  describe('players', () => {
    let added: PlayerRequest[];
    let renamed: PlayerRequest<{ name: string; newName: string }>[];
    let removed: PlayerRequest[];
    const labelled = (label: string) =>
      el.querySelector<HTMLInputElement & HTMLButtonElement>(`[aria-label="${label}"]`)!;
    const press = async (label: string) => {
      labelled(label).focus();
      labelled(label).click();
      await settle();
    };
    /** The focus moves a tick later, once the new controls exist. */
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    };

    beforeEach(() => {
      added = [];
      renamed = [];
      removed = [];
      fixture.componentInstance.playerAdded.subscribe((request) => added.push(request));
      fixture.componentInstance.playerRenamed.subscribe((request) => renamed.push(request));
      fixture.componentInstance.playerRemoved.subscribe((request) => removed.push(request));
      document.body.append(el);
    });
    afterEach(() => el.remove());

    it('names every control after its player', () => {
      expect(labelled('Available hours of Maya').value).toBe('8');
      expect(labelled('Rename Maya')).not.toBeNull();
      expect(labelled('Remove Maya')).not.toBeNull();
    });

    it('reports a new player and empties the form only once it is taken', () => {
      const form = el.querySelector('.player-form')!;
      const name = labelled('Name of the new player');
      const available = labelled('Available hours of the new player');
      form.dispatchEvent(new Event('submit'));
      name.value = '  Robin ';
      available.value = '';
      form.dispatchEvent(new Event('submit'));
      expect(added).toEqual([]);

      available.value = '4.5';
      form.dispatchEvent(new Event('submit'));
      expect(added[0].value).toEqual({ name: 'Robin', availableHours: 4.5 });
      expect(name.value).toBe('  Robin ');

      added[0].done();
      expect(name.value).toBe('');
      expect(available.value).toBe('8');
    });

    it('renames in place, and keeps the typed name until it is taken', async () => {
      await press('Rename Maya');
      const field = labelled('New name for Maya');
      expect(field.value).toBe('Maya');
      expect(document.activeElement).toBe(field);

      field.value = ' Mia ';
      field.form!.dispatchEvent(new Event('submit'));
      await settle();
      expect(renamed[0].value).toEqual({ name: 'Maya', newName: 'Mia' });
      expect(labelled('New name for Maya').value).toBe(' Mia ');

      fixture.componentRef.setInput('players', [players[0], { name: 'Mia', availableHours: 8 }]);
      renamed[0].done();
      await settle();
      expect(el.querySelector('[name=newName]')).toBeNull();
      expect(document.activeElement).toBe(labelled('Rename Mia'));
    });

    it('leaves the rename form of another player open when an earlier rename is saved', async () => {
      await press('Rename Maya');
      const field = labelled('New name for Maya');
      field.value = 'Mia';
      field.form!.dispatchEvent(new Event('submit'));
      await press('Rename Sheldon');

      renamed[0].done();
      await settle();
      expect(labelled('New name for Sheldon')).not.toBeNull();
    });

    it('goes back to the Rename button after a cancel', async () => {
      await press('Rename Maya');
      await press('Cancel renaming Maya');

      expect(renamed).toEqual([]);
      expect(document.activeElement).toBe(labelled('Rename Maya'));
    });

    it('moves the focus to a neighbour once a player is removed', async () => {
      await press('Remove Maya');
      expect(removed[0].value).toEqual(players[1]);
      expect(document.activeElement).toBe(labelled('Remove Maya'));

      fixture.componentRef.setInput('players', [players[0]]);
      removed[0].done();
      await settle();
      expect(document.activeElement).toBe(labelled('Rename Sheldon'));
    });
  });

  describe('pinned message', () => {
    let pinned: string[];
    const area = () => el.querySelector<HTMLTextAreaElement>('[name=pin]')!;
    const count = () => el.querySelector('#pin-count')?.textContent;
    const button = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.pin-form button')].find(
        (b) => b.textContent?.trim() === name,
      );
    const type = async (value: string) => {
      area().value = value;
      area().dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const show = async (text: string | null) => {
      fixture.componentRef.setInput(
        'pin',
        text === null ? null : { text, author: null, updatedAt: null },
      );
      await fixture.whenStable();
    };

    beforeEach(async () => {
      pinned = [];
      fixture.componentInstance.pinSaved.subscribe((text) => pinned.push(text));
      fixture.componentRef.setInput('event', {
        id: 1,
        name: 'Nebula Nights CTF',
        start: '2027-01-16T09:00:00Z',
        end: '2027-01-17T09:00:00Z',
      });
      await fixture.whenStable();
    });

    it('counts the characters and pins the trimmed text', async () => {
      expect(area().closest('label')?.textContent).toContain('Pinned message');
      expect(count()).toBe('0 of 280');
      expect(button('Pin')!.disabled).toBe(true);
      expect(button('Remove pin')).toBeUndefined();

      await type('  Meet at 14:00  ');
      expect(count()).toBe('17 of 280');
      button('Pin')!.click();

      expect(pinned).toEqual(['Meet at 14:00']);
    });

    it('shows the pinned text and offers to remove it', async () => {
      await show('Flag format: NEB{...}');

      expect(area().value).toBe('Flag format: NEB{...}');
      button('Remove pin')!.click();

      expect(pinned).toEqual(['']);
    });

    it('keeps a half-typed message over a refresh, until the message itself changes', async () => {
      await show('Old');
      await type('Old and more');

      await show('Old');
      expect(area().value).toBe('Old and more');

      await show('From a teammate');
      expect(area().value).toBe('From a teammate');
    });
  });

  it('says so when a name is only spaces, keeps the field focused and reports nothing', async () => {
    let requests = 0;
    const panel = fixture.componentInstance;
    for (const output of [panel.saved, panel.eventAdded, panel.eventChanged]) {
      output.subscribe(() => requests++);
    }
    panel.playerAdded.subscribe(() => requests++);
    panel.playerRenamed.subscribe(() => requests++);
    fixture.componentRef.setInput('event', {
      id: 1,
      name: 'Nebula Nights CTF',
      start: '2027-01-16T09:00:00Z',
      end: '2027-01-17T09:00:00Z',
    });
    document.body.append(el);
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('[aria-label="Rename Maya"]')!.click();
    await fixture.whenStable();

    const forms: [string, string, string][] = [
      ['[aria-label="Name of the challenge"]', '#challenge-name-problem', 'challenge a name'],
      ['[aria-label="Name of the new event"]', '#new-event-name-problem', 'event a name'],
      ['[aria-label="Name of this event"]', '#edit-event-name-problem', 'event a name'],
      ['[aria-label="Name of the new player"]', '#player-name-problem', 'player a name'],
      ['[aria-label="New name for Maya"]', '#rename-problem', 'player a name'],
    ];
    for (const [selector, problem, words] of forms) {
      const input = el.querySelector<HTMLInputElement>(selector)!;
      input.value = '   ';
      input.form!.querySelectorAll<HTMLInputElement>('[type=datetime-local]').forEach((date) => {
        date.value ||= '2027-03-01T09:00';
      });
      input.form!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();

      expect(el.querySelector(problem)?.textContent).toContain(`Give the ${words}`);
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(document.activeElement).toBe(input);

      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(el.querySelector(problem)?.textContent?.trim()).toBe('');
    }
    expect(requests).toBe(0);
    el.remove();
  });

  it('keeps event dates within the years the date fields can show', () => {
    let count = 0;
    fixture.componentInstance.eventAdded.subscribe(() => count++);
    const form = el.querySelector<HTMLFormElement>('.event-form')!;
    for (const name of ['start', 'end']) {
      expect(field(name).getAttribute('min')).toBe('2000-01-01T00:00');
      expect(field(name).getAttribute('max')).toBe('2099-12-31T23:59');
    }
    field('eventName').value = 'Far away';
    field('start').value = '20270-03-01T09:00';
    field('end').value = '20270-03-02T09:00';
    form.dispatchEvent(new Event('submit'));
    field('start').value = '1999-03-01T09:00';
    field('end').value = '1999-03-02T09:00';
    form.dispatchEvent(new Event('submit'));

    expect(count).toBe(0);
  });
});
