import { Challenge } from './hub.service';
import { writeupMarkdown } from './writeup';

const challenge = (extra: Partial<Challenge>): Challenge => ({
  id: 1,
  eventId: 2,
  name: 'Warmup',
  category: 'WEB',
  points: 100,
  status: 'SOLVED',
  assignee: 'Maya',
  estimateHours: 2,
  hoursSpent: 1,
  solvedAt: '2026-12-10T10:00:00Z',
  firstBlood: false,
  ...extra,
});

describe('writeupMarkdown', () => {
  const event = { id: 2, name: 'Winter Warmup CTF', start: '', end: '' };
  const period = '2026-12-10 09:00 to 2026-12-10 21:00';
  const write = (list: Challenge[]) => writeupMarkdown(event, list, period);

  it('writes a section per solved challenge and lists the others', () => {
    const text = write([
      challenge({
        name: 'Heap',
        category: 'PWN',
        points: 300,
        assignee: 'Jax',
        hoursSpent: 4.25,
        firstBlood: true,
        link: 'https://ctf.example/heap',
      }),
      challenge({ name: 'Locked', status: 'STUCK' }),
      challenge({ name: 'Warmup' }),
    ]);

    expect(text).toBe(`# Winter Warmup CTF

2026-12-10 09:00 to 2026-12-10 21:00

## Warmup

WEB · 100 points · solved by Maya · 1 h spent

### Notes

No notes were kept.

### Solution

Write the solution here.

## Heap

PWN · 300 points · solved by Jax · 4.3 h spent · first blood

Link: <https://ctf.example/heap>

### Notes

No notes were kept.

### Solution

Write the solution here.

## Not solved

- Locked: Stuck
`);
  });

  it('orders solved challenges by category and then name, the others by name', () => {
    const text = write([
      challenge({ name: 'Zulu', category: 'PWN' }),
      challenge({ name: 'Yankee' }),
      challenge({ name: 'Alpha', category: 'PWN' }),
      challenge({ name: 'Romeo', status: 'IN_PROGRESS' }),
      challenge({ name: 'Bravo', status: 'OPEN', category: 'PWN' }),
    ]);

    expect(text.match(/^## .*/gm)).toEqual(['## Yankee', '## Alpha', '## Zulu', '## Not solved']);
    expect(text).toContain('- Bravo: Open\n- Romeo: In progress\n');
  });

  it('says so when nothing was solved, and still lists the rest', () => {
    expect(write([challenge({ status: 'OPEN' })])).toBe(`# Winter Warmup CTF

2026-12-10 09:00 to 2026-12-10 21:00

No challenge was solved.

## Not solved

- Warmup: Open
`);
  });

  it('says so when nothing is left, and names a missing solver', () => {
    const text = write([challenge({ assignee: null })]);

    expect(text).toContain('solved by nobody assigned');
    expect(text).toContain('## Not solved\n\nNothing is left unsolved.\n');
  });

  it('keeps user text from breaking the structure', () => {
    const text = writeupMarkdown(
      { ...event, name: 'Winter\n# Fake' },
      [
        challenge({ name: '# One\r\ntwo #', assignee: '<!-- Jax' }),
        challenge({ name: '# Three\\', status: 'OPEN' }),
      ],
      period,
    );

    expect(text).toContain('# Winter \\# Fake\n');
    expect(text).toContain('## \\# One two \\#\n');
    expect(text).toContain('solved by \\<!-- Jax ·');
    expect(text).toContain('- \\# Three\\\\: Open\n');
  });

  it('keeps underscores and stars in a name', () => {
    const text = write([challenge({ name: '__free_hook *2' })]);

    expect(text).toContain('## \\_\\_free\\_hook \\*2\n');
  });

  it.each([
    'javascript:alert(1)',
    'ftp://ctf.example',
    'https://ctf.example/a\n# Fake',
    'https://ctf.example/>a',
    '',
    null,
  ])('leaves the link %j out', (link) => {
    const text = write([challenge({ link })]);

    expect(text).not.toContain('Link:');
    expect(text).not.toContain('# Fake');
  });

  it('puts the flag of a solved challenge on a line of its own, after the link', () => {
    const text = write([
      challenge({ link: 'https://ctf.example/a', flag: 'BIG{__some_<b>_text}' }),
      challenge({ name: 'Locked', status: 'STUCK', flag: 'BIG{not_solved}' }),
    ]);

    expect(text).toContain(
      '1 h spent\n\nLink: <https://ctf.example/a>\n\nFlag: `BIG{__some_<b>_text}`\n\n### Notes',
    );
    expect(text).not.toContain('not_solved');
  });

  it.each([
    ['a`b', '``a`b``'],
    ['a``b`c', '```a``b`c```'],
    ['`a', '`` `a ``'],
    ['a``', '``` a`` ```'],
    ['a\n# b', '`a # b`'],
  ])('keeps the flag %j inside its code span', (flag, span) => {
    expect(write([challenge({ flag })])).toContain(`\n\nFlag: ${span}\n\n### Notes`);
  });

  it.each([undefined, null, ''])('writes the same as before for the flag %j', (flag) => {
    expect(write([challenge({ flag })])).toContain('1 h spent\n\n### Notes');
  });

  it('puts the note of a solved challenge in a quote block', () => {
    const solved = challenge({ id: 7, name: 'Heap', status: 'SOLVED' });
    const text = writeupMarkdown(event, [solved], period, {
      7: 'tried ROP\n\n# not a heading\n```\nopen fence',
    });

    expect(text).toContain(
      '### Notes\n\n> tried ROP\n>\n> # not a heading\n> ```\n> open fence\n\n### Solution',
    );
  });

  it('says so when no notes were kept', () => {
    const solved = challenge({ id: 7, name: 'Heap', status: 'SOLVED' });

    expect(writeupMarkdown(event, [solved], period, { 7: '  ' })).toContain(
      '### Notes\n\nNo notes were kept.\n\n### Solution',
    );
  });
});
