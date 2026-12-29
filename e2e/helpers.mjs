import { expect } from '@playwright/test';

export const BASE = '/dogs-card-room/';
export const GAMES = ['klondike', 'freecell', 'pairs', 'tripeaks', 'pyramid', 'spider', 'golf', 'eights', 'balot'];
export const SOLO = GAMES.filter(g => g !== 'balot'); // Balot opens with a call, not a card: it has tests of its own
export const range = n => Array.from({ length: n }, (_, i) => i);
const ORIGIN = (process.env.SITE_ORIGIN || 'http://localhost:4173').replace(/\/+$/, '') + '/';
const SETTINGS = { v: 1, game: 'klondike', opts: {}, sound: false, vol: 0.7, music: false, mvol: 0.38, back: 0, index: 'auto', cue: false, first: false };

// Fail a test on any console error, page error, failed request or request that leaves the origin.
export function watch(page) {
  const bad = [];
  page.on('console', m => { if (m.type() === 'error') bad.push('console: ' + m.text()); });
  page.on('pageerror', e => bad.push('pageerror: ' + e.message));
  page.on('requestfailed', r => { const why = (r.failure() || {}).errorText || ''; if (!/abort|cancel/i.test(why)) bad.push('failed: ' + r.url() + ' ' + why); }); // a reload may cancel idle preloads
  page.on('request', r => { if (!r.url().startsWith(ORIGIN)) bad.push('external: ' + r.url()); });
  page.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ': ' + r.url()); });
  return bad;
}

export async function ready(page) {
  await page.waitForFunction(() => globalThis.__room && globalThis.__room.state && !globalThis.__room.table.busy);
}
export async function open(page, { path = '', game = '', storage = null, settings = null } = {}) {
  if (storage || settings) {
    await page.addInitScript(([st, se]) => {
      if (sessionStorage.getItem('seeded')) return; // only the first load of the test is seeded
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dcr:v1:settings', JSON.stringify(se));
      for (const [k, v] of Object.entries(st || {})) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }, [storage, { ...SETTINGS, ...(settings || {}) }]);
  }
  await page.goto(BASE + path + (game ? '#' + game : ''));
  await ready(page);
}
export const state = page => page.evaluate(() => { const z = JSON.parse(JSON.stringify(globalThis.__room.state)); delete z.ev; delete z.msg; delete z.k; return z; });
export const said = page => page.locator('.say').textContent();

// Click the exposed strip of a card (index i in pile p) or an empty spot (i = -1).
export async function tap(page, p, i = -1) {
  const pt = await page.evaluate(([p, i]) => {
    const t = globalThis.__room.table, e = i >= 0 ? t.elAt(p, i) : t.spots.get(p);
    if (!e) return null;
    e.scrollIntoView({ block: 'center' });
    const r = e.getBoundingClientRect();
    return { x: r.left + Math.min(r.width / 2, 14), y: r.top + Math.min(r.height / 2, 9) };
  }, [p, i]);
  expect(pt, 'element for ' + p + ':' + i).not.toBeNull();
  await page.mouse.click(pt.x, pt.y);
}
export const save = (st, s, o = {}) => ({ v: 1, st, s, h: [], o });

// A real Balot table, played forward by the rules until want() likes what it sees, as a save.
export async function balotAt(want, { seed = 1, to = 152, score = [0, 0], n = 1 } = {}) {
  const { default: B } = await import('../src/js/games/balot.js'), { seeded } = await import('../src/js/cards.js');
  for (let i = seed; i < seed + 5000; i++) {
    const st = B.start({ to }, seeded(i)); let s = B.deal(st, { to });
    Object.assign(s, { score: score.slice(), n });
    for (let step = 0; step < 90; step++) {
      if (want(s, B)) { delete s.ev; return ['dcr:v1:balot:' + to, save(st, s, { to })]; }
      if (s.phase === 'done') break;
      const h = B.waiting(s) ? null : B.hint(s);
      s = h ? (s.phase === 'bid' ? B.act(s, h.bid.id) : B.act(s, 'hand', h.i)) : B.step(s);
    }
  }
  throw new Error('no Balot table like that in 5,000 deals');
}

// Hand-built positions one move away from the end of each game.
const f12 = [0, 1, 2, 3].map(q => range(12).map(r => q * 13 + r));
export const NEAR = {
  klondike: ['dcr:v1:klondike:1', save({ order: range(52) }, { draw: 1, t: [[12], [25], [38], [51], [], [], []], up: [1, 1, 1, 1, 0, 0, 0], f: f12, stock: [], waste: [], fan: 0, moves: 40, passes: 0 }, { draw: 1 })],
  freecell: ['dcr:v1:freecell:', save({ order: range(52) }, { t: [[12], [25], [38], [51], [], [], [], []], cells: [-1, -1, -1, -1], f: f12, moves: 40 })],
  tripeaks: ['dcr:v1:tripeaks:', save({ order: range(52) }, { pos: range(28).map(i => i === 18 ? 0 : -1), waste: [...range(52).filter(k => k > 1), 1], stock: [], streak: 0, best: 0, moves: 30 })],
  pyramid: ['dcr:v1:pyramid:', save({ order: range(52) }, { pyr: range(28).map(i => i === 27 ? 12 : -1), stock: [], waste: [], out: range(52).filter(k => k !== 12), rec: 0, moves: 30 })],
  golf: ['dcr:v1:golf:1', save({ order: range(52) }, { t: [[0], [], [], [], [], [], []], waste: [...range(52).filter(k => k > 1), 1], stock: [], holes: 1, hole: 1, scores: [], done: 0, moves: 30 }, { holes: 1 })],
  eights: ['dcr:v1:eights:', save({ order: range(52), seed: 1 }, { hand: [0], dog: [13, 14], stock: range(52).filter(k => ![0, 1, 13, 14].includes(k)), pile: [1], suit: 0, turn: 'you', drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: 1, last: null })],
  spider: ['dcr:v1:spider:1', save({ order: range(104), map: range(104).map(n => 26 + (n % 13)), suits: 1 }, {
    suits: 1, map: range(104).map(n => 26 + (n % 13)), t: [range(12).map(j => 103 - j), [91], [], [], [], [], [], [], [], []], up: [12, 1, 0, 0, 0, 0, 0, 0, 0, 0], stock: [],
    runs: range(7).map(r => range(13).map(j => r * 13 + 12 - j)), moves: 90 }, { suits: 1 })],
};
