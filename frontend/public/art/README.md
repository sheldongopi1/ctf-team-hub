# Art

Custom art for the hub. Everything here is decoration: the app works without it, and
meaning is always also in text.

## Files the app expects

| File | What | Size |
|---|---|---|
| `cat-web.png` | Category icon: web | 128 x 128 |
| `cat-crypto.png` | Category icon: crypto | 128 x 128 |
| `cat-pwn.png` | Category icon: pwn | 128 x 128 |
| `cat-reversing.png` | Category icon: reversing | 128 x 128 |
| `cat-forensics.png` | Category icon: forensics | 128 x 128 |
| `cat-misc.png` | Category icon: misc | 128 x 128 |
| `first-blood.png` | Sprite for the first-blood celebration and badge | 128 x 128 |
| `logo.png` | Logo or mascot next to the title, also the favicon | 512 x 512 |
| `empty-column.png` | Illustration for a column without cards | 320 x 240 |

SVG is also fine; keep the same name with `.svg`.

## Optional extra files (not wired yet)

The four badges without an icon, and the level-up toast. All 128 x 128:
`badge-speedrunner.png`, `badge-specialist.png`, `badge-all-rounder.png`,
`badge-unstuck.png`, `level-up.png`. The app has a light theme now, so check that a new
file also reads on a light surface (`#f0f0f5`).

## Rules

- Transparent background, made for a dark surface (`#24242b`).
- One consistent style for the whole set.
- Original work only: no logos, mascots or looks taken from existing products or companies.
- Category colors: web `#338ced`, crypto `#e76624`, pwn `#00a888`, reversing `#d28e05`,
  forensics `#e24d8b`, misc `#0aac23`.
