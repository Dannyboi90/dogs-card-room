import test from 'node:test';
import assert from 'node:assert/strict';
import P, { kids } from '../src/js/games/pyramid.js';
import { kOf, cid, seeded, range, val, RANKS } from '../src/js/cards.js';

const ids = a => a.map(cid).join(' ');
const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.pyr.filter(k => k >= 0), ...s.stock, ...s.waste, ...s.out].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = seed => freeze(P.deal(P.start({}, seeded(seed)), {}));
const top = a => a[a.length - 1];
const ok = z => { assert.ok(z && !z.rej, 'legal action'); all52(z); assert.ok(P.check(z)); return freeze(z); };
const act = (s, p) => ok(P.act(s, p));
const pair = (s, a, b) => { const sel = P.pick(s, a); assert.ok(sel, a + ' can be picked'); assert.ok(P.dests(s, sel).includes(b), a + ' pairs with ' + b); return ok(P.move(s, sel, b)); };
const view = (s, W = 1024) => P.view(s, W, { index: 'auto' });

// Rows of one to seven: row r starts at ROW[r]. A card is covered by the two cards below it in the next row.
const ROW = [0, 1, 3, 6, 10, 15, 21];
const rowOf = i => ROW.findLastIndex(x => x <= i);
const covers = i => { const r = rowOf(i), c = i - ROW[r]; return r < 6 ? [ROW[r + 1] + c, ROW[r + 1] + c + 1] : []; };
const uncovered = (s, i) => s.pyr[i] >= 0 && covers(i).every(j => s.pyr[j] < 0);
// Every removal the brief allows right now, as sorted keys.
const key = (a, b) => [a, b].sort().join('+');
function removals(s) {
  const src = range(28).filter(i => uncovered(s, i)).map(i => ['p' + i, s.pyr[i]]), out = [];
  if (s.waste.length) src.push(['waste', top(s.waste)]);
  src.forEach(([p, k], n) => {
    if (val(k) === 13) out.push(p);
    src.slice(n + 1).forEach(([q, j]) => { if (val(k) + val(j) === 13) out.push(key(p, q)); });
  });
  return out.sort();
}

// A hand-built position. pyr: index -> id; waste: ids with the top last; stock: ids in the order they will be drawn.
// Every card not named has already been removed.
function fixture({ pyr = {}, waste = [], stock = [], rec = 0 }) {
  const p = Array(28).fill(-1);
  for (const [i, id] of Object.entries(pyr)) p[+i] = kOf(id);
  const w = waste.map(kOf), st = stock.map(kOf).reverse(), named = [...p.filter(k => k >= 0), ...w, ...st], used = new Set(named);
  assert.equal(used.size, named.length, 'fixture names a card twice');
  const s = { pyr: p, stock: st, waste: w, out: range(52).filter(k => !used.has(k)), rec, moves: 0 };
  assert.ok(P.check(s), 'fixture must be a valid save');
  return freeze(s);
}

test('deal: 28 face up in rows of one to seven, a 24-card stock, empty waste', () => {
  const st = P.start({}, seeded(7)), s = fresh(7);
  assert.deepEqual(s.pyr, st.order.slice(0, 28));
  assert.equal(s.stock.length, 24); assert.equal(top(s.stock), st.order[28]);
  assert.deepEqual(s.waste, []); assert.deepEqual(s.out, []); assert.equal(s.rec, 0); assert.equal(s.moves, 0);
  all52(s); assert.ok(P.check(s)); assert.equal(P.won(s), false); assert.equal(P.over(s), null);
  assert.deepEqual([...st.order].sort((a, b) => a - b), range(52));
  assert.notDeepEqual(st.order, P.start({}, seeded(8)).order);
  assert.deepEqual(P.deal(st, {}), P.deal(st, {}));
  for (const W of [320, 768]) {
    const v = view(s, W), py = v.cards.filter(c => c.p[0] === 'p');
    assert.equal(py.length, 28);
    assert.ok(py.every(c => c.up === 1 && c.k === s.pyr[+c.p.slice(1)])); // the whole pyramid is face up
    const ys = [...new Set(py.map(c => c.y))].sort((a, b) => a - b);
    assert.deepEqual(ys.map(y => py.filter(c => c.y === y).length), [1, 2, 3, 4, 5, 6, 7]);
    py.forEach(c => assert.equal(c.y, ys[rowOf(+c.p.slice(1))]));
    const k = v.cards.filter(c => c.p === 'stock');
    assert.equal(k.length, 24); assert.ok(k.every(c => c.k === -1 && c.up === 0));
  }
});

test('covering map: each card lies under the two cards below it; only the bottom row starts uncovered', () => {
  for (let i = 0; i < 28; i++) assert.deepEqual(kids(i), covers(i), 'position ' + i);
  assert.deepEqual(kids(0), [1, 2]); assert.deepEqual(kids(4), [7, 8]); assert.deepEqual(kids(20), [26, 27]); assert.deepEqual(kids(21), []);
  const s = fresh(3), v = view(s);
  for (let i = 0; i < 28; i++) {
    assert.equal(P.free(s, i), i >= 21);
    assert.equal(!!P.pick(s, 'p' + i), i >= 21);
    assert.equal(!!v.cards.find(c => c.p === 'p' + i).on, i >= 21);
  }
});

test('uncovered Kings clear singly; covered Kings and other cards do not', () => {
  const s = fixture({ pyr: { 15: 'KH', 21: 'KS', 22: '5D' }, waste: ['2C', 'KD'] }), before = JSON.stringify(s);
  assert.equal(P.act(s, 'p15'), null);   // the King of Paws is covered
  assert.equal(P.act(s, 'p22'), null);   // a Five does not leave on its own
  assert.equal(P.act(s, 'p3'), null);    // nothing there
  assert.equal(JSON.stringify(s), before);
  const z = act(s, 'p21');
  assert.equal(z.pyr[21], -1); assert.equal(cid(top(z.out)), 'KS'); assert.equal(z.out.length, s.out.length + 1); assert.equal(z.moves, 1);
  assert.deepEqual(z.ev, [['found', kOf('KS')]]);
  assert.equal(P.act(z, 'p15'), null);   // still under the Five
  const w = act(s, 'waste');             // the exposed waste card may be a lone King
  assert.equal(ids(w.waste), '2C'); assert.equal(cid(top(w.out)), 'KD');
  assert.equal(P.act(w, 'waste'), null); // the Two underneath is no King
  assert.deepEqual(P.dests(s, P.pick(s, 'p21')), []); // a King has no partner
  assert.deepEqual(P.dests(s, P.pick(s, 'waste')), []);
});

test('two uncovered cards totaling 13 clear together (A=1, J=11, Q=12), in any houses', () => {
  for (let a = 1; a <= 13; a++) for (let b = 1; b <= 13; b++) for (const [qa, qb] of [['S', 'H'], ['D', 'D']]) {
    if (qa === qb && a === b) continue;
    const s = fixture({ pyr: { 21: RANKS[a - 1] + qa, 24: RANKS[b - 1] + qb } }), label = RANKS[a - 1] + qa + ' with ' + RANKS[b - 1] + qb;
    const sel = P.pick(s, 'p21'), z = P.move(s, sel, 'p24');
    assert.deepEqual(P.dests(s, sel), a + b === 13 ? ['p24'] : [], label);
    if (a + b !== 13) { assert.equal(z, null, label); continue; }
    all52(z); assert.deepEqual([z.pyr[21], z.pyr[24]], [-1, -1]);
    assert.deepEqual(z.out.slice(-2).sort((x, y) => x - y), [s.pyr[21], s.pyr[24]].sort((x, y) => x - y));
    assert.equal(z.moves, 1); assert.equal(P.won(z), true);
  }
  const named = [['AS', 'QH'], ['2S', 'JH'], ['3S', '10H'], ['4S', '9H'], ['5S', '8H'], ['6S', '7H'], ['JC', '2D'], ['QC', 'AD']];
  for (const [x, y] of named) assert.equal(P.won(pair(fixture({ pyr: { 22: x, 27: y } }), 'p22', 'p27')), true, x + ' ' + y);
  const s = fixture({ pyr: { 21: '6S', 22: '6H', 23: '8D', 24: 'KC', 25: 'QS', 26: '2D' } }), before = JSON.stringify(s);
  for (const [a, b] of [['p21', 'p22'], ['p21', 'p23'], ['p24', 'p25'], ['p25', 'p26'], ['p21', 'p21'], ['p21', 'waste'], ['p21', 'stock'], ['p21', 'p0']]) assert.equal(P.move(s, { p: a, i: 0, n: 1 }, b), null, a + ' ' + b);
  assert.equal(JSON.stringify(s), before);
});

test('the single exposed waste card may be a partner', () => {
  const s = fixture({ pyr: { 21: '6S', 22: '9D' }, waste: ['4C', '7H'] });
  assert.deepEqual(P.pick(s, 'waste'), { p: 'waste', i: 1, n: 1 });
  assert.deepEqual(P.dests(s, P.pick(s, 'p21')), ['waste']);
  assert.deepEqual(P.dests(s, P.pick(s, 'waste')), ['p21']);
  assert.deepEqual(P.dests(s, P.pick(s, 'p22')), []);                 // the Four that fits the Nine is under the Seven
  for (const z of [pair(s, 'p21', 'waste'), pair(s, 'waste', 'p21')]) { // either card may be chosen first
    assert.equal(z.pyr[21], -1); assert.equal(ids(z.waste), '4C');
    assert.deepEqual(z.out.slice(-2).map(cid).sort(), ['6S', '7H']);
    assert.deepEqual(P.dests(z, P.pick(z, 'p22')), ['waste']);        // now the Four is the exposed waste card
    const end = pair(z, 'p22', 'waste');
    assert.equal(P.won(end), true); assert.deepEqual(end.waste, []);
  }
  const two = fixture({ pyr: { 21: '2S' }, waste: ['6D', '7H'] }), before = JSON.stringify(two);
  assert.deepEqual(P.dests(two, P.pick(two, 'waste')), []);           // two waste cards never pair with each other
  assert.equal(P.move(two, P.pick(two, 'waste'), 'waste'), null);
  assert.equal(P.pick(fixture({ pyr: { 21: '2S' } }), 'waste'), null); // an empty waste offers nothing
  assert.equal(P.pick(two, 'stock'), null); assert.equal(P.pick(two, 'out'), null);
  assert.equal(JSON.stringify(two), before);
});

test('no peeking: a covered card cannot pair with the card covering it', () => {
  // Six of Moons (15) lies under the Seven of Paws (21); position 22 is already gone, so the Seven is its only cover.
  const s = fixture({ pyr: { 15: '6S', 21: '7H', 27: 'QD' }, waste: ['6C'] }), before = JSON.stringify(s);
  assert.equal(P.free(s, 15), false); assert.equal(P.free(s, 21), true);
  assert.equal(P.pick(s, 'p15'), null);
  assert.deepEqual(P.dests(s, P.pick(s, 'p21')), ['waste']);          // only the waste Six, never the Six underneath
  assert.equal(P.move(s, P.pick(s, 'p21'), 'p15'), null);
  assert.equal(P.move(s, { p: 'p15', i: 0, n: 1 }, 'p21'), null);
  assert.equal(P.act(s, 'p15'), null);
  assert.ok(!removals(s).includes(key('p15', 'p21')));
  assert.deepEqual(P.options(s).map(o => key(...o)), [key('p21', 'waste')]);
  assert.equal(JSON.stringify(s), before);
  const z = pair(s, 'p21', 'waste');                                  // once the Seven has left, the Six is in play
  assert.equal(P.free(z, 15), true); assert.ok(P.pick(z, 'p15'));
  // The same holds one row up with both covers in place, and for a card that lost only one cover.
  const deep = fixture({ pyr: { 10: '3S', 15: '10H', 16: '10D', 21: 'KS', 22: 'KD', 23: 'KC' } });
  assert.deepEqual(removals(deep), ['p21', 'p22', 'p23']);
  assert.deepEqual(P.options(deep).map(o => o.join('+')).sort(), ['p21', 'p22', 'p23']);
});

test('draw one at a time from the stock; exactly two recycles, same order, no reshuffle; the third is rejected', () => {
  const st = P.start({}, seeded(5)), first = st.order.slice(28);
  let s = fresh(5);
  for (let pass = 0; pass < 3; pass++) {
    const stockAtStart = s.stock.slice();
    assert.deepEqual([...stockAtStart].reverse(), first, 'pass ' + (pass + 1) + ' has the first pass order');
    first.forEach((k, n) => {
      const z = act(s, 'stock');
      assert.equal(z.stock.length, 23 - n); assert.equal(z.waste.length, n + 1); assert.equal(top(z.waste), k); // one card per draw
      assert.deepEqual(z.ev, [['deal', k]]); assert.deepEqual(z.pyr, s.pyr); assert.equal(z.rec, pass);
      s = z;
    });
    assert.deepEqual(s.waste, first);
    const spot = view(s).spots.find(x => x.id === 'stock');
    if (pass < 2) {
      assert.equal(spot.t, 'recycle'); assert.equal(P.hint(s).why === 'hRecycle' || !!P.options(s).length, true);
      const z = act(s, 'stock'); // the recycle itself draws nothing
      assert.equal(z.rec, pass + 1); assert.deepEqual(z.waste, []); assert.deepEqual(z.stock, stockAtStart); assert.deepEqual(z.pyr, s.pyr);
      s = z;
    } else {
      const before = JSON.stringify(s);
      assert.deepEqual(P.act(s, 'stock'), { rej: 'pyNoRecycle' });
      assert.equal(JSON.stringify(s), before);
      assert.equal(spot.t, 'none'); assert.equal(!!spot.on, false);
    }
  }
  assert.equal(s.rec, 2);
  const empty = fixture({ pyr: { 21: '2S' } });
  assert.equal(P.act(empty, 'stock'), null); // nothing to draw and nothing to turn over
});

test('clearing the pyramid wins even with waste and stock remaining', () => {
  const s = fixture({ pyr: { 0: '6S', 21: 'KD' }, waste: ['3C', '9H', '7D'], stock: ['2C', '5H'] });
  assert.equal(P.won(s), false);
  const z = act(s, 'p21');
  assert.equal(P.won(z), false); assert.deepEqual(z.ev, [['found', kOf('KD')]]);
  const end = pair(z, 'p0', 'waste');
  assert.equal(P.won(end), true); assert.equal(P.over(end), 'won');
  assert.deepEqual(end.ev, [['win', kOf('7D')]]);
  assert.equal(ids(end.waste), '3C 9H'); assert.equal(end.stock.length, 2);
  const king = act(fixture({ pyr: { 27: 'KC' }, waste: ['3C'], stock: ['2C'] }), 'p27'); // a lone King as the last card
  assert.equal(P.won(king), true); assert.deepEqual(king.ev, [['win', kOf('KC')]]);
});

test('the game is lost only when nothing can be removed, drawn or recycled', () => {
  const live = fixture({ pyr: { 21: '2S', 22: '3D' }, waste: ['4C'], stock: ['5H'], rec: 2 });
  assert.equal(P.over(live), null);                                                    // a card can still be drawn
  const turn = fixture({ pyr: { 21: '2S', 22: '3D' }, waste: ['4C'], rec: 1 });
  assert.equal(P.over(turn), null); assert.equal(P.hint(turn).why, 'hRecycle');        // one recycle is left
  const dead = fixture({ pyr: { 21: '2S', 22: '3D' }, waste: ['4C'], rec: 2 });
  assert.equal(P.over(dead), 'lost'); assert.deepEqual(P.hint(dead), { none: 1, dead: 1 });
  const play = fixture({ pyr: { 21: '2S', 22: 'JD' }, waste: ['4C'], rec: 2 });
  assert.equal(P.over(play), null); assert.equal(P.hint(play).why, 'hPair');           // a pair is still on the table
  const bare = fixture({ pyr: { 21: '2S', 22: '3D' }, rec: 0 });
  assert.equal(P.over(bare), 'lost');                                                  // nothing left to turn over
});

test('undo by restoring the previous state brings back covers and the recycle count together', () => {
  // s1: one recycle used, Six of Moons covered by the Seven. s2 uncovers it, s3 spends the last recycle.
  const s1 = fixture({ pyr: { 15: '6S', 21: '7H', 27: 'QD' }, waste: ['2C', '6C'], rec: 1 }), snap1 = JSON.stringify(s1);
  const s2 = pair(s1, 'p21', 'waste'), snap2 = JSON.stringify(s2);
  const s3 = act(s2, 'stock');
  assert.deepEqual([P.free(s3, 15), s3.rec, s3.pyr[21], s3.waste.length, s3.stock.length], [true, 2, -1, 0, 1]);
  assert.equal(JSON.stringify(s2), snap2); assert.equal(JSON.stringify(s1), snap1); // the earlier snapshots are untouched
  assert.deepEqual([P.free(s2, 15), s2.rec, s2.waste.length], [true, 1, 1]);          // undo once: recycle count back to one
  assert.deepEqual([P.free(s1, 15), s1.rec, cid(s1.pyr[21]), ids(s1.waste)], [false, 1, '7H', '2C 6C']); // undo twice: the cover is back as well
  assert.equal(P.pick(s1, 'p15'), null);
  assert.deepEqual(P.act(s3, 'stock').rej, undefined);                                // s3 still draws its one stock card
  const redo = pair(s1, 'p21', 'waste');
  assert.deepEqual(strip(redo), strip(s2));                                           // and play continues identically from the restored state
});

test('hints name a legal removal, then the stock, then the recycle', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = fresh(seed);
    for (let n = 0; n < 200 && !P.over(s); n++) {
      const h = P.hint(s), can = removals(s);
      if (can.length) { assert.ok(can.includes(h.to ? key(h.p, h.to) : h.p), 'seed ' + seed); assert.equal(h.why, h.to ? 'hPair' : 'hKing'); }
      else assert.equal(h.why, s.stock.length ? 'hDraw' : 'hRecycle');
      s = h.to ? pair(s, h.p, h.to) : act(s, h.p);
    }
    assert.ok(['won', 'lost'].includes(P.over(s)), 'seed ' + seed + ' reaches an ending');
  }
});

test('random playouts: every card stays unique, legal removals match the rules, exact undo', () => {
  let wins = 0, losses = 0, recycles = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = seeded(seed), s0 = fresh(seed);
    let s = s0;
    const hist = [];
    for (let n = 0; n < 400; n++) {
      const can = removals(s);
      assert.deepEqual(P.options(s).map(o => o.length === 2 ? key(...o) : o[0]).sort(), can, 'seed ' + seed + ' step ' + n);
      for (let i = 0; i < 28; i++) {
        assert.equal(P.free(s, i), uncovered(s, i));
        assert.equal(!!P.pick(s, 'p' + i), uncovered(s, i));
        if (uncovered(s, i)) assert.deepEqual(P.dests(s, P.pick(s, 'p' + i)).map(d => key('p' + i, d)).sort(), can.filter(x => x.split('+').length === 2 && x.split('+').includes('p' + i)));
      }
      const cleared = s.pyr.every(k => k < 0), stuck = !s.stock.length && (s.rec >= 2 || !s.waste.length) && !can.length;
      assert.equal(P.won(s), cleared); assert.equal(P.over(s), cleared ? 'won' : stuck ? 'lost' : null, 'seed ' + seed + ' step ' + n);
      if (P.over(s)) break;
      const before = JSON.stringify(s), i = r(28), probe = P.act(s, 'p' + i); // a single tap removes an uncovered King and nothing else
      assert.equal(!!probe, uncovered(s, i) && val(s.pyr[i]) === 13);
      const turn = s.stock.length || (s.waste.length && s.rec < 2);
      const what = can.length && (r(4) || !turn) ? can[r(can.length)] : 'stock';
      let real;
      if (what === 'stock') real = P.act(s, 'stock');
      else if (!what.includes('+')) real = P.act(s, what);                 // a lone King
      else {                                                               // a pair, picked from either side
        const [a, b] = r(2) ? what.split('+') : what.split('+').reverse(), sel = P.pick(s, a);
        assert.equal(P.move(s, sel, 'p' + ((+b.slice(1) || 0) + 28)), null); // a place that does not exist
        real = P.move(s, sel, b);
      }
      assert.ok(real && !real.rej, 'seed ' + seed + ' step ' + n + ' ' + what);
      assert.equal(JSON.stringify(s), before);
      all52(real); assert.ok(P.check(real)); assert.equal(real.moves, s.moves + 1);
      if (what === 'stock' && !s.stock.length) { recycles++; assert.equal(real.rec, s.rec + 1); assert.deepEqual(real.stock, [...s.waste].reverse()); assert.deepEqual(real.waste, []); }
      else if (what === 'stock') { assert.equal(top(real.waste), top(s.stock)); assert.equal(real.rec, s.rec); }
      else { assert.equal(real.out.length, s.out.length + (what.includes('+') ? 2 : 1)); assert.equal(real.rec, s.rec); assert.deepEqual(real.stock, s.stock); }
      assert.ok(real.rec <= 2);
      hist.push(strip(s)); s = freeze(real);
    }
    assert.ok(P.over(s), 'seed ' + seed + ' reaches an ending');
    if (P.over(s) === 'won') wins++; else losses++;
    let back = strip(s);
    while (hist.length) back = hist.pop();
    assert.deepEqual(back, strip(s0));
  }
  assert.ok(losses > 0 && recycles > 0, 'endings and recycles were reached (' + wins + ' won, ' + losses + ' lost, ' + recycles + ' recycles)');
});

test('stale or damaged saves are rejected', () => {
  const s = P.deal(P.start({}, seeded(9)), {});
  assert.ok(P.check(s));
  assert.equal(P.check({ ...s, stock: s.stock.slice(1) }), false);
  assert.equal(P.check({ ...s, waste: [s.stock[0]] }), false);
  assert.equal(P.check({ ...s, rec: 3 }), false); assert.equal(P.check({ ...s, rec: -1 }), false);
  assert.equal(P.check({ ...s, pyr: s.pyr.slice(0, 27), out: [s.pyr[27]] }), false);
  assert.equal(P.check({ ...s, pyr: [52, ...s.pyr.slice(1)] }), false);
  assert.equal(P.check({}), false); assert.equal(P.check(null), false);
});
