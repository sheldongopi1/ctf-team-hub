import { parseBulk } from './bulk-challenges';

describe('parseBulk', () => {
  it('reads a line per challenge, trimmed, and skips empty lines', () => {
    expect(
      parseBulk('  Baby RSA ,  Crypto , 200 , 2 \r\n\n   \nStack Smash,PWN,300,4.5\n'),
    ).toEqual({
      challenges: [
        { name: 'Baby RSA', category: 'CRYPTO', points: 200, estimateHours: 2 },
        { name: 'Stack Smash', category: 'PWN', points: 300, estimateHours: 4.5 },
      ],
      errors: [],
    });
  });

  it('takes a decimal comma in the estimate', () => {
    expect(parseBulk('A, web, 100, 2,5\nB,web,100,2').challenges).toEqual([
      { name: 'A', category: 'WEB', points: 100, estimateHours: 2.5 },
      { name: 'B', category: 'WEB', points: 100, estimateHours: 2 },
    ]);
  });

  it('keeps the commas in a name', () => {
    expect(parseBulk('Eat, pray, pwn, pwn, 100, 1').challenges[0].name).toBe('Eat, pray, pwn');
  });

  it('takes a link as the optional last part, also after a name with commas', () => {
    const { challenges, errors } = parseBulk(
      'Eat, pray, pwn, pwn, 100, 2,5, https://ctf.example.org/a?x=1,2\nB, web, 100, 1 , HTTP://ctf.example.org/b',
    );

    expect(errors).toEqual([]);
    expect(challenges.map((c) => [c.name, c.estimateHours, c.link])).toEqual([
      ['Eat, pray, pwn', 2.5, 'https://ctf.example.org/a?x=1,2'],
      ['B', 1, 'HTTP://ctf.example.org/b'],
    ]);
  });

  it('gives a line without a link no link, and refuses another kind of last part', () => {
    expect('link' in parseBulk('A, web, 100, 1').challenges[0]).toBe(false);
    expect(parseBulk('A, web, 100, 1, javascript:alert(1)').errors).toHaveLength(1);
  });

  it('reports every bad line with its own number', () => {
    const result = parseBulk(
      'Good, web, 100, 1\n\nToo short, web, 100\nX, cooking, 100, 1\n, web, 100, 1\nY, web, many, 1',
    );

    expect(result.errors).toEqual([
      'Line 3: expected name, category, points, estimate hours',
      'Line 4: pick a category: WEB, CRYPTO, PWN, REVERSING, FORENSICS, MISC',
      'Line 5: expected name, category, points, estimate hours',
      'Line 6: expected name, category, points, estimate hours',
    ]);
  });
});
