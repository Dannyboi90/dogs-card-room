import test from 'node:test';
import assert from 'node:assert/strict';
import F from '../src/js/games/freecell.js';
import { kOf, cid, seeded, range, val, suit, red, RANKS } from '../src/js/cards.js';

const ids = a => a.map(cid).join(' ');
const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.cells.filter(k => k >= 0), ...s.f.flat(), ...s.t.flat()].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = seed => freeze(F.deal(F.start({}, seeded(seed)), {}));
const top = a => a[a.length - 1];

// A hand-built position. cols: up to seven columns of ids, bottom card first; cells: ids; found: foundation
// heights by house. Every card not named is parked in the eighth column under an Ace (nothing builds on an Ace).
function fixture(cols, cells = [], found = [0, 0, 0, 0]) {
  const t = range(8).map(c => (cols[c] || []).map(kOf)), cl = range(4).map(j => cells[j] ? kOf(cells[j]) : -1);
  const f = found.map((n, q) => range(n).map(i => q * 13 + i));
  const named = [...t.flat(), ...cl.filter(k => k >= 0), ...f.flat()], used = new Set(named);
  assert.equal(used.size, named.length, 'fixture names a card twice');
  const rest = range(52).filter(k => !used.has(k));
  if (rest.length) {
    assert.equal(t[7].length, 0, 'the eighth column is the parking column');
    const ace = rest.find(k => val(k) === 1);
    assert.ok(ace !== undefined, 'fixture needs a spare Ace to cap the parking column');
    rest.splice(rest.indexOf(ace), 1); rest.push(ace); t[7] = rest;
  }
  const s = { t, cells: cl, f, moves: 0 };
  assert.ok(F.check(s), 'fixture must be a valid save');
  return freeze(s);
}

// The rules of the brief, written out independently of the engine.
const fits = (a, b) => red(a) !== red(b) && val(a) + 1 === val(b);
const isRun = (col, i) => i >= 0 && i < col.length && range(col.length - 1 - i).every(j => fits(col[i + j + 1], col[i + j]));
function oracle(s, sel) {
  const lead = sel.p[0] === 'c' ? s.cells[+sel.p.slice(1)] : s.t[+sel.p.slice(1)][sel.i], out = [];
  const freeCells = s.cells.filter(k => k < 0).length;
  s.t.forEach((col, c) => {
    if ('t' + c === sel.p) return;
    const helpers = s.t.filter((x, j) => !x.length && j !== c).length; // the source still holds its cards, so it is never empty here
    if ((!col.length || fits(lead, top(col))) && sel.n <= (freeCells + 1) * 2 ** helpers) out.push('t' + c);
  });
  if (sel.n === 1 && sel.p[0] === 't') s.cells.forEach((k, j) => { if (k < 0) out.push('c' + j); });
  if (sel.n === 1 && s.f[suit(lead)].length === val(lead) - 1) out.push('f' + suit(lead));
  return out;
}
const notCell = d => d[0] !== 'c';

test('deal: all 52 face up in eight columns of 7,7,7,7,6,6,6,6, four empty cells and foundations, no stock or waste', () => {
  const st = F.start({}, seeded(7)), s = fresh(7);
  assert.deepEqual(s.t.map(c => c.length), [7, 7, 7, 7, 6, 6, 6, 6]);
  assert.deepEqual(s.cells, [-1, -1, -1, -1]);
  assert.deepEqual(s.f, [[], [], [], []]);
  assert.ok(!('stock' in s) && !('waste' in s));
  assert.equal(F.act(s, 'stock'), null); assert.equal(F.act(s, 'waste'), null);
  all52(s); assert.ok(F.check(s)); assert.equal(F.won(s), false); assert.equal(F.over(s), null);
  st.order.forEach((k, i) => assert.equal(s.t[i % 8][Math.floor(i / 8)], k)); // dealt in rounds
  const v = F.view(s, 1024, { index: 'auto' });
  assert.equal(v.cards.length, 52);
  assert.ok(v.cards.every(c => c.up === 1 && c.k === c.n && c.k >= 0)); // every card is face up
  assert.deepEqual(v.spots.map(x => x.id).sort(), ['c0', 'c1', 'c2', 'c3', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']);
});

test('shuffle is a permutation, varies with the generator, and a restart repeats the deal', () => {
  const st = F.start({}, seeded(1)), other = F.start({}, seeded(2));
  assert.deepEqual([...st.order].sort((x, y) => x - y), range(52));
  assert.notDeepEqual(st.order, other.order);
  assert.deepEqual(F.deal(st, {}), F.deal(st, {}));
});

test('tableau builds down in alternating colors only', () => {
  const s = fixture([['7D'], ['8S'], ['8C'], ['8H'], ['8D'], ['9S'], ['6C']]);
  const sel = F.pick(s, 't0', 0), d = F.dests(s, sel);
  assert.ok(d.includes('t1') && d.includes('t2'));          // red Seven on either dark Eight
  for (const no of ['t3', 't4', 't5', 't6', 't7']) {        // same color, two ranks up, ascending, the parking Ace
    assert.ok(!d.includes(no), no);
    assert.equal(F.move(s, sel, no), null);
  }
  const z = F.move(s, sel, 't1');
  assert.equal(ids(z.t[1]), '8S 7D'); assert.equal(z.t[0].length, 0); assert.equal(z.moves, 1); all52(z);
  assert.equal(F.pick(z, 't1', 0).n, 2);                    // 8S 7D is now a run
  const mixed = fixture([['9C', '8S', '7D'], ['9H', '8D', '7C'], ['KS', 'KD']]);
  assert.equal(F.pick(mixed, 't0', 0), null);               // 9C 8S: same color, not a run
  assert.equal(F.pick(mixed, 't0', 1).n, 2);
  assert.equal(F.pick(mixed, 't1', 0), null);               // 9H 8D: same color
  assert.equal(F.pick(mixed, 't2', 0), null);               // equal ranks
  assert.equal(F.pick(mixed, 't2', 1).n, 1);
  assert.equal(F.pick(mixed, 't2', 2), null); assert.equal(F.pick(mixed, 't2', -1), null);
});

test('any exposed card or run may occupy an empty column, Kings and others alike', () => {
  const s = fixture([['QS', 'KH'], ['9C', '5D'], ['3C', '2H'], ['4S']], ['6C']);
  for (const [p, i] of [['t0', 1], ['t1', 1], ['t2', 0], ['t3', 0], ['t7', s.t[7].length - 1], ['c0', 0]]) {
    const sel = F.pick(s, p, i), d = F.dests(s, sel);
    for (const e of ['t4', 't5', 't6']) assert.ok(d.includes(e), p + ' to ' + e);
    const z = F.move(s, sel, 't5');
    assert.ok(z); all52(z); assert.equal(z.t[5].length, sel.n);
  }
});

test('free cells hold exactly one card each; runs and cell cards cannot enter a cell', () => {
  let s = fixture([['9S', '5D'], ['JC', '10H'], ['4S', '3D'], ['KC'], ['KD'], ['KH'], ['KS']]);
  assert.deepEqual(F.dests(s, F.pick(s, 't0', 1)).filter(d => d[0] === 'c'), ['c0', 'c1', 'c2', 'c3']);
  s = freeze(F.move(s, F.pick(s, 't0', 1), 'c0'));
  assert.equal(cid(s.cells[0]), '5D'); assert.equal(ids(s.t[0]), '9S');
  const sel = F.pick(s, 't0', 0), before = JSON.stringify(s);
  assert.deepEqual(F.dests(s, sel).filter(d => d[0] === 'c'), ['c1', 'c2', 'c3']); // the occupied cell is closed
  assert.equal(F.move(s, sel, 'c0'), null); assert.equal(JSON.stringify(s), before);
  assert.equal(F.pick(s, 'c1', 0), null);                                           // nothing to pick in an empty cell
  const two = F.pick(s, 't1', 0);
  assert.equal(two.n, 2);
  assert.deepEqual(F.dests(s, two).filter(d => d[0] === 'c'), []);                 // a run never enters a cell
  assert.equal(F.move(s, two, 'c1'), null);
  for (const [c, j] of [[0, 1], [1, 2], [2, 3]]) s = freeze(F.move(s, F.pick(s, 't' + c, s.t[c].length - 1), 'c' + j));
  assert.deepEqual(s.cells.map(cid), ['5D', '9S', '10H', '3D']);
  assert.deepEqual(F.dests(s, F.pick(s, 't2', 0)).filter(d => d[0] === 'c'), []);  // all four cells taken
  const back = F.move(s, F.pick(s, 'c3', 0), 't2');                                 // a cell card returns to the tableau
  assert.equal(ids(back.t[2]), '4S 3D'); assert.equal(back.cells[3], -1); all52(back);
});

test('foundations build Ace to King by house, and the foundation index is the suit index', () => {
  let s = fixture([['2H', 'AH'], ['2D', 'AD'], ['AC'], ['2S'], ['3H']]);
  const want = { t0: 'f0', t1: 'f1', t2: 'f3', t7: 'f2' }; // Paws, Fish, Boxes, and the parked Ace of Moons
  for (const [p, f] of Object.entries(want)) {
    const sel = F.pick(s, p, s.t[+p.slice(1)].length - 1);
    assert.deepEqual(F.dests(s, sel).filter(d => d[0] === 'f'), [f]);
    for (const no of ['f0', 'f1', 'f2', 'f3'].filter(x => x !== f)) assert.equal(F.move(s, sel, no), null);
  }
  assert.deepEqual(F.dests(s, F.pick(s, 't3', 0)).filter(d => d[0] === 'f'), []); // 2S before AS
  assert.equal(F.quick(s, 't3', 0), null);
  s = freeze(F.quick(s, 't0', 1));
  assert.equal(ids(s.f[0]), 'AH'); assert.deepEqual(s.ev, [['found', kOf('AH')]]);
  assert.deepEqual(F.dests(s, F.pick(s, 't4', 0)).filter(d => d[0] === 'f'), []); // 3H cannot skip the Two
  s = freeze(F.quick(s, 't0', 0));
  assert.equal(ids(s.f[0]), 'AH 2H');
  s = freeze(F.quick(s, 't4', 0));
  assert.equal(ids(s.f[0]), 'AH 2H 3H');
  s = freeze(F.quick(s, 't1', 1));
  assert.equal(ids(s.f[1]), 'AD');
  const two = F.pick(s, 't1', 0);
  assert.deepEqual(F.dests(s, two).filter(d => d[0] === 'f'), ['f1']);
  assert.equal(F.move(s, two, 'f0'), null);                                         // Two of Fish never lands on Paws
  all52(s); assert.ok(F.check(s));
});

// One long alternating run: Kings and odd ranks in Moons, even ranks in Paws.
const RUN = range(13).map(i => RANKS[12 - i] + ((13 - i) % 2 ? 'S' : 'H'));
const onto = n => RANKS[n] + (n % 2 ? 'D' : 'C');           // a legal base for the run that starts at rank n
const COLFILL = ['2S', '4S', '6S', '8S'], CELLFILL = ['3H', '5H', '7H', '9H']; // never a base for any card of RUN
// freeCells free cells and `helpers` empty columns; t1 carries the base for a run of n1, t2 the base for a run of n2.
function capFixture(freeCells, helpers, n1, n2) {
  const cols = [RUN, n1 <= 12 ? [onto(n1)] : ['10S'], n2 <= 12 ? [onto(n2)] : ['QS']];
  for (let c = 0; c < 4 - helpers; c++) cols.push([COLFILL[c]]);
  return fixture(cols, CELLFILL.slice(0, 4 - freeCells));
}

test('run capacity is (empty cells + 1) * 2^(empty helper columns): n == capacity moves, n == capacity + 1 is rejected', () => {
  for (let freeCells = 0; freeCells <= 4; freeCells++) for (let helpers = 0; helpers <= 2; helpers++) {
    const cap = (freeCells + 1) * 2 ** helpers, label = freeCells + ' cells, ' + helpers + ' helpers';
    if (cap > 12) continue; // the run is thirteen cards long
    const s = capFixture(freeCells, helpers, cap, cap + 1), before = JSON.stringify(s);
    assert.equal(s.t.filter(c => !c.length).length, helpers, label);
    assert.equal(F.capacity(s, 't1'), cap, label);
    const ok = F.pick(s, 't0', 13 - cap);
    assert.equal(ok.n, cap);
    assert.ok(F.dests(s, ok).includes('t1'), label + ': a run of ' + cap + ' must move');
    const z = F.move(s, ok, 't1');
    assert.equal(ids(z.t[1]), [onto(cap), ...RUN.slice(13 - cap)].join(' '), label); // order kept
    assert.equal(z.t[0].length, 13 - cap); assert.equal(z.moves, 1); all52(z); assert.ok(F.check(z));
    if (cap + 1 <= 12) {
      const over = F.pick(s, 't0', 12 - cap);
      assert.equal(over.n, cap + 1);
      assert.ok(fits(kOf(RUN[12 - cap]), top(s.t[2])), 'the base is right, only the length is wrong');
      assert.ok(!F.dests(s, over).includes('t2'), label + ': a run of ' + (cap + 1) + ' must not move');
      assert.equal(F.move(s, over, 't2'), null);
    }
    assert.equal(JSON.stringify(s), before);
  }
});

test('an empty destination is not a helper column', () => {
  for (let freeCells = 0; freeCells <= 4; freeCells++) for (let helpers = 1; helpers <= 2; helpers++) {
    const toEmpty = (freeCells + 1) * 2 ** (helpers - 1), toBase = toEmpty * 2, label = freeCells + ' cells, ' + helpers + ' empty';
    const s = capFixture(freeCells, helpers, Math.min(toBase, 12), 13), before = JSON.stringify(s), empty = 't' + s.t.findIndex(c => !c.length);
    assert.equal(F.capacity(s, empty), toEmpty, label);
    const ok = F.pick(s, 't0', 13 - toEmpty), over = F.pick(s, 't0', 12 - toEmpty);
    assert.ok(F.dests(s, ok).includes(empty), label + ': ' + toEmpty + ' cards fit an empty column');
    assert.equal(ids(F.move(s, ok, empty).t[+empty.slice(1)]), RUN.slice(13 - toEmpty).join(' '));
    assert.ok(!F.dests(s, over).includes(empty), label + ': ' + (toEmpty + 1) + ' cards do not');
    assert.equal(F.move(s, over, empty), null);
    if (toBase <= 12) assert.ok(F.dests(s, F.pick(s, 't0', 13 - toBase)).includes('t1'), label + ': the same run of ' + toBase + ' reaches an occupied column');
    assert.equal(JSON.stringify(s), before);
  }
});

test('full cell area: only single cards move, and the cells reject', () => {
  const s = capFixture(0, 0, 1, 2), before = JSON.stringify(s);
  assert.ok(s.cells.every(k => k >= 0)); assert.ok(s.t.every(c => c.length));
  assert.equal(F.capacity(s, 't1'), 1);
  const one = F.pick(s, 't0', 12), two = F.pick(s, 't0', 11);
  assert.deepEqual([one.n, two.n], [1, 2]);
  assert.deepEqual(F.dests(s, one), ['t1', 'f2']);          // Ace of Moons: onto the red Two or home, never a cell
  assert.deepEqual(F.dests(s, two), []);
  for (const d of ['c0', 'c1', 'c2', 'c3']) assert.equal(F.move(s, one, d), null);
  assert.equal(F.move(s, two, 't2'), null);
  for (let c = 0; c < 8; c++) for (let i = 0; i < s.t[c].length; i++) { // nowhere on the table does a longer run move
    const sel = F.pick(s, 't' + c, i);
    if (sel && sel.n > 1) assert.deepEqual(F.dests(s, sel), [], 't' + c + ':' + i);
    if (sel) assert.ok(F.dests(s, sel).every(notCell));
  }
  assert.deepEqual(F.dests(s, F.pick(s, 'c0', 0)).filter(d => d[0] === 'c'), []);
  assert.equal(JSON.stringify(s), before);
});

test('the source column is not counted as free before the move', () => {
  // 3S 2H is the whole of t0. Moving it would empty t0, but until then t0 is no helper.
  const tight = fixture([['3S', '2H'], ['4D'], ['2S'], ['4S'], ['6S'], ['8S'], ['10S']], CELLFILL);
  const sel = F.pick(tight, 't0', 0), before = JSON.stringify(tight);
  assert.equal(sel.n, 2); assert.equal(F.capacity(tight, 't1'), 1);
  assert.ok(!F.dests(tight, sel).includes('t1'));
  assert.equal(F.move(tight, sel, 't1'), null); assert.equal(JSON.stringify(tight), before);
  // One free cell is enough.
  const cell = fixture([['3S', '2H'], ['4D'], ['2S'], ['4S'], ['6S'], ['8S'], ['10S']], CELLFILL.slice(0, 3));
  assert.equal(ids(F.move(cell, F.pick(cell, 't0', 0), 't1').t[1]), '4D 3S 2H');
  // A real empty helper column is enough too, but the same empty column as the destination is not.
  const helper = fixture([['3S', '2H'], ['4D'], ['2S'], ['4S'], ['6S'], ['8S']], CELLFILL);
  assert.deepEqual(F.dests(helper, F.pick(helper, 't0', 0)), ['t1']);
  assert.equal(F.move(helper, F.pick(helper, 't0', 0), 't6'), null);
  assert.ok(F.dests(helper, F.pick(helper, 't0', 1)).includes('t6'));
});

test('win needs all 52 on the foundations', () => {
  let s = fixture([['KH'], ['KD'], ['KS']], ['KC'], [12, 12, 12, 12]);
  assert.equal(F.won(s), false); assert.equal(F.over(s), null);
  const order = [['t0', 'f0'], ['t1', 'f1'], ['t2', 'f2'], ['c0', 'f3']];
  order.forEach(([p, f], n) => {
    s = freeze(F.move(s, F.pick(s, p, 0), f));
    assert.equal(F.won(s), n === 3); assert.equal(F.over(s), n === 3 ? 'won' : null);
    assert.deepEqual(s.ev, [['house', kOf('K' + 'HDSC'[n])]]);
  });
  assert.deepEqual(s.f.map(a => a.length), [13, 13, 13, 13]); assert.equal(s.f.flat().length, 52);
  assert.ok(s.t.every(c => !c.length) && s.cells.every(k => k < 0));
  assert.ok(F.check(s)); assert.equal(F.plan(s), null);
  assert.deepEqual(F.hint(s), { none: 1, dead: 1 });
});

// Replay a plan step by step; every step must be a legal move.
function runPlan(s, plan) {
  let z = s;
  for (const [kind, sel, d] of plan) {
    assert.equal(kind, 'move'); assert.equal(d[0], 'f');
    const next = F.move(freeze(z), sel, d);
    assert.ok(next, 'plan step must be legal');
    all52(next); z = next;
  }
  return z;
}

test('plan: a verified finish plays out to a win, from columns and from cells', () => {
  const s = fixture([['KH'], ['KD'], ['KS']], ['KC'], [12, 12, 12, 12]);
  const plan = F.plan(s);
  assert.equal(plan.length, 4); assert.equal(F.won(runPlan(s, plan)), true);
  const ordered = fixture(['H', 'D', 'S', 'C'].map(q => [...RANKS].reverse().map(r => r + q)));
  const full = F.plan(ordered);
  assert.equal(full.length, 52);
  const end = runPlan(ordered, full);
  assert.equal(F.won(end), true); assert.equal(end.moves, 52);
});

test('plan: every position that foundation moves alone can finish gets a plan, and each plan really wins', () => {
  for (let seed = 1; seed <= 60; seed++) {
    // Un-play from a won table: lift the top card of a foundation onto any column or an empty cell.
    const r = seeded(seed), s = { t: range(8).map(() => []), cells: [-1, -1, -1, -1], f: range(4).map(q => range(13).map(i => q * 13 + i)), moves: 0 };
    for (let n = 5 + r(47); n > 0; n--) {
      const live = range(4).filter(x => s.f[x].length);
      if (!live.length) break;
      const k = s.f[live[r(live.length)]].pop(), cell = s.cells.indexOf(-1);
      if (cell >= 0 && r(5) === 0) s.cells[cell] = k; else s.t[r(8)].push(k);
    }
    assert.ok(F.check(s)); freeze(s);
    const plan = F.plan(s);
    assert.ok(plan, 'seed ' + seed + ': a foundation-only finish exists');
    assert.equal(plan.length, 52 - s.f.flat().length);
    assert.equal(F.won(runPlan(s, plan)), true, 'seed ' + seed);
  }
});

test('plan: no finish is offered when a card is buried, on a fresh deal, or mid-game', () => {
  const buried = fixture([['AH', '2H'], ['KH', 'QH', 'JH', '10H', '9H', '8H', '7H', '6H', '5H', '4H', '3H'], ...['D', 'S', 'C'].map(q => [...RANKS].reverse().map(r => r + q))]);
  assert.equal(F.plan(buried), null); // the Ace of Paws lies under the Two
  for (let seed = 1; seed <= 150; seed++) {
    let s = fresh(seed);
    const r = seeded(seed + 1000);
    for (let n = 0; n < 40; n++) {
      const plan = F.plan(s);
      if (plan) assert.equal(F.won(runPlan(s, plan)), true, 'seed ' + seed + ' step ' + n);
      const h = F.hint(s);
      if (!h.p) break;
      s = freeze(F.move(s, F.pick(s, h.p, h.i), h.to));
      if (r(4) === 0) { const c = r(8); if (s.t[c].length) { const sel = F.pick(s, 't' + c, s.t[c].length - 1), d = F.dests(s, sel); if (d.length) s = freeze(F.move(s, sel, d[r(d.length)])); } }
    }
  }
});

test('rejected moves leave the state untouched', () => {
  const s = fixture([['9C', '8H', '7C'], ['9D'], ['8S'], ['KS'], ['KD'], ['KH'], ['KC']], ['QS', 'QC', 'QD', 'QH']), before = JSON.stringify(s);
  const run = F.pick(s, 't0', 1), one = F.pick(s, 't0', 2);
  assert.equal(F.move(s, run, 't1'), null);                 // 8H on 9D: same color
  assert.equal(F.move(s, run, 't2'), null);                 // 8H on 8S: not one rank down
  assert.equal(F.move(s, one, 't1'), null);                 // 7C on 9D: two ranks apart
  assert.equal(F.move(s, one, 'c0'), null);                 // occupied cell
  assert.equal(F.move(s, one, 'f3'), null);                 // Seven of Boxes on an empty foundation
  assert.equal(F.move(s, one, 't0'), null);                 // onto itself
  assert.equal(F.move(s, { p: 't0', i: 0, n: 3 }, 't1'), null); // 9C 8H 7C is a run, but 9C does not fit 9D
  assert.equal(F.move(s, { p: 't0', i: 7, n: 1 }, 't1'), null); // no such card
  assert.equal(F.move(s, F.pick(s, 'c0', 0), 'c0'), null);
  assert.equal(F.quick(s, 't0', 2), null); assert.equal(F.quick(s, 't0', 1), null); assert.equal(F.quick(s, 'c1', 0), null);
  assert.equal(F.act(s, 't0', 2), null);
  assert.equal(F.pick(s, 'f0', 0), null);
  assert.equal(JSON.stringify(s), before);
});

// Regression: move() takes the run's size from the rules, never from the caller. A selection whose n is too small
// must not reach a cell (cards would be lost) or slip past the capacity limit.
test('a selection that understates its run is refused: no lost cards, no capacity bypass', () => {
  const s = fixture([['3S', '2H'], ['4D'], ['2S'], ['4S'], ['6S'], ['8S'], ['10S']], CELLFILL.slice(0, 3));
  assert.equal(F.pick(s, 't0', 0).n, 2);
  const lost = F.move(s, { p: 't0', i: 0, n: 1 }, 'c3'); // 3S 2H is a run of two, so it cannot enter a cell
  if (lost) { all52(lost); assert.ok(F.check(lost), 'a move must return a valid table'); }
  assert.equal(lost, null);
  const tight = fixture([['3S', '2H'], ['4D'], ['2S'], ['4S'], ['6S'], ['8S'], ['10S']], CELLFILL);
  assert.equal(F.capacity(tight, 't1'), 1);
  assert.equal(F.move(tight, { p: 't0', i: 0, n: 1 }, 't1'), null); // two cards with room for one
});

const anyMove = s => s.cells.some((k, j) => k >= 0 && F.dests(s, F.pick(s, 'c' + j, 0)).length)
  || s.t.some((col, c) => col.some((_, i) => { const sel = F.pick(s, 't' + c, i); return sel && F.dests(s, sel).length; }));

test('hints are legal moves, or say plainly that nothing is left', () => {
  for (let seed = 1; seed <= 60; seed++) {
    let s = fresh(seed);
    for (let n = 0; n < 60; n++) {
      const h = F.hint(s);
      if (h.none) { assert.equal(h.dead, anyMove(s) ? 0 : 1); break; }
      const sel = F.pick(s, h.p, h.i);
      assert.ok(sel, 'hint names a pickable card'); assert.ok(F.dests(s, sel).includes(h.to));
      assert.equal(h.k, h.p[0] === 'c' ? s.cells[+h.p.slice(1)] : s.t[+h.p.slice(1)][h.i]);
      s = freeze(F.move(s, sel, h.to));
      assert.ok(s);
    }
  }
});

test('random playouts: every card exactly once after every move, legal moves match the rules, exact undo', () => {
  let moved = 0, runs = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const r = seeded(seed), s0 = fresh(seed);
    let s = s0;
    const hist = [];
    for (let n = 0; n < 160; n++) {
      const moves = [];
      const add = (p, i) => {
        const sel = F.pick(s, p, i);
        if (p[0] === 't') assert.equal(!!sel, isRun(s.t[+p.slice(1)], i), 'pick ' + p + ':' + i + ' seed ' + seed);
        if (!sel) return;
        if (p[0] === 't') assert.equal(sel.n, s.t[+p.slice(1)].length - i);
        const d = F.dests(s, sel);
        assert.deepEqual([...d.filter(x => p[0] === 't' || notCell(x))].sort(), oracle(s, sel).sort(), 'dests ' + p + ':' + i + ' seed ' + seed + ' step ' + n);
        for (const x of d) moves.push([sel, x]);
        const bad = ['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7', 'c0', 'c1', 'c2', 'c3', 'f0', 'f1', 'f2', 'f3'].filter(x => !d.includes(x));
        if (bad.length) assert.equal(F.move(s, sel, bad[r(bad.length)]), null); // an illegal destination is refused
      };
      s.cells.forEach((k, j) => add('c' + j, 0));
      s.t.forEach((col, c) => { for (let i = 0; i < col.length; i++) add('t' + c, i); });
      if (!moves.length) break;
      const [sel, d] = moves[r(moves.length)], before = JSON.stringify(s), z = F.move(s, sel, d);
      assert.ok(z, 'legal move must succeed');
      assert.equal(JSON.stringify(s), before);
      all52(z); assert.ok(F.check(z), 'structure after move ' + n + ' seed ' + seed);
      assert.equal(z.moves, s.moves + 1);
      assert.ok(z.cells.every(k => k === -1 || (Number.isInteger(k) && k >= 0 && k < 52)));
      z.f.forEach((a, q) => a.forEach((k, i) => { assert.equal(suit(k), q); assert.equal(val(k), i + 1); }));
      moved++; if (sel.n > 1) runs++;
      hist.push(strip(s)); s = freeze(z);
    }
    let back = strip(s);
    while (hist.length) back = hist.pop();
    assert.deepEqual(back, strip(s0));
  }
  assert.ok(moved > 3000 && runs > 20, 'the playouts exercised single cards and runs (' + moved + ', ' + runs + ')');
});

test('stale or damaged saves are rejected', () => {
  const s = F.deal(F.start({}, seeded(9)), {});
  assert.ok(F.check(s));
  assert.equal(F.check({ ...s, t: [s.t[0].slice(1), ...s.t.slice(1)] }), false);              // a card is missing
  assert.equal(F.check({ ...s, cells: [s.t[0][0], -1, -1, -1] }), false);                       // a card twice
  assert.equal(F.check({ ...s, t: s.t.slice(0, 7).concat([[]]), cells: [...s.t[7].slice(0, 4)], f: [s.t[7].slice(4), [], [], []] }), false); // foundation out of order
  assert.equal(F.check({ ...s, cells: [-1, -1, -1] }), false);
  assert.equal(F.check({ ...s, t: [...s.t.slice(0, 6), [...s.t[6], ...s.t[7]]] }), false);     // seven columns
  assert.equal(F.check({ ...s, t: [[52, ...s.t[0].slice(1)], ...s.t.slice(1)] }), false);
  assert.equal(F.check({}), false); assert.equal(F.check(null), false);
});
