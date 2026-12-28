import test from 'node:test';
import assert from 'node:assert/strict';
import T, { kids } from '../src/js/games/tripeaks.js';
import { kOf, cid, seeded, range, val } from '../src/js/cards.js';

const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.pos.filter(k => k >= 0), ...s.stock, ...s.waste].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = seed => freeze(T.deal(T.start({}, seeded(seed)), {}));
const top = a => a[a.length - 1];
const play = (s, p) => { const z = T.act(s, p); assert.ok(z && !z.rej, 'legal: ' + p); all52(z); assert.ok(T.check(z)); return freeze(z); };
const view = (s, W = 1024) => T.view(s, W, { index: 'auto' });

// The covering map exactly as the brief words it. Positions: peaks 0-2, row two 3-8, row three 9-17, bottom 18-27.
const ROW2 = [[0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8]];
const covers = i => i < 3 ? [3 + 2 * i, 3 + 2 * i + 1] : i < 9 ? ROW2[i - 3].map(x => 9 + x) : i < 18 ? [18 + (i - 9), 18 + (i - 9) + 1] : [];
const exposed = (s, i) => s.pos[i] >= 0 && covers(i).every(j => s.pos[j] < 0);
const adjacent = (a, b) => { const d = Math.abs(val(a) - val(b)); return d === 1 || d === 12; };

// A hand-built position. pos: index -> id; waste: ids with the top last; stock: ids in the order they will be drawn.
// Every card not named lies at the bottom of the waste, where it can do nothing.
function fixture({ pos = {}, waste, stock = [] }) {
  const p = Array(28).fill(-1);
  for (const [i, id] of Object.entries(pos)) p[+i] = kOf(id);
  const w = waste.map(kOf), st = stock.map(kOf).reverse(), named = [...p.filter(k => k >= 0), ...w, ...st], used = new Set(named);
  assert.equal(used.size, named.length, 'fixture names a card twice');
  const s = { pos: p, waste: [...range(52).filter(k => !used.has(k)), ...w], stock: st, streak: 0, best: 0, moves: 0 };
  assert.ok(T.check(s), 'fixture must be a valid save');
  return freeze(s);
}

test('deal: 28 cards in the peaks, one waste card turned up, 23 in the stock', () => {
  const st = T.start({}, seeded(7)), s = fresh(7);
  assert.equal(s.pos.length, 28); assert.ok(s.pos.every(k => k >= 0));
  assert.deepEqual(s.pos, st.order.slice(0, 28));
  assert.deepEqual(s.waste, [st.order[28]]);
  assert.equal(s.stock.length, 23); assert.equal(top(s.stock), st.order[29]);
  assert.deepEqual([s.streak, s.best, s.moves], [0, 0, 0]);
  all52(s); assert.ok(T.check(s)); assert.equal(T.won(s), false); assert.equal(T.over(s), null);
  assert.deepEqual([...st.order].sort((a, b) => a - b), range(52));
  assert.notDeepEqual(st.order, T.start({}, seeded(8)).order);
  assert.deepEqual(T.deal(st, {}), T.deal(st, {})); // a restart repeats the deal
  const v = view(s), w = v.cards.filter(c => c.p === 'waste'), k = v.cards.filter(c => c.p === 'stock');
  assert.equal(w.length, 1); assert.equal(w[0].k, st.order[28]); assert.equal(w[0].up, 1);
  assert.equal(k.length, 23); assert.ok(k.every(c => c.k === -1 && c.up === 0));
});

test('rows of 3, 6, 9 and 10, with the covering map exactly as specified', () => {
  for (let i = 0; i < 28; i++) assert.deepEqual(kids(i), covers(i), 'position ' + i);
  for (let j = 0; j < 3; j++) assert.deepEqual(kids(j), [3 + 2 * j, 4 + 2 * j]);       // peak j: row-two cards 2j and 2j+1
  assert.deepEqual(range(6).map(r => kids(3 + r).map(x => x - 9)), ROW2);                // row two: 0/1, 1/2, 3/4, 4/5, 6/7, 7/8
  for (let i = 0; i < 9; i++) assert.deepEqual(kids(9 + i), [18 + i, 19 + i]);         // row three: bottom cards i and i+1
  for (let i = 18; i < 28; i++) assert.deepEqual(kids(i), []);
  // Every covering card lies in the next row, and the drawn layout agrees: four rows, each cover overlapping its card.
  const rowOf = i => i < 3 ? 0 : i < 9 ? 1 : i < 18 ? 2 : 3;
  for (let i = 0; i < 18; i++) assert.ok(kids(i).every(j => rowOf(j) === rowOf(i) + 1));
  for (const W of [320, 430, 768, 1440]) {
    const v = view(fresh(3), W), at = i => v.cards.find(c => c.p === 'k' + i);
    const ys = [...new Set(range(28).map(i => at(i).y))].sort((a, b) => a - b);
    assert.deepEqual(ys.map(y => range(28).filter(i => at(i).y === y).length), [3, 6, 9, 10], 'width ' + W);
    range(28).forEach(i => { assert.equal(at(i).y, ys[rowOf(i)]); kids(i).forEach(j => assert.ok(Math.abs(at(j).x - at(i).x) < v.M.cw, W + ': ' + j + ' overlaps ' + i)); });
    const xs = range(10).map(i => at(18 + i).x);
    assert.deepEqual(xs, [...xs].sort((a, b) => a - b)); assert.equal(new Set(xs).size, 10);
  }
});

test('only the bottom row starts exposed', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = fresh(seed), v = view(s, 390);
    for (let i = 0; i < 28; i++) {
      const c = v.cards.find(x => x.p === 'k' + i);
      assert.equal(T.open(s, i), i >= 18);
      assert.equal(c.k, i >= 18 ? s.pos[i] : -1, 'seed ' + seed + ' position ' + i);
      assert.equal(c.up, i >= 18 ? 1 : 0); assert.equal(!!c.on, i >= 18);
      if (i < 18) assert.equal(T.act(s, 'k' + i), null); // a covered card cannot be played, whatever its rank
    }
  }
});

test('a card flips only once both covering cards are gone, shared covering cards included', () => {
  let s = fixture({ pos: { 0: 'AD', 3: 'JC', 4: '2C', 9: '9S', 10: '10H', 11: '9H', 18: '6H', 19: '7S', 20: '8D', 21: 'KC' }, waste: ['5S'] });
  const open = () => range(28).filter(i => T.open(s, i));
  const shown = () => view(s).cards.filter(c => c.p[0] === 'k' && c.k >= 0).map(c => +c.p.slice(1)).sort((a, b) => a - b);
  const flips = () => s.ev.filter(e => e[0] === 'flip').map(e => cid(e[1]));
  const step = (i, want, flipped) => { s = play(s, 'k' + i); assert.deepEqual(open(), want, 'after ' + i); assert.deepEqual(shown(), want); assert.deepEqual(flips(), flipped, 'flips after ' + i); };
  assert.deepEqual(open(), [18, 19, 20, 21]); assert.deepEqual(shown(), [18, 19, 20, 21]);
  assert.equal(T.act(s, 'k9'), null); assert.equal(T.act(s, 'k11'), null);
  step(18, [19, 20, 21], []);              // 9 still lies under 19
  step(19, [9, 20, 21], ['9S']);           // 9 is clear; 10 shares 19 with it but still lies under 20
  step(20, [9, 10, 21], ['10H']);          // 10 is clear; 11 shares 20 with it but still lies under 21
  assert.equal(T.act(s, 'k11'), null);     // Nine of Paws fits the Eight, but it is covered
  assert.equal(view(s).cards.find(c => c.p === 'k11').k, -1);
  step(9, [10, 21], []);                   // 3 still lies under 10
  step(10, [3, 21], ['JC']);               // 3 is clear; 4 shares 10 with it but still lies under 11
  step(3, [21], []);                       // the peak still lies under 4
  assert.equal(T.open(s, 0), false); assert.equal(T.open(s, 4), false);
  assert.equal(s.streak, 6); assert.equal(s.best, 6); assert.equal(T.over(s), 'lost'); // stock empty, King of Boxes does not fit the Jack
});

test('clear any exposed card one rank above or below the waste, King and Ace adjacent, any house', () => {
  const s = fixture({ pos: { 18: 'KS', 19: 'JD', 20: 'QC', 21: '10S', 22: 'AH', 23: '2H', 24: 'QD', 25: 'JH', 26: 'KH', 27: '9C' }, waste: ['QH'] }), before = JSON.stringify(s);
  const want = { 18: 1, 19: 1, 25: 1, 26: 1 }; // Kings and Jacks of any house; Queens, the Ten, the Ace, the Two and the Nine stay
  for (let i = 18; i < 28; i++) {
    const z = T.act(s, 'k' + i);
    if (want[i]) { assert.ok(z && !z.rej, 'position ' + i); assert.equal(top(z.waste), s.pos[i]); assert.equal(z.pos[i], -1); assert.equal(z.waste.length, s.waste.length + 1); all52(z); }
    else assert.deepEqual(z, { rej: 'tpNo' }, 'position ' + i);
  }
  assert.deepEqual(T.playable(s), [18, 19, 25, 26]);
  assert.equal(JSON.stringify(s), before); // rejections leave the state untouched
  const king = play(s, 'k18');
  assert.deepEqual(T.playable(king), [20, 22, 24]);         // on a King: both Queens below, the Ace by the wrap
  const ace = play(king, 'k22');
  assert.deepEqual(T.playable(ace), [23, 26]);              // on an Ace: the Two above, the King by the wrap
  assert.deepEqual(T.act(ace, 'k21'), { rej: 'tpNo' });     // the wrap is one step, not two: no Ten or Queen on an Ace
  assert.deepEqual(T.act(ace, 'k20'), { rej: 'tpNo' });
  const back = play(ace, 'k26');
  assert.equal(cid(top(back.waste)), 'KH'); assert.equal(back.streak, 3);
});

test('drawing costs one stock card and resets the streak', () => {
  let s = fixture({ pos: { 18: '6H', 19: '7S', 20: '8D', 21: '3C' }, waste: ['5S'], stock: ['2C', '9C', 'JD'] });
  s = play(s, 'k18'); assert.deepEqual([s.streak, s.best, s.moves], [1, 1, 1]);
  s = play(s, 'k19'); assert.deepEqual([s.streak, s.best, s.moves], [2, 2, 2]);
  const z = play(s, 'stock');
  assert.equal(z.stock.length, 2); assert.equal(cid(top(z.waste)), '2C'); assert.equal(z.waste.length, s.waste.length + 1);
  assert.deepEqual(z.pos, s.pos);
  assert.deepEqual([z.streak, z.best, z.moves], [0, 2, 3]);
  assert.deepEqual(z.ev, [['deal', kOf('2C')]]);
  s = play(z, 'k21'); assert.deepEqual([s.streak, s.best], [1, 2]); // the streak starts again from one
  s = play(s, 'stock'); assert.equal(cid(top(s.waste)), '9C'); assert.equal(s.streak, 0);
  s = play(s, 'k20'); s = play(s, 'stock');
  assert.equal(cid(top(s.waste)), 'JD'); assert.equal(s.stock.length, 0);
});

test('no redeal: an empty stock stays empty', () => {
  let s = fresh(11);
  const seen = [];
  for (let n = 0; n < 23; n++) { s = play(s, 'stock'); seen.push(top(s.waste)); assert.equal(s.stock.length, 22 - n); }
  assert.deepEqual(seen, T.start({}, seeded(11)).order.slice(29)); // drawn singly, in order
  assert.equal(s.waste.length, 24);
  const before = JSON.stringify(s);
  assert.equal(T.act(s, 'stock'), null); assert.equal(JSON.stringify(s), before);
  const spot = view(s).spots.find(x => x.id === 'stock');
  assert.equal(spot.t, 'none'); assert.equal(!!spot.on, false);
  assert.equal(view(s).cards.filter(c => c.p === 'stock').length, 0);
});

test('win by clearing all 28, including on the final stock card', () => {
  let s = fixture({ pos: { 0: '5C' }, waste: ['9S'], stock: ['6D'] });
  assert.equal(T.over(s), null); assert.deepEqual(T.act(s, 'k0'), { rej: 'tpNo' });
  s = play(s, 'stock');
  assert.equal(s.stock.length, 0);
  assert.equal(T.over(s), null, 'the last stock card still offers a play');
  assert.deepEqual(T.hint(s), { p: 'k0', i: 0, k: kOf('5C'), why: 'hPlay' });
  s = play(s, 'k0');
  assert.equal(T.won(s), true); assert.equal(T.over(s), 'won');
  assert.deepEqual(s.ev.at(-1), ['win', kOf('5C')]); assert.ok(s.pos.every(k => k < 0));
  assert.equal(T.act(s, 'stock'), null); assert.equal(T.act(s, 'k0'), null);
  const early = play(fixture({ pos: { 1: '5C' }, waste: ['6S'], stock: ['2D', '3D'] }), 'k1'); // a clear with stock to spare
  assert.equal(T.won(early), true); assert.equal(T.over(early), 'won'); assert.equal(early.stock.length, 2);
  // A whole table cleared in one streak, up through the Jack.
  let run = fixture({ pos: { 18: '4S', 19: '5H', 20: '6S', 21: '7H', 22: '8S', 23: '9H', 24: '10S', 25: 'JH' }, waste: ['3H'] });
  for (let i = 18; i <= 25; i++) { assert.equal(T.won(run), false); assert.deepEqual(T.playable(run), [i]); run = play(run, 'k' + i); }
  assert.equal(T.won(run), true); assert.deepEqual([run.streak, run.best, run.moves], [8, 8, 8]);
  assert.equal(run.ev.filter(e => e[0] === 'win').length, 1);
});

test("over() is 'lost' only when the stock is empty and nothing is playable", () => {
  const dead = play(fixture({ pos: { 0: '5C' }, waste: ['9S'], stock: ['JD'] }), 'stock');
  assert.equal(T.over(dead), 'lost'); assert.deepEqual(T.hint(dead), { none: 1, dead: 1 });
  const stockLeft = fixture({ pos: { 0: '5C' }, waste: ['9S'], stock: ['JD'] });
  assert.equal(T.over(stockLeft), null); assert.equal(T.hint(stockLeft).why, 'hDraw'); // nothing fits, but a card can still be drawn
  const playLeft = fixture({ pos: { 0: '5C', 2: 'KH' }, waste: ['6S'] });
  assert.equal(T.over(playLeft), null);                                                 // stock empty, one play left
  const covered = fixture({ pos: { 9: '8H', 18: 'KC', 19: '2D' }, waste: ['9S'] });
  assert.equal(T.over(covered), 'lost');                                                // the Eight fits but is covered
  assert.equal(T.act(covered, 'k9'), null);
  for (let seed = 1; seed <= 30; seed++) assert.equal(T.over(fresh(seed)), null);
});

test('hints point at a legal play, then at the stock, then say the game is dead', () => {
  for (let seed = 1; seed <= 40; seed++) {
    let s = fresh(seed);
    for (let n = 0; n < 60; n++) {
      const h = T.hint(s), can = range(28).filter(i => exposed(s, i) && adjacent(s.pos[i], top(s.waste)));
      if (can.length) { assert.equal(h.why, 'hPlay'); assert.ok(can.includes(+h.p.slice(1))); assert.equal(h.k, s.pos[+h.p.slice(1)]); }
      else if (s.stock.length) assert.equal(h.p, 'stock');
      else { assert.deepEqual(h, { none: 1, dead: 1 }); break; }
      s = play(s, h.p);
      if (T.won(s)) break;
    }
  }
});

test('random playouts: covered cards never expose k, every card stays unique, results follow the rules, exact undo', () => {
  let wins = 0, losses = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const r = seeded(seed), s0 = fresh(seed);
    let s = s0;
    const hist = [];
    for (let n = 0; n < 80; n++) {
      // The view: a covered card shows k === -1, an exposed one its face; the stock is hidden, the waste is not.
      const v = view(s, [320, 768][seed % 2]);
      for (let i = 0; i < 28; i++) {
        const c = v.cards.find(x => x.p === 'k' + i);
        if (s.pos[i] < 0) { assert.equal(c, undefined); continue; }
        assert.equal(T.open(s, i), exposed(s, i), 'seed ' + seed + ' position ' + i);
        assert.equal(c.k, exposed(s, i) ? s.pos[i] : -1, 'seed ' + seed + ' step ' + n + ' position ' + i);
        assert.equal(c.up, exposed(s, i) ? 1 : 0);
      }
      assert.ok(v.cards.filter(c => c.p === 'stock').every(c => c.k === -1 && c.up === 0));
      const can = range(28).filter(i => exposed(s, i) && adjacent(s.pos[i], top(s.waste)));
      assert.deepEqual(T.playable(s), can);
      const cleared = s.pos.every(k => k < 0);
      assert.equal(T.won(s), cleared);
      assert.equal(T.over(s), cleared ? 'won' : !s.stock.length && !can.length ? 'lost' : null, 'seed ' + seed + ' step ' + n);
      if (T.over(s)) break;
      // Every position: playable ones succeed, exposed misfits are rejected, covered or empty ones are ignored.
      const before = JSON.stringify(s), i = r(28), probe = T.act(s, 'k' + i);
      if (!exposed(s, i)) assert.equal(probe, null);
      else if (!can.includes(i)) assert.deepEqual(probe, { rej: 'tpNo' });
      else assert.ok(probe && !probe.rej);
      const p = can.length && (r(5) || !s.stock.length) ? 'k' + can[r(can.length)] : 'stock';
      const z = T.act(s, p);
      assert.ok(z && !z.rej); assert.equal(JSON.stringify(s), before);
      all52(z); assert.ok(T.check(z)); assert.equal(z.moves, s.moves + 1);
      assert.equal(z.waste.length, s.waste.length + 1); assert.deepEqual(z.waste.slice(0, -1), s.waste);
      if (p === 'stock') { assert.equal(z.stock.length, s.stock.length - 1); assert.equal(top(z.waste), top(s.stock)); assert.equal(z.streak, 0); assert.deepEqual(z.pos, s.pos); }
      else { assert.equal(top(z.waste), s.pos[+p.slice(1)]); assert.deepEqual(z.stock, s.stock); assert.equal(z.streak, s.streak + 1); assert.equal(z.pos.filter(k => k >= 0).length, s.pos.filter(k => k >= 0).length - 1); }
      assert.equal(z.best, Math.max(s.best, z.streak));
      const opened = range(28).filter(j => exposed(z, j) && !exposed(s, j)).map(j => z.pos[j]);
      assert.deepEqual(z.ev.filter(e => e[0] === 'flip').map(e => e[1]), opened); // exactly the newly uncovered cards flip
      hist.push(strip(s)); s = freeze(z);
    }
    if (T.over(s) === 'won') wins++; else if (T.over(s) === 'lost') losses++;
    let back = strip(s);
    while (hist.length) back = hist.pop();
    assert.deepEqual(back, strip(s0));
  }
  assert.ok(wins > 0 && losses > 0, 'both endings were reached (' + wins + ' won, ' + losses + ' lost)');
});

test('stale or damaged saves are rejected', () => {
  const s = T.deal(T.start({}, seeded(9)), {});
  assert.ok(T.check(s));
  assert.equal(T.check({ ...s, stock: s.stock.slice(1) }), false);
  assert.equal(T.check({ ...s, waste: [s.stock[0]] }), false);
  assert.equal(T.check({ ...s, waste: [], stock: [...s.stock, ...s.waste] }), false); // there is always a waste card
  assert.equal(T.check({ ...s, pos: s.pos.slice(0, 27), stock: [...s.stock, s.pos[27]] }), false);
  assert.equal(T.check({ ...s, pos: [52, ...s.pos.slice(1)] }), false);
  assert.equal(T.check({}), false); assert.equal(T.check(null), false);
});
