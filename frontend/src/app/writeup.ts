import { CATEGORIES } from './admin-panel';
import { STATUSES, webLink } from './challenge-card';
import { Challenge, CtfEvent } from './hub.service';

/** At most one decimal and no trailing ".0"; logged hours can have two. */
export const formatHours = (hours: number) => `${Math.round(hours * 10) / 10} h`;

/**
 * User text on one line. Line breaks become spaces, so it cannot start a block of its own. A `#`
 * is escaped (a heading at the start of a list item, or dropped at the end of a heading), a `<` so
 * it cannot open an HTML comment or tag, and a backslash so it cannot undo these escapes.
 */
const oneLine = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\#<]/g, '\\$&');

/** A space or angle bracket would end the `<...>` form early and leave the rest as Markdown. */
const usableLink = (link: Challenge['link']) => {
  const web = webLink(link);
  return web && !/[\s<>]/.test(web) ? web : null;
};

function section(challenge: Challenge): string[] {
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
    '### Solution',
    '',
    'Write the solution here.',
    '',
  ];
}

/**
 * A first draft of the write-ups: a section per solved challenge, then the others by name. The
 * period comes in formatted, as for the summary. The team's notes are not in this data.
 */
export function writeupMarkdown(event: CtfEvent, challenges: Challenge[], period: string): string {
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
    ...(solved.length === 0 ? ['No challenge was solved.', ''] : solved.flatMap(section)),
    '## Not solved',
    '',
    ...(others.length === 0
      ? ['Nothing is left unsolved.']
      : others.map((c) => `- ${oneLine(c.name)}: ${status(c)}`)),
    '',
  ].join('\n');
}
