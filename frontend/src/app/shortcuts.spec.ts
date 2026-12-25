import { SHORTCUT_HELP, shortcutFor } from './shortcuts';

const press = (key: string, extra: Partial<Parameters<typeof shortcutFor>[0]> = {}) =>
  shortcutFor({ key, ctrlKey: false, metaKey: false, altKey: false, target: null, ...extra });

describe('shortcutFor', () => {
  it('maps the board keys', () => {
    expect(press('j')).toEqual({ kind: 'move', step: 1 });
    expect(press('k')).toEqual({ kind: 'move', step: -1 });
    expect(press('s')).toEqual({ kind: 'status', status: 'SOLVED' });
    expect(press('x')).toEqual({ kind: 'status', status: 'STUCK' });
    expect(press('m')).toEqual({ kind: 'assignMe' });
    expect(press('?')).toEqual({ kind: 'help' });
    expect(press('q')).toBeNull();
  });

  it('maps and documents the timer key', () => {
    expect(press('t')).toEqual({ kind: 'timer' });
    expect(press('t', { target: document.createElement('textarea') })).toBeNull();
    expect(SHORTCUT_HELP.flatMap((row) => row.keys)).toContain('t');
  });

  it('stays out of the way of browser shortcuts', () => {
    expect(press('s', { ctrlKey: true })).toBeNull();
    expect(press('k', { metaKey: true })).toBeNull();
    expect(press('j', { altKey: true })).toBeNull();
  });

  it('ignores keys typed in a form control, except Escape', () => {
    const input = document.createElement('input');
    const select = document.createElement('select');

    expect(press('s', { target: input })).toBeNull();
    expect(press('j', { target: select })).toBeNull();
    expect(press('Escape', { target: input })).toEqual({ kind: 'close' });
  });

  it('works from a checkbox, which keeps the focus after a click', () => {
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';

    expect(press('?', { target: checkbox })).toEqual({ kind: 'help' });
  });

  it('documents every key in the help list', () => {
    const documented = SHORTCUT_HELP.flatMap((row) => row.keys);

    for (const key of ['j', 'k', 'o', 'p', 'x', 's', 'm', 'b', '/', '?']) {
      expect(documented).toContain(key);
      expect(press(key)).not.toBeNull();
    }
  });

  it('works with Caps Lock on, but leaves Shift+letter alone', () => {
    expect(press('J', { shiftKey: false })).toEqual({ kind: 'move', step: 1 });
    expect(press('S', { shiftKey: false })).toEqual({ kind: 'status', status: 'SOLVED' });
    expect(press('S', { shiftKey: true })).toBeNull();
    expect(press('?', { shiftKey: true })).toEqual({ kind: 'help' });
    expect(press('Escape', { shiftKey: false })).toEqual({ kind: 'close' });
  });
  it('maps and documents the key for a compact card', () => {
    expect(press('e')).toEqual({ kind: 'expand' });
    expect(press('e', { target: document.createElement('textarea') })).toBeNull();
    expect(SHORTCUT_HELP.flatMap((row) => row.keys)).toContain('e');
  });
});
