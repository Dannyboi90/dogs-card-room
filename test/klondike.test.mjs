import test from 'node:test';
import assert from 'node:assert/strict';
import K from '../src/js/games/klondike.js';
import { kOf, cid, seeded, range, val, red } from '../src/js/cards.js';

const ids = a => a.map(cid).join(' ');
const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.stock, ...s.waste, ...s.f.flat(), ...s.t.flat()].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));

// A hand-built position: stock in next-to-draw order, optional tableau and foundations.
function fixture(draw, next, t = [[], [], [], [], [], [], []], f = [[], [], [], []], up) {
  const used = new Set([...next, ...t.flat(), ...f.flat()].map(kOf));
  const rest = range(52).filter(k => !used.has(k));
  const cols = t.map(c => c.map(kOf));
  if (!cols[6].length) { const ace = rest.find(k => val(k) === 1); rest.splice(rest.indexOf(ace), 1); rest.push(ace); } // an inert Ace tops the parking column
  cols[6] = [...rest, ...cols[6]]; // every unused card is parked face down in the last column
  return { draw, t: cols, up: up || cols.map((c, i) => i === 6 ? (t[6].length || 1) : c.length), f: f.map(a => a.map(kOf)), stock: next.map(kOf).reverse(), waste: [], fan: 0, moves: 0, passes: 0 };
}

test('initial deal: 28 tableau, 21 hidden, 7 visible, 24 stock, empty waste and foundations', () => {
  const s = K.deal(K.start({}, seeded(7)), { draw: 1 });
  assert.deepEqual(s.t.map(c => c.length), [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(s.t.flat().length, 28);
  assert.equal(s.t.reduce((n, c, i) => n + c.length - s.up[i], 0), 21);
  assert.equal(s.up.reduce((a, b) => a + b), 7);
  assert.equal(s.stock.length, 24);
  assert.equal(s.waste.length, 0);
  assert.ok(s.f.every(a => !a.length));
  all52(s); assert.ok(K.check(s));
});

test('deal is in rounds and restart repeats the same order', () => {
  const st = K.start({}, seeded(3)), a = K.deal(st, { draw: 1 }), b = K.deal(st, { draw: 3 });
  assert.equal(a.t[0][0], st.order[0]); assert.equal(a.t[1][0], st.order[1]); assert.equal(a.t[1][1], st.order[7]);
  assert.equal(a.stock[a.stock.length - 1], st.order[28]);
  assert.deepEqual(a.t, b.t); assert.deepEqual(a.stock, b.stock);
});

test('shuffle is a permutation and varies', () => {
  const a = K.start({}, seeded(1)).order, b = K.start({}, seeded(2)).order;
  assert.deepEqual([...a].sort((x, y) => x - y), range(52));
  assert.notDeepEqual(a, b);
});

test('the brief’s Draw 3 waste example, with undo back to the start', () => {
  // 2S can go on 3D only via tableau: give 3D a legal home (a dark Four) so it can leave the waste.
  const s0 = fixture(3, ['AH', '2S', '3D', '4C', '5H', '6S', '7D', '8C'], [['4S'], [], [], [], [], [], []]);
  const hist = [];
  const step = (s, fn) => { hist.push(strip(s)); const z = fn(s); assert.ok(z && !z.rej); all52(z); assert.ok(K.check(z)); return z; };
  let s = step(s0, x => K.act(x, 'stock'));
  assert.equal(ids(s.waste), 'AH 2S 3D'); // one Draw 3 exposes 3D
  s = step(s, x => K.move(x, K.pick(x, 'waste', 2), 't0')); // 3D leaves the waste
  assert.equal(cid(s.waste.at(-1)), '2S'); // 2S becomes playable
  assert.ok(K.pick(s, 'waste', s.waste.length - 1)); assert.equal(K.pick(s, 'waste', 0), null);
  s = step(s, x => K.act(x, 'stock'));
  assert.equal(cid(s.waste.at(-1)), '6S');
  s = step(s, x => K.act(x, 'stock')); // the final packet of two
  assert.equal(cid(s.waste.at(-1)), '8C'); assert.equal(s.stock.length, 0); assert.equal(s.fan, 2);
  s = step(s, x => K.act(x, 'stock')); // explicit recycle: no shuffle, no draw
  assert.equal(s.waste.length, 0); assert.equal(ids([...s.stock].reverse()), 'AH 2S 4C 5H 6S 7D 8C'); assert.equal(s.passes, 1);
  s = step(s, x => K.act(x, 'stock'));
  assert.equal(cid(s.waste.at(-1)), '4C'); // 3D is absent, so the packet ends on 4C
  while (hist.length) s = hist.pop(); // undo each action
  assert.deepEqual(strip(s), strip(s0));
});

test('one-card final packet in Draw 3, and the same fixture in Draw 1', () => {
  let s = fixture(3, ['AH', '2S', '3D', '4C']);
  s = K.act(s, 'stock'); s = K.act(s, 'stock');
  assert.equal(ids(s.waste), 'AH 2S 3D 4C'); assert.equal(s.fan, 1);
  let d = fixture(1, ['AH', '2S', '3D', '4C', '5H', '6S', '7D', '8C'], [['4S'], [], [], [], [], [], []]);
  for (const want of ['AH', '2S', '3D']) { d = K.act(d, 'stock'); assert.equal(cid(d.waste.at(-1)), want); }
  d = K.move(d, K.pick(d, 'waste', 2), 't0');
  assert.equal(cid(d.waste.at(-1)), '2S');
  for (let i = 0; i < 5; i++) d = K.act(d, 'stock');
  assert.equal(cid(d.waste.at(-1)), '8C');
  d = K.act(d, 'stock'); assert.equal(d.waste.length, 0); d = K.act(d, 'stock');
  assert.equal(cid(d.waste.at(-1)), 'AH');
});

test('recycling is disabled when stock and waste are both empty', () => {
  assert.equal(K.act(fixture(1, []), 'stock'), null);
});

test('house rule: red Seven of Fish goes on a dark Eight of Moons or Boxes, never on an Eight of Paws', () => {
  const s = fixture(1, [], [['7D'], ['8S'], ['8C'], ['8H'], [], [], []]);
  const d = K.dests(s, K.pick(s, 't0', 0));
  assert.ok(d.includes('t1') && d.includes('t2')); assert.ok(!d.includes('t3'));
  assert.equal(K.move(s, K.pick(s, 't0', 0), 't3'), null);
});

test('runs move as a unit; only a King or a King-led run fills an empty column', () => {
  const s = fixture(1, [], [['KS', 'QH', 'JS'], ['QD'], [], ['KD'], [], [], []]);
  assert.equal(K.pick(s, 't0', 1).n, 2);
  assert.deepEqual(K.dests(s, K.pick(s, 't0', 1)), []); // QH JS: no black King free, and no empty column for a Queen
  assert.deepEqual(K.dests(s, K.pick(s, 't0', 2)), ['t1']); // JS onto QD
  assert.ok(K.dests(s, K.pick(s, 't0', 0)).includes('t2')); // King-led run to the empty column
  const z = K.move(s, K.pick(s, 't0', 0), 't2');
  assert.deepEqual(ids(z.t[2]), 'KS QH JS'); assert.equal(z.up[2], 3); assert.equal(z.t[0].length, 0);
  assert.equal(K.pick(s, 't6', 0), null); // face-down cards cannot be picked
});

test('auto-reveal belongs to the move, and rejected moves leave the state untouched', () => {
  const s = fixture(1, [], [['9C'], ['8H'], [], [], [], [], ['2C', '8D']], undefined, [1, 1, 0, 0, 0, 0, 1]);
  const before = JSON.stringify(s);
  assert.equal(K.move(s, K.pick(s, 't6', s.t[6].length - 1), 't1'), null);
  assert.equal(JSON.stringify(s), before);
  const z = K.move(s, K.pick(s, 't6', s.t[6].length - 1), 't0');
  assert.equal(z.up[6], 1); assert.deepEqual(z.ev.map(e => e[0]), ['slide', 'flip']);
  assert.equal(JSON.stringify(s), before); // the previous state is the undo step, flip included
});

test('foundations build Ace to King by house and can return a card', () => {
  let s = fixture(1, ['AH', '2H', 'AD'], [['3S'], [], [], [], [], [], []]);
  s = K.act(s, 'stock'); s = K.quick(s, 'waste', 0);
  assert.equal(ids(s.f[0]), 'AH');
  s = K.act(s, 'stock'); s = K.quick(s, 'waste', 0);
  assert.equal(ids(s.f[0]), 'AH 2H');
  s = K.act(s, 'stock');
  assert.deepEqual(K.dests(s, K.pick(s, 'waste', 0)), ['f1']); // Ace of Fish only to the Fish foundation
  const back = K.move(s, K.pick(s, 'f0', 1), 't0'); // 2H returns onto 3S
  assert.equal(ids(back.t[0]), '3S 2H'); assert.equal(ids(back.f[0]), 'AH');
});

test('win needs all four full foundations; the verified finish plays out', () => {
  const f = ['H', 'D', 'S', 'C'].map(q => ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'].map(r => r + q));
  let s = { draw: 1, t: [['KH'], ['KD'], ['KS'], ['KC'], [], [], []].map(c => c.map(kOf)), up: [1, 1, 1, 1, 0, 0, 0], f: f.map(a => a.map(kOf)), stock: [], waste: [], fan: 0, moves: 0, passes: 0 };
  assert.ok(K.check(s)); assert.equal(K.won(s), false);
  const plan = K.plan(s);
  assert.equal(plan.length, 4);
  for (const [, sel, d] of plan) s = K.move(s, sel, d);
  assert.equal(K.won(s), true); assert.equal(K.over(s), 'won');
  assert.equal(K.plan(K.deal(K.start({}, seeded(5)), { draw: 1 })), null); // hidden cards: no finish offered
});

test('hints use visible cards only and tell a dead end from no useful move', () => {
  const s = K.deal(K.start({}, seeded(11)), { draw: 3 });
  const h = K.hint(s);
  assert.ok(h.why || h.none);
  if (h.p && h.p[0] === 't') assert.ok(h.i >= s.t[+h.p.slice(1)].length - s.up[+h.p.slice(1)]);
  const park = (tops, x) => { const used = new Set([...tops.flat(), x].map(kOf)); return [...range(52).filter(k => !used.has(k)), kOf(x)]; };
  const base = { draw: 1, up: [1, 1, 0, 0, 0, 0, 1], f: [[], [], [], []], stock: [], waste: [], fan: 0, moves: 0, passes: 0 };
  const dead = { ...base, t: [[kOf('2S')], [kOf('2C')], [], [], [], [], park([['2S'], ['2C']], '9H')] };
  assert.ok(K.check(dead)); assert.deepEqual(K.hint(dead), { none: 1, dead: 1 });
  const idle = { ...base, up: [2, 1, 0, 0, 0, 0, 1], t: [[kOf('KS'), kOf('QH')], [kOf('KC')], [], [], [], [], park([['KS', 'QH'], ['KC']], '9H')] };
  assert.ok(K.check(idle)); assert.deepEqual(K.hint(idle), { none: 1, dead: 0 }); // legal but pointless moves exist
});

test('random playouts keep 52 unique cards, valid structure and exact undo', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed), draw = seed % 2 ? 1 : 3;
    let s = K.deal(K.start({}, r), { draw });
    const hist = [];
    for (let n = 0; n < 150; n++) {
      const moves = [];
      if (s.waste.length) { const sel = K.pick(s, 'waste', s.waste.length - 1); for (const d of K.dests(s, sel)) moves.push(() => K.move(s, sel, d)); }
      s.t.forEach((col, c) => { for (let i = col.length - s.up[c]; i < col.length; i++) { const sel = K.pick(s, 't' + c, i); if (sel) for (const d of K.dests(s, sel)) moves.push(() => K.move(s, sel, d)); } });
      if (s.stock.length || s.waste.length) moves.push(() => K.act(s, 'stock'));
      if (!moves.length) break;
      const z = moves[r(moves.length)]();
      assert.ok(z); hist.push(JSON.stringify(strip(s))); s = z;
      all52(s); assert.ok(K.check(s), 'structure after move ' + n + ' seed ' + seed);
      s.t.forEach((col, c) => { for (let i = col.length - s.up[c]; i < col.length - 1; i++) assert.ok(red(col[i]) !== red(col[i + 1]) && val(col[i]) === val(col[i + 1]) + 1); });
    }
    let back = strip(s);
    while (hist.length) back = JSON.parse(hist.pop());
    assert.deepEqual(back, strip(K.deal(K.start({}, seeded(seed)), { draw })));
  }
});

test('stale or damaged saves are rejected', () => {
  const s = K.deal(K.start({}, seeded(9)), { draw: 1 });
  assert.equal(K.check({ ...s, stock: s.stock.slice(1) }), false);
  assert.equal(K.check({ ...s, waste: [s.stock[0]] }), false);
  assert.equal(K.check({ ...s, draw: 2 }), false);
  assert.equal(K.check({}), false); assert.equal(K.check(null), false);
});
