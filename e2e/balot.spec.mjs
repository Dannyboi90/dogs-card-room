import { test, expect } from '@playwright/test';
import { watch, open, ready, state, said, tap, balotAt, save } from './helpers.mjs';
import { LOCALES } from '../scripts/locales.mjs';

let bad;
test.beforeEach(async ({ page }) => { bad = watch(page); });
test.afterEach(() => { expect(bad, 'console, page, network').toEqual([]); });
test.use({ reducedMotion: 'reduce' });

const myTurn = page => page.waitForFunction(() => { const s = globalThis.__room.state; return s.phase === 'done' || (s.turn === 0 && s.trick.length < 4); }, null, { timeout: 20000 });
const seat = async (page, [key, saved], more = {}) => open(page, { game: 'balot', storage: { [key]: saved }, settings: { game: 'balot', opts: { balot: saved.o } }, ...more });
const mine = (s, B) => !B.waiting(s) && s.phase === 'play';

test('Balot: a whole hand by mouse, from the call to the score sheet, then the next deal', async ({ page }) => {
  test.setTimeout(120000);
  await seat(page, await balotAt((s, B) => s.phase === 'bid' && !B.waiting(s) && !s.pend && s.round === 1, { score: [40, 31], n: 3 }));
  await expect(page.locator('.acts .pill')).toHaveCount(await page.evaluate(() => { const s = globalThis.__room.state, late = s.dealer === 0 || s.dealer === 1; return late && s.up % 13 !== 0 ? 4 : 3; }));
  await page.locator('.acts .pill', { hasText: /^Sun$/ }).click(); // Sun ends the bidding at once
  expect((await state(page)).by).toBe(0);
  await expect(page.locator('.stats')).toContainText('Sun');
  let cards = 0;
  for (;;) {
    await myTurn(page);
    const s = await state(page); if (s.phase === 'done') break;
    const i = await page.evaluate(() => { const e = [...globalThis.__room.table.cards.values()].find(e => e._c.p === 'hand' && !e._c.dim); return e._c.i; });
    await tap(page, 'hand', i); cards++;
    expect((await state(page)).hands[0]).toHaveLength(8 - cards);
  }
  expect(cards).toBe(8);
  const s = await state(page), sheet = page.locator('dialog[open] .sheet');
  await expect(sheet).toBeVisible();
  const rows = await sheet.locator('tbody tr').evaluateAll(l => l.map(r => [...r.querySelectorAll('td')].map(c => +c.textContent)));
  expect(rows).toEqual([s.sheet.raw, s.sheet.game, s.sheet.proj, s.sheet.bal, s.sheet.res, s.score]);
  expect(rows[0][0] + rows[0][1]).toBe(130); expect(rows[1][0] + rows[1][1]).toBe(26);
  expect(s.score).toEqual([40 + s.sheet.res[0], 31 + s.sheet.res[1]]);
  await expect(page.locator('dialog[open]')).toContainText('130 card points, doubled and divided by ten, make 26');
  await page.locator('dialog[open] .pill', { hasText: 'Next hand' }).click();
  await ready(page);
  const t = await page.evaluate(() => { const x = globalThis.__room.state; return { score: x.score, n: x.n, dealer: x.dealer }; });
  expect(t).toEqual({ score: s.score, n: 4, dealer: (s.dealer + 1) % 4 });
});

test('Balot: cards you may not see carry no identity, and a wrong card is refused with the reason', async ({ page }) => {
  await seat(page, await balotAt((s, B) => mine(s, B) && s.trump < 0 && s.trick.length > 0 && (l => l.length < s.hands[0].length && l.length)(B.legal(s, 0))));
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.card:not(.up)')].map(e => (e.querySelector('img.f').getAttribute('src') || '') + '|' + e.getAttribute('aria-label')));
  expect(hidden.length).toBeGreaterThan(10);
  for (const h of hidden) expect(h).toMatch(/^\|Face-down card, (Dog’s hand|Left’s hand|Right’s hand|your tricks|their tricks)$/);
  const s0 = await state(page), dim = await page.evaluate(() => [...globalThis.__room.table.cards.values()].find(e => e._c.dim)._c.i);
  await tap(page, 'hand', dim);
  await expect(page.locator('.say')).toHaveText('You have to follow the house that was led.');
  expect(await state(page)).toEqual(s0);
});

test('Balot: seats are named and never look like buttons, and the hint is a card you may play', async ({ page }) => {
  await seat(page, await balotAt((s, B) => mine(s, B) && s.tricks[0] + s.tricks[1] === 2));
  const tags = page.locator('.spot.tag');
  expect((await tags.allTextContents()).join(' ')).toMatch(/Dog[\s\S]*Left[\s\S]*Right[\s\S]*You/);
  expect(new Set(await tags.evaluateAll(l => l.map(e => e.getAttribute('role'))))).toEqual(new Set(['note']));
  await page.locator('.tools .pill', { hasText: 'Hint' }).click();
  await expect(page.locator('.card.hinted:not(.dim)')).toHaveCount(1);
  expect(await said(page)).toMatch(/can be played\.$/);
});

test('Balot: played from the keyboard, the focus stays at the table after a call and after a card', async ({ page }) => {
  await seat(page, await balotAt((s, B) => s.phase === 'bid' && !B.waiting(s) && !s.pend));
  await page.locator('.acts .pill', { hasText: /^Sun$/ }).focus();
  await page.keyboard.press('Enter');
  await myTurn(page);
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  await page.locator('.card.on:not(.dim)').first().focus();
  await page.keyboard.press('Enter');
  expect((await state(page)).hands[0]).toHaveLength(7);
  await myTurn(page);
  expect(await page.evaluate(() => !!document.activeElement.closest('.felt'))).toBe(true);
});

test('Balot: a refresh keeps the match, New deal asks first, another game stops the table', async ({ page }) => {
  await seat(page, await balotAt((s, B) => mine(s, B) && s.tricks[0] + s.tricks[1] === 3, { score: [70, 12], n: 5 }));
  const s0 = await state(page);
  await page.reload(); await ready(page);
  expect(await state(page)).toEqual(s0);
  await page.locator('.tools .pill', { hasText: 'New deal' }).click();
  await expect(page.locator('dialog[open]')).toContainText('Start a fresh deal and clear this one?');
  await page.locator('dialog[open] .pill', { hasText: 'Keep playing' }).click();
  await page.locator('.card.on:not(.dim)').first().press('Enter'); // the others are about to move
  await page.evaluate(() => { location.hash = 'golf'; });
  await page.waitForFunction(() => globalThis.__room.game === 'golf');
  const g0 = await state(page);
  await page.waitForTimeout(1700);
  expect(await state(page)).toEqual(g0);
  await page.evaluate(() => { location.hash = 'balot'; });
  await page.waitForFunction(() => globalThis.__room.game === 'balot');
  expect((await state(page)).score).toEqual([70, 12]);
});

test('Balot: the last trick of a match at 152 wins it once, and the sheet stays available', async ({ page }) => {
  const last = await balotAt((s, B) => { if (!mine(s, B) || s.hands[0].length !== 1 || s.trick.length !== 3) return false; const z = B.step(B.act(s, 'hand', 0)); return z.sheet && z.sheet.res[0] > z.sheet.res[1]; }, { score: [151, 20], n: 9 });
  await seat(page, last);
  await page.locator('.card.on').first().press('Enter');
  await expect(page.locator('.win')).toHaveCount(1);
  await expect(page.locator('.win blockquote')).toHaveText('“I carried you. Gently.”');
  await expect(page.locator('.acts .pill', { hasText: 'Next hand' })).toHaveCount(0);
  await page.locator('.win .pill', { hasText: 'Close' }).click();
  await page.locator('.acts .pill', { hasText: 'Score sheet' }).click();
  await expect(page.locator('dialog[open] .sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload(); await ready(page);
  await expect(page.locator('.win')).toHaveCount(0);
});

test('Balot: One hand is a mode of its own and a damaged save never breaks the table', async ({ page }) => {
  await open(page, { game: 'balot', storage: { 'dcr:v1:balot:152': save({ order: [] }, { phase: 'play', hands: [] }) }, settings: { game: 'balot' } });
  expect(await page.evaluate(async () => (await import('./assets/js/games/balot.js')).default.check(globalThis.__room.state))).toBe(true);
  await expect(page.locator('.card')).toHaveCount(32);
  await page.locator('.modes .pill', { hasText: 'One hand' }).click();
  const yes = page.locator('dialog[open] .pill.gold'); if (await yes.count()) await yes.click();
  await page.waitForFunction(() => globalThis.__room.state.to === 1);
});

for (const [w, h] of [[320, 640], [390, 780], [740, 360], [1440, 900]]) test('Balot in play fits at ' + w + ' x ' + h + ' with long names in six languages', async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  const at = [await balotAt((s, B) => mine(s, B) && s.trick.length === 3 && s.show.length > 0 && s.trump >= 0), await balotAt((s, B) => s.phase === 'bid' && !B.waiting(s) && s.dealer === 3 && s.says[1] && s.says[3])];
  for (const path of ['', 'ar/', 'de/', 'ru/', 'pt/', 'eo/']) for (const a of at) {
    await seat(page, a, { path });
    const r = await page.evaluate(() => {
      const f = document.querySelector('.felt').getBoundingClientRect(), box = e => e.getBoundingClientRect(), tags = [...document.querySelectorAll('.spot.tag .ico')].map(box), cards = [...document.querySelectorAll('.card')].map(box);
      const cross = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
      if (innerHeight < 480 && f.height > innerHeight) return 'the hand and the trick are not on one screen: ' + f.height;
      return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: [...tags, ...cards].filter(c => c.left < f.left - 1 || c.right > f.right + 1 || c.bottom > f.bottom + 1).length, clash: tags.filter((a, i) => tags.some((b, j) => j > i && cross(a, b))).length };
    });
    expect(r, path + ' at ' + w).toEqual({ page: 0, out: 0, clash: 0 });
  }
});

test('Balot: on a small phone the whole score sheet is in view when it opens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const done = await balotAt(s => s.phase === 'done' && !!s.sheet && !s.sheet.none, { score: [40, 31], n: 3 });
  for (const { path } of LOCALES) {
    await seat(page, done, { path });
    await page.locator('.acts .pill').last().click();
    const first = page.locator('dialog[open] .db p').first(), last = page.locator('dialog[open] .row .pill').last();
    await expect(first).toBeInViewport({ ratio: 1 }); await expect(last).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => { const d = document.querySelector('dialog[open]'); return d.scrollHeight - d.clientHeight; }), path + ' scrolls').toBeLessThanOrEqual(0);
  }
});
