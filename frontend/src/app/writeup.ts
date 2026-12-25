import { CATEGORIES } from './admin-panel';
import { STATUSES, webLink } from './challenge-card';
import { Challenge, CtfEvent } from './hub.service';

/** At most one decimal and no trailing ".0"; logged hours can have two. */
export const formatHours = (hours: number) => `${Math.round(hours * 10) / 10} h`;

/**
 * User text on one line. Line breaks become spaces, so it cannot start a block of its own. A `#`
 * is escaped (a heading at the start of a list item, or dropped at the end of a heading), a `<` so
 * it cannot open an HTML comment or tag, a pipe so it cannot start a new table column, what would
 * turn a name like `__free_hook` into bold text, and a backslash so it cannot undo these escapes.
 */
export const oneLine = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\#<|`*_~[&]/g, '\\$&');

/** A space or angle bracket would end the `<...>` form early and leave the rest as Markdown. */
const usableLink = (link: Challenge['link']) => {
  const web = webLink(link);
  return web && !/[\s<>]/.test(web) ? web : null;
};

/**
 * The team's note as a quote block: every line starts with ">", so a "#" in it cannot become a
 * heading and a code fence it opens ends with the quote instead of swallowing the rest.
 */
const quoted = (note: string) =>
  note
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `> ${line}` : '>'));

/**
 * The flag exactly as it is, as code. The fence is longer than any run of backticks in the flag,
 * and the spaces keep one at the edge apart from it; Markdown leaves those two spaces out.
 */
const codeSpan = (flag: string) => {
  const text = flag.trim().replace(/[\r\n]+/g, ' ');
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const space = /^`|`$/.test(text) ? ' ' : '';
  return fence + space + text + space + fence;
};

function section(challenge: Challenge, note: string | undefined): string[] {
  const facts = [
    challenge.category,
    `${challenge.points} points`,
    `solved by ${oneLine(challenge.assignee ?? 'nobody assigned')}`,
    `${formatHours(challenge.hoursSpent)} spent`,
    ...(challenge.firstBlood ? ['first blood'] : []),
  ];
  const link = usableLink(challenge.link);
  return [
    `## ${oneLine(challenge.name)}`,
    '',
    facts.join(' · '),
    '',
    ...(link ? [`Link: <${link}>`, ''] : []),
    ...(challenge.flag?.trim() ? [`Flag: ${codeSpan(challenge.flag)}`, ''] : []),
    '### Notes',
    '',
    ...(note?.trim() ? quoted(note) : ['No notes were kept.']),
    '',
    '### Solution',
    '',
    'Write the solution here.',
    '',
  ];
}

/**
 * A first draft of the write-ups: a section per solved challenge, then the others by name. The
 * period comes in formatted, as for the summary. The notes are the card notes, by challenge id.
 */
export function writeupMarkdown(
  event: CtfEvent,
  challenges: Challenge[],
  period: string,
  notes: Record<number, string> = {},
): string {
  const byName = (a: Challenge, b: Challenge) => a.name.localeCompare(b.name);
  const solved = challenges
    .filter((c) => c.status === 'SOLVED')
    .sort(
      (a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || byName(a, b),
    );
  const others = challenges.filter((c) => c.status !== 'SOLVED').sort(byName);
  const status = (c: Challenge) => STATUSES.find((s) => s.status === c.status)!.title;

  return [
    `# ${oneLine(event.name)}`,
    '',
    period,
    '',
    ...(solved.length === 0
      ? ['No challenge was solved.', '']
      : solved.flatMap((c) => section(c, notes[c.id]))),
    '## Not solved',
    '',
    ...(others.length === 0
      ? ['Nothing is left unsolved.']
      : others.map((c) => `- ${oneLine(c.name)}: ${status(c)}`)),
    '',
  ].join('\n');
}
