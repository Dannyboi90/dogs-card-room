import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ODDS, experiment, live, run } from '../src/js/odds.js';
import { PICTURES } from '../src/js/lesson.js';
import { GAMES, byId, defaults } from '../src/js/games/index.js';
import { altOn, kOf, near, range, seeded, suit, val } from '../src/js/cards.js';
import { LOCALES } from '../scripts/locales.mjs';

const C = (n, k) => range(k).reduce((c, i) => c * (n - i) / (i + 1), 1);
const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, why + ': ' + a + ' and ' + b);

test('the taught odds equal an independent count', () => {
  close(ODDS.klondike.p, 1 - C(48, 7) / C(52, 7), 'an Ace among seven');
  close(ODDS.golf.p, 1 - C(43, 7) / C(51, 7), 'a neighbor among seven');
  close(ODDS.tripeaks.p, range(52).reduce((a, i) => a + range(52).filter(j => j !== i && near(i, j)).length, 0) / (52 * 51), 'every ordered pair of cards');
  close(ODDS.pairs.p, 1 / 19, 'the twin');
  // Balot: the King and Queen of trumps in one of four hands of eight
  close(ODDS.balot.p, 4 * C(30, 6) / C(32, 8), 'both in one hand');
  // Crazy Eights: hands without an Eight, then a starter that matches nothing, summed over every starter
  close(ODDS.eights.p, 1 - (C(48, 7) / C(52, 7)) * (C(33, 7) / C(47, 7)), 'stuck twice over');
  // Pyramid and Spider: count rank patterns one by one
  let stuck = 0; const pick = (rank, left, ways, used) => { if (!left) { stuck += ways; return; } if (rank > 12) return; for (let n = 0; n <= Math.min(4, left); n++) if (!n || !used.includes(13 - rank)) pick(rank + 1, left - n, ways * C(4, n), n ? [...used, rank] : used); };
  pick(1, 7, 1, []);
  close(ODDS.pyramid.p, 1 - stuck / C(52, 7), 'no thirteen');
  let apart = 0; const spread = (rank, left, ways, prev) => { if (!left) { apart += ways; return; } if (rank > 13) return; spread(rank + 1, left, ways, false); if (!prev) for (let n = 1; n <= Math.min(8, left); n++) spread(rank + 1, left - n, ways * C(8, n), true); };
  spread(1, 10, 1, false);
  close(ODDS.spider.p, 1 - apart / C(104, 10), 'no neighbors');
});

test('dealing it out agrees with the math, and one guess of the three is right', () => {
  for (const [id, o] of Object.entries(ODDS)) {
    const n = 40000, p = experiment(id, seeded(77), n) / n;
    assert.ok(Math.abs(p - o.p) < 4.5 * Math.sqrt(o.p * (1 - o.p) / n), id + ': dealt ' + p + ', expected ' + o.p);
    assert.equal(o.opts.length, 3); assert.equal(o.opts.filter(x => x === Math.round(o.p * 100)).length, 1, id);
    assert.ok(o.opts.every((x, i) => !i || x - o.opts[i - 1] >= 5), id + ': guesses are far enough apart');
  }
});

test('the experiment deals from the real game: the opening tables say the same', () => {
  const n = 6000, r = seeded(9), opening = {
    klondike: s => s.t.some(c => val(c[c.length - 1]) === 1), golf: s => byId('golf').playable(s).length > 0, pyramid: s => byId('pyramid').options(s).length > 0,
    eights: s => s.hand.some(k => byId('eights').legal(s, k)), spider: s => s.t.some(a => s.t.some(b => val(s.map[a[a.length - 1]]) + 1 === val(s.map[b[b.length - 1]]))),
  };
  for (const [id, yes] of Object.entries(opening)) {
    const G = byId(id), o = defaults(G); let hits = 0;
    for (let i = 0; i < n; i++) if (yes(G.deal(G.start(o, r), o))) hits++;
    const p = ODDS[id].p; assert.ok(Math.abs(hits / n - p) < 4.5 * Math.sqrt(p * (1 - p) / n), id + ': ' + hits / n + ' on real openings, taught ' + p);
  }
});

test('FreeCell counts helpers separately from the landing column', () => {
  const G = byId('freecell');
  const run8 = ['QS','JH','10S','9H','8S','7H','6S','5H'].map(kOf);
  const rest = range(52).filter(k => !run8.includes(k) && ![kOf('KH'), kOf('KC')].includes(k));
  const cells = [rest.pop(), -1, -1, -1];
  const s = { t: [run8, [kOf('KH')], [], [kOf('KC')], rest.slice(0,10), rest.slice(10,20), rest.slice(20,30), rest.slice(30)], cells, f: [[], [], [], []], moves: 0 };
  assert.ok(G.check(s));
  assert.equal(run(3, 1), 8);
  assert.equal(run(4, 0), 5);
  const landings = n => G.dests(s, G.pick(s, 't0', 8 - n));
  assert.ok(landings(8).includes('t1'), 'black Queen on red King');
  assert.ok(!landings(8).includes('t3'), 'black Queen cannot land on black King');
  assert.ok(landings(4).includes('t2'));
  assert.ok(!landings(5).includes('t2'));
  assert.deepEqual(live(G, s), { key: 'liveRun', c: 3, e: 1, x: 8 });
  s.t[4].unshift(s.t[1].pop());
  assert.equal(G.capacity(s, 't3'), 16);
  assert.equal(live(G, s).x, 8, 'a second empty column cannot invent a 16-card run');
  s.t[1].push(s.t[4].pop());
  assert.equal(live(G, s).x, 4, 'only the last four cards fit in the empty column');
});

test('the odds on the table never use a hidden card', () => {
  for (const G of GAMES) for (const seed of range(6)) {
    const r = seeded(seed + 1), o = defaults(G); let s = G.deal(G.start(o, r), o);
    for (let i = 0; i < 40 && s; i++) {
      const v = G.view(s, 600, { index: 'auto' }), x = live(G, s);
      if (x.n) {
        assert.ok(x.m >= 0 && x.m <= x.n, G.id);
        const faces = v.cards.filter(c => c.up).length;
        if (G.id !== 'klondike' && G.id !== 'pyramid' && x.key == null) assert.ok(x.n <= v.cards.length - faces, G.id + ': counts only what is face down');
      }
      // swap two cards the player has not seen: the answer must not move
      const t = structuredClone(s), swap = (a, i1, b, i2) => { [a[i1], b[i2]] = [b[i2], a[i1]]; };
      if (['klondike', 'golf', 'tripeaks', 'pyramid', 'eights'].includes(G.id) && t.stock.length > 1 && !(t.passes || t.rec)) {
        swap(t.stock, 0, t.stock, t.stock.length - 1);
        if (G.id === 'eights') swap(t.stock, 0, t.dog, 0);
        if (G.id === 'klondike') { const c = t.t.findIndex((col, j) => col.length > t.up[j]); if (c >= 0) swap(t.stock, 0, t.t[c], 0); }
        if (G.id === 'tripeaks') { const c = range(28).find(j => t.pos[j] >= 0 && !G.open(t, j)); if (c !== undefined) swap(t.stock, 0, t.pos, c); }
        assert.deepEqual(live(G, t), x, G.id + ' step ' + i);
      }
      if (G.id === 'balot') { swap(t.hands[1], 0, t.hands[3], 0); assert.deepEqual(live(G, t), x); }
      if (!G.caps.hint) break; // Midnight Pairs has no hints: its fresh table was checked above
      const h = G.waiting && G.waiting(s) ? null : G.hint(s);
      const nx = G.waiting && G.waiting(s) ? G.step(s) : G.dogStep && s.turn === 'dog' ? G.dogStep(s) : h.none ? null : h.to ? G.move(s, G.pick(s, h.p, h.i), h.to) : G.id === 'balot' && s.phase === 'bid' ? G.act(s, h.bid.id) : s.need ? G.choose(s, 0) : G.act(s, h.p, h.i);
      s = nx && !nx.rej ? nx : null;
    }
  }
});

test('the odds on the table are right: checked by drawing every hidden card in turn', () => {
  const E = byId('eights'); let s = E.deal(E.start({}, seeded(3)));
  const hidden = [...s.stock, ...s.dog]; let x = live(E, s);
  assert.deepEqual(x, { n: 44, m: hidden.filter(k => E.legal(s, k)).length });
  const G = byId('golf'); s = G.deal(G.start({ holes: 1 }, seeded(4)), { holes: 1 }); x = live(G, s);
  assert.equal(x.n, 16);
  assert.equal(x.m, s.stock.filter(k => { const z = structuredClone(s); z.waste.push(k); return G.playable(z).length > 0; }).length);
  const P = byId('pyramid'); s = P.deal(P.start({}, seeded(5))); x = live(P, s);
  assert.equal(x.m, s.stock.filter(k => { const z = { ...structuredClone(s), waste: [k] }; return P.options(z).some(m => m.includes('waste')); }).length);
  const K = byId('klondike'); s = K.deal(K.start({ draw: 1 }, seeded(6)), { draw: 1 }); x = live(K, s);
  const unseen = [...s.stock, ...s.t.flatMap((c, i) => c.slice(0, c.length - s.up[i]))], ends = s.t.map(c => c[c.length - 1]);
  assert.deepEqual(x, { n: 45, m: unseen.filter(k => val(k) === 1 || ends.some(e => altOn(k, e))).length });
  const S = byId('spider'); s = S.deal(S.start({ suits: 4 }, seeded(7))); x = live(S, s);
  assert.equal(x.n, 94);
});

test('every step picture shows what its rule says', () => {
  const pic = (id, i) => PICTURES[id].steps[i].split(' '), k = t => kOf(t);
  const pair = (id, i) => { const p = pic(id, i); return [k(p[0]), k(p[2])]; };
  assert.ok(altOn(...pair('klondike', 1))); assert.ok(altOn(...pair('freecell', 1)));
  for (const [id, i] of [['tripeaks', 1], ['tripeaks', 2], ['golf', 1], ['golf', 2]]) assert.ok(near(...pair(id, i)), id + ' ' + i);
  for (const i of [0, 1]) { const [a, b] = pair('pyramid', i); assert.equal(val(a) + val(b), 13); }
  { const [a, b] = pair('spider', 0); assert.equal(val(a) + 1, val(b)); }
  { const [a, b] = pair('eights', 0); assert.equal(suit(a), suit(b)); const [c, d] = pair('eights', 1); assert.equal(val(c), val(d)); assert.equal(val(pair('eights', 2)[0]), 8); }
  const B = pic('balot', 1).map(k); assert.deepEqual(B.map(val), [11, 9, 1, 10, 13, 12, 8, 7]); assert.ok(B.every(x => suit(x) === 0));
  for (const G of GAMES) { assert.ok(PICTURES[G.id], G.id); assert.equal(PICTURES[G.id].steps.length, 4); }
});

const NUMERALS = new Set(['ja', 'ko', 'zh-hans', 'zh-hant', 'tok']); // these write card ranks and small counts as digits
test('every edition carries every lesson, with the same numbers and blanks as the English one', async () => {
  const load = async id => (await import('../src/js/i18n/lessons/' + id + '.js')).default, en = await load('en');
  const flat = (o, at = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? flat(v, at + k + '.') : [[at + k, v]]);
  const base = new Map(flat(en)), blanks = s => (s.match(/\{\w+\}/g) || []).sort().join(), digits = s => (s.match(/\d+(?:[.,\u00a0\u202f ]\d{3})*(?:[.,]\d+)?/g) || []).map(d => d.replace(/[\u00a0\u202f ,.](?=\d{3}(?!\d))/g, '').replace(',', '.')).sort().join();
  for (const L of LOCALES) {
    if (!fs.existsSync(new URL('../src/js/i18n/lessons/' + L.id + '.js', import.meta.url))) { assert.fail('no lessons yet: ' + L.id); }
    const t = new Map(flat(await load(L.id)));
    assert.deepEqual([...t.keys()].sort(), [...base.keys()].sort(), L.id + ' keys');
    for (const [k, v] of base) {
      const x = t.get(k); assert.ok(typeof x === 'string' && x.trim(), L.id + ' ' + k);
      assert.equal(blanks(x), blanks(v), L.id + ' ' + k + ' blanks');
      const want = digits(v).split(',').filter(Boolean), got = digits(x).split(',').filter(Boolean), left = got.slice();
      for (const n of want) { const at = left.indexOf(n); assert.ok(at >= 0, L.id + ' ' + k + ' lost the number ' + n + ': ' + x); left.splice(at, 1); }
      if (!NUMERALS.has(L.id)) assert.deepEqual(left, [], L.id + ' ' + k + ' has a number English does not: ' + x);
      assert.ok(!/—/.test(x), L.id + ' ' + k + ' has an em dash');
    }
  }
});

test('every edition carries the same strings and blanks as the English one, and nine Balot rules', async () => {
  const load = async id => (await import('../src/js/i18n/' + id + '.js')).default, en = await load('en');
  const flat = (o, at = '') => Object.entries(o).flatMap(([k, v]) => typeof v === 'object' ? flat(v, at + k + '.') : [[at + k, v]]), blanks = s => [...new Set(s.match(/\{\w+\}/g) || [])].sort().join();
  const base = new Map(flat(en));
  for (const L of LOCALES) {
    const T = await load(L.id), t = new Map(flat(T));
    assert.deepEqual([...t.keys()].filter(k => !k.startsWith('housesOf')).sort(), [...base.keys()].sort(), L.id + ' keys');
    for (const [k, v] of base) { assert.ok(t.get(k).trim(), L.id + ' ' + k); assert.equal(blanks(t.get(k)), blanks(v), L.id + ' ' + k); assert.ok(!/—/.test(t.get(k)), L.id + ' ' + k); }
    assert.equal(T.g.balot.r.length, 9);
    for (const n of ['152', '25', '44']) assert.ok(T.g.balot.r.join(' ').includes(n), L.id + ' rules lost ' + n);
    for (const [k, n] of [['shHokum', ['162', '16']], ['shSun', ['130', '26']]]) for (const x of n) assert.ok(T[k].includes(x), L.id + ' ' + k);
  }
});
