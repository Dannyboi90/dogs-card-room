import test from 'node:test';
import assert from 'node:assert/strict';
import E from '../src/js/games/eights.js';
import { kOf, cid, seeded, shuffle, range, val, suit } from '../src/js/cards.js';

const ids = a => a.map(cid).join(' ');
const strip = s => { const z = JSON.parse(JSON.stringify(s)); delete z.ev; delete z.msg; return z; };
const census = s => [...s.hand, ...s.dog, ...s.stock, ...s.pile].sort((a, b) => a - b);
const all52 = s => assert.deepEqual(census(s), range(52));
// Engines never mutate their input: every state handed to the engine is deep-frozen, so a write would throw.
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
const fresh = seed => freeze(E.deal(E.start({}, seeded(seed)), {}));
const top = a => a[a.length - 1];
const ok = z => { assert.ok(z && !z.rej, 'legal action'); all52(z); assert.ok(E.check(z)); return freeze(z); };
const act = (s, p, i) => ok(E.act(s, p, i));
const playId = (s, id) => { const i = s.hand.indexOf(kOf(id)); assert.ok(i >= 0, id + ' is in hand'); return act(s, 'hand', i); };
const dog = s => ok(E.dogStep(s));
const view = (s, W = 1024) => E.view(s, W, { index: 'auto' });
const HOUSE = { H: 0, D: 1, S: 2, C: 3 };

// The brief's rule for a legal play, written out independently of the engine.
const fits = (s, k) => val(k) === 8 || suit(k) === s.suit || val(k) === val(top(s.pile));
const houses = cards => { const n = [0, 0, 0, 0]; cards.forEach(k => { if (val(k) !== 8) n[suit(k)]++; }); return n; };

// A hand-built position. hand, dog: ids; pile: ids with the top last; stock: ids in the order they will be drawn.
// Cards not named go under the stock (default), under the discard pile, or into one of the hands.
function fixture({ hand = [], dog: hers = [], pile, stock = [], house, turn = 'you', seed = 7, rest = 'stock' }) {
  const H = hand.map(kOf), D = hers.map(kOf), P = pile.map(kOf), K = stock.map(kOf).reverse();
  const named = [...H, ...D, ...P, ...K], used = new Set(named), left = range(52).filter(k => !used.has(k));
  assert.equal(used.size, named.length, 'fixture names a card twice');
  if (rest === 'stock') K.unshift(...left); else if (rest === 'pile') P.unshift(...left); else if (rest === 'dog') D.push(...left); else H.push(...left);
  const s = { hand: H, dog: D, stock: K, pile: P, suit: house === undefined ? suit(top(P)) : HOUSE[house], turn, drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed, last: null };
  assert.ok(E.check(s), 'fixture must be a valid save');
  return freeze(s);
}

test('deal: seven cards each, one non-eight face up, 37 in the stock', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const st = E.start({}, seeded(seed)), s = E.deal(st, {});
    assert.deepEqual(s.hand, st.order.slice(0, 7)); assert.deepEqual(s.dog, st.order.slice(7, 14));
    assert.equal(s.pile.length, 1); assert.notEqual(val(s.pile[0]), 8, 'seed ' + seed + ': the starter is never an eight');
    assert.equal(s.stock.length, 37); assert.equal(s.suit, suit(s.pile[0]));
    assert.deepEqual([s.turn, s.drew, s.need, s.passes, s.over, s.last], ['you', 0, 0, 0, null, null]);
    all52(s); assert.ok(E.check(s)); assert.equal(E.over(s), null); assert.equal(E.won(s), false);
    assert.deepEqual(E.deal(st, {}), s);
  }
  assert.deepEqual([...E.start({}, seeded(1)).order].sort((a, b) => a - b), range(52));
  assert.notDeepEqual(E.start({}, seeded(1)).order, E.start({}, seeded(2)).order);
  const s = fresh(5), v = view(s);
  assert.equal(v.cards.filter(c => c.p === 'hand').length, 7); assert.equal(v.cards.filter(c => c.p === 'dog').length, 7);
  assert.equal(v.cards.filter(c => c.p === 'stock').length, 37);
  assert.deepEqual(v.cards.filter(c => c.p === 'pile').map(c => [c.k, c.up]), [[s.pile[0], 1]]);
  assert.equal(v.spots.find(x => x.id === 'house').s, s.suit);
});

test('a start order with eights right after the hands: they stay in the stock and the first non-eight is turned up', () => {
  const plain = range(52).filter(k => val(k) !== 8), eights = ['8H', '8D', '8S', '8C'].map(kOf);
  for (let n = 0; n <= 4; n++) {
    const order = [...plain.slice(0, 14), ...eights.slice(0, n), ...plain.slice(14), ...eights.slice(n)];
    assert.deepEqual([...order].sort((a, b) => a - b), range(52));
    const s = E.deal(freeze({ order, seed: 3 }), {});
    assert.equal(s.hand.length, 7); assert.equal(s.dog.length, 7);
    assert.deepEqual(s.pile, [plain[14]], n + ' eights first'); assert.equal(s.suit, suit(plain[14]));
    assert.equal(s.stock.length, 37);
    eights.forEach(k => assert.ok(s.stock.includes(k)));
    assert.deepEqual([...s.stock].reverse(), order.slice(14).filter(k => k !== plain[14])); // the rest keeps its order; the eights are drawn first
    all52(s); assert.ok(E.check(s));
  }
});

test('a play must match the rank on the pile or the house in play', () => {
  const s = fixture({ hand: ['9S', '2H', 'KS', '5D', '9D'], dog: ['3C', '4C'], pile: ['9H'] }), before = JSON.stringify(s);
  assert.deepEqual(s.hand.map(k => E.legal(s, k)), [true, true, false, false, true]);
  for (const [id, yes] of [['9S', 1], ['2H', 1], ['KS', 0], ['5D', 0], ['9D', 1]]) {
    const i = s.hand.indexOf(kOf(id)), z = E.act(s, 'hand', i);
    if (!yes) { assert.deepEqual(z, { rej: 'e8NoPlay' }, id); continue; }
    all52(z); assert.equal(cid(top(z.pile)), id); assert.equal(z.pile.length, 2); assert.equal(z.hand.length, 4); assert.ok(!z.hand.includes(kOf(id)));
    assert.equal(z.suit, suit(kOf(id)), 'the house in play follows the card'); assert.equal(z.turn, 'dog'); assert.equal(z.need, 0);
    assert.deepEqual(z.last, { who: 'you', act: 'play', k: kOf(id) }); assert.deepEqual(z.ev, [['slide', kOf(id)]]);
  }
  assert.equal(E.act(s, 'hand', 5), null); assert.equal(E.act(s, 'hand', -1), null); assert.equal(E.act(s, 'pile', 0), null); assert.equal(E.act(s, 'dog', 0), null);
  assert.equal(JSON.stringify(s), before);
  // After an eight the declared house rules, not the eight's own house and not its rank.
  const d = fixture({ hand: ['5D', '5C', '3C', 'KD', '8S'], dog: ['2H', '3H'], pile: ['9H', '8C'], house: 'D' });
  assert.deepEqual(d.hand.map(k => E.legal(d, k)), [true, false, false, true, true]);
  assert.deepEqual(E.act(d, 'hand', 1), { rej: 'e8NoPlay' }); assert.deepEqual(E.act(d, 'hand', 2), { rej: 'e8NoPlay' });
  assert.equal(playId(d, 'KD').suit, HOUSE.D);
});

test('eights are wild and always prompt for a house', () => {
  for (const eight of ['8H', '8D', '8S', '8C']) for (const start of ['9H', 'KD', '2S', 'JC']) {
    const s = fixture({ hand: [eight, '4H', '4D', '4S', '4C'], dog: ['3C', '5C'], pile: [start], house: 'HDSC'.replace(start.slice(-1), '')[0] });
    const z = playId(s, eight);                              // legal on any rank and any house
    assert.equal(z.need, 1, eight + ' on ' + start); assert.equal(z.turn, 'you'); assert.equal(z.over, null);
    assert.equal(cid(top(z.pile)), eight); assert.equal(z.hand.length, 4);
    assert.equal(z.suit, s.suit);                            // nothing is declared until the player chooses
    const before = JSON.stringify(z);
    assert.equal(E.act(z, 'hand', 0), null); assert.equal(E.act(z, 'stock'), null); assert.equal(E.act(z, 'pass'), null); // the prompt comes first
    assert.equal(E.dogStep(z), null);
    for (const bad of [-1, 4, 7, undefined, null, 'H']) assert.equal(E.choose(z, bad), null);
    assert.deepEqual(E.actions(z), []); assert.equal(E.hint(z).why, 'e8Choose');
    assert.equal(JSON.stringify(z), before);
    for (let q = 0; q < 4; q++) {
      const c = ok(E.choose(z, q));
      assert.equal(c.suit, q); assert.equal(c.need, 0); assert.equal(c.turn, 'dog'); assert.equal(c.pile.length, 2);
      assert.deepEqual(c.last, { who: 'you', act: 'eight', k: kOf(eight), suit: q });
      assert.equal(view(c).spots.find(x => x.id === 'house').s, q);
      assert.equal(E.choose(c, q), null);                    // one choice per eight
    }
  }
  assert.equal(E.choose(fresh(3), 0), null);                 // no eight was played
  const lead = fixture({ hand: ['8D', '2C'], dog: ['3C'], pile: ['9H', '8C'], house: 'S' });
  assert.equal(playId(lead, '8D').need, 1);                  // an eight on an eight asks again
});

test('with no play: draw one, play it if it fits, otherwise the turn passes', () => {
  const fit = fixture({ hand: ['2D', 'KS'], dog: ['3C', '4C'], pile: ['9H'], stock: ['9C', '4D', '5D'] });
  assert.ok(!fit.hand.some(k => fits(fit, k)));
  const a = act(fit, 'stock');
  assert.equal(ids(a.hand), '2D KS 9C'); assert.equal(a.stock.length, fit.stock.length - 1); assert.deepEqual(a.pile, fit.pile);
  assert.deepEqual([a.turn, a.drew, a.drawn], ['you', 1, kOf('9C')]);            // the Nine fits: still the player's turn
  assert.deepEqual(a.last, { who: 'you', act: 'draw', k: kOf('9C') }); assert.deepEqual(a.ev, [['deal', kOf('9C')]]);
  const before = JSON.stringify(a);
  assert.deepEqual(E.act(a, 'stock'), { rej: 'e8HavePlay' });                   // one card per turn, and it must be played
  assert.deepEqual(E.act(a, 'pass'), { rej: 'e8HavePlay' });
  assert.deepEqual(E.act(a, 'hand', 0), { rej: 'e8NoPlay' });
  assert.equal(JSON.stringify(a), before);
  assert.deepEqual(E.hint(a), { p: 'hand', i: 2, k: kOf('9C'), why: 'hPlay' });
  const b = playId(a, '9C');
  assert.deepEqual([b.turn, b.drew, b.drawn, b.suit], ['dog', 0, -1, HOUSE.C]);
  const miss = fixture({ hand: ['2D', 'KS'], dog: ['3C', '4C'], pile: ['9H'], stock: ['4D', '9C'] });
  const c = act(miss, 'stock');
  assert.equal(ids(c.hand), '2D KS 4D'); assert.equal(c.stock.length, miss.stock.length - 1);
  assert.deepEqual([c.turn, c.drew, c.drawn, c.passes, c.over], ['dog', 0, -1, 0, null]); // the Four does not fit: the turn passes by itself
  assert.deepEqual(c.last, { who: 'you', act: 'drawpass', k: kOf('4D') });
  assert.equal(E.act(c, 'stock'), null); assert.equal(E.act(c, 'hand', 0), null);
  const wild = act(fixture({ hand: ['2D', 'KS'], dog: ['3C', '4C'], pile: ['9H'], stock: ['8S'] }), 'stock');
  assert.equal(wild.turn, 'you'); assert.equal(playId(wild, '8S').need, 1);       // a drawn eight fits and asks for a house
});

test('drawing or passing is rejected while the player holds a legal card', () => {
  const s = fixture({ hand: ['2D', '2H', 'KS'], dog: ['3C', '4C'], pile: ['9H'] }), before = JSON.stringify(s);
  assert.deepEqual(E.act(s, 'stock'), { rej: 'e8HavePlay' });
  assert.deepEqual(E.act(s, 'pass'), { rej: 'e8HavePlay' });
  assert.deepEqual(E.actions(s), []);
  const eight = fixture({ hand: ['2D', '8C', 'KS'], dog: ['3C', '4C'], pile: ['9H'] });     // an eight is always a legal card
  assert.deepEqual(E.act(eight, 'stock'), { rej: 'e8HavePlay' }); assert.deepEqual(E.act(eight, 'pass'), { rej: 'e8HavePlay' });
  const none = fixture({ hand: ['2D', 'KS'], dog: ['3C', '4C'], pile: ['9H'] }), b2 = JSON.stringify(none);
  assert.ok(E.act(none, 'pass').rej, 'with no play and a card to draw, the player draws before passing');
  assert.deepEqual(E.actions(none), []); assert.equal(E.hint(none).p, 'stock');
  assert.equal(JSON.stringify(s), before); assert.equal(JSON.stringify(none), b2);
  const hers = fixture({ hand: ['2D', '2H'], dog: ['3C', '4C'], pile: ['9H'], turn: 'dog' }), b3 = JSON.stringify(hers);
  for (const [p, i] of [['hand', 1], ['stock'], ['pass']]) assert.equal(E.act(hers, p, i), null); // not the player's turn
  assert.equal(E.choose(hers, 0), null); assert.deepEqual(E.actions(hers), []);
  assert.equal(JSON.stringify(hers), b3);
});

test('when the stock runs out, the discard pile except its top card is recycled', () => {
  const s = fixture({ hand: ['2D', 'KS'], pile: ['3C', 'JC', 'QD', '9H'], rest: 'dog' });
  assert.equal(s.stock.length, 0); assert.equal(E.canDraw(s), true);
  const z = act(s, 'stock');
  assert.equal(ids(z.pile), '9H'); assert.equal(z.suit, s.suit);                 // the top card stays, the house in play with it
  assert.equal(z.hand.length, 3); assert.equal(z.stock.length, 2);
  assert.deepEqual([...z.stock, top(z.hand)].map(cid).sort(), ['3C', 'JC', 'QD']); // one of the three was drawn, two form the new stock
  assert.deepEqual(z.dog, s.dog);
  assert.deepEqual(strip(E.act(s, 'stock')), strip(z));                           // the same seed recycles the same way
  // Dog recycles the same way on her turn.
  const d = fixture({ dog: ['2D', 'KS'], pile: ['3C', 'JC', 'QD', '5S', '9H'], rest: 'hand', turn: 'dog' });
  const y = dog(d);
  assert.equal(ids(y.pile), '9H'); assert.equal(y.dog.length, 3); assert.equal(y.stock.length, 3);
  assert.deepEqual([...y.stock, top(y.dog)].map(cid).sort(), ['3C', '5S', 'JC', 'QD']);
  assert.deepEqual(y.last, { who: 'dog', act: 'draw' }); assert.equal(y.turn, 'dog');
  // With one card on the pile there is nothing to recycle.
  const bare = fixture({ hand: ['2D', 'KS'], pile: ['9H'], rest: 'dog' });
  assert.equal(E.canDraw(bare), false);
  assert.deepEqual(E.actions(bare).map(a => a.id), ['pass']); assert.equal(E.hint(bare).p, 'pass');
});

// With a full pack a block cannot be built: it needs an empty stock and a one-card discard pile, which leaves 51
// cards in the two hands, among them at least twelve of the house in play, so somebody always has a play (and 51
// cards never split evenly). These short-deck tables are therefore not valid saves; they only drive the rule.
const table = (hand, hers, pile, turn = 'you') => { const s = freeze({ hand: hand.map(kOf), dog: hers.map(kOf), stock: [], pile: pile.map(kOf), suit: suit(kOf(top(pile))), turn, drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: 5, last: null }); assert.equal(E.check(s), false); return s; };

test('a blocked game resolves to the fewest cards, and equal hands draw (short-deck tables)', () => {
  for (const [hand, hers, over, result] of [[['2D'], ['3C', '4C'], 'you', 'won'], [['2D', '3D'], ['4C'], 'dog', 'lost'], [['2D', '3D'], ['3C', '4C'], 'draw', 'draw']]) {
    for (const first of ['pass', 'stock']) { // with nothing to draw, tapping the stock is a pass
      const s = table(hand, hers, ['9H']);
      assert.deepEqual(E.actions(s).map(a => a.id), ['pass']);
      const a = E.act(s, first);
      assert.deepEqual([a.turn, a.passes, a.over, a.hand.length], ['dog', 1, null, hand.length]); // one pass is not a block
      assert.deepEqual(a.last, { who: 'you', act: 'pass' });
      const b = E.dogStep(freeze(a));
      assert.deepEqual(b.last, { who: 'dog', act: 'pass' });
      assert.equal(b.over, over, hand.length + ' against ' + hers.length); assert.equal(b.blocked, 1);
      assert.equal(E.over(b), result); assert.equal(E.won(b), over === 'you');
      assert.equal(E.act(freeze(b), 'pass'), null); assert.equal(E.dogStep(b), null);
    }
    const d = E.dogStep(table(hand, hers, ['9H'], 'dog')); // Dog passes first, then the player
    assert.deepEqual([d.turn, d.passes, d.over], ['you', 1, null]);
    const e = E.act(freeze(d), 'pass');
    assert.equal(e.over, over); assert.equal(E.over(e), result);
  }
  // A play between the passes breaks the block.
  const s = table(['2D', '3D'], ['4C', '5H'], ['9H']);
  const a = E.act(s, 'pass'), b = E.dogStep(freeze(a));
  assert.deepEqual(b.last, { who: 'dog', act: 'play', k: kOf('5H') });
  assert.deepEqual([b.over, b.passes, b.turn], [null, 0, 'you']);
});

test('the first empty hand wins', () => {
  const mine = playId(fixture({ hand: ['2H'], dog: ['3C', '4C'], pile: ['9H'] }), '2H');
  assert.deepEqual([mine.over, mine.hand.length], ['you', 0]); assert.equal(E.won(mine), true); assert.equal(E.over(mine), 'won');
  assert.deepEqual(mine.ev, [['slide', kOf('2H')], ['win', kOf('2H')]]);
  for (const [p, i] of [['hand', 0], ['stock'], ['pass']]) assert.equal(E.act(mine, p, i), null);
  assert.equal(E.dogStep(mine), null); assert.equal(E.choose(mine, 0), null);
  assert.deepEqual(E.hint(mine), { none: 1, dead: 0 }); assert.deepEqual(E.actions(mine), []);
  const hers = dog(fixture({ hand: ['2D', '3D'], dog: ['2H'], pile: ['9H'], turn: 'dog' }));
  assert.deepEqual([hers.over, hers.dog.length], ['dog', 0]); assert.equal(E.won(hers), false); assert.equal(E.over(hers), 'lost');
  assert.equal(E.act(hers, 'hand', 0), null); assert.equal(E.dogStep(hers), null);
  // An eight as the last card wins as well; if the engine still asks for a house, choosing one ends the game.
  const wild = playId(fixture({ hand: ['8C'], dog: ['3C', '4C'], pile: ['9H'] }), '8C'), end = wild.need ? ok(E.choose(wild, 0)) : wild;
  assert.equal(end.over, 'you'); assert.equal(E.over(end), 'won');
  const herWild = dog(fixture({ hand: ['2D', '3D'], dog: ['8C'], pile: ['9H'], turn: 'dog' }));
  assert.equal(herWild.over, 'dog'); assert.equal(herWild.dog.length, 0);
});

test('Dog prefers her longest house', () => {
  for (let seed = 1; seed <= 60; seed++) {
    // Seven of Paws and Seven of Moons both match the rank. She holds three Moons and one Paw.
    const a = dog(fixture({ hand: ['2D', '3D'], dog: ['7H', '7S', '2S', 'KS', '4D'], pile: ['7C'], turn: 'dog', seed }));
    assert.deepEqual(a.last, { who: 'dog', act: 'play', k: kOf('7S') }, 'seed ' + seed);
    assert.deepEqual([cid(top(a.pile)), a.suit, a.turn, a.dog.length], ['7S', HOUSE.S, 'you', 4]);
    // Two Boxes follow the house, the Seven of Paws matches the rank: Paws is her longest house.
    const b = dog(fixture({ hand: ['2D', '3D'], dog: ['3C', 'JC', '7H', 'KH', 'QH', '2H'], pile: ['7C'], turn: 'dog', seed }));
    assert.equal(cid(b.last.k), '7H', 'seed ' + seed);
    // An eight does not lengthen a house: Fish (7D KD) beats Moons (7S, and the Eight of Moons does not count).
    const c = dog(fixture({ hand: ['2H', '3H'], dog: ['7D', '7S', '8S', 'KD'], pile: ['7C'], turn: 'dog', seed }));
    assert.equal(cid(c.last.k), '7D', 'seed ' + seed);
  }
  // Ties vary with the seed, but only among the tied cards.
  const tie = new Set(), same = new Set();
  for (let seed = 1; seed <= 80; seed++) {
    tie.add(cid(dog(fixture({ hand: ['2D', '3D'], dog: ['7H', '2H', '7S', '2S', '4D'], pile: ['7C'], turn: 'dog', seed })).last.k));
    same.add(cid(dog(fixture({ hand: ['2D', '3D'], dog: ['3C', 'JC', '5D'], pile: ['7C'], turn: 'dog', seed })).last.k));
  }
  assert.deepEqual([...tie].sort(), ['7H', '7S']); assert.deepEqual([...same].sort(), ['3C', 'JC']);
});

test('Dog plays an eight only when she has no other legal card, and declares her longest remaining house', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const keep = dog(fixture({ hand: ['2D', '3D'], dog: ['8H', '3C', '9D'], pile: ['KC'], turn: 'dog', seed }));
    assert.deepEqual(keep.last, { who: 'dog', act: 'play', k: kOf('3C') }, 'seed ' + seed); // the eight is saved
    assert.ok(keep.dog.includes(kOf('8H')));
    const must = dog(fixture({ hand: ['2H', '3H'], dog: ['8H', '3D', '4D', '9C'], pile: ['KS'], turn: 'dog', seed }));
    assert.deepEqual(must.last, { who: 'dog', act: 'eight', k: kOf('8H'), suit: HOUSE.D }, 'seed ' + seed); // Fish: two against one
    assert.deepEqual([cid(top(must.pile)), must.suit, must.turn, must.need, ids(must.dog)], ['8H', HOUSE.D, 'you', 0, '3D 4D 9C']);
    assert.deepEqual(must.ev, [['found', kOf('8H')]]);
    // Two eights: either may go, and the one she keeps is not counted as a house.
    const two = dog(fixture({ hand: ['2H', '3H'], dog: ['8H', '8D', '9C'], pile: ['KS'], turn: 'dog', seed }));
    assert.equal(two.last.act, 'eight'); assert.ok(['8H', '8D'].includes(cid(two.last.k))); assert.equal(two.suit, HOUSE.C);
    assert.equal(two.dog.length, 2);
  }
  const tie = new Set();
  for (let seed = 1; seed <= 80; seed++) tie.add(dog(fixture({ hand: ['2H', '3H'], dog: ['8H', '3D', '9C'], pile: ['KS'], turn: 'dog', seed })).suit);
  assert.deepEqual([...tie].sort(), [HOUSE.D, HOUSE.C]); // a tie between Fish and Boxes, never Paws or Moons
});

test('Dog with no play draws one card, then plays it if it fits or passes', () => {
  const s = fixture({ hand: ['2H', '3H'], dog: ['3D', '4D'], pile: ['KS'], stock: ['QS', '5C'], turn: 'dog' });
  const a = dog(s);
  assert.deepEqual(a.last, { who: 'dog', act: 'draw' });                        // what she drew is not announced
  assert.deepEqual([ids(a.dog), a.turn, a.drew, a.stock.length], ['3D 4D QS', 'dog', 1, s.stock.length - 1]);
  assert.deepEqual(a.pile, s.pile); assert.deepEqual(a.hand, s.hand);
  const b = dog(a);
  assert.deepEqual(b.last, { who: 'dog', act: 'play', k: kOf('QS') });
  assert.deepEqual([ids(b.dog), b.turn, b.drew], ['3D 4D', 'you', 0]);
  const t = fixture({ hand: ['2H', '3H'], dog: ['3D', '4D'], pile: ['KS'], stock: ['5C', 'QS'], turn: 'dog' });
  const c = dog(t), d = dog(c);
  assert.deepEqual(d.last, { who: 'dog', act: 'pass' });
  assert.deepEqual([ids(d.dog), d.turn, d.drew, d.passes, d.over], ['3D 4D 5C', 'you', 0, 0, null]); // one card only, then the turn passes
  assert.equal(d.stock.length, t.stock.length - 1);
  const play = dog(fixture({ hand: ['2H', '3H'], dog: ['3D', '4S'], pile: ['KS'], stock: ['QS'], turn: 'dog' }));
  assert.equal(play.last.act, 'play'); assert.equal(play.stock.length, 52 - 5);  // with a legal card she never draws
  assert.equal(E.dogStep(fixture({ hand: ['2H'], dog: ['3D'], pile: ['KS'] })), null); // not her turn
});

// Two tables that differ only in which cards the player holds and in the order of the stock (same sizes).
function twin(s, r) {
  const pool = shuffle([...s.hand, ...s.stock], r), t = JSON.parse(JSON.stringify(s));
  t.hand = pool.slice(0, s.hand.length); t.stock = pool.slice(s.hand.length);
  assert.ok(E.check(t));
  return freeze(t);
}
function sameDog(s, t, label) {
  const a = E.dogStep(s), b = E.dogStep(t);
  assert.ok(a && b, label);
  assert.deepEqual(a.last, b.last, label + ': she made a different play');
  for (const k of ['suit', 'turn', 'drew', 'need', 'passes', 'over', 'seed']) assert.equal(a[k], b[k], label + ': ' + k);
  assert.deepEqual(a.hand, s.hand); assert.deepEqual(b.hand, t.hand); // she never touches the player's hand
  if (a.last.act === 'draw' && s.stock.length) { // she took the top card, whatever it was; the rest is identical
    assert.deepEqual(a.dog.slice(0, -1), b.dog.slice(0, -1)); assert.deepEqual(a.pile, b.pile);
    assert.equal(top(a.dog), top(s.stock)); assert.equal(top(b.dog), top(t.stock));
    assert.deepEqual(a.stock, s.stock.slice(0, -1)); assert.deepEqual(b.stock, t.stock.slice(0, -1));
  } else {
    assert.deepEqual(a.dog, b.dog, label); assert.deepEqual(a.pile, b.pile, label);
    if (s.stock.length) { assert.deepEqual(a.stock, s.stock); assert.deepEqual(b.stock, t.stock); } else assert.deepEqual(a.stock, b.stock);
  }
  return a;
}

test("Dog never depends on the player's hand or the stock order", () => {
  // Hand-built: the player's hand and the stock trade cards and order; her play must not move.
  const s = fixture({ hand: ['2D', '3D', '9C', 'JH', '8D'], dog: ['7H', '2H', '7S', '2S', '4D', '8C'], pile: ['KC', '7C'], turn: 'dog', seed: 11 });
  for (let n = 1; n <= 40; n++) sameDog(s, twin(s, seeded(n)), 'twin ' + n);
  const stuck = fixture({ hand: ['2D', '3D', '9C', 'JH', '8D'], dog: ['3D', '4D'].map(x => x.replace('3D', '5D')), pile: ['KS'], turn: 'dog', seed: 11 });
  for (let n = 1; n <= 40; n++) assert.equal(sameDog(stuck, twin(stuck, seeded(n)), 'draw twin ' + n).last.act, 'draw');
  // Every Dog step of 200 full games, each against a reshuffled twin.
  let steps = 0, kinds = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const r = seeded(seed), mix = seeded(seed + 5000);
    let s = fresh(seed);
    for (let n = 0; n < 5000 && !s.over; n++) {
      if (s.turn === 'dog') { const a = sameDog(s, twin(s, mix), 'seed ' + seed + ' step ' + n); kinds.add(a.last.act); steps++; s = ok(a); continue; }
      if (s.need) { s = ok(E.choose(s, r(4))); continue; }
      const can = range(s.hand.length).filter(i => fits(s, s.hand[i]));
      s = can.length ? act(s, 'hand', can[r(can.length)]) : act(s, E.canDraw(s) ? 'stock' : 'pass');
    }
    assert.ok(s.over, 'seed ' + seed + ' finishes');
  }
  assert.ok(steps > 2000); assert.deepEqual([...kinds].sort(), ['draw', 'eight', 'pass', 'play']);
});

test("the view never exposes k for Dog's hand or the stock", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = seeded(seed);
    let s = fresh(seed);
    for (let n = 0; n < 5000; n++) {
      for (const W of [320, 1024]) {
        const v = view(s, W), by = p => v.cards.filter(c => c.p === p);
        assert.equal(by('dog').length, s.dog.length); assert.equal(by('stock').length, s.stock.length);
        for (const c of [...by('dog'), ...by('stock')]) { assert.equal(c.k, -1, 'seed ' + seed + ' step ' + n + ' ' + c.p); assert.equal(c.up, 0); }
        assert.ok(by('dog').every(c => !c.on));
        assert.deepEqual(by('hand').map(c => [c.i, c.k]).sort((a, b) => a[0] - b[0]), s.hand.map((k, i) => [i, k])); // the player sees their own cards
        assert.ok(by('hand').every(c => c.up === 1)); assert.deepEqual(by('pile').map(c => c.k), s.pile);
        assert.equal(v.cards.length, 52);
      }
      if (s.over) break;
      if (s.turn === 'dog') { s = dog(s); continue; }
      if (s.need) { s = ok(E.choose(s, r(4))); continue; }
      const can = range(s.hand.length).filter(i => fits(s, s.hand[i]));
      s = can.length ? act(s, 'hand', can[r(can.length)]) : act(s, E.canDraw(s) ? 'stock' : 'pass');
    }
    assert.ok(s.over);
  }
});

test('full random games: 52 unique cards after every step, every step follows the rules, every game ends', () => {
  const results = { you: 0, dog: 0, draw: 0 };
  let recycles = 0, longest = 0;
  for (let seed = 1; seed <= 250; seed++) {
    const r = seeded(seed * 13 + 1);
    let s = fresh(seed), n = 0;
    for (; n < 5000 && !s.over; n++) {
      const before = JSON.stringify(s), recycle = !s.stock.length && s.pile.length > 1;
      let z;
      if (s.turn === 'dog') {
        assert.equal(E.act(s, 'stock'), null); assert.equal(E.choose(s, 0), null);
        z = E.dogStep(s);
        assert.ok(z && !z.rej, 'seed ' + seed + ' step ' + n);
        const can = s.dog.filter(k => fits(s, k)), plain = can.filter(k => val(k) !== 8), count = houses(s.dog);
        if (z.last.act === 'play') {
          assert.ok(plain.includes(z.last.k)); assert.equal(count[suit(z.last.k)], Math.max(...plain.map(k => count[suit(k)])), 'her longest house');
          assert.equal(z.suit, suit(z.last.k)); assert.equal(top(z.pile), z.last.k); assert.equal(z.dog.length, s.dog.length - 1);
        } else if (z.last.act === 'eight') {
          assert.equal(plain.length, 0, 'an eight only when nothing else fits'); assert.equal(val(z.last.k), 8); assert.equal(top(z.pile), z.last.k);
          const left = houses(z.dog);
          assert.equal(left[z.suit], Math.max(...left), 'her longest remaining house'); assert.equal(z.last.suit, z.suit);
        } else if (z.last.act === 'draw') {
          assert.equal(can.length, 0); assert.equal(s.drew, 0); assert.equal(z.dog.length, s.dog.length + 1); assert.equal(z.turn, 'dog'); assert.equal(z.drew, 1);
        } else {
          assert.equal(z.last.act, 'pass'); assert.equal(can.length, 0); assert.ok(s.drew || !E.canDraw(s)); assert.deepEqual(z.dog, s.dog);
        }
        if (z.last.act !== 'draw') assert.ok(z.over || z.turn === 'you');
        assert.deepEqual(z.hand, s.hand);
      } else if (s.need) {
        assert.equal(val(top(s.pile)), 8); assert.equal(E.act(s, 'stock'), null); assert.equal(E.dogStep(s), null);
        const q = r(4);
        z = E.choose(s, q);
        assert.ok(z); assert.equal(z.suit, q); assert.equal(z.turn, 'dog'); assert.equal(z.need, 0);
      } else {
        assert.equal(E.dogStep(s), null);
        const can = range(s.hand.length).filter(i => fits(s, s.hand[i]));
        s.hand.forEach((k, i) => { if (!can.includes(i)) assert.deepEqual(E.act(s, 'hand', i), { rej: 'e8NoPlay' }); });
        if (can.length) {
          assert.deepEqual(E.act(s, 'stock'), { rej: 'e8HavePlay' }); assert.deepEqual(E.act(s, 'pass'), { rej: 'e8HavePlay' });
          const i = can[r(can.length)], k = s.hand[i];
          z = E.act(s, 'hand', i);
          assert.ok(z && !z.rej); assert.equal(top(z.pile), k); assert.equal(z.hand.length, s.hand.length - 1);
          if (val(k) === 8 && z.hand.length) { assert.equal(z.need, 1); assert.equal(z.turn, 'you'); assert.equal(z.suit, s.suit); }
          else if (z.hand.length) { assert.equal(z.suit, suit(k)); assert.equal(z.turn, 'dog'); }
          else assert.equal(z.over, 'you');
        } else if (E.canDraw(s)) {
          assert.ok(E.act(s, 'pass').rej);
          z = E.act(s, 'stock');
          assert.ok(z && !z.rej); assert.equal(z.hand.length, s.hand.length + 1);
          assert.equal(z.turn, fits(s, top(z.hand)) ? 'you' : 'dog');
        } else z = E.act(s, 'pass');
        assert.deepEqual(z.dog, s.dog);
      }
      assert.ok(z && !z.rej, 'seed ' + seed + ' step ' + n);
      assert.equal(JSON.stringify(s), before);
      all52(z); assert.ok(E.check(z), 'seed ' + seed + ' step ' + n);
      if (recycle && z.stock.length + z.hand.length + z.dog.length > s.stock.length + s.hand.length + s.dog.length) { // a draw from an empty stock
        recycles++; assert.equal(z.pile.length, 1); assert.equal(top(z.pile), top(s.pile)); assert.equal(z.stock.length, s.pile.length - 2);
      }
      assert.equal(z.over === 'you', !z.hand.length && !z.blocked); assert.equal(z.over === 'dog', !z.dog.length && !z.blocked);
      s = freeze(z);
    }
    assert.ok(s.over, 'seed ' + seed + ' terminates'); longest = Math.max(longest, n);
    results[s.over]++;
    assert.equal(E.over(s), { you: 'won', dog: 'lost', draw: 'draw' }[s.over]); assert.equal(E.won(s), s.over === 'you');
    assert.equal(E.act(s, 'stock'), null); assert.equal(E.act(s, 'hand', 0), null); assert.equal(E.dogStep(s), null); assert.equal(E.choose(s, 0), null);
  }
  assert.ok(results.you > 0 && results.dog > 0, JSON.stringify(results));
  if (process.env.CARDS_VERBOSE) console.log('eights', results, 'recycles', recycles, 'longest game', longest);
});

test('hints name a legal step for the player', () => {
  for (let seed = 1; seed <= 60; seed++) {
    let s = fresh(seed);
    for (let n = 0; n < 5000 && !s.over; n++) {
      const h = E.hint(s);
      if (s.turn === 'dog') { assert.deepEqual(h, { none: 1, dead: 0 }); s = dog(s); continue; }
      if (s.need) { assert.equal(h.why, 'e8Choose'); s = ok(E.choose(s, seed % 4)); continue; }
      const can = range(s.hand.length).filter(i => fits(s, s.hand[i]));
      if (can.length) { assert.equal(h.p, 'hand'); assert.ok(can.includes(h.i)); assert.equal(h.k, s.hand[h.i]); if (can.some(i => val(s.hand[i]) !== 8)) assert.notEqual(val(h.k), 8, 'an eight is not suggested while a plain card fits'); }
      else assert.equal(h.p, E.canDraw(s) ? 'stock' : 'pass');
      s = act(s, h.p, h.i);
    }
    assert.ok(s.over);
  }
});

test('stale or damaged saves are rejected', () => {
  const s = E.deal(E.start({}, seeded(9)), {});
  assert.ok(E.check(s));
  assert.equal(E.check({ ...s, stock: s.stock.slice(1) }), false);
  assert.equal(E.check({ ...s, hand: [s.dog[0], ...s.hand.slice(1)] }), false);
  assert.equal(E.check({ ...s, pile: [], stock: [...s.stock, ...s.pile] }), false); // there is always a card on the pile
  assert.equal(E.check({ ...s, suit: 4 }), false); assert.equal(E.check({ ...s, suit: -1 }), false);
  assert.equal(E.check({ ...s, turn: 'cat' }), false); assert.equal(E.check({ ...s, over: 'maybe' }), false);
  assert.equal(E.check({ ...s, hand: [52, ...s.hand.slice(1)] }), false);
  assert.equal(E.check({}), false); assert.equal(E.check(null), false);
});
