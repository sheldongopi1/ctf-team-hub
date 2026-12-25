import { Status } from './hub.service';

export type Shortcut =
  | { kind: 'move'; step: 1 | -1 }
  | { kind: 'status'; status: Status }
  | { kind: 'assignMe' }
  | { kind: 'firstBlood' }
  | { kind: 'timer' }
  | { kind: 'expand' }
  | { kind: 'undo' }
  | { kind: 'assistant' }
  | { kind: 'help' }
  | { kind: 'close' };

/** The list shown in the help overlay. Keep it in step with shortcutFor below. */
export const SHORTCUT_HELP: { keys: string[]; does: string }[] = [
  { keys: ['j', 'k'], does: 'Go to the next or previous card' },
  { keys: ['o'], does: 'Set the focused card to open' },
  { keys: ['p'], does: 'Set the focused card to in progress' },
  { keys: ['x'], does: 'Set the focused card to stuck' },
  { keys: ['s'], does: 'Set the focused card to solved' },
  { keys: ['m'], does: 'Assign the focused card to me' },
  { keys: ['b'], does: 'Toggle first blood on a solved card' },
  { keys: ['t'], does: 'Start or stop the timer of the focused card' },
  { keys: ['e'], does: 'Open or close the focused compact card' },
  { keys: ['z'], does: 'Undo the last change to a card' },
  { keys: ['/'], does: 'Go to the assistant question box' },
  { keys: ['?'], does: 'Show or hide this help' },
  { keys: ['Esc'], does: 'Close this help' },
];

const KEYS: Record<string, Shortcut> = {
  j: { kind: 'move', step: 1 },
  k: { kind: 'move', step: -1 },
  o: { kind: 'status', status: 'OPEN' },
  p: { kind: 'status', status: 'IN_PROGRESS' },
  x: { kind: 'status', status: 'STUCK' },
  s: { kind: 'status', status: 'SOLVED' },
  m: { kind: 'assignMe' },
  b: { kind: 'firstBlood' },
  t: { kind: 'timer' },
  e: { kind: 'expand' },
  z: { kind: 'undo' },
  '/': { kind: 'assistant' },
  '?': { kind: 'help' },
  Escape: { kind: 'close' },
};

/**
 * Translates a key press into a board action, or null when the key means nothing here.
 * Keys are ignored while the user types in a form control or holds Ctrl, Alt or Cmd, so
 * shortcuts never get in the way of typing or of browser shortcuts.
 */
export function shortcutFor(event: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  target: EventTarget | null;
}): Shortcut | null {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  const tag = (event.target as HTMLElement | null)?.tagName;
  // Nobody types in a checkbox, and it keeps the focus after a click.
  const checkbox = (event.target as HTMLInputElement | null)?.type === 'checkbox';
  const typing = (tag === 'INPUT' && !checkbox) || tag === 'SELECT' || tag === 'TEXTAREA';
  if (typing && event.key !== 'Escape') {
    return null;
  }
  // Caps Lock sends capitals without Shift; a real Shift+letter is left as it is.
  const key = !event.shiftKey && event.key.length === 1 ? event.key.toLowerCase() : event.key;
  return KEYS[key] ?? null;
}
