// Play-to-earn browser tests against dist/: what the game reports to window.PlayToEarn.
// Usage: npm run build && node tests/e2e/earn.mjs   (IMD_PLAYWRIGHT as in run.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.join(root, 'dist');
const pw = await import(process.env.IMD_PLAYWRIGHT ? pathToFileURL(process.env.IMD_PLAYWRIGHT).href : 'playwright');
const { chromium } = pw.default ?? pw;
const shotDir = process.env.SHOTS ?? path.join(root, 'test/scratch/e2e-shots');
fs.mkdirSync(shotDir, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const BASE = 'http://game.test/arcade/pond/';

let failed = 0;
const assert = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => assert(JSON.stringify(a) === JSON.stringify(b), `${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const browser = await chromium.launch({ args: ['--disable-audio-output', ...(process.env.IMD_BROWSER_ARGS?.split(' ') ?? [])] });

/** Each test gets its own page; three run side by side. */
const queue = [];
const test = (...args) => { queue.push(args); };
async function runTest(name, { arcade = true, viewport = { width: 1280, height: 800 }, ...opts }, fn) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const problems = [];
  try {
    await ctx.route('**/*', (route) => {
      const u = new URL(route.request().url());
      const file = path.join(dist, u.pathname.slice('/arcade/pond/'.length) || 'index.html');
      if (u.host !== 'game.test' || !fs.existsSync(file)) { problems.push(`request ${u.href}`); return route.abort(); }
      return route.fulfill({ contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file) });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => problems.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    if (arcade) await page.addInitScript(() => {
      window.calls = [];
      window.PlayToEarn = Object.fromEntries(['start', 'coin', 'task', 'end'].map((k) => [k, (...a) => { window.calls.push(k + (a.length ? '!args' : '')); }]));
    });
    await page.goto(`${BASE}?e2e&seed=11`);
    await page.waitForFunction(() => !!window.__frogBlast);
    const t = {
      page,
      calls: () => page.evaluate(() => window.calls),
      state: () => page.evaluate(() => window.__frogBlast.state()),
      playing: () => page.waitForFunction(() => window.__frogBlast.state()?.phase === 'playing'),
      /** Stand a frog on `n` visible coins, one simulation tick each. */
      grab: (n, id = 0) => page.evaluate(([n, id]) => {
        const fb = window.__frogBlast;
        for (let i = 0; i < n; i++) { const k = fb.state().coins[0]; fb.place(id, k % 15, Math.floor(k / 15)); fb.run(1); }
      }, [n, id]),
      win: (id = 0) => page.evaluate((id) => { window.__frogBlast.eliminateAllBut(id); window.__frogBlast.run(200); }, id),
      click: async (label) => { await page.waitForTimeout(400); await page.click(`#ov-actions button:has-text("${label}")`); },
      shot: (f) => page.screenshot({ path: path.join(shotDir, f) }),
    };
    await fn(t);
    assert(problems.length === 0, problems.join(' | '));
    console.log(`PASS ${name}`);
  } catch (e) { failed++; console.log(`FAIL ${name}: ${e?.message ?? e}`); }
  await ctx.close();
}
const count = (a, k) => a.filter((x) => x === k).length;

test('a won match reports one start, every coin, three tasks and one end', {}, async (t) => {
  eq(await t.calls(), [], 'nothing before play');
  await t.page.click('#play-solo');
  eq(await t.calls(), ['start'], 'after play');
  for (let r = 0; r < 3; r++) {
    await t.playing();
    await t.grab(5);
    if (r === 0) {
      await t.page.waitForTimeout(80);
      eq(await t.page.textContent('#goal'), 'Goal: last frog standing', 'goal after five');
      eq((await t.page.textContent('#tally-coins')).trim(), '5 coins', 'HUD coins');
    }
    await t.win();
    assert(/^Level complete!/.test(await t.page.textContent('#ov-text')), 'end screen names the level');
    eq([await t.page.textContent('#ov-coins'), await t.page.textContent('#ov-levels')], [String(5 * (r + 1)), String(r + 1)], 'end screen counts');
    await t.shot(r < 2 ? 'earn-round-1280.png' : 'earn-match-1280.png');
    if (r < 2) await t.click('Next round');
  }
  const five = Array(5).fill('coin');
  eq(await t.calls(), ['start', ...five, 'task', ...five, 'task', ...five, 'task', 'end'], 'call order');
  await t.click('Main menu');
  eq(count(await t.calls(), 'end'), 1, 'no second end from the end screen');
});
test('rematch opens a new round with fresh counts', {}, async (t) => {
  await t.page.click('#play-solo');
  for (let r = 0; r < 3; r++) { await t.playing(); await t.win(); if (r < 2) await t.click('Next round'); }
  await t.click('Rematch');
  eq(await t.calls(), ['start', 'end', 'start'], 'calls');
  const s = await t.state();
  eq([s.coinCount, s.levelCount], [0, 0], 'counts');
});
test('restart and quitting end the running round first, once', {}, async (t) => {
  await t.page.click('#play-solo');
  await t.playing();
  await t.grab(2);
  await t.page.click('#btn-pause');
  await t.click('Restart match');
  eq(await t.calls(), ['start', 'coin', 'coin', 'end', 'start'], 'restart');
  await t.page.waitForTimeout(80);
  eq((await t.page.textContent('#tally-coins')).trim(), '0 coins', 'HUD reset');
  await t.page.click('#btn-pause');
  await t.click('Quit to menu');
  eq((await t.calls()).slice(-2), ['start', 'end'], 'quit');
  await t.page.click('#play-solo');
  await t.playing();
  await t.win();
  await t.click('Quit to menu');
  eq((await t.calls()).slice(-3), ['end', 'start', 'end'], 'quit from a round result');
});
test('a lost match ends the round without tasks', {}, async (t) => {
  await t.page.click('#play-solo');
  for (let r = 0; r < 3; r++) { await t.playing(); await t.grab(1); await t.win(2); if (r < 2) await t.click('Next round'); }
  eq(await t.calls(), ['start', 'coin', 'coin', 'coin', 'end'], 'calls');
});
test('winning without the five coins completes no level, and the screen says why', {}, async (t) => {
  await t.page.click('#play-solo');
  await t.playing();
  await t.grab(4);
  await t.win();
  eq(count(await t.calls(), 'task'), 0, 'tasks');
  assert(/Grab 5 coins before you win/.test(await t.page.textContent('#ov-text')), 'explains');
});
test('waiting earns nothing', {}, async (t) => {
  await t.page.click('#play-solo');
  await t.page.evaluate(() => window.__frogBlast.run(60 * 124));
  eq(await t.calls(), ['start'], 'calls');
});
test('local versus: both players add to one count', {}, async (t) => {
  await t.page.click('#play-versus');
  await t.playing();
  await t.grab(3, 0);
  await t.grab(2, 1);
  await t.win(1);
  eq(await t.calls(), ['start', 'coin', 'coin', 'coin', 'coin', 'coin', 'task'], 'calls');
});
test('without the arcade object the game plays the same', { arcade: false }, async (t) => {
  await t.page.click('#play-solo');
  for (let r = 0; r < 3; r++) { await t.playing(); await t.grab(5); await t.win(); if (r < 2) await t.click('Next round'); }
  const s = await t.state();
  eq([s.overlay, s.coinCount, s.levelCount], ['match', 15, 3], 'state');
  eq(await t.page.evaluate(() => typeof window.PlayToEarn), 'undefined', 'object not invented');
});
test('how to play opens at the top and explains coins and levels', { viewport: { width: 390, height: 844 } }, async (t) => {
  await t.page.click('#open-howto');
  await t.page.waitForTimeout(100);
  const y = await t.page.evaluate(() => document.getElementById('howto').scrollTop);
  eq(y, 0, 'scroll position');
  assert(/Grab 5 coins, then be the last frog standing/.test(await t.page.textContent('#howto')), 'level rule');
});
for (const [w, h] of [[320, 568], [390, 844], [770, 600], [800, 600], [1000, 700]]) {
  test(`counts and end screen fit at ${w}x${h}`, { viewport: { width: w, height: h }, hasTouch: w < 500, isMobile: w < 500 }, async (t) => {
    await t.page.click('#play-solo');
    await t.playing();
    await t.grab(5);
    await t.page.waitForTimeout(500);
    await t.shot(`earn-play-${w}.png`);
    const clipped = await t.page.evaluate(() => [...document.querySelectorAll('.tally, .tally *, .hud-btns button, .fr, .fr span')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map((e) => e.id || e.className));
    eq(clipped, [], 'outside the viewport');
    const spill = await t.page.evaluate(() => [...document.querySelectorAll('.fr span')].filter((e) => e.getBoundingClientRect().right > e.closest('.fr').getBoundingClientRect().right).length);
    eq(spill, 0, 'stats outside their roster card');
    await t.win();
    await t.page.waitForTimeout(100);
    await t.shot(`earn-round-${w}.png`);
    await t.page.locator('#ov-actions button').first().scrollIntoViewIfNeeded();
    const b = await t.page.locator('#ov-actions button').first().boundingBox();
    assert(b.y >= 0 && b.y + b.height <= h, 'next round button reachable');
  });
}

await Promise.all([0, 1, 2].map(async () => { while (queue.length) await runTest(...queue.shift()); }));

await browser.close();
process.exit(failed ? 1 : 0);
