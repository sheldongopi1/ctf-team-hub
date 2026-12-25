// Checks the colour pairs of the hub against WCAG 2.2 AA, in both themes: npm run contrast.
// The theme variables are read from src/styles.css, so a changed colour is measured again.
// The list of pairs below is kept by hand: a new colour in a stylesheet needs a line here.
// It computes ratios only; it does not render anything (no images, forced colours or browser).
import { readFileSync } from 'node:fs';

const read = (path) =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const styles = read('styles.css');

function variables(selector) {
  const start = styles.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No "${selector}" block in styles.css`);
  const block = styles.slice(start, styles.indexOf('}', start));
  return Object.fromEntries(
    [...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}

const dark = variables(':root');
const themes = { dark, light: { ...dark, ...variables(":root[data-theme='light']") } };

// The stylesheets use var(), hex and rgb(r g b / a%); no color-mix() or oklch().
function parse(colour, theme) {
  const name = colour.match(/^var\((--[\w-]+)\)$/)?.[1] ?? (colour.startsWith('--') && colour);
  if (name) {
    if (!theme[name]) throw new Error(`Unknown variable ${name}`);
    return parse(theme[name], theme);
  }
  const hex = colour.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).concat(1);
  const rgb = colour.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+)%)?\)$/);
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], rgb[4] ? rgb[4] / 100 : 1];
  throw new Error(`Cannot read colour "${colour}"`);
}

// Alpha compositing over an opaque background.
const over = ([r, g, b, a], under) => [r, g, b].map((c, i) => c * a + under[i] * (1 - a)).concat(1);

function luminance(colour) {
  const [r, g, b] = colour.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

// The lowest point of the pulsing "Loading…" text, and the placeholder colour. Without a rule
// of our own the browser picks the placeholder colour; Chromium's default is darkgray.
const pulse = Number(read('app/app.css').match(/@keyframes pulse[\s\S]*?opacity:\s*([\d.]+)/)[1]);
const loading = read('app/app.css').match(/\.loading\s*\{[^}]*?color:\s*([^;]+);/)[1];
const placeholder = styles.match(/::placeholder\s*\{[^}]*?color:\s*([^;]+);/)?.[1] ?? '#a9a9a9';

const TEXT = 4.5;
const LARGE = 3; // at least 24px, or 18.66px bold
const UI = 3; // control boundaries, focus indicators, meaningful graphics
const pairs = [];
const add = (min, name, where, fg, bg, opacity = 1) =>
  pairs.push({ min, name, where, fg, bg, opacity });
const exempt = (reason, name, where, fg, bg, opacity = 1) =>
  pairs.push({ min: null, reason, name, where, fg, bg, opacity });
const on = (backgrounds, min, name, where, fg) => {
  for (const bg of backgrounds) add(min, `${name} on ${bg.slice(2)}`, where, fg, bg);
};

const PAGE = '--page';
const PANEL = '--panel';
const CARD = '--card';
const DANGER_BG = '--danger-surface';

// Text
on([PAGE, PANEL, CARD], TEXT, 'body text', 'everywhere, plain buttons, fields, kbd', '--text');
on([PAGE, PANEL, CARD], TEXT, 'muted text', 'hints, times, bylines, counts, labels', '--muted');
on([PAGE, PANEL, CARD], TEXT, 'link', 'skip link, open-link, my-work name, wall footer', '--accent');
on([PANEL, CARD], TEXT, 'accent text', 'level chips, "1 note", leader rank', '--accent');
on([PAGE, PANEL, CARD], TEXT, 'danger text', 'stuck, overloaded, first blood, delete', '--danger');
on([PAGE, PANEL, CARD], TEXT, 'good text', 'reached milestone, headline', '--good');
add(LARGE, 'team score', 'app, wall view', '--good', PAGE);
add(LARGE, 'rank number', 'leaderboard', '--muted', CARD);
for (const stop of ['--cat-web', '--cat-forensics', '--cat-reversing']) {
  add(LARGE, `title gradient ${stop.slice(6)}`, 'h1 (32px bold)', stop, PAGE);
}
add(TEXT, 'notice text', 'offline, error, failed answer', '--danger-text', DANGER_BG);
add(TEXT, 'dismiss in error', 'app .dismiss', '--danger-text', DANGER_BG);
add(TEXT, 'code', 'assistant panel', '--text', '--hairline');
add(TEXT, 'primary button text', 'submit, .primary, .undo, level-up chip', '--on-accent', '--accent');
add(TEXT, 'loading text, pulse low point', 'app .loading', loading, PAGE, pulse);
on([PANEL, CARD], TEXT, 'placeholder', 'link field, bulk and note textareas', placeholder);

// Control boundaries and state
on([PAGE, PANEL, CARD], UI, 'control border', 'buttons, fields, selects, nav links', '--border');
add(UI, 'field border inside', 'selects on a card are filled with panel', '--border', PANEL);
on([PAGE, PANEL, CARD], UI, 'primary button fill', 'submit, .primary, .undo', '--accent');
on([PANEL, CARD], UI, 'danger button border', 'delete, remove', '--danger');
add(UI, 'dismiss border in error', 'app .dismiss', '--danger-text', DANGER_BG);
on([PANEL, CARD], UI, 'pressed filter bar', 'activity filters', '--accent');
on([PAGE, PANEL, CARD, DANGER_BG], UI, 'focus ring', ':focus-visible (offset 2px)', '--accent');

// Meaningful graphics
for (const category of ['web', 'crypto', 'pwn', 'reversing', 'forensics', 'misc', 'all']) {
  const name = `--cat-${category}`;
  add(UI, `chart line ${category}`, 'burnup line, forecast, dot', name, CARD);
  add(UI, `chart legend ${category}`, 'burnup .key', name, PANEL);
}
add(UI, 'chart target and crosshair', 'burnup', '--muted', CARD);
add(UI, 'milestone mark', 'burnup', '--muted', CARD);
add(UI, 'milestone mark reached', 'burnup', '--good', CARD);
add(UI, 'overloaded outline', 'capacity li', '--danger', PANEL);
add(UI, 'new badge border', 'leaderboard .badges li.new', '--good', PANEL);
add(UI, 'spent and planned bar', 'capacity .bar', '--accent', '--hairline');
for (const stop of ['--cat-web', '--cat-forensics', '--cat-reversing']) {
  add(UI, `xp bar ${stop.slice(6)}`, 'leaderboard .xpbar', stop, '--hairline');
}
on([PAGE, PANEL], UI, 'notice border', 'toast, notice, undo bar, getting started', '--accent');
on([PAGE, PANEL], UI, 'warning border', 'offline, error, save warning', '--danger');

// Exempt: measured for the record, never failing.
const DISABLED = 'disabled control';
exempt(DISABLED, 'waiting assistant button', 'aria-disabled', '--muted', '--hairline');
exempt(DISABLED, 'disabled delete event', 'admin .danger:disabled', '--danger', PANEL, 0.5);
const SAID = 'the text next to it says the same';
exempt(SAID, 'column status stripe', 'section border-top, heading', '--hairline', PANEL);
exempt(SAID, 'activity and attention stripe', 'li border-left', '--hairline', CARD);
exempt(SAID, 'capacity limit mark', 'over the bar; "Overloaded by"', '--text', '--accent');
exempt(SAID, 'category stripe (web)', 'card border-left', '--cat-web', CARD);
const DECOR = 'decoration';
exempt(DECOR, 'chart grid', 'burnup .grid; values are labelled', '--hairline', CARD);
exempt(DECOR, 'panel and table lines', 'wall boxes, tables', '--hairline', PAGE);
exempt(DECOR, 'badge and pill outline', 'badges, countdown, kbd', '--border', PANEL);
exempt(DECOR, 'box shadow', 'notices, tooltip', 'rgb(0 0 0 / 50%)', PAGE);

const failed = {};
console.log(`${'pair'.padEnd(34)}${'need'.padEnd(8)}${'dark'.padEnd(12)}light`);
for (const pair of pairs) {
  const cells = Object.entries(themes).map(([name, theme]) => {
    const bg = parse(pair.bg, theme);
    const [r, g, b, a] = parse(pair.fg, theme);
    const value = ratio(over([r, g, b, a * pair.opacity], bg), bg);
    const fails = pair.min !== null && value < pair.min;
    if (fails) failed[name] = (failed[name] ?? 0) + 1;
    return `${value.toFixed(2)}${fails ? ' FAIL' : ''}`.padEnd(12);
  });
  const need = pair.min === null ? 'exempt' : String(pair.min);
  console.log(`${pair.name.padEnd(34)}${need.padEnd(8)}${cells.join('')}`);
}

console.log('\nExempt:');
for (const pair of pairs.filter((p) => p.min === null)) {
  console.log(`  ${pair.name} (${pair.where}): ${pair.reason}`);
}
const checked = pairs.filter((p) => p.min !== null).length;
console.log(
  `\n${checked} pairs checked per theme, ${pairs.length - checked} exempt. ` +
    `Failed: dark ${failed.dark ?? 0}, light ${failed.light ?? 0}.`,
);
process.exitCode = failed.dark || failed.light ? 1 : 0;
