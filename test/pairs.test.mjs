import test from 'node:test';
import assert from 'node:assert/strict';
import M from '../src/js/games/pairs.js';
import { kOf, seeded, range, val, suit } from '../src/js/cards.js';

const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; delete z.k; return z; };
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = (pairs, seed) => freeze(M.deal(M.start({ pairs }, seeded(seed)), { pairs }));
const tap = (s, j) => M.act(s, 'g' + j);
const taps = (s, ...js) => js.reduce((z, j) => { const n = tap(z, j); assert.ok(n && !n.rej, 'tap ' + j); return freeze(n); }, s);
const counts = a => a.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
const evs = (s, name) => (s.ev || []).filter(e => e[0] === name);

// A hand-built six-pair board.            0     1     2     3     4     5     6     7     8     9     10    11
const board = () => freeze({ P: 6, tiles: ['AH', 'AD', 'AH', 'AD', 'KH', 'QH', 'KH', 'QH', 'JS', 'JS', 'JC', 'JC'].map(kOf), face: [], done: Array(12).fill(0), turns: 0, matched: 0, mis: 0 });

test('boards of 6, 10 or 15 pairs: distinct sampled cards, each exactly twice', () => {
  assert.deepEqual(M.opts.find(o => o.k === 'pairs').v, [6, 10, 15]);
  for (const P of [6, 10, 15]) for (let seed = 1; seed <= 40; seed++) {
    const st = M.start({ pairs: P }, seeded(seed)), s = M.deal(st, { pairs: P });
    assert.equal(s.tiles.length, 2 * P); assert.equal(s.P, P);
    assert.ok(s.tiles.every(k => Number.isInteger(k) && k >= 0 && k < 52));
    const c = counts(s.tiles);
    assert.equal(c.size, P, 'sampled ids are distinct');
    assert.ok([...c.values()].every(n => n === 2), 'each id appears exactly twice');
    assert.deepEqual(s.face, []); assert.deepEqual(s.done, Array(2 * P).fill(0));
    assert.deepEqual([s.turns, s.matched, s.mis], [0, 0, 0]);
    assert.ok(M.check(s)); assert.equal(M.won(s), false); assert.equal(M.over(s), null);
    assert.deepEqual(M.deal(st, { pairs: P }), s); // a restart repeats the board
  }
  for (const o of [{}, { pairs: 7 }, { pairs: '10' }, { pairs: 0 }]) assert.equal(M.start(o, seeded(1)).tiles.length, 12); // anything else is the six-pair board
});

test('smaller boards use only Aces and courts; the fifteen-pair board draws on the whole pack', () => {
  let plain = 0;
  for (let seed = 1; seed <= 60; seed++) {
    for (const P of [6, 10]) assert.ok(fresh(P, seed).tiles.every(k => [1, 11, 12, 13].includes(val(k))), P + ' pairs, seed ' + seed);
    plain += fresh(15, seed).tiles.filter(k => ![1, 11, 12, 13].includes(val(k))).length;
  }
  assert.ok(plain > 0);
});

test('the layout is shuffled: boards differ between generators and pairs do not sit side by side by construction', () => {
  const a = fresh(15, 1).tiles, b = fresh(15, 2).tiles;
  assert.notDeepEqual(a, b);
  const adjacent = range(60).map(seed => fresh(15, seed + 1).tiles).filter(t => range(15).every(i => t[2 * i] === t[2 * i + 1])).length;
  assert.equal(adjacent, 0);
});

test('two tiles match only when rank and house are both identical', () => {
  const s0 = board();
  for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
    if (a === b) continue;
    const z = taps(s0, a, b), same = val(s0.tiles[a]) === val(s0.tiles[b]) && suit(s0.tiles[a]) === suit(s0.tiles[b]);
    assert.equal(z.matched, same ? 1 : 0, a + ' with ' + b);
    assert.equal(z.mis, same ? 0 : 1);
    assert.deepEqual([z.done[a], z.done[b]], same ? [1, 1] : [0, 0]);
    assert.equal(z.done.reduce((x, y) => x + y), same ? 2 : 0);
    assert.equal(z.turns, 1);
    assert.equal(evs(z, 'pair').length, same ? 1 : 0); assert.equal(evs(z, 'win').length, 0);
    assert.ok(M.check(z));
  }
  const rank = taps(s0, 0, 1);   // Ace of Paws with Ace of Fish: same rank, other house
  assert.equal(rank.mis, 1); assert.equal(rank.msg, 'pMismatch'); assert.deepEqual(rank.face, [0, 1]);
  const house = taps(s0, 4, 5);  // King of Paws with Queen of Paws: same house, other rank
  assert.equal(house.mis, 1); assert.equal(house.matched, 0);
  const pair = taps(s0, 0, 2);   // the two Aces of Paws
  assert.equal(pair.matched, 1); assert.equal(pair.msg, 'pMatch'); assert.deepEqual(pair.face, []);
});

test('a tile cannot match itself: tapping the single face-up tile returns null', () => {
  const s = taps(board(), 4), before = JSON.stringify(s);
  assert.deepEqual(s.face, [4]); assert.equal(s.turns, 0); assert.equal(s.msg, 'pFirst');
  assert.equal(tap(s, 4), null);
  assert.equal(JSON.stringify(s), before);
  const z = taps(s, 6); // its real partner still matches
  assert.equal(z.matched, 1); assert.equal(z.turns, 1);
});

test('a third tap during a mismatch first turns the pair back', () => {
  const mis = taps(board(), 0, 1), before = JSON.stringify(mis);
  const other = tap(mis, 5); // a different tile: the pair goes back, then the new tile turns up
  assert.deepEqual(other.ev, [['flipd', 0], ['flipd', 1], ['flip', 5]]);
  assert.deepEqual(other.face, [5]); assert.equal(other.mis, 0); assert.equal(other.turns, 1); assert.equal(other.matched, 0);
  for (const j of [0, 1]) { // one of the two: they only turn back
    const same = tap(mis, j);
    assert.deepEqual(same.ev, [['flipd', 0], ['flipd', 1]]);
    assert.deepEqual(same.face, []); assert.equal(same.mis, 0); assert.equal(same.turns, 1);
    const v = M.view(same, 390, { index: 'auto' });
    assert.ok(v.cards.every(c => c.k === -1 && c.up === 0));
    assert.deepEqual(taps(freeze(same), j).face, [j]); // and it can be turned again afterwards
  }
  const match = taps(mis, 5, 7); // the tap after a mismatch can go on to complete a pair
  assert.equal(match.matched, 1); assert.equal(match.turns, 2);
  assert.equal(JSON.stringify(mis), before);
});

test("act(s, 'back') continues after a mismatch, and only then", () => {
  const s0 = board();
  assert.equal(M.act(s0, 'back'), null);
  assert.equal(M.act(taps(s0, 3), 'back'), null);       // one tile up is not a mismatch
  assert.equal(M.act(taps(s0, 0, 2), 'back'), null);    // nor is a match
  assert.deepEqual(M.actions(s0), []);
  const mis = taps(s0, 8, 10);
  assert.deepEqual(M.actions(mis).map(a => a.id), ['back']);
  const z = M.act(mis, 'back');
  assert.deepEqual(z.ev, [['flipd', 8], ['flipd', 10]]);
  assert.deepEqual(z.face, []); assert.equal(z.mis, 0); assert.equal(z.turns, 1); assert.equal(z.matched, 0);
  assert.deepEqual(strip(z), { ...strip(s0), turns: 1 }); // everything else is as before the attempt
  assert.equal(M.act(freeze(z), 'back'), null);
  assert.equal(taps(freeze(z), 8, 9).matched, 1);
});

test('attempts and matched pairs are counted: one turn per pair of tiles, never per tap', () => {
  let s = board();
  const expect = (turns, matched) => { assert.equal(s.turns, turns); assert.equal(s.matched, matched); assert.deepEqual(M.stats(s), [['stPairs', matched + ' / 6'], ['stTurns', turns]]); };
  s = taps(s, 0); expect(0, 0);
  s = taps(s, 1); expect(1, 0);           // mismatch
  s = freeze(M.act(s, 'back')); expect(1, 0);
  s = taps(s, 0); expect(1, 0);
  s = taps(s, 2); expect(2, 1);           // match
  s = taps(s, 4, 5); expect(3, 1);        // mismatch
  s = taps(s, 4); expect(3, 1);           // third tap on one of them: turned back only
  s = taps(s, 4, 6); expect(4, 2);
});

test('the game ends exactly once after the last pair', () => {
  let s = board(), wins = 0;
  const order = [[0, 2], [1, 3], [4, 6], [5, 7], [8, 9], [10, 11]];
  order.forEach(([a, b], n) => {
    s = taps(s, a); wins += evs(s, 'win').length;
    assert.equal(M.won(s), false);
    s = taps(s, b); wins += evs(s, 'win').length;
    assert.equal(M.won(s), n === 5); assert.equal(M.over(s), n === 5 ? 'won' : null);
    assert.equal(evs(s, 'win').length, n === 5 ? 1 : 0); assert.equal(evs(s, 'pair').length, n === 5 ? 0 : 1);
  });
  assert.equal(wins, 1);
  assert.deepEqual([s.turns, s.matched, s.P], [6, 6, 6]); assert.deepEqual(s.done, Array(12).fill(1)); assert.deepEqual(s.face, []);
  const before = JSON.stringify(s);
  for (let j = 0; j < 12; j++) assert.equal(tap(s, j), null); // further taps on done tiles do nothing
  assert.equal(M.act(s, 'back'), null);
  assert.equal(JSON.stringify(s), before); assert.ok(M.check(s));
  const v = M.view(s, 768, { index: 'auto' });
  assert.ok(v.cards.every((c, j) => c.k === s.tiles[j] && c.done && !c.on));
});

test('matched tiles, missing tiles and other piles accept nothing', () => {
  const s = taps(board(), 0, 2, 5), before = JSON.stringify(s);
  assert.equal(tap(s, 0), null); assert.equal(tap(s, 2), null);
  for (const p of ['g-1', 'g12', 'g99', 'gx', 'stock', 'waste', 't0', 'x']) assert.equal(M.act(s, p), null, p);
  assert.equal(M.pick(s, 'g1', 0), null); assert.deepEqual(M.dests(s, { p: 'g1', i: 0, n: 1 }), []); assert.equal(M.move(s, { p: 'g1', i: 0, n: 1 }, 'g3'), null);
  assert.equal(JSON.stringify(s), before);
});

// The brief's rules as a tiny reference model, kept apart from the engine.
function model(m, p) {
  if (p === 'back') { if (!m.mis) return null; return { ...m, face: [], mis: 0 }; }
  const j = +p.slice(1);
  if (m.done[j]) return null;
  const z = { ...m, face: [...m.face], done: [...m.done] };
  if (z.mis) { const same = z.face.includes(j); z.face = []; z.mis = 0; if (same) return z; }
  if (z.face.includes(j)) return null;
  z.face.push(j);
  if (z.face.length === 2) {
    z.turns++;
    const [a, b] = z.face;
    if (val(z.tiles[a]) === val(z.tiles[b]) && suit(z.tiles[a]) === suit(z.tiles[b])) { z.done[a] = z.done[b] = 1; z.matched++; z.face = []; } else z.mis = 1;
  }
  return z;
}

// Identity secrecy: a tile that is neither face up nor matched shows k === -1, and nothing else in the view
// changes when the hidden identities are shuffled among the hidden places.
function secret(s, label) {
  const hidden = range(s.tiles.length).filter(j => !s.done[j] && !s.face.includes(j));
  const twin = JSON.parse(JSON.stringify(s));
  hidden.forEach((j, n) => { twin.tiles[j] = s.tiles[hidden[(n + 1) % hidden.length]]; });
  assert.ok(M.check(twin));
  for (const W of [320, 768]) {
    const v = M.view(s, W, { index: 'auto' });
    assert.equal(v.cards.length, s.tiles.length);
    v.cards.forEach((c, j) => {
      assert.equal(c.p, 'g' + j);
      if (hidden.includes(j)) { assert.equal(c.k, -1, label + ': hidden tile ' + j + ' leaks'); assert.equal(c.up, 0); }
      else { assert.equal(c.k, s.tiles[j]); assert.equal(c.up, 1); }
    });
    assert.deepEqual(JSON.parse(JSON.stringify(v)), JSON.parse(JSON.stringify(M.view(twin, W, { index: 'auto' }))), label + ': the view depends on a hidden identity');
  }
}

test('random playouts on all three boards: the view keeps hidden tiles secret in every reachable state, and play follows the rules', () => {
  for (const P of [6, 10, 15]) for (let seed = 1; seed <= 25; seed++) {
    const r = seeded(seed * 31 + P);
    let s = fresh(P, seed), m = strip(s), wins = 0, mismatches = 0;
    secret(s, 'start');
    for (let n = 0; n < 3000 && !M.won(s); n++) {
      // Mostly random taps (done tiles and the face-up tile included), sometimes "back", and a little memory so boards finish.
      let p = r(12) === 0 ? 'back' : 'g' + r(2 * P);
      if (s.face.length === 1 && !s.mis && r(3) === 0) p = 'g' + s.tiles.findIndex((k, j) => k === s.tiles[s.face[0]] && j !== s.face[0]);
      const before = JSON.stringify(s), z = M.act(s, p), want = model(m, p);
      assert.equal(JSON.stringify(s), before);
      assert.equal(z === null, want === null, P + ' pairs seed ' + seed + ' step ' + n + ' ' + p);
      if (!z) continue;
      assert.ok(!z.rej); assert.ok(M.check(z));
      assert.deepEqual(strip(z), want, P + ' pairs seed ' + seed + ' step ' + n + ' ' + p);
      assert.deepEqual(z.tiles, s.tiles); // tiles never move
      wins += evs(z, 'win').length; mismatches += z.mis && !s.mis ? 1 : 0;
      s = freeze(z); m = want;
      secret(s, P + ' pairs seed ' + seed + ' step ' + n);
    }
    assert.equal(M.won(s), true, 'the board was finished'); assert.equal(M.over(s), 'won');
    assert.equal(wins, 1); assert.equal(s.matched, P); assert.equal(s.turns, P + mismatches);
    for (let j = 0; j < 2 * P; j++) assert.equal(tap(s, j), null);
  }
});

test('stale or damaged saves are rejected', () => {
  const s = taps(board(), 0, 2, 5);
  assert.ok(M.check(s));
  const t = k => { const z = JSON.parse(JSON.stringify(s)); k(z); return z; };
  assert.equal(M.check(t(z => { z.tiles[1] = z.tiles[0]; })), false);   // one card three times, another once
  assert.equal(M.check(t(z => { z.tiles.pop(); z.done.pop(); })), false);
  assert.equal(M.check(t(z => { z.tiles.push(z.tiles[0], z.tiles[0]); z.done.push(0, 0); })), false);
  assert.equal(M.check(t(z => { z.P = 5; })), false);
  assert.equal(M.check(t(z => { z.done.pop(); })), false);
  assert.equal(M.check(t(z => { z.face = [5, 7, 8]; })), false);
  assert.equal(M.check(t(z => { z.face = [0]; })), false);              // a matched tile cannot be the open one
  assert.equal(M.check(t(z => { z.face = [12]; })), false);
  assert.equal(M.check(t(z => { z.tiles[4] = z.tiles[6] = 52; })), false);
  assert.equal(M.check({}), false); assert.equal(M.check(null), false);
});
