# Pond Pennies: validation and design review

Worker report, not an independent certification. Results are from this run, on the final source and export.
The original game's own review is in the [Frog Blast repository](https://github.com/identity-md-launches/launch-3255-frog-blast).

## Scope and assumptions

- Changed: coins, levels, `PlayToEarn` calls, HUD counts, result totals, name, cover, How to play. The original's
  rules, bots, scoring, controls, versus mode and iframe bridge are kept.
- One arcade round is one match. "Complete level" is winning a garden after grabbing at least 5 coins in it.
- `package.json`, the lockfile and `vite.config.ts` are unchanged, so the package is still named `frog-blast`.

## Verification (commands and results)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | built; JS 46.5 kB, CSS 12.7 kB, `cover.webp` 70 kB |
| `npx vitest run` | 22/22 passed (simulation source unchanged since) |
| `node tests/e2e/run.mjs` | 20/20 passed |
| `node tests/e2e/earn.mjs` | 14/14 passed |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16/16 checks passed at 320, 390 and 1440 |

`run.mjs` is the original suite with its name, manifest and cover checks updated. `earn.mjs` puts a recording
`PlayToEarn` object on the page and checks the exact calls for a won, lost, restarted, quit and rematched match, a win
without the coins, two idle minutes, local versus, and the page without the object. It also checks that HUD
counts, roster stats and result buttons fit at 320×568, 390×844, 770×600, 800×600 and 1000×700.

Playing the export: an autopilot played eight-round matches (easy bots) through the game's keyboard handlers, the
first 12 s of each run in real time and the rest fast-forwarded. Four matches, each quit after round 8 because the
autopilot rarely wins, gave 88, 106, 113 and 87 coins and 2, 0, 2 and 2 levels. Each time the calls matched the
game's own counts, with one `start` and one `end` and no console errors. A frog left standing idle in simulated
matches earned nothing and won no round. No person has played a full match, so the difficulty of a round worth
about 1000 is an estimate.

Browser: headless Chromium. Early runs crashed at random, also with the original export, because the test machine
allows 256 threads per user; one browser at a time with
`IMD_BROWSER_ARGS="--in-process-gpu --renderer-process-limit=1"` ran without crashes. Tests start Chromium with
`--disable-audio-output`, since the machine has no sound device.

Not tested: Firefox, Safari, physical phones (touch was emulated), audible sound, a screen reader, native 200% zoom,
and the real arcade page.

## Better Interface review (six domains)

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | Counts pair an icon with a number and word; level completion is in the live region and result text; goal is text, not colour; new motion is off under reduced motion (from source). Not performed: screen reader, native zoom. |
| Layout | Checked | Screenshots at 320, 390, 770, 800 and 1280 wide; fit checks in `earn.mjs`; probe: no horizontal scroll or overlap. |
| Writing | Checked | One term each for coin, level, round and match; a win without the coins says what was missing. |
| Typography | Checked | No new sizes or weights; tabular numbers on counts; probe: 4 sizes on the menu. |
| Colors | Checked | One new role token, `--coin`; probe: all menu text passes contrast. In-game panels and canvas art were not measured. |
| UI | Checked | Counts reuse HUD text styles, totals reuse `--surface-2` and `--r-1`; one primary button per view. |

### Findings and fixes

1. HIGH, Layout: at 320×568 the result panel hid its buttons and the new totals below the fold. The panel now uses the
   space of the idle touch controls and keeps its buttons sticky (`src/style.css:152`, `src/style.css:168`).
   Rechecked on the 320 screenshot.
2. MEDIUM, Accessibility: with the coin rules added, How to play opened scrolled to its last button. The heading now takes
   focus and the rules sit under Controls (`index.html`, `#howto-title`). Rechecked by test and screenshot.
3. MEDIUM, Layout: roster numbers spilled out of their cards at 800 wide, as in the original. Tighter cards at
   ≤860px, compact HUD at ≤760px (`src/style.css:189`, `src/style.css:195`). Rechecked by test at 770 and 800.
4. LOW, Typography: "Levels completed" wrapped in the totals at 390; the labels are now "Coins" and "Levels".

## Completion

Complete for the stated scope, with the untested items above. Hosting is outside this repository.
