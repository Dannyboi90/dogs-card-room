import { test, expect } from '@playwright/test';
import { GAMES, watch, open, ready, state, said } from './helpers.mjs';
import { LOCALES } from '../scripts/locales.mjs';

let bad;
test.beforeEach(async ({ page }) => { bad = watch(page); });
test.afterEach(() => { expect(bad, 'console, page, network').toEqual([]); });
test.use({ reducedMotion: 'reduce' });

const box = 'dialog.lesson[open]';
const learn = async page => { await page.locator('.pill.learn').click(); await page.locator(box + ' .steps li').first().waitFor(); };
const goto = async (page, g) => { await page.evaluate(id => { location.hash = id; }, g); await page.waitForFunction(id => globalThis.__room.game === id && !globalThis.__room.table.busy, g); };

for (const g of GAMES) test(g + ': Dog teaches how to play, then the math, and the game is untouched', async ({ page }) => {
  await open(page, { game: g, settings: {} });
  const before = g === 'balot' || g === 'eights' ? null : await state(page);
  await learn(page);
  await expect(page.locator(box + ' .steps li')).toHaveCount(4);
  await expect(page.locator(box + ' .fig')).toHaveCount(4);
  await page.waitForFunction(q => [...document.querySelectorAll(q + ' img')].every(i => i.complete && i.naturalWidth > 0), box); // every picture really loads
  for (const f of await page.locator(box + ' .fig[role=img]').all()) expect((await f.getAttribute('aria-label')).length).toBeGreaterThan(8);
  await page.locator(box + ' .modes .pill', { hasText: 'The math' }).click();
  await expect(page.locator(box + ' .guess .pill')).toHaveCount(3);
  await expect(page.locator(box + ' .formula')).toHaveCount(g === 'balot' ? 2 : 0); // no answer before the guess
  const right = await page.evaluate(async id => { const { ODDS, run } = await import('./assets/js/odds.js'); return ODDS[id] ? Math.round(ODDS[id].p * 100) + '%' : String(run(3, 1)); }, g);
  const wrong = (await page.locator(box + ' .guess .pill').allTextContents()).map(x => x.replace(/[\u2066\u2069]/g, '')).findIndex(x => x !== right);
  await page.locator(box + ' .guess .pill').nth(wrong).click();
  await expect(page.locator(box + ' [role=status]')).toContainText('Not quite.');
  await expect(page.locator(box + ' .guess .truth')).toContainText(right);
  await page.locator(box + ' .guess .truth').click();
  await expect(page.locator(box + ' [role=status]')).toContainText('Correct.');
  if (g === 'freecell') await expect(page.locator(box + ' .bars i')).toHaveCount(5);
  else {
    await page.locator(box + ' .pill.gold').click();
    const m = (await page.locator(box + ' [role=status]').innerText()).replace(/[\u2066\u2069]/g, '').match(/It happened (\d+) times\. The math expected about (\d+)\./);
    expect(m, 'the experiment reports both numbers').not.toBeNull();
    const p = +m[2] / 1000; expect(Math.abs(+m[1] / 1000 - p)).toBeLessThan(6 * Math.sqrt(p * (1 - p) / 1000) + 0.002);
  }
  const live = await page.locator(box + ' .live').innerText();
  expect(live).toMatch(/\d/); expect(live).not.toMatch(/undefined|NaN|\{/);
  for (const a of await page.locator(box + ' a').all()) { expect(await a.getAttribute('href')).toMatch(/^https:\/\/(doi\.org|arxiv\.org|www\.pagat\.com)\//); expect(await a.getAttribute('rel')).toContain('noreferrer'); }
  await page.keyboard.press('Escape');
  await expect(page.locator(box)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement.classList.contains('learn'))).toBe(true);
  if (before) expect(await state(page)).toEqual(before);
});

for (const L of LOCALES) test('lessons in ' + L.id + ': all nine games, complete and inside a 320 px screen', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 320, height: 640 });
  await open(page, { path: L.path, settings: {} });
  const seen = new Set();
  for (const g of GAMES) {
    await goto(page, g); await learn(page);
    for (const tab of [0, 1]) {
      await page.locator(box + ' .modes .pill').nth(tab).click();
      if (tab) { await page.locator(box + ' .guess .pill').first().click(); const b = page.locator(box + ' .pill.gold'); if (await b.count()) await b.click(); }
      const r = await page.evaluate(q => { const d = document.querySelector(q), w = d.getBoundingClientRect(); return { text: d.innerText, wide: d.scrollWidth - d.clientWidth, out: [...d.querySelectorAll('p,h3,.pill,.fig,.formula,.box')].filter(e => { const x = e.getBoundingClientRect(); return x.width && (x.left < w.left - 1 || x.right > w.right + 1); }).length, low: [...d.querySelectorAll('.pill')].filter(e => e.getBoundingClientRect().height < 44).length }; }, box);
      expect(r.text, L.id + ' ' + g).not.toMatch(/undefined|\bNaN\b|\{[a-z]+\}|\[object/);
      expect([r.wide, r.out, r.low], L.id + ' ' + g + ' tab ' + tab).toEqual([0, 0, 0]);
      seen.add(r.text);
    }
    for (const f of await page.locator(box + ' .formula').all()) expect(await f.evaluate(e => getComputedStyle(e).direction)).toBe('ltr');
    await page.keyboard.press('Escape');
  }
  expect(seen.size).toBe(18);
});

test('the lesson is not downloaded until it is asked for, works by keyboard, and the odds follow the game', async ({ page }) => {
  await open(page, { game: 'golf', settings: {} });
  const loaded = () => page.evaluate(() => performance.getEntriesByType('resource').some(r => /lesson/.test(r.name)));
  expect(await loaded()).toBe(false);
  await page.locator('.pill.learn').focus(); await page.keyboard.press('Enter');
  await page.locator(box).waitFor(); expect(await loaded()).toBe(true);
  const tab = page.locator(box + ' .modes .pill').nth(1); await tab.focus(); await page.keyboard.press('Space');
  await expect(tab).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(box + ' .live')).toContainText('16');
  await page.locator(box + ' .guess .pill').first().focus(); await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.activeElement.closest('.guess') !== null)).toBe(true); // answering does not throw the focus away
  await page.keyboard.press('Escape');
  await page.locator('.spot.stock, .card[data-p=stock].on').last().press('Enter'); // draw one card
  await page.waitForFunction(() => globalThis.__room.state.stock.length === 15);
  await learn(page); await page.locator(box + ' .modes .pill').nth(1).click();
  await expect(page.locator(box + ' .live')).toContainText('15');
});

test('a lesson that fails to download says so and works on the next try', async ({ page }) => {
  await page.route('**/odds.js', r => r.abort());
  await open(page, { game: 'klondike', settings: {} });
  await page.locator('.pill.learn').click();
  await expect(page.locator('.say')).toHaveText('The lesson didn’t load. Try again.');
  await expect(page.locator(box)).toHaveCount(0);
  await page.locator('.pill.learn').click(); // asks under a new address, which the block above does not match
  await expect(page.locator(box + ' .steps li')).toHaveCount(4);
  bad = bad.filter(x => !/odds\.js|ERR_FAILED|NetworkError|Failed to load/i.test(x));
  expect(await said(page)).toBeTruthy(); await ready(page);
});
