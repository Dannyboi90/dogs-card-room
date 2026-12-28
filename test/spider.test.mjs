import test from 'node:test';
import assert from 'node:assert/strict';
import S from '../src/js/games/spider.js';
import { kOf, cid, seeded, range, val, suit, RANKS } from '../src/js/cards.js';

const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.t.flat(), ...s.stock, ...s.runs.flat()].sort((a, b) => a - b);
const all104 = s => assert.deepEqual(census(s), range(104));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = (suits, seed) => freeze(S.deal(S.start({ suits }, seeded(seed)), { suits }));
const top = a => a[a.length - 1];
const col = (s, c) => s.t[c].map(n => cid(s.map[n])).join(' ');   // a column as card ids, bottom first
const ok = z => { assert.ok(z && !z.rej, 'legal action'); all104(z); assert.ok(S.check(z)); return freeze(z); };
const move = (s, from, i, to) => { const sel = S.pick(s, 't' + from, i); assert.ok(sel, 'pick t' + from + ':' + i); assert.ok(S.dests(s, sel).includes('t' + to), 't' + to + ' is a destination'); return ok(S.move(s, sel, 't' + to)); };
const names = (s, name) => s.ev.filter(e => e[0] === name).map(e => cid(s.map[e[1]]));
const KA = q => [...RANKS].reverse().map(r => r + q);             // King down to Ace of one house

// The brief's rules, written out independently of the engine.
const card = (s, n) => s.map[n];
const unit = (s, c, i) => { const a = s.t[c]; return i >= a.length - s.up[c] && i < a.length && range(a.length - 1 - i).every(j => val(card(s, a[i + j + 1])) + 1 === val(card(s, a[i + j])) && suit(card(s, a[i + j + 1])) === suit(card(s, a[i + j]))); };
const targets = (s, c, i) => range(10).filter(d => d !== c && (!s.t[d].length || val(card(s, top(s.t[d]))) === val(card(s, s.t[c][i])) + 1)).map(d => 't' + d);
const isRun = (s, run) => run.length === 13 && run.every((n, i) => val(card(s, n)) === 13 - i && suit(card(s, n)) === suit(card(s, run[0])));

// A hand-built position. cols: up to ten columns of ids, bottom first, "?" marks a face-down card. stock: ids in
// deal order (the first goes to column 0). runs: how many finished King-to-Ace runs to set aside. Cards not named
// go to the stock (rest: 'stock') or are parked face down in the last column under one face-up King.
function fixture({ suits = 4, cols = [], stock = [], runs = 0, rest = 'park' }) {
  const map = S.start({ suits }, seeded(1)).map, spare = new Set(range(104));
  const take = id => { const k = kOf(id), n = [...spare].find(x => map[x] === k); assert.ok(n !== undefined, 'no spare ' + id + ' with ' + suits + ' houses'); spare.delete(n); return n; };
  const t = range(10).map(() => []), up = Array(10).fill(0);
  cols.forEach((ids, c) => ids.forEach(id => {
    const down = id[0] === '?';
    assert.ok(!down || !up[c], 'face-down cards lie under the face-up ones');
    t[c].push(take(down ? id.slice(1) : id)); if (!down) up[c]++;
  }));
  const st = stock.map(take).reverse(), done = [];
  for (let r = 0; r < runs; r++) {
    const q = range(4).find(x => range(13).every(v => [...spare].some(n => map[n] === x * 13 + v)));
    assert.ok(q !== undefined, 'no complete spare run');
    done.push(KA('HDSC'[q]).map(take));
  }
  const left = [...spare];
  if (left.length && rest === 'stock') st.unshift(...left);
  else if (left.length) {
    assert.equal(t[9].length, 0, 'the last column is the parking column');
    const king = left.find(n => val(map[n]) === 13);
    if (king !== undefined) { left.splice(left.indexOf(king), 1); left.push(king); }
    t[9] = left; up[9] = 1;
  }
  const s = { suits, map: map.slice(), t, up, stock: st, runs: done, moves: 0 };
  assert.ok(S.check(s), 'fixture must be a valid save');
  return freeze(s);
}

test('one, two and four houses: 104 distinct instances with eight, four or two copies of every rank', () => {
  assert.deepEqual(S.opts.find(o => o.k === 'suits').v, [1, 2, 4]);
  for (const [suits, copies] of [[1, 8], [2, 4], [4, 2]]) for (let seed = 1; seed <= 10; seed++) {
    const st = S.start({ suits }, seeded(seed)), s = S.deal(st, { suits });
    assert.deepEqual([...st.order].sort((a, b) => a - b), range(104));
    assert.equal(s.map.length, 104); assert.equal(s.suits, suits);
    const count = Array(52).fill(0), houses = [...new Set(s.map.map(suit))];
    s.map.forEach(k => { assert.ok(Number.isInteger(k) && k >= 0 && k < 52); count[k]++; });
    assert.equal(houses.length, suits, suits + ' houses in play');
    count.forEach((n, k) => assert.equal(n, houses.includes(suit(k)) ? copies : 0, cid(k) + ' with ' + suits + ' houses'));
    for (const q of houses) assert.deepEqual(range(13).map(v => count[q * 13 + v]), Array(13).fill(copies)); // every rank of every house in play
    all104(s); assert.ok(S.check(s)); assert.equal(S.won(s), false); assert.equal(S.over(s), null);
    assert.deepEqual(S.deal(st, { suits }), s);
  }
  assert.notDeepEqual(S.start({ suits: 1 }, seeded(1)).order, S.start({ suits: 1 }, seeded(2)).order);
  for (const o of [{}, { suits: 3 }, { suits: 0 }]) assert.equal(new Set(S.start(o, seeded(1)).map.map(suit)).size, 1); // anything else is one house
});

test('deal: 54 cards to ten columns, four of six and six of five, only the tops face up, 50 in the stock', () => {
  for (const suits of [1, 2, 4]) {
    const st = S.start({ suits }, seeded(7)), s = fresh(suits, 7);
    assert.deepEqual(s.t.map(c => c.length), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5]);
    assert.equal(s.t.flat().length, 54);
    assert.deepEqual(s.up, Array(10).fill(1));
    assert.equal(s.stock.length, 50); assert.deepEqual(s.runs, []); assert.equal(s.moves, 0);
    st.order.slice(0, 54).forEach((n, j) => assert.equal(s.t[j % 10][Math.floor(j / 10)], n)); // dealt in rounds
    assert.deepEqual([...s.stock].reverse(), st.order.slice(54));
    const v = S.view(s, 1024, { index: 'auto' });
    for (let c = 0; c < 10; c++) {
      const cards = v.cards.filter(x => x.p === 't' + c).sort((a, b) => a.i - b.i);
      assert.equal(cards.length, s.t[c].length);
      cards.forEach((x, i) => { const tip = i === cards.length - 1; assert.equal(x.up, tip ? 1 : 0); assert.equal(x.k, tip ? s.map[s.t[c][i]] : -1); });
      for (let i = 0; i < s.t[c].length - 1; i++) assert.equal(S.pick(s, 't' + c, i), null); // face-down cards cannot be picked
    }
    assert.ok(v.cards.filter(x => x.p === 'stock').every(x => x.k === -1 && x.up === 0));
    assert.equal(v.cards.filter(x => x.p === 'stock').length, 50);
  }
});

test('the stock is five rows of ten: each deal puts one face-up card on every column', () => {
  const st = S.start({ suits: 4 }, seeded(21));
  let s = fresh(4, 21);
  for (let row = 0; row < 5; row++) {
    const z = ok(S.act(s, 'stock'));
    assert.equal(z.stock.length, 40 - row * 10); assert.equal(z.moves, s.moves + 1);
    for (let c = 0; c < 10; c++) {
      assert.equal(z.t[c].length, s.t[c].length + 1);
      assert.equal(top(z.t[c]), st.order[54 + row * 10 + c]);
      assert.deepEqual(z.t[c].slice(0, -1), s.t[c]);
      assert.equal(z.up[c], s.up[c] + 1);
    }
    assert.deepEqual(z.ev.filter(e => e[0] === 'deal').map(e => e[1]), st.order.slice(54 + row * 10, 64 + row * 10));
    s = z;
  }
  assert.equal(s.stock.length, 0); assert.equal(s.t.flat().length, 104);
  assert.equal(S.act(s, 'stock'), null); // no sixth row
  assert.equal(S.act(s, 't0'), null);
});

test('cards are placed in descending rank regardless of house', () => {
  const s = fixture({ cols: [['7H'], ['8S'], ['8H'], ['9D'], ['7C'], ['6D'], ['8C'], ['8D']] }), sel = S.pick(s, 't0', 0), d = S.dests(s, sel);
  for (const yes of ['t1', 't2', 't6', 't7']) assert.ok(d.includes(yes), yes);       // an Eight of any house
  for (const no of ['t3', 't4', 't5', 't9', 't0']) {                                 // a Nine, a Seven, a Six, the parked King
    assert.ok(!d.includes(no), no);
    assert.equal(S.move(s, sel, no), null);
  }
  const z = move(s, 0, 0, 1);
  assert.equal(col(z, 1), '8S 7H'); assert.equal(z.up[1], 2); assert.equal(z.t[0].length, 0); assert.equal(z.up[0], 0); assert.equal(z.moves, 1);
  assert.deepEqual(z.ev, [['slide', s.t[0][0]]]);
  const y = move(z, 5, 0, 1); // Six of Fish onto the Seven of Paws: three houses in one descending pile
  assert.equal(col(y, 1), '8S 7H 6D');
});

test('only a descending same-house suffix travels together', () => {
  const s = fixture({ cols: [['9S', '8S', '7H'], ['9D', '8D', '7D'], ['9C', '7C'], ['6H', '7H'], ['?5S', '4S'], ['10S'], ['10C', '9C', '8H']] });
  assert.equal(S.pick(s, 't0', 0), null);          // 9S 8S 7H: the Seven is from another house
  assert.equal(S.pick(s, 't0', 1), null);          // 8S 7H likewise
  assert.deepEqual(S.pick(s, 't0', 2), { p: 't0', i: 2, n: 1 });
  assert.deepEqual(S.pick(s, 't1', 0), { p: 't1', i: 0, n: 3 });
  assert.deepEqual(S.pick(s, 't1', 1), { p: 't1', i: 1, n: 2 });
  assert.equal(S.pick(s, 't2', 0), null);          // a gap in rank
  assert.equal(S.pick(s, 't3', 0), null);          // ascending
  assert.equal(S.pick(s, 't4', 0), null);          // face down, even though 5S 4S would be a unit
  assert.equal(S.pick(s, 't4', 1).n, 1);
  assert.equal(S.pick(s, 't6', 0), null); assert.equal(S.pick(s, 't6', 1), null); // 10C 9C 8H: only the Eight is free
  assert.equal(S.pick(s, 't1', 3), null); assert.equal(S.pick(s, 't1', -1), null); assert.equal(S.pick(s, 'stock', 0), null);
  const before = JSON.stringify(s);
  assert.equal(S.move(s, { p: 't0', i: 0, n: 3 }, 't5'), null); // the mixed pile cannot be dragged as one
  assert.equal(S.move(s, { p: 't4', i: 0, n: 2 }, 't2'), null);
  assert.equal(JSON.stringify(s), before);
  const z = move(s, 1, 0, 5); // the whole unit goes, in order, onto a Ten of another house
  assert.equal(col(z, 5), '10S 9D 8D 7D'); assert.equal(z.up[5], 4); assert.equal(z.t[1].length, 0);
  const part = move(s, 1, 1, 7); // 8D 7D to the empty column, leaving the Nine
  assert.equal(col(part, 7), '8D 7D'); assert.equal(col(part, 1), '9D'); assert.equal(part.up[1], 1);
  const seven = move(s, 0, 2, 6); // only the Seven of Paws leaves the mixed pile
  assert.equal(col(seven, 0), '9S 8S'); assert.equal(col(seven, 6), '10C 9C 8H 7H');
});

test('any unit may occupy an empty column, and leaving a column flips its new top', () => {
  const s = fixture({ cols: [['?2C', '9D', '8D', '7D'], ['KH'], ['?QS', '?3H', 'AD'], ['5C', '4C']] });
  for (const [c, i, n] of [[0, 1, 3], [0, 2, 2], [0, 3, 1], [1, 0, 1], [2, 2, 1], [3, 0, 2], [9, s.t[9].length - 1, 1]]) {
    const sel = S.pick(s, 't' + c, i);
    assert.equal(sel.n, n);
    for (const e of [4, 5, 6, 7, 8]) assert.ok(S.dests(s, sel).includes('t' + e), 't' + c + ':' + i + ' to empty t' + e);
    const z = ok(S.move(s, sel, 't6'));
    assert.deepEqual(z.t[6], s.t[c].slice(i)); assert.equal(z.up[6], n);
    assert.equal(z.up[c], z.t[c].length ? Math.max(1, s.up[c] - n) : 0);
  }
  const z = move(s, 0, 1, 4);
  assert.equal(col(z, 0), '2C'); assert.equal(z.up[0], 1);                 // the Two was face down and is now turned
  assert.deepEqual(z.ev, [['slide', s.t[0][1]], ['flip', s.t[0][0]]]);
  assert.ok(S.pick(z, 't0', 0));
  const y = move(s, 2, 2, 5);
  assert.equal(col(y, 2), 'QS 3H'); assert.equal(y.up[2], 1);              // only the new top turns, not the Queen under it
  assert.equal(S.pick(y, 't2', 0), null);
});

test('dealing a row is rejected while a column is empty, unless fewer than ten cards are on the table', () => {
  const stock = ['2H', '3H', '4H', '5H', '6H', '7H', '9H', '10H', 'JH', 'QH'];
  const gap = fixture({ cols: [['7S'], ['8S'], ['4D', '2C'], ['5D'], ['6D'], ['7D'], ['8D'], ['9D']], stock }), before = JSON.stringify(gap);
  assert.equal(gap.t[8].length, 0); assert.ok(gap.t.flat().length >= 10);
  assert.deepEqual(S.act(gap, 'stock'), { rej: 'spNeedFill' });
  assert.equal(JSON.stringify(gap), before);
  const twoGaps = move(gap, 0, 0, 1); // emptying another column does not help
  assert.deepEqual(S.act(twoGaps, 'stock'), { rej: 'spNeedFill' });
  const filled = move(gap, 7, 0, 8); // 9D to the empty column: now t7 is the empty one
  assert.deepEqual(S.act(filled, 'stock'), { rej: 'spNeedFill' });
  const full = move(gap, 2, 1, 8); // Two of Boxes to the empty column: every column holds a card again
  assert.ok(full.t.every(c => c.length));
  const dealt = ok(S.act(full, 'stock'));
  assert.equal(dealt.stock.length, 0); assert.deepEqual(range(10).map(c => cid(dealt.map[top(dealt.t[c])])), stock);
  // Nine cards left on the table, five runs done, thirty in the stock: the row may be dealt over the empty columns.
  const few = fixture({ suits: 1, cols: [['KS', 'QS', 'JS'], ['10S', '9S'], ['8S', '7S', '6S'], ['5S']], runs: 5, rest: 'stock' });
  assert.equal(few.t.flat().length, 9); assert.equal(few.stock.length, 30); assert.equal(few.t.filter(c => !c.length).length, 6);
  const z = ok(S.act(few, 'stock'));
  assert.equal(z.t.flat().length + z.runs.length * 13, 19 + 65); assert.ok(z.t.every(c => c.length)); assert.equal(z.stock.length, 20);
  const twelve = fixture({ suits: 1, cols: [['KS', 'QS', 'JS'], ['10S', '9S'], ['8S', '7S', '6S'], ['5S', '3S'], ['4S', '2S']], runs: 4, rest: 'stock' });
  assert.equal(twelve.t.flat().length, 12); assert.equal(twelve.stock.length, 40);
  assert.deepEqual(S.act(twelve, 'stock'), { rej: 'spNeedFill' }); // twelve on the table: fill the gaps first
});

test('a full same-house King-to-Ace run leaves on exposure, and the card it uncovers is flipped, in the one returned state', () => {
  const s = fixture({ cols: [['?3D', ...KA('S').slice(0, 12)], ['?9C', 'AS'], ['AH'], ['2H', 'AD']] });
  assert.equal(s.up[0], 12);
  const z = move(s, 1, 1, 0);
  assert.equal(z.runs.length, 1);
  assert.deepEqual(z.runs[0].map(n => cid(z.map[n])), KA('S'));            // recorded King first
  assert.deepEqual(z.runs[0], [...s.t[0].slice(1), s.t[1][1]]);            // the very instances that were on the table
  assert.equal(col(z, 0), '3D'); assert.equal(z.up[0], 1);                 // the Three is uncovered and turned
  assert.equal(col(z, 1), '9C'); assert.equal(z.up[1], 1);                 // so is the card the Ace left behind
  assert.deepEqual(z.ev.map(e => e[0]), ['slide', 'flip', 'house', 'flip']);
  assert.deepEqual(names(z, 'flip'), ['9C', '3D']); assert.deepEqual(names(z, 'house'), ['KS']);
  assert.equal(z.moves, 1); assert.equal(S.won(z), false);
  assert.ok(S.pick(z, 't0', 0)); assert.ok(S.pick(z, 't1', 0));
  const view = S.view(z, 1024, { index: 'auto' });
  assert.equal(view.cards.filter(c => c.p === 'r0').length, 13); assert.equal(view.cards.find(c => c.p === 't0').k, kOf('3D'));
  // An Ace of another house may be placed, but thirteen cards of mixed houses are not a run.
  const mixed = move(s, 2, 0, 0);
  assert.equal(mixed.runs.length, 0); assert.equal(mixed.t[0].length, 14); assert.equal(col(mixed, 0).split(' ').slice(-2).join(' '), '2S AH');
  // The same run when it empties its column.
  const bare = fixture({ cols: [KA('S').slice(0, 12), ['AS']] }), end = move(bare, 1, 0, 0);
  assert.equal(end.runs.length, 1); assert.deepEqual([end.t[0].length, end.up[0], end.t[1].length, end.up[1]], [0, 0, 0, 0]);
  assert.deepEqual(end.ev.map(e => e[0]), ['slide', 'house']);
  // And when a longer unit completes it: 3S 2S AS dropped on the Four.
  const three = fixture({ cols: [['?6H', ...KA('S').slice(0, 10)], ['?JD', '3S', '2S', 'AS']] }), done = move(three, 1, 1, 0);
  assert.equal(done.runs.length, 1); assert.equal(col(done, 0), '6H'); assert.equal(col(done, 1), 'JD'); assert.deepEqual(done.up.slice(0, 2), [1, 1]);
});

test('a row from the stock can complete runs too, several at once', () => {
  const stock = ['AS', 'AH', '5D', '6D', '7D', '8D', '9D', '10D', 'JD', 'QD'];
  const s = fixture({ cols: [['?4C', ...KA('S').slice(0, 12)], KA('H').slice(0, 12), ['2C'], ['3C'], ['5C'], ['6C'], ['7C'], ['8C'], ['9C']], stock });
  const z = ok(S.act(s, 'stock'));
  assert.equal(z.runs.length, 2);
  assert.deepEqual(z.runs.map(r => r.map(n => cid(z.map[n]))), [KA('S'), KA('H')]);
  assert.equal(col(z, 0), '4C'); assert.equal(z.up[0], 1); assert.deepEqual(names(z, 'flip'), ['4C']);
  assert.equal(z.t[1].length, 0); assert.equal(z.up[1], 0);
  assert.deepEqual(range(8).map(c => cid(z.map[top(z.t[c + 2])])), stock.slice(2)); // the other eight cards landed as dealt
  assert.equal(z.ev.filter(e => e[0] === 'deal').length, 10); assert.deepEqual(names(z, 'house'), ['KS', 'KH']);
  assert.equal(z.moves, 1); assert.equal(z.stock.length, 0);
});

test('cascades resolve inside the one returned state', () => {
  // Two finished runs stacked in one column: the Moons run leaves, which exposes the Paws run, which leaves as well.
  const s = fixture({ suits: 2, cols: [['?5S', ...KA('H'), ...KA('S').slice(0, 12)], ['?7H', 'AS']] });
  assert.equal(s.up[0], 25);
  const z = move(s, 1, 1, 0);
  assert.equal(z.runs.length, 2);
  assert.deepEqual(z.runs.map(r => r.map(n => cid(z.map[n]))), [KA('S'), KA('H')]);
  assert.equal(col(z, 0), '5S'); assert.equal(z.up[0], 1); assert.equal(col(z, 1), '7H');
  assert.deepEqual(z.ev.map(e => e[0]), ['slide', 'flip', 'house', 'house', 'flip']);
  assert.deepEqual(names(z, 'flip'), ['7H', '5S']);
  assert.equal(z.moves, 1); // one move, one undo step
  assert.ok(range(10).every(c => !(z.t[c].length >= 13 && z.up[c] >= 13 && isRun(z, z.t[c].slice(-13)))), 'nothing is left to sweep');
});

test('win after eight complete runs', () => {
  const s = fixture({ suits: 1, cols: [KA('S').slice(0, 12), ['AS']], runs: 7 });
  assert.equal(s.runs.length, 7); assert.equal(S.won(s), false); assert.equal(S.over(s), null);
  const z = move(s, 1, 0, 0);
  assert.equal(z.runs.length, 8); assert.equal(S.won(z), true); assert.equal(S.over(z), 'won');
  assert.ok(z.runs.every(r => isRun(z, r))); assert.equal(z.runs.flat().length, 104);
  assert.ok(z.t.every(c => !c.length)); assert.deepEqual(z.up, Array(10).fill(0));
  assert.deepEqual(z.ev.map(e => e[0]), ['slide', 'house', 'win']);
  assert.equal(S.act(z, 'stock'), null); assert.deepEqual(S.hint(z), { none: 1, dead: 1 });
  for (const suits of [2, 4]) { // the eighth run wins in every mode
    const q = 'HDSC'[suit(S.start({ suits }, seeded(1)).map[0])], last = move(fixture({ suits, cols: [KA(q).slice(0, 12), ['A' + q]], runs: 7 }), 1, 0, 0);
    assert.equal(S.won(last), true); assert.equal(last.runs.length, 8);
  }
  const seven = fixture({ suits: 1, cols: [KA('S').slice(0, 12), ['AS'], KA('S').slice(0, 5), KA('S').slice(5)], runs: 6 });
  assert.equal(S.won(move(seven, 1, 0, 0)), false); // seven runs are not a win
});

test('hints are legal moves or a deal, and a dead table says so', () => {
  for (const suits of [1, 2, 4]) for (let seed = 1; seed <= 15; seed++) {
    let s = fresh(suits, seed);
    for (let n = 0; n < 250; n++) {
      const h = S.hint(s);
      if (h.none) break;
      if (h.p === 'stock') { assert.ok(s.stock.length); const z = S.act(s, 'stock'); if (z.rej) break; s = ok(z); continue; }
      const sel = S.pick(s, h.p, h.i);
      assert.ok(sel, 'hint names a movable unit'); assert.ok(S.dests(s, sel).includes(h.to)); assert.equal(h.k, s.map[s.t[+h.p.slice(1)][h.i]]);
      s = ok(S.move(s, sel, h.to));
    }
  }
});

test('random playouts in all three modes: 104 instances after every move, moves match the rules, exact undo', () => {
  const swept = { 1: 0, 2: 0, 4: 0 };
  for (const suits of [1, 2, 4]) for (let seed = 1; seed <= 12; seed++) {
    const r = seeded(seed * 7 + suits), s0 = fresh(suits, seed);
    let s = s0;
    const hist = [];
    for (let n = 0; n < 400 && !S.won(s); n++) {
      const moves = [];
      for (let c = 0; c < 10; c++) for (let i = 0; i < s.t[c].length; i++) {
        const sel = S.pick(s, 't' + c, i);
        assert.equal(!!sel, unit(s, c, i), suits + ' houses seed ' + seed + ' step ' + n + ' pick t' + c + ':' + i);
        if (!sel) continue;
        assert.equal(sel.n, s.t[c].length - i);
        const d = S.dests(s, sel);
        assert.deepEqual(d, targets(s, c, i), 'dests t' + c + ':' + i);
        for (const x of d) moves.push([sel, x]);
        const bad = range(10).map(x => 't' + x).filter(x => !d.includes(x));
        if (bad.length) assert.equal(S.move(s, sel, bad[r(bad.length)]), null);
      }
      // Follow the engine's own hint most of the time so runs do get finished; otherwise anything legal.
      const before = JSON.stringify(s), h = S.hint(s), gap = s.t.some(c => !c.length) && s.t.flat().length >= 10;
      let z;
      if (s.stock.length && gap) assert.deepEqual(S.act(s, 'stock'), { rej: 'spNeedFill' });
      if (h.p && h.p !== 'stock' && r(10) < 7) z = S.move(s, S.pick(s, h.p, h.i), h.to);
      else if (s.stock.length && !gap && (!moves.length || r(12) === 0)) z = S.act(s, 'stock');
      else if (moves.length) { const [sel, d] = moves[r(moves.length)]; z = S.move(s, sel, d); }
      else break;
      assert.ok(z && !z.rej, suits + ' houses seed ' + seed + ' step ' + n);
      assert.equal(JSON.stringify(s), before);
      all104(z); assert.ok(S.check(z)); assert.deepEqual(z.map, s.map); assert.equal(z.moves, s.moves + 1);
      assert.equal(z.stock.length % 10, 0);
      z.t.forEach((a, c) => {
        assert.ok(a.length ? z.up[c] >= 1 && z.up[c] <= a.length : z.up[c] === 0, 'face-up count of t' + c);
        assert.ok(!(a.length >= 13 && z.up[c] >= 13 && isRun(z, a.slice(-13))), 'a finished run was left on t' + c);
      });
      assert.ok(z.runs.every(run => isRun(z, run)));
      assert.ok(z.runs.length >= s.runs.length); swept[suits] += z.runs.length - s.runs.length;
      assert.equal(S.won(z), z.runs.length === 8);
      hist.push(strip(s)); s = freeze(z);
    }
    let back = strip(s);
    while (hist.length) back = hist.pop();
    assert.deepEqual(back, strip(s0));
  }
  assert.ok(swept[1] > 0, 'one-house playouts finished runs (' + JSON.stringify(swept) + ')');
  if (process.env.CARDS_VERBOSE) console.log('spider runs finished in playouts', swept);
});

test('stale or damaged saves are rejected', () => {
  const s = S.deal(S.start({ suits: 2 }, seeded(9)), { suits: 2 });
  assert.ok(S.check(s));
  assert.equal(S.check({ ...s, stock: s.stock.slice(1) }), false);                               // an instance is missing
  assert.equal(S.check({ ...s, stock: [s.t[0][0], ...s.stock.slice(1)] }), false);               // an instance twice
  assert.equal(S.check({ ...s, t: [[...s.t[0], top(s.stock)], ...s.t.slice(1)], stock: s.stock.slice(0, -1) }), false); // 49 in the stock
  assert.equal(S.check({ ...s, suits: 4 }), false); assert.equal(S.check({ ...s, suits: 3 }), false);
  assert.equal(S.check({ ...s, map: s.map.map((k, n) => n ? k : (k + 1) % 13 + 26) }), false);   // nine of one card, seven of another
  assert.equal(S.check({ ...s, map: s.map.slice(1) }), false);
  assert.equal(S.check({ ...s, up: [0, ...s.up.slice(1)] }), false);                              // a column with no face-up card
  assert.equal(S.check({ ...s, up: [7, ...s.up.slice(1)] }), false);
  assert.equal(S.check({ ...s, t: s.t.slice(0, 9), stock: [...s.stock, ...s.t[9]] }), false);
  assert.equal(S.check({}), false); assert.equal(S.check(null), false);
});
