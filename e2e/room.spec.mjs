import { test, expect } from '@playwright/test';
import { BASE, GAMES, SOLO, NEAR, range, save, watch, open, ready, state, said, tap } from './helpers.mjs';
import { LOCALES } from '../scripts/locales.mjs';

let bad;
test.beforeEach(async ({ page }) => { bad = watch(page); });
test.afterEach(() => { expect(bad, 'console, page, network').toEqual([]); });

const still = { reducedMotion: 'reduce' };
const COUNT = { klondike: 52, freecell: 52, pairs: 12, tripeaks: 52, pyramid: 52, spider: 104, golf: 52, eights: 52 };

test.describe('editions', () => {
  test.use(still);
  for (const L of LOCALES) {
    test('edition ' + L.id + ' loads, deals and names itself', async ({ page }) => {
      await open(page, { path: L.path });
      await expect(page.locator('html')).toHaveAttribute('lang', L.tag);
      await expect(page.locator('html')).toHaveAttribute('dir', L.dir);
      expect((await page.locator('h1').textContent()).trim().length).toBeGreaterThan(2);
      await expect(page.locator('.card')).toHaveCount(52);
      await expect(page.locator('.cnd-lang a')).toHaveCount(20);
      await expect(page.locator('.cnd-lang a[aria-current]')).toHaveText(L.name);
      await expect(page.locator('.felt')).toHaveAttribute('dir', 'ltr'); // the table itself never mirrors
      const text = await page.locator('main').innerText();
      expect(text).not.toMatch(/undefined|\{[a-z0-9]+\}|\[object/i);
      for (const g of GAMES) { // every game opens in every edition, with a localized name and no leftover placeholders
        await page.evaluate(id => { location.hash = id; }, g);
        await page.waitForFunction(id => globalThis.__room.game === id, g);
        await page.locator('.pill.game').waitFor();
        const body = await page.locator('main').innerText();
        expect(body, L.id + ' ' + g).not.toMatch(/undefined|\{[a-z0-9]+\}|\[object/i);
      }
    });
  }
  test('changing language keeps the game', async ({ page }) => {
    await open(page, { game: 'freecell' });
    await page.locator('.cnd-lang summary').click();
    await page.locator('.cnd-lang a[hreflang="ar-SA"]').click();
    await ready(page);
    expect(page.url()).toContain(BASE + 'ar/#freecell');
    expect(await page.evaluate(() => globalThis.__room.game)).toBe('freecell');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });
  test('Arabic keeps logical draw order and unmirrored faces', async ({ page }) => {
    await open(page, { path: 'ar/' });
    const x = await page.evaluate(() => { const t = globalThis.__room.table; return [t.spots.get('stock').getBoundingClientRect().left, t.spots.get('waste').getBoundingClientRect().left, t.spots.get('f0').getBoundingClientRect().left]; });
    expect(x[0]).toBeLessThan(x[1]); expect(x[1]).toBeLessThan(x[2]);
    const m = await page.locator('.card.up img.f').first().evaluate(e => getComputedStyle(e).transform);
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(m);
    await expect(page.locator('h1')).toHaveText('مجلس دوغ للورق');
  });
});

test.describe('every game', () => {
  test.use(still);
  for (const g of SOLO) {
    test(g + ': deal, legal move, rejected input, reset, switch and return', async ({ page }) => {
      await open(page, { game: g, settings: {} });
      await expect(page.locator('.card')).toHaveCount(COUNT[g]);
      const s0 = await state(page);
      // rejected input: a face-down or inert card changes nothing
      const inert = await page.evaluate(() => { // an inert card that is really the thing under the pointer
        const c = [...globalThis.__room.table.cards.values()].find(e => { if (e._c.on) return false; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + Math.min(r.width / 2, 14), r.top + Math.min(r.height / 2, 9)); return !!h && h.closest('.card') === e; });
        return c ? [c._c.p, c._c.i] : null;
      });
      if (inert) { await tap(page, inert[0], inert[1]); expect(await state(page)).toEqual(s0); }
      // a legal move found from the rules, played through the interface
      const mv = await page.evaluate(async id => {
        const G = (await import('./assets/js/games/' + id + '.js')).default, s = globalThis.__room.state, v = G.view(s, 900, { index: 'auto' });
        for (const c of v.cards.filter(c => c.on)) {
          const a = G.act(s, c.p, c.i);
          if (a && !a.rej) return { act: [c.p, c.i] };
          const sel = G.pick(s, c.p, c.i), d = sel ? G.dests(s, sel) : [];
          if (d.length) return { from: [c.p, c.i], to: d[0] };
        }
        return null;
      }, g);
      expect(mv, 'a legal first move exists').not.toBeNull();
      if (mv.act) await tap(page, mv.act[0], mv.act[1]);
      else {
        await tap(page, mv.from[0], mv.from[1]);
        await expect(page.locator('.card.sel').first()).toBeVisible();
        await expect(page.locator('.target').first()).toBeVisible(); // legal targets are outlined even with reduced motion
        const top = await page.evaluate(p => { const t = globalThis.__room.table.topOf(p); return t._c ? [t._c.p, t._c.i] : [t._id, -1]; }, mv.to);
        await tap(page, top[0], top[1]);
      }
      if (await page.locator('dialog[open] .housebtn').count()) await page.locator('dialog[open] .housebtn').first().click(); // the move was an eight: name a house
      const s1 = await state(page);
      expect(s1).not.toEqual(s0);
      expect(await page.evaluate(async id => (await import('./assets/js/games/' + id + '.js')).default.check(globalThis.__room.state), g)).toBe(true);
      // switch away and back: the game in progress is kept
      const other = g === 'klondike' ? 'golf' : 'klondike';
      await page.locator('.pill.game').click();
      await page.locator('.gamebtn').nth(GAMES.indexOf(other)).click();
      await page.waitForFunction(id => globalThis.__room.game === id, other);
      await page.evaluate(id => { location.hash = id; }, g);
      await page.waitForFunction(id => globalThis.__room.game === id, g);
      if (g !== 'eights') expect(await state(page)).toEqual(s1); // Dog may have taken her turn meanwhile
      // refresh keeps it too
      await page.reload(); await ready(page);
      if (g !== 'eights') expect(await state(page)).toEqual(s1);
      // restart repeats the same starting order
      await page.locator('.tools .pill', { hasText: /^Restart$/ }).click();
      await ready(page);
      expect(await state(page)).toEqual(s0);
    });
  }

  for (const [g, [key, saved]] of Object.entries(NEAR)) {
    test(g + ': the last move ends the game exactly once', async ({ page }) => {
      await open(page, { game: g, storage: { [key]: saved }, settings: { game: g, opts: { [g]: saved.o } } });
      await expect(page.locator('.say')).toHaveText('Picked up where you left off.');
      if (g === 'klondike' || g === 'freecell') await page.locator('.acts .pill', { hasText: 'Finish for me' }).click();
      else if (g === 'tripeaks') await tap(page, 'k18', 0);
      else if (g === 'pyramid') await tap(page, 'p27', 0);
      else if (g === 'golf') await tap(page, 't0', 0);
      else if (g === 'eights') await tap(page, 'hand', 0);
      else if (g === 'spider') { await tap(page, 't1', 0); await tap(page, 't0', 11); }
      await expect(page.locator('.win')).toHaveCount(1);
      await expect(page.locator('.win .fan img')).toHaveCount(4);
      expect(await page.evaluate(async id => (await import('./assets/js/games/' + id + '.js')).default.over(globalThis.__room.state), g)).toBe('won');
      await page.locator('.win .pill', { hasText: 'Close' }).click(); // the flourish can be skipped
      await expect(page.locator('.win')).toHaveCount(0);
      await page.reload(); await ready(page);
      await expect(page.locator('.win')).toHaveCount(0); // a finished game does not celebrate again
    });
  }
});

test.describe('klondike in depth', () => {
  test.use(still);
  test('Draw 1 by default, Draw 3 equally visible, mode remembered, change asks after the first action', async ({ page }) => {
    await open(page);
    const d1 = page.locator('.modes .pill', { hasText: 'Draw 1' }), d3 = page.locator('.modes .pill', { hasText: 'Draw 3' });
    await expect(d1).toHaveAttribute('aria-pressed', 'true'); await expect(d3).toBeVisible();
    await expect(page.locator('.dogline')).toHaveText('“I shuffled. You’re welcome.”');
    await d3.click(); await ready(page);
    expect((await state(page)).draw).toBe(3);
    await tap(page, 'stock', 23);
    const s = await state(page);
    expect(s.waste.length).toBe(3);
    const xs = await page.evaluate(() => [0, 1, 2].map(i => globalThis.__room.table.elAt('waste', i).getBoundingClientRect().left));
    expect(xs[1]).toBeGreaterThan(xs[0]); expect(xs[2]).toBeGreaterThan(xs[1]); // the fan, last drawn on top
    await page.reload(); await ready(page);
    expect((await state(page)).draw).toBe(3); // remembered on this device
    await page.locator('.modes .pill', { hasText: 'Draw 1' }).click();
    await expect(page.locator('dialog[open]')).toContainText('starts a new game');
    await page.locator('dialog[open] .pill', { hasText: 'Keep playing' }).click();
    expect(await state(page)).toEqual(s);
    await page.locator('.modes .pill', { hasText: 'Draw 1' }).click();
    await page.locator('dialog[open] .pill', { hasText: 'New deal' }).click(); await ready(page);
    expect((await state(page)).draw).toBe(1);
  });

  test('undo, hint, recycle and empty-stock behavior', async ({ page }) => {
    await open(page, { settings: {} });
    const s0 = await state(page);
    await tap(page, 'stock', 23);
    await page.locator('.tools .pill', { hasText: 'Undo' }).click();
    expect(await state(page)).toEqual(s0);
    await expect(page.locator('.dogline')).toHaveText('“I didn’t see a thing.”');
    await page.locator('.tools .pill', { hasText: 'Hint' }).click();
    expect((await said(page)).length).toBeGreaterThan(5);
    for (let i = 0; i < 24; i++) await tap(page, 'stock', 23 - i);
    expect((await state(page)).stock.length).toBe(0);
    await tap(page, 'stock');
    const s = await state(page);
    expect(s.stock.length).toBe(24); expect(s.waste.length).toBe(0); expect(s.passes).toBe(1);
    await expect(page.locator('.say')).toHaveText('Waste turned over.');
  });

  test('keyboard: arrows move, Enter selects and places, Escape cancels, focus returns', async ({ page }) => {
    await open(page, { game: 'klondike', storage: { 'dcr:v1:klondike:1': { v: 1, st: { order: range(52) }, h: [], o: { draw: 1 }, s: { draw: 1, t: [[7], [21, 47], [], [], [], [], range(52).filter(k => ![7, 47, 21, 0].includes(k)).concat(0)], up: [1, 1, 0, 0, 0, 0, 1], f: [[], [], [], []], stock: [], waste: [], fan: 0, moves: 0, passes: 0 } } } });
    await page.locator('.felt [tabindex="0"]').focus();
    await page.evaluate(() => globalThis.__room.table.focus(globalThis.__room.table.elAt('t0', 0))); // 8H
    await page.keyboard.press('Enter');
    await expect(page.locator('.card.sel')).toHaveCount(1);
    await expect(page.locator('.say')).toHaveText('Eight of Paws selected.');
    await page.keyboard.press('Escape');
    await expect(page.locator('.card.sel')).toHaveCount(0);
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight'); // to the Nine of Boxes on column 2
    expect(await page.evaluate(() => document.activeElement.dataset.p)).toBe('t1');
    await page.keyboard.press('Enter');
    const s = await state(page);
    expect(s.t[1].slice(-1)).toEqual([7]); expect(s.t[0]).toEqual([]);
    expect(await page.evaluate(() => globalThis.__room.table.felt.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Control+z');
    expect((await state(page)).t[0]).toEqual([7]);
  });

  test('mouse drag moves a card; a drop on nothing slides it back', async ({ page }) => {
    await open(page, { game: 'klondike', storage: { 'dcr:v1:klondike:1': { v: 1, st: { order: range(52) }, h: [], o: { draw: 1 }, s: { draw: 1, t: [[7], [21, 47], [], [], [], [], range(52).filter(k => ![7, 47, 21, 0].includes(k)).concat(0)], up: [1, 1, 0, 0, 0, 0, 1], f: [[], [], [], []], stock: [], waste: [], fan: 0, moves: 0, passes: 0 } } } });
    const box = id => page.evaluate(([p, i]) => { const r = globalThis.__room.table.elAt(p, i).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 12 }; }, id);
    const a = await box(['t0', 0]), b = await box(['t1', 1]), s0 = await state(page);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 30, a.y + 200, { steps: 4 }); await page.mouse.up();
    expect(await state(page)).toEqual(s0);
    await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y + 30, { steps: 6 }); await page.mouse.up();
    expect((await state(page)).t[1].slice(-1)).toEqual([7]);
  });

  test('damaged or stale saves never break the room', async ({ page }) => {
    await open(page, { storage: { 'dcr:v1:klondike:1': '{"v":1,"s":{"t":[[1,1]]},"st":{}}', 'dcr:v1:freecell:': 'not json', 'dcr:v0:old': '{"x":1}' } });
    await expect(page.locator('.card')).toHaveCount(52);
    expect(await page.evaluate(async () => (await import('./assets/js/games/klondike.js')).default.check(globalThis.__room.state))).toBe(true);
    await page.evaluate(() => { location.hash = 'freecell'; });
    await page.waitForFunction(() => globalThis.__room.game === 'freecell');
    await expect(page.locator('.card')).toHaveCount(52);
  });

  test('help opens the house key in one tap; settings change back and index size without restarting', async ({ page }) => {
    await open(page, { settings: {} });
    const s0 = await state(page);
    await page.locator('.tools .pill', { hasText: 'Help' }).click();
    await expect(page.locator('dialog[open] .key li')).toHaveCount(4);
    await expect(page.locator('dialog[open]')).toContainText('A red Seven of Fish can go on a dark Eight of Moons or Boxes.');
    await page.keyboard.press('Escape');
    await page.locator('.tools .pill', { hasText: 'Settings' }).click();
    await expect(page.locator('dialog[open]')).not.toContainText('Music'); // no music switch until a cleared loop file ships
    await page.locator('dialog[open] select').first().selectOption('1');
    expect(await page.locator('.card img.b').first().getAttribute('src')).toContain('backs/keeper.webp');
    await page.locator('dialog[open] select').nth(1).selectOption('large');
    expect(await page.locator('.card.up img.f').first().getAttribute('src')).toContain('large-index/');
    await page.locator('dialog[open] [role=switch]', { hasText: 'Classic suit marks' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('.felt.cue .card.up .badge').first()).toBeVisible();
    expect(await state(page)).toEqual(s0); // play is preserved
    await page.locator('.tools .pill', { hasText: 'Inspect column' }).click();
    await expect(page.locator('dialog[open] .bigcard').first()).toBeVisible();
  });
});

test.describe('secrecy and opponents', () => {
  test.use(still);
  test('Midnight Pairs: hidden tiles carry no identity; full round ends once', async ({ page }) => {
    await open(page, { game: 'pairs', settings: {} });
    const hidden = async () => page.evaluate(() => [...document.querySelectorAll('.card:not(.up)')].map(e => (e.querySelector('img.f').getAttribute('src') || '') + '|' + e.getAttribute('aria-label')));
    for (const h of await hidden()) expect(h).toBe('|Face-down card, place ' + h.match(/place (\d+)/)[1]);
    const tiles = (await state(page)).tiles;
    await tap(page, 'g0', 0);
    const other = tiles.findIndex((k, j) => j > 0 && k !== tiles[0]);
    await tap(page, 'g0', 0); // a tile cannot match itself
    expect((await state(page)).turns).toBe(0);
    await tap(page, 'g' + other, 0);
    await expect(page.locator('.say')).toHaveText('Two different cards. Tap any card to continue.');
    await page.locator('.acts .pill', { hasText: 'Turn both back' }).click();
    for (const h of await hidden()) expect(h.startsWith('|Face-down card')).toBe(true); // turned back means unseen again
    const seen = new Set();
    for (let i = 0; i < tiles.length; i++) {
      if (seen.has(i)) continue;
      const j = tiles.findIndex((k, x) => x > i && k === tiles[i] && !seen.has(x));
      seen.add(i); seen.add(j);
      await tap(page, 'g' + i, 0); await tap(page, 'g' + j, 0);
    }
    await expect(page.locator('.win')).toHaveCount(1);
    await expect(page.locator('.win blockquote')).toHaveText('“I was supervising.”');
    const s = await state(page);
    expect(s.matched).toBe(6); expect(s.turns).toBe(7);
    await tap(page, 'g0', 0);
    expect(await state(page)).toEqual(s);
  });

  test('Crazy Eights: Dog’s hand and the stock stay hidden, she takes visible turns, restart cancels them', async ({ page }) => {
    await open(page, { game: 'eights', settings: {} });
    const leaks = () => page.evaluate(() => [...document.querySelectorAll('.card')].filter(e => ['dog', 'stock'].includes(e.dataset.p)).filter(e => e.querySelector('img.f').getAttribute('src') || !/^Face-down card/.test(e.getAttribute('aria-label'))).length);
    expect(await leaks()).toBe(0);
    for (let n = 0; n < 6; n++) { // play a few turns by the rules
      const mv = await page.evaluate(async () => {
        const G = (await import('./assets/js/games/eights.js')).default, s = globalThis.__room.state;
        if (s.over || s.turn !== 'you') return null;
        if (s.need) return { choose: 1 };
        const i = s.hand.findIndex(k => G.legal(s, k));
        return i >= 0 ? { p: 'hand', i } : G.actions(s).length ? { pass: 1 } : { p: 'stock', i: s.stock.length - 1 };
      });
      if (!mv) { await page.waitForFunction(() => globalThis.__room.state.over || globalThis.__room.state.turn === 'you', null, { timeout: 15000 }); continue; }
      if (mv.choose) await page.locator('dialog[open] .housebtn').first().click();
      else if (mv.pass) await page.locator('.acts .pill', { hasText: 'Pass' }).click();
      else await tap(page, mv.p, mv.i);
      expect(await leaks()).toBe(0);
      expect(await said(page)).not.toMatch(/undefined/);
    }
    const house = page.locator('dialog[open] .housebtn'); // an eight played on the last of those turns is still waiting for its house
    if (await house.count()) await house.first().click();
    const s = await state(page);
    expect(new Set([...s.hand, ...s.dog, ...s.stock, ...s.pile]).size).toBe(52);
    await page.locator('.tools .pill', { hasText: 'Restart' }).click(); await ready(page);
    const fresh = await state(page);
    await page.waitForTimeout(1500); // a turn pending from the old game must not land in the new one
    expect(await state(page)).toEqual(fresh);
  });

  test('Crazy Eights: pressing Pass keeps the keyboard at the table', async ({ page }) => {
    const hand = range(52).filter(k => k >= 13 && k % 13 !== 0 && k % 13 !== 7).slice(0, 24);
    const dog = range(52).filter(k => k && !hand.includes(k));
    const st = { hand, dog, pile: [0], stock: [], suit: 0, turn: 'you', drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: 1, last: null };
    await open(page, { game: 'eights', storage: { 'dcr:v1:eights:': save({ order: range(52), seed: 1 }, st) }, settings: {} });
    const pass = page.locator('.acts .pill', { hasText: 'Pass' });
    await pass.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.felt')).toBeFocused();
    await expect(page.locator('.felt [tabindex="0"]')).toBeFocused();
  });

  test('Crazy Eights: closing the house chooser never strands the player', async ({ page }) => {
    const hand = [7, 0], dog = [13, 14], pile = [1]; // Eight of Paws in hand, Two of Paws showing
    const st = { hand, dog, pile, stock: range(52).filter(k => ![...hand, ...dog, ...pile].includes(k)), suit: 0, turn: 'you', drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: 1, last: null };
    await open(page, { game: 'eights', storage: { 'dcr:v1:eights:': save({ order: range(52), seed: 1 }, st) }, settings: {} });
    await tap(page, 'hand', 0);
    await expect(page.locator('dialog[open] .housebtn')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect((await state(page)).need).toBe(1);
    await tap(page, 'hand', 0); // any tap brings the question back
    await expect(page.locator('dialog[open] .housebtn')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await page.locator('.tools .pill', { hasText: 'Restart' }).click(); await ready(page);
    const s = await state(page);
    expect(s.need).toBe(0); expect(s.turn).toBe('you'); expect(s.over).toBeNull();
  });
});

// A button that is rebuilt between mouse-down and mouse-up never receives the click, and one rebuilt under the keyboard drops
// the focus. Dog's turn, a deal or "Finish for me" can redraw the table in the middle of a press, so the toolbar keeps its
// buttons across redraws. Here the redraw comes from the keyboard, which makes the order certain.
test.describe('toolbar buttons while the table redraws', () => {
  test.use(still);
  const hold = async (page, target, across = 0.5) => { // press the mouse button on a control and keep it down
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    await page.mouse.move(box.x + box.width * across, box.y + box.height / 2);
    await page.mouse.down();
  };
  const playFromKeyboard = async (page, p, i) => { // Enter on a card, without scrolling the held button away from the pointer
    await page.evaluate(([p, i]) => globalThis.__room.table.elAt(p, i).focus({ preventScroll: true }), [p, i]);
    await page.keyboard.press('Enter');
  };

  for (const [where, spot] of [['its name', '.pill.game'], ['its arrow', '.pill.game .gi']]) {
    test('the games button held on ' + where + ' while a card is played still opens the menu', async ({ page }) => {
      const hand = [0, 2], dog = [13, 14], pile = [1]; // an ace you can play on the Two of Paws
      const st = { hand, dog, pile, stock: range(52).filter(k => ![...hand, ...dog, ...pile].includes(k)), suit: 0, turn: 'you', drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: 1, last: null };
      await open(page, { game: 'eights', storage: { 'dcr:v1:eights:': save({ order: range(52), seed: 1 }, st) }, settings: {} });
      await hold(page, page.locator(spot), 0.6);
      await playFromKeyboard(page, 'hand', 0);
      expect((await state(page)).turn).toBe('dog'); // the ace is down and the table has redrawn under the held button
      await page.mouse.up();
      await expect(page.locator('dialog[open] .gamebtn')).toHaveCount(GAMES.length);
    });
  }

  test('a mode button held while a card is drawn still receives the click', async ({ page }) => {
    await open(page, { settings: {} });
    await hold(page, page.locator('.modes .pill', { hasText: 'Draw 3' }));
    await playFromKeyboard(page, 'stock', 23);
    expect((await state(page)).waste.length).toBe(1);
    await page.mouse.up();
    await expect(page.locator('dialog[open]')).toContainText('starts a new game'); // after the first action a mode change asks first
  });

  test('a mode chosen from the keyboard keeps the focus on its button', async ({ page }) => {
    await open(page);
    const d3 = page.locator('.modes .pill', { hasText: 'Draw 3' });
    await d3.focus();
    await page.keyboard.press('Enter');
    await ready(page);
    expect((await state(page)).draw).toBe(3);
    await expect(d3).toBeFocused();
    await expect(d3).toHaveAttribute('aria-pressed', 'true');
  });
});

test('the title is whole on small phones in every edition, and translators leave it alone', async ({ page }) => {
  test.setTimeout(120_000);
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 640 });
    for (const path of ['', 'ar/', 'es/', 'fr/', 'it/', 'cs/', 'hi/', 'ur/', 'ru/', 'pt/', 'zh-hans/', 'zh-hant/', 'ja/', 'ko/', 'de/', 'tr/', 'fa/', 'la/', 'eo/', 'tok/']) {
      await page.goto(BASE + path);
      await expect(page.locator('.mast h1')).toHaveAttribute('translate', 'no');
      const clear = await page.evaluate(() => {
        const title = document.querySelector('.mast h1'), range = document.createRange(); range.selectNodeContents(title);
        const box = name => document.querySelector(name).getBoundingClientRect(), neighbors = [box('.cnd-lang'), box('.mast .brand')], bar = box('.mast');
        return title.scrollWidth <= title.clientWidth + 1 && [...range.getClientRects()].every(r => r.top >= bar.top - 1 && r.bottom <= bar.bottom + 1 && neighbors.every(n => r.left >= n.right - 1 || r.right <= n.left + 1));
      });
      expect(clear, `${path || 'en'} at ${width}`).toBe(true);
      await ready(page); // leaving while the game's code is still arriving makes Firefox report the interrupted download
    }
  }
});

test.describe('motion and sound', () => {
  test('a new deal animates and any input skips it without dealing twice', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'commit' }); // start watching before the page finishes loading: the deal is over within a few seconds
    await page.waitForFunction(() => globalThis.__room && globalThis.__room.table.busy);
    await expect(page.locator('.ghost')).toHaveCount(1);
    const f = await page.locator('#table').boundingBox();
    await page.mouse.click(f.x + 8, f.y + 8); // any input during the deal
    await ready(page);
    await expect(page.locator('.ghost')).toHaveCount(0);
    await expect(page.locator('.card')).toHaveCount(52);
    const s = await state(page);
    await page.waitForTimeout(1600);
    expect(await state(page)).toEqual(s);
    expect(await page.evaluate(() => [...globalThis.__room.table.cards.values()].every(e => e._x === e._c.x && e._y === e._c.y))).toBe(true); // resting layout comes from state
  });

  test('a reveal flips in 220 to 290 ms and moves ease into place', async ({ page }) => {
    await open(page);
    const d = await page.locator('.card .in').first().evaluate(e => getComputedStyle(e).transitionDuration.split(',')[0]);
    expect(parseFloat(d)).toBeGreaterThanOrEqual(0.22); expect(parseFloat(d)).toBeLessThanOrEqual(0.29);
    // The page notes each movement as it starts, so a slow machine can't look too late.
    await page.evaluate(() => { globalThis.__moves = 0; const animate = Element.prototype.animate; Element.prototype.animate = function (...args) { globalThis.__moves++; return animate.apply(this, args); }; });
    await tap(page, 'stock', 23);
    await page.waitForFunction(() => globalThis.__moves > 0);
  });

  test('silent by default; card sounds are opt-in, independently muted and really play', async ({ page, browserName }) => {
    await open(page, { settings: {} });
    expect(await page.evaluate(() => globalThis.__room.snd.status())).toMatchObject({ ready: false, voices: 0 });
    expect(await page.evaluate(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('/fx.js')))).toBe(false); // the bank is not even downloaded
    await page.locator('.lead .pill', { hasText: 'Deal with sound' }).click();
    await page.waitForFunction(() => globalThis.__room.snd.status().ready);
    const st = await page.evaluate(() => globalThis.__room.snd.status());
    expect(st.seconds).toBeGreaterThan(6); expect(st.musicPlaying).toBe(false);
    expect(await page.evaluate(() => globalThis.__room.set.sound)).toBe(true);
    if (browserName === 'chromium') { // headless Firefox and WebKit have no audio device here, so their contexts never leave 'suspended'
      await page.waitForFunction(() => globalThis.__room.snd.status().state === 'running');
      await ready(page);
      // The page keeps the highest number of voices heard, so a short sound can't slip past between two looks.
      await page.evaluate(() => { globalThis.__voices = 0; setInterval(() => { globalThis.__voices = Math.max(globalThis.__voices, globalThis.__room.snd.status().voices); }, 5); });
      await tap(page, 'stock', 23);
      await page.waitForFunction(() => globalThis.__voices > 0, null, { timeout: 3000 });
    }
    await ready(page);
    await page.locator('.tools .pill', { hasText: 'Settings' }).click();
    await page.locator('dialog[open] [role=switch]', { hasText: 'Card sounds' }).click();
    expect(await page.evaluate(() => globalThis.__room.set.sound)).toBe(false);
    await page.keyboard.press('Escape');
    await tap(page, 'stock', 22);
    expect(await page.evaluate(() => globalThis.__room.snd.status().voices)).toBe(0);
    await page.reload(); await ready(page);
    expect(await page.evaluate(() => globalThis.__room.set.sound)).toBe(false); // the disabled preference is kept
  });
});

test.describe('when the network drops something', () => {
  // These tests break requests on purpose, so each one clears the watcher's findings at its end.
  test('a sound bank that failed to download can be switched on again', async ({ page }) => {
    let n = 0;
    await page.route(/\/assets\/js\/fx\.js/, r => (n++ ? r.continue() : r.abort()));
    await open(page, { settings: {} });
    await page.locator('.lead .pill', { hasText: 'Deal with sound' }).click();
    await expect(page.locator('.say')).toHaveText('Sound couldn’t start in this browser.');
    expect(await page.evaluate(() => globalThis.__room.set.sound)).toBe(false);
    await ready(page);
    await page.locator('.tools .pill', { hasText: 'Settings' }).click();
    await page.locator('dialog[open] [role=switch]', { hasText: 'Card sounds' }).click();
    await page.waitForFunction(() => globalThis.__room.snd.status().ready);
    expect(await page.evaluate(() => globalThis.__room.set.sound)).toBe(true);
    expect(n).toBe(2);
    bad.length = 0;
  });

  test('a card face that failed to load is fetched once more', async ({ page }) => {
    let n = 0;
    await page.route('**/deck/standard/KH.webp', r => (n++ ? r.continue() : r.abort()));
    // The broken state lasts only until the retry, so the page records it; waiting to catch it in passing fails when the page opens slowly.
    await page.addInitScript(() => {
      globalThis.__faceErrors = 0;
      document.addEventListener('error', e => { if (e.target instanceof HTMLImageElement && /KH\.webp/.test(e.target.src)) globalThis.__faceErrors++; }, true);
    });
    await open(page, { game: 'klondike', storage: { [NEAR.klondike[0]]: NEAR.klondike[1] }, settings: {} }); // the King of Paws lies face up on the first column
    await page.waitForFunction(() => globalThis.__room.table.elAt('t0', 0)._f.naturalWidth > 0, null, { timeout: 10000 });
    expect(await page.evaluate(() => globalThis.__faceErrors)).toBeGreaterThanOrEqual(1); // the card's own image failed first
    expect(n).toBeGreaterThanOrEqual(2); // and was asked for again
    bad.length = 0;
  });

  test('a card face that keeps failing is asked for again when the connection returns', async ({ page }) => {
    let down = true, n = 0;
    await page.route('**/deck/standard/KH.webp', r => { n++; return down ? r.abort() : r.continue(); });
    await open(page, { game: 'klondike', storage: { [NEAR.klondike[0]]: NEAR.klondike[1] }, settings: {} });
    const face = () => page.evaluate(() => { const f = globalThis.__room.table.elAt('t0', 0)._f; return { stuck: !!f._stuck, width: f.naturalWidth }; });
    await page.waitForFunction(() => globalThis.__room.table.elAt('t0', 0)._f._stuck, null, { timeout: 12000 }); // both timed tries have failed
    expect((await face()).width).toBe(0);
    expect(await page.locator('.card[data-p="t0"]').first().getAttribute('aria-label')).toMatch(/King of Paws/); // still named, still playable
    const tries = n;
    await page.waitForTimeout(1500);
    expect(n).toBe(tries); // no hammering while the connection is down
    down = false;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForFunction(() => globalThis.__room.table.elAt('t0', 0)._f.naturalWidth > 0, null, { timeout: 8000 });
    expect((await face()).stuck).toBe(false);
    bad.length = 0;
  });

  test('if the game’s code fails to arrive, the page loads itself once more and deals', async ({ page }) => {
    let docs = 0;
    page.on('request', r => { if (r.isNavigationRequest()) docs++; });
    await page.route('**/assets/js/table.js', r => (docs < 2 ? r.abort() : r.continue()));
    await page.goto(BASE);
    await ready(page); // only reached after the automatic second load
    expect(docs).toBe(2);
    expect(await page.evaluate(() => sessionStorage.getItem('dcr:retry'))).toBeNull();
    await expect(page.locator('#reload')).toHaveCount(0); // the fallback link is gone once the room has started
    bad.length = 0;
  });

  for (const [path, label] of [['', 'New deal'], ['ar/', 'توزيعة جديدة']]) {
    test('a load that keeps failing is retried once, then offers its own way back (' + (path || 'en') + ')', async ({ page }) => {
      let docs = 0, down = true;
      page.on('request', r => { if (r.isNavigationRequest()) docs++; });
      await page.route('**/assets/js/table.js', r => (down ? r.abort() : r.continue()));
      await page.goto(BASE + path);
      const link = page.locator('#reload a');
      await expect(link).toBeVisible({ timeout: 10000 }); // shown only after the one automatic retry has also failed
      expect(docs).toBe(2);
      await expect(link).toHaveText(label);
      await page.waitForTimeout(2500); // room for a third automatic attempt, if there were one
      expect(docs).toBe(2);
      await expect(page.locator('html.ready')).toHaveCount(0);
      down = false;
      await link.click();
      await ready(page);
      expect(docs).toBe(3);
      await expect(page.locator('#reload')).toHaveCount(0);
      bad.length = 0;
    });
  }
});

test.describe('layout', () => {
  test.use(still);
  const SIZES = [[320, 640], [390, 780], [430, 900], [768, 1024], [1024, 768], [1440, 900], [740, 360]];
  for (const [w, h] of SIZES) {
    test('all nine tables fit at ' + w + ' x ' + h, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, { settings: {} });
      for (const g of GAMES) {
        await page.evaluate(id => { location.hash = id; }, g);
        await page.waitForFunction(id => globalThis.__room.game === id && !globalThis.__room.table.busy, g);
        const r = await page.evaluate(() => {
          const t = globalThis.__room.table, f = t.felt.getBoundingClientRect(), box = document.getElementById('table').getBoundingClientRect();
          const cards = [...t.cards.values()].map(e => e.getBoundingClientRect());
          return {
            page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            out: cards.filter(c => c.left < f.left - 1 || c.right > f.right + 1 || c.top < f.top - 1 || c.bottom > f.bottom + 1).length,
            over: Math.round(f.width - box.width), cw: cards[0].width, ratio: cards[0].height / cards[0].width,
            small: [...document.querySelectorAll('.tools .pill:not([hidden]), .bar .pill')].filter(b => b.getBoundingClientRect().height < 44).length,
          };
        });
        expect(r.page, g + ' page overflow').toBeLessThanOrEqual(0);
        expect(r.out, g + ' cards outside the felt').toBe(0);
        expect(r.over, g + ' felt wider than its box').toBeLessThanOrEqual(1);
        expect(Math.abs(r.ratio - 1.4), g + ' card ratio').toBeLessThan(0.03);
        expect(r.small, g + ' controls under 44 px').toBe(0);
      }
    });
  }
  test('narrow phones use the large-index faces and keep every Klondike column on screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, { settings: {} });
    expect(await page.locator('.card.up img.f').first().getAttribute('src')).toContain('large-index/');
    const xs = await page.evaluate(() => [0, 1, 2, 3, 4, 5, 6].map(c => globalThis.__room.table.spots.get('t' + c).getBoundingClientRect()).map(r => [r.left, r.right]));
    expect(xs[0][0]).toBeGreaterThanOrEqual(0); expect(xs[6][1]).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 640, height: 320 }); // rotation keeps the game and lays it out again
    await page.waitForFunction(() => globalThis.__room.table.spots.get('t6').getBoundingClientRect().right > 330);
    await ready(page);
    await expect(page.locator('.card')).toHaveCount(52);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.waitForFunction(() => globalThis.__room.table.spots.get('t6').getBoundingClientRect().right <= 320);
    await expect(page.locator('.card')).toHaveCount(52);
  });
});

test.describe('touch', () => {
  test.use({ ...still, hasTouch: true, viewport: { width: 390, height: 780 } });
  test('tap to select, tap to place is a complete path on a touch screen', async ({ page }) => {
    await open(page, { game: 'klondike', storage: { 'dcr:v1:klondike:1': { v: 1, st: { order: range(52) }, h: [], o: { draw: 1 }, s: { draw: 1, t: [[7], [21, 47], [], [], [], [], range(52).filter(k => ![7, 47, 21, 0].includes(k)).concat(0)], up: [1, 1, 0, 0, 0, 0, 1], f: [[], [], [], []], stock: [], waste: [], fan: 0, moves: 0, passes: 0 } } } });
    const pt = id => page.evaluate(([p, i]) => { const r = globalThis.__room.table.elAt(p, i).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 8 }; }, id);
    const a = await pt(['t0', 0]);
    await page.touchscreen.tap(a.x, a.y);
    await expect(page.locator('.card.sel')).toHaveCount(1);
    await expect(page.locator('.card.target')).toHaveCount(1);
    const b = await pt(['t1', 1]);
    await page.touchscreen.tap(b.x, b.y);
    expect((await state(page)).t[1].slice(-1)).toEqual([7]);
    const c = await pt(['t6', 48]); // the Ace: select, then the same card again sends it home
    await page.touchscreen.tap(c.x, c.y); await page.touchscreen.tap(c.x, c.y);
    expect((await state(page)).f[0]).toEqual([0]);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.card')).touchAction)).toContain('pan-y'); // scrolling and zoom stay with the browser
  });
});
