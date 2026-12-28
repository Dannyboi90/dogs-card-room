import test from 'node:test';
import assert from 'node:assert/strict';
import G from '../src/js/games/golf.js';
import { kOf, cid, seeded, range, val } from '../src/js/cards.js';

const ids = a => a.map(cid).join(' ');
const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.t.flat(), ...s.stock, ...s.waste].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = (seed, holes = 1) => freeze(G.deal(G.start({ holes }, seeded(seed)), { holes }));
const top = a => a[a.length - 1];
const play = (s, p, i) => { const z = G.act(s, p, i); assert.ok(z && !z.rej, 'legal: ' + p); all52(z); assert.ok(G.check(z)); return freeze(z); };
const view = (s, W = 1024) => G.view(s, W, { index: 'auto' });
const adjacent = (a, b) => { const d = Math.abs(val(a) - val(b)); return d === 1 || d === 12; };
const open = s => range(7).filter(c => s.t[c].length && adjacent(top(s.t[c]), top(s.waste)));
const ended = s => !s.t.flat().length || (!s.stock.length && !open(s).length);

// A hand-built position. t: columns of ids, bottom first (the last id is the available card); waste: ids with the
// top last; stock: ids in the order they will be drawn. Every card not named lies at the bottom of the waste.
function fixture({ t, waste, stock = [], holes = 1, hole = 1, scores = [] }) {
  const cols = range(7).map(c => (t[c] || []).map(kOf)), w = waste.map(kOf), st = stock.map(kOf).reverse();
  const named = [...cols.flat(), ...w, ...st], used = new Set(named);
  assert.equal(used.size, named.length, 'fixture names a card twice');
  const s = { t: cols, waste: [...range(52).filter(k => !used.has(k)), ...w], stock: st, holes, hole, scores: scores.slice(), done: 0, moves: 0 };
  assert.ok(G.check(s), 'fixture must be a valid save');
  return freeze(s);
}

test('deal: seven columns of five face up, one waste card, 16 in the stock', () => {
  const st = G.start({}, seeded(7)), s = fresh(7);
  assert.deepEqual(s.t.map(c => c.length), [5, 5, 5, 5, 5, 5, 5]);
  st.order.slice(0, 35).forEach((k, i) => assert.equal(s.t[i % 7][Math.floor(i / 7)], k)); // dealt in rounds
  assert.deepEqual(s.waste, [st.order[35]]);
  assert.equal(s.stock.length, 16); assert.deepEqual([...s.stock].reverse(), st.order.slice(36));
  assert.deepEqual([s.holes, s.hole, s.scores, s.done, s.moves], [1, 1, [], 0, 0]);
  all52(s); assert.ok(G.check(s)); assert.equal(G.over(s), null); assert.equal(G.won(s), false);
  assert.deepEqual([...st.order].sort((a, b) => a - b), range(52));
  assert.notDeepEqual(st.order, G.start({}, seeded(8)).order);
  assert.deepEqual(G.deal(st, {}), G.deal(st, {}));
  const v = view(s), tab = v.cards.filter(c => c.p[0] === 't');
  assert.equal(tab.length, 35);
  assert.ok(tab.every(c => c.up === 1 && c.k === s.t[+c.p.slice(1)][c.i]));            // every tableau card is face up
  assert.deepEqual(tab.filter(c => c.on).map(c => c.p + ':' + c.i).sort(), range(7).map(c => 't' + c + ':4')); // only the bottom card of each column is live
  assert.equal(v.cards.filter(c => c.p === 'waste').length, 1); assert.equal(v.cards.find(c => c.p === 'waste').k, st.order[35]);
  assert.ok(v.cards.filter(c => c.p === 'stock').every(c => c.k === -1 && c.up === 0)); assert.equal(v.cards.filter(c => c.p === 'stock').length, 16);
  assert.deepEqual(G.opts.find(o => o.k === 'holes').v, [1, 9]);
  assert.equal(G.deal(st, { holes: 9 }).holes, 9);
  for (const o of [{}, { holes: 1 }, { holes: 3 }, { holes: 0 }]) assert.equal(G.deal(st, o).holes, 1);
});

test('only the bottom card of each column is available', () => {
  const s = fixture({ t: [['5H', '9D'], ['3C', '6D']], waste: ['4S'], stock: ['QC'] }), before = JSON.stringify(s);
  // Five of Paws and Three of Boxes both fit the Four, but each lies under another card.
  for (const i of [undefined, 0, 1]) { assert.deepEqual(G.act(s, 't0', i), { rej: 'tpNo' }); assert.deepEqual(G.act(s, 't1', i), { rej: 'tpNo' }); }
  assert.deepEqual(G.playable(s), []);
  assert.equal(JSON.stringify(s), before);
  const t = fixture({ t: [['5H', '9D'], ['3C', '6D']], waste: ['7S'], stock: ['QC'] });
  for (const i of [undefined, 0, 1]) { // whatever index is passed, the card that leaves is the bottom one
    const z = play(t, 't1', i);
    assert.equal(ids(z.t[1]), '3C'); assert.equal(cid(top(z.waste)), '6D'); assert.equal(z.waste.length, t.waste.length + 1); assert.equal(z.moves, 1);
    assert.deepEqual(z.ev, [['slide', kOf('6D')]]);
  }
  const z = play(t, 't1');
  assert.deepEqual(G.playable(z), []);                    // the Three is now the bottom card, but it does not fit the Six
  assert.deepEqual(G.act(z, 't1'), { rej: 'tpNo' });
  assert.equal(G.act(z, 't2'), null);                     // an empty column
  assert.equal(G.act(z, 'waste'), null);
  const under = fixture({ t: [['5H', '6D']], waste: ['7S'], stock: ['QC'] }); // a buried card is in play once the card on it has gone
  const freed = play(under, 't0');
  assert.equal(ids(freed.t[0]), '5H'); assert.deepEqual(G.playable(freed), [0]);
  assert.equal(cid(top(play(freed, 't0').waste)), '5H');
});

test('any available card one rank above or below the waste leaves, King and Ace adjacent, any house', () => {
  const s = fixture({ t: [['KS'], ['JD'], ['QC'], ['10S'], ['AH'], ['2H'], ['JH']], waste: ['QH'], stock: ['3C'] }), before = JSON.stringify(s);
  const want = [1, 1, 0, 0, 0, 0, 1]; // the King and both Jacks; not the Queen, the Ten, the Ace or the Two
  want.forEach((yes, c) => {
    const z = G.act(s, 't' + c);
    if (yes) { assert.ok(z && !z.rej, 't' + c); assert.equal(top(z.waste), s.t[c][0]); assert.equal(z.t[c].length, 0); all52(z); }
    else assert.deepEqual(z, { rej: 'tpNo' }, 't' + c);
  });
  assert.deepEqual(G.playable(s), [0, 1, 6]);
  assert.equal(JSON.stringify(s), before); // rejections leave the state untouched
  const king = play(s, 't0');
  assert.deepEqual(G.playable(king), [2, 4]);                 // on a King: the Queen below, the Ace by the wrap
  const ace = play(king, 't4');
  assert.deepEqual(G.playable(ace), [5]);                     // on an Ace: the Two; the King has gone
  assert.deepEqual(G.act(ace, 't2'), { rej: 'tpNo' });        // the wrap is one step only
  const up = fixture({ t: [['KS'], ['2D']], waste: ['AC'], stock: ['3C'] });
  assert.deepEqual(G.playable(up), [0, 1]);                   // on an Ace: the King by the wrap and the Two
});

test('draw singly, with no redeal', () => {
  const st = G.start({}, seeded(11));
  let s = fresh(11);
  st.order.slice(36).forEach((k, n) => {
    const z = play(s, 'stock');
    assert.equal(z.stock.length, 15 - n); assert.equal(top(z.waste), k); assert.equal(z.waste.length, n + 2);
    assert.deepEqual(z.t, s.t); assert.deepEqual(z.ev[0], ['deal', k]); assert.equal(z.moves, n + 1);
    if (n < 15) assert.equal(z.done, 0); // a hole never ends while the stock has cards
    s = z;
  });
  assert.equal(s.stock.length, 0);
  const before = JSON.stringify(s);
  assert.equal(G.act(s, 'stock'), null); assert.equal(JSON.stringify(s), before);
  const spot = view(s).spots.find(x => x.id === 'stock');
  assert.equal(spot.t, 'none'); assert.equal(!!spot.on, false);
  const live = fixture({ t: [['5H']], waste: ['6S'] }); // stock empty, a play left: still no card to draw
  assert.equal(live.done, 0); assert.equal(G.act(live, 'stock'), null);
});

test('score is the number of cards left when the hole ends; a clear scores zero', () => {
  // A clear with stock to spare.
  const clear = play(fixture({ t: [['5H']], waste: ['4S'], stock: ['2D', '3D'] }), 't0');
  assert.deepEqual([clear.done, clear.scores, clear.msg], [1, [0], 'gClear']);
  assert.deepEqual(clear.ev, [['slide', kOf('5H')], ['win', kOf('5H')]]);
  assert.equal(G.won(clear), true); assert.equal(G.over(clear), 'won'); assert.equal(G.total(clear), 0);
  // The stock runs out and nothing fits: three cards are left.
  const s = fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['JH', '7H'] });
  assert.equal(G.over(s), null);
  const one = play(s, 'stock');
  assert.deepEqual([one.done, one.scores], [0, []]);            // nothing fits the Jack either, but a card remains to draw
  const end = play(one, 'stock');
  assert.deepEqual([end.done, end.scores, end.msg], [1, [3], 'gHoleOver']);
  assert.deepEqual(end.ev, [['deal', kOf('7H')], ['square', kOf('7H')]]);
  assert.equal(G.won(end), false); assert.equal(G.over(end), 'end'); assert.equal(G.total(end), 3);
  // The last stock card still offers a play, so the hole goes on until that play is spent.
  const last = play(fixture({ t: [['5H'], ['9C']], waste: ['2S'], stock: ['6H'] }), 'stock');
  assert.deepEqual([last.done, last.scores, last.stock.length], [0, [], 0]);
  assert.deepEqual(G.playable(last), [0]);
  const spent = play(last, 't0');
  assert.deepEqual([spent.done, spent.scores], [1, [1]]);       // the Nine of Boxes is left
  // A clear on the very last play, with the stock already empty.
  const both = play(play(fixture({ t: [['5H'], ['4C']], waste: ['2S'], stock: ['6H'] }), 'stock'), 't0');
  assert.equal(both.done, 0);
  const zero = play(both, 't1');
  assert.deepEqual([zero.done, zero.scores], [1, [0]]); assert.equal(G.over(zero), 'won');
});

test('a finished hole records its score exactly once and accepts no further actions', () => {
  for (const done of [
    play(fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['7H'] }), 'stock'),
    play(fixture({ t: [['5H']], waste: ['4S'], stock: ['2D', '3D'] }), 't0'),
    play(fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['7H'], holes: 9, hole: 3, scores: [4, 0] }), 'stock'),
  ]) {
    const before = JSON.stringify(done), n = done.scores.length;
    assert.equal(done.done, 1); assert.equal(n, done.hole);
    for (const p of ['stock', 't0', 't1', 't2', 'waste', 'next']) for (const i of [undefined, 0, 4]) assert.equal(G.act(done, p, i), null, p);
    assert.equal(JSON.stringify(done), before); assert.equal(done.scores.length, n);
    assert.deepEqual(G.hint(done), { none: 1, dead: 1 });
    const v = view(done);
    assert.ok(v.cards.every(c => !c.on)); assert.equal(!!v.spots.find(x => x.id === 'stock').on, false);
    assert.ok(G.check(done));
  }
});

// Finish a hole with a random but legal line of play.
function finish(s, r) {
  for (let n = 0; n < 200 && !s.done; n++) {
    const can = G.playable(s);
    s = play(s, can.length && (r(4) || !s.stock.length) ? 't' + can[r(can.length)] : 'stock');
  }
  assert.equal(s.done, 1);
  return s;
}

test('nine holes: the finished hole, passed as carry, starts the next one with the scores preserved', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = seeded(seed), o = { holes: 9 }, scores = [];
    let s = freeze(G.deal(G.start(o, r), o));
    assert.deepEqual([s.holes, s.hole, s.scores], [9, 1, []]);
    for (let hole = 1; hole <= 9; hole++) {
      assert.equal(s.hole, hole); assert.equal(s.done, 0); assert.deepEqual(s.scores, scores);
      assert.equal(G.over(s), null); assert.deepEqual(G.actions(s), []);
      assert.deepEqual(s.t.map(c => c.length), [5, 5, 5, 5, 5, 5, 5]); assert.equal(s.stock.length, 16); assert.equal(s.waste.length, 1); assert.equal(s.moves, 0);
      const left = s0 => s0.t.flat().length;
      s = finish(s, r);
      scores.push(left(s));
      assert.deepEqual(s.scores, scores, 'hole ' + hole + ' recorded once, earlier holes kept');
      assert.equal(G.total(s), scores.reduce((a, b) => a + b, 0));
      assert.equal(G.over(s), hole < 9 ? 'hole' : 'end');
      assert.deepEqual(G.actions(s).map(a => a.id), hole < 9 ? ['next'] : []);
      assert.equal(G.won(s), false); // a nine-hole course is scored, not won
      if (hole === 9) break;
      const carry = JSON.stringify(s), st = G.start(o, r), next = G.deal(st, o, s);
      assert.equal(JSON.stringify(s), carry, 'the carried state is not changed');
      assert.deepEqual(next.t.flat(), st.order.slice(0, 35).map((_, i) => st.order[(i % 5) * 7 + Math.floor(i / 5)])); // a fresh layout
      next.scores.push(99); assert.deepEqual(s.scores, scores); next.scores.pop();                                      // and its own copy of the scores
      assert.ok(G.check(next));
      s = freeze(next);
    }
    assert.equal(s.scores.length, 9); assert.equal(s.hole, 9);
    const again = G.deal(G.start(o, r), o, s); // after the ninth hole a new course starts from scratch
    assert.deepEqual([again.hole, again.scores, again.done], [1, [], 0]);
  }
});

test('carry only counts when it is a finished hole of the same course', () => {
  const st = G.start({ holes: 9 }, seeded(4));
  const done = play(fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['7H'], holes: 9, hole: 3, scores: [4, 0] }), 'stock');
  assert.deepEqual(done.scores, [4, 0, 3]);
  const next = G.deal(st, { holes: 9 }, done);
  assert.deepEqual([next.hole, next.scores, next.done, next.holes], [4, [4, 0, 3], 0, 9]);
  assert.deepEqual([G.deal(st, { holes: 9 }).hole, G.deal(st, { holes: 9 }, null).hole, G.deal(st, { holes: 9 }, undefined).scores.length], [1, 1, 0]);
  const quick = G.deal(st, { holes: 1 }, done); // a quick round never continues a nine-hole course
  assert.deepEqual([quick.holes, quick.hole, quick.scores], [1, 1, []]);
  const quickDone = play(fixture({ t: [['5H']], waste: ['4S'] }), 't0');
  assert.deepEqual([G.deal(st, { holes: 9 }, quickDone).hole, G.deal(st, { holes: 9 }, quickDone).scores], [1, []]);
  assert.deepEqual([G.deal(st, { holes: 1 }, quickDone).hole, G.deal(st, { holes: 1 }, quickDone).scores], [1, []]);
  const mid = fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['7H'], holes: 9, hole: 3, scores: [4, 0] });
  const skipped = G.deal(st, { holes: 9 }, mid); // an unfinished hole cannot be skipped into the next one
  assert.ok(G.check(skipped)); assert.notEqual(skipped.hole, 4); assert.equal(skipped.scores.length, skipped.hole - 1);
});

test('check accepts a saved mid-course state and rejects a mismatched scores length', () => {
  const mid = fixture({ t: [['5H', '9C'], ['KD'], ['3S', '8D']], waste: ['2S'], stock: ['7H', 'JC'], holes: 9, hole: 4, scores: [4, 0, 7] });
  assert.ok(G.check(mid));
  const moved = play(play(mid, 'stock'), 't2'); // draw the Seven, then play the Eight of Fish: still a valid save
  assert.deepEqual([moved.hole, moved.scores, moved.done], [4, [4, 0, 7], 0]);
  assert.ok(G.check(moved));
  const done = play(play(fixture({ t: [['5H', '9C'], ['KD']], waste: ['2S'], stock: ['7H', 'JC'], holes: 9, hole: 4, scores: [4, 0, 7] }), 'stock'), 'stock');
  assert.deepEqual([done.done, done.scores], [1, [4, 0, 7, 3]]); assert.ok(G.check(done));
  const t = (base, k) => { const z = JSON.parse(JSON.stringify(base)); k(z); return z; };
  assert.equal(G.check(t(mid, z => { z.scores = [4, 0]; })), false);            // hole four needs three scores
  assert.equal(G.check(t(mid, z => { z.scores = [4, 0, 7, 2]; })), false);      // a fourth score before the hole is done
  assert.equal(G.check(t(mid, z => { z.scores = []; })), false);
  assert.equal(G.check(t(done, z => { z.scores = [4, 0, 7]; })), false);        // a done hole without its score
  assert.equal(G.check(t(done, z => { z.scores = [4, 0, 7, 3, 3]; })), false);  // or with it twice
  assert.equal(G.check(t(mid, z => { z.hole = 10; z.scores = Array(9).fill(1); })), false);
  assert.equal(G.check(t(mid, z => { z.hole = 0; z.scores = []; })), false);
  assert.equal(G.check(t(mid, z => { z.holes = 5; })), false);
  assert.equal(G.check(t(mid, z => { z.holes = 1; })), false);                  // hole four of a one-hole round
  assert.equal(G.check(t(mid, z => { z.scores = [4, 0, 36]; })), false);
  assert.equal(G.check(t(mid, z => { z.scores = [4, 0, -1]; })), false);
  assert.equal(G.check(t(mid, z => { z.scores = [4, 0, 1.5]; })), false);
  assert.equal(G.check(t(mid, z => { z.stock.pop(); })), false);
  assert.equal(G.check(t(mid, z => { z.stock[0] = z.waste[0]; })), false);
  assert.equal(G.check(t(mid, z => { z.stock.push(...z.waste); z.waste = []; })), false); // there is always a waste card
  assert.equal(G.check(t(mid, z => { z.t.pop(); })), false);
  assert.equal(G.check({}), false); assert.equal(G.check(null), false);
});

test('hints point at a legal play, then at the stock', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = fresh(seed);
    for (let n = 0; n < 60 && !s.done; n++) {
      const h = G.hint(s), can = open(s);
      if (can.length) { assert.equal(h.why, 'hPlay'); assert.ok(can.includes(+h.p.slice(1))); assert.equal(h.i, s.t[+h.p.slice(1)].length - 1); assert.equal(h.k, top(s.t[+h.p.slice(1)])); }
      else { assert.equal(h.p, 'stock'); assert.ok(s.stock.length); }
      s = play(s, h.p, h.i);
    }
    assert.equal(s.done, 1);
  }
});

test('random quick rounds: every card stays unique, the hole ends exactly when the rules say, exact undo', () => {
  let clears = 0, ends = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const r = seeded(seed), s0 = fresh(seed);
    let s = s0;
    const hist = [];
    for (let n = 0; n < 80 && !s.done; n++) {
      const can = open(s), before = JSON.stringify(s);
      assert.deepEqual(G.playable(s), can);
      assert.equal(ended(s), false, 'an open hole always has a play or a card to draw');
      const c = r(7), probe = G.act(s, 't' + c); // every column: playable ones succeed, misfits are rejected, empty ones ignored
      if (!s.t[c].length) assert.equal(probe, null); else if (!can.includes(c)) assert.deepEqual(probe, { rej: 'tpNo' }); else assert.ok(probe && !probe.rej);
      const p = can.length && (r(5) || !s.stock.length) ? 't' + can[r(can.length)] : 'stock';
      const z = G.act(s, p);
      assert.ok(z && !z.rej, 'seed ' + seed + ' step ' + n + ' ' + p);
      assert.equal(JSON.stringify(s), before);
      all52(z); assert.ok(G.check(z)); assert.equal(z.moves, s.moves + 1);
      assert.equal(z.waste.length, s.waste.length + 1); assert.deepEqual(z.waste.slice(0, -1), s.waste);
      if (p === 'stock') { assert.equal(top(z.waste), top(s.stock)); assert.equal(z.stock.length, s.stock.length - 1); assert.deepEqual(z.t, s.t); }
      else { const col = +p.slice(1); assert.equal(top(z.waste), top(s.t[col])); assert.deepEqual(z.t[col], s.t[col].slice(0, -1)); assert.deepEqual(z.stock, s.stock); assert.ok(adjacent(top(z.waste), top(s.waste))); }
      assert.equal(!!z.done, ended(z), 'seed ' + seed + ' step ' + n);
      assert.deepEqual(z.scores, z.done ? [z.t.flat().length] : []);
      assert.equal(G.over(z), !z.done ? null : z.t.flat().length ? 'end' : 'won');
      assert.equal(G.won(z), !!z.done && !z.t.flat().length);
      hist.push(strip(s)); s = freeze(z);
    }
    assert.equal(s.done, 1, 'seed ' + seed + ' finishes');
    if (s.scores[0] === 0) clears++; else ends++;
    for (const p of ['stock', 't0', 't1', 't2', 't3', 't4', 't5', 't6']) assert.equal(G.act(s, p), null);
    let back = strip(s);
    while (hist.length) back = hist.pop();
    assert.deepEqual(back, strip(s0));
  }
  assert.ok(ends > 0, 'unfinished holes were reached (' + clears + ' clears, ' + ends + ' others)');
});
