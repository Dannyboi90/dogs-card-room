import test from 'node:test';
import assert from 'node:assert/strict';
import B, { PACK, legal, power, pts, projects, scoring, balotSeat, tally, think, advise } from '../src/js/games/balot.js';
import { kOf, range, seeded, shuffle, suit, val } from '../src/js/cards.js';

const c = str => str.split(' ').filter(Boolean).map(kOf);
const H = 0, D = 1, S = 2, C = 3;
// A table in the middle of a hand. Hands are written out; the rest of the pack goes where it does no harm.
function table({ hands = ['', '', '', ''], trick = [], trump = -1, turn = 0, won = ['', ''], by = 0, dealer = 3 }) {
  return { to: 152, dealer, turn, phase: 'play', round: 1, hands: hands.map(c), up: -1, deck: [], pend: null, says: [null, null, null, null], trump, by, taker: by, shown: -1,
    trick: trick.map(([o, k]) => [o, kOf(k)]), won: won.map(c), tricks: [0, 0], void: [0, 0, 0, 0], calls: [], show: [], pp: [0, 0], bal: -1, bn: 0, sheet: null, score: [0, 0], n: 1, seed: 7, last: null };
}
const can = (z, seat) => legal(z, seat).slice().sort((a, b) => a - b), same = (a, str, why) => assert.deepEqual(a, c(str).sort((x, y) => x - y), why);
const fresh = (seed, o = { to: 152 }) => B.deal(B.start(o, seeded(seed)), o);
function finishHand(s) { // you follow Dog's own advice
  let n = 0;
  while (s.phase !== 'done') {
    const w = B.waiting(s), h = w ? null : B.hint(s);
    s = w ? B.step(s) : s.phase === 'bid' ? B.act(s, h.bid.id) : B.act(s, 'hand', h.i);
    assert.ok(s && !s.rej && B.check(s), 'a legal, valid step'); assert.ok(++n < 80, 'the hand ends');
  }
  return s;
}

test('the pack: 32 cards, Seven to Ace, worth 152 in Hokum and 120 in Sun before the last trick', () => {
  assert.equal(PACK.length, 32);
  assert.ok(PACK.every(k => val(k) === 1 || val(k) >= 7));
  for (const q of range(4)) assert.equal(PACK.reduce((a, k) => a + pts(k, q), 0), 152);
  assert.equal(PACK.reduce((a, k) => a + pts(k, -1), 0), 120);
});

test('rank order: Ace, Ten, King, Queen, Jack, Nine, Eight, Seven; trumps put the Jack and Nine on top', () => {
  const order = t => PACK.filter(k => suit(k) === H).sort((a, b) => power(b, t) - power(a, t)).map(val);
  assert.deepEqual(order(-1), [1, 10, 13, 12, 11, 9, 8, 7]);
  assert.deepEqual(order(H), [11, 9, 1, 10, 13, 12, 8, 7]);
});

test('the deal: five cards each, one turned up, eleven waiting; the dealer’s right speaks first', () => {
  for (const seed of range(30)) {
    const st = B.start({}, seeded(seed)), s = B.deal(st, { to: 152 });
    assert.deepEqual(s.hands.map(h => h.length), [5, 5, 5, 5]);
    assert.equal(s.up, st.order[20]); assert.equal(s.deck.length, 11);
    assert.equal(s.turn, (s.dealer + 1) % 4);
    assert.ok(B.check(s));
    const first = (s.dealer + 1) % 4; // three, then two
    assert.deepEqual(s.hands[first].slice().sort(), [...st.order.slice(0, 3), ...st.order.slice(12, 14)].sort());
  }
});

test('Sun: follow suit if you can, otherwise play anything', () => {
  const z = table({ hands: ['7H KH AS', '', '', ''], trick: [[3, 'AH']] });
  same(can(z, 0), '7H KH');
  same(can(table({ hands: ['KS AS 7D', '', '', ''], trick: [[3, 'AH']] }), 0), 'KS AS 7D');
});

test('Hokum, a trump is led: go higher if an opponent is winning, any trump if your partner is', () => {
  same(can(table({ trump: S, hands: ['7S JS KS AH', '', '', ''], trick: [[3, 'AS']] }), 0), 'JS', 'only the Jack beats the Ace');
  same(can(table({ trump: S, hands: ['7S KS AH', '', '', ''], trick: [[3, '9S']] }), 0), '7S KS', 'nothing higher: any trump');
  same(can(table({ trump: S, hands: ['7S JS KS AH', '', '', ''], trick: [[2, 'AS'], [3, '8S']] }), 0), '7S JS KS', 'Dog is winning: any trump');
  same(can(table({ trump: S, hands: ['KH AH 7D', '', '', ''], trick: [[3, '9S']] }), 0), 'KH AH 7D', 'no trumps: anything');
});

test('Hokum, a plain suit is led: follow, else trump, else beat the trump already there', () => {
  same(can(table({ trump: S, hands: ['7H JS', '', '', ''], trick: [[3, 'AH']] }), 0), '7H', 'following comes first');
  same(can(table({ trump: S, hands: ['7S JS AD', '', '', ''], trick: [[3, 'AH']] }), 0), '7S JS', 'out of the suit: trump it');
  same(can(table({ trump: S, hands: ['7S JS AD', '', '', ''], trick: [[2, '8H'], [3, 'KS']] }), 0), 'JS', 'beat the trump');
  same(can(table({ trump: S, hands: ['7S 8S AD', '', '', ''], trick: [[2, '8H'], [3, 'KS']] }), 0), '7S 8S AD', 'cannot beat it: anything');
});

test('Hokum: when your partner already has the trick you need not trump', () => {
  same(can(table({ trump: S, hands: ['7S AD', '', '', ''], trick: [[1, '7H'], [2, 'AH'], [3, '8H']] }), 0), '7S AD', 'you play last');
  same(can(table({ trump: S, hands: ['7S AD', '', '', ''], trick: [[2, 'AH'], [3, '8H']] }), 0), '7S AD', 'an Ace cannot be beaten in its suit');
  same(can(table({ trump: S, hands: ['7S AD', '', '', ''], trick: [[2, 'KH'], [3, '8H']] }), 0), '7S', 'a King can: trump it');
  same(can(table({ trump: S, hands: ['7S AD', '', '', ''], trick: [[2, 'KH'], [3, '8H']], won: ['AH 10H', ''] }), 0), '7S AD', 'unless the Ace and Ten are gone');
});

test('projects: what counts, what it is worth, and never one card twice', () => {
  const is = (hand, trump, want) => assert.deepEqual(projects(c(hand), 0, trump).map(p => [p.type, p.v]), want, hand);
  is('AH KH QH 7S 8D 9C JD 10S', -1, [['siri', 4]]);
  is('AH KH QH 7S 8D 9C JD 10S', S, [['siri', 2]]);
  is('AH KH 10H 7S 8D 9C JD QS', -1, []); // Ace, Ten, King is strength order, not a run
  is('AH KH QH JH 7S 8D 9C 10S', -1, [['fifty', 10]]);
  is('AH KH QH JH 10H 7S 8D 9C', H, [['hundred', 10]]);
  is('AH AD AS AC 7S 8D 9C JD', -1, [['four', 40]]);
  is('AH AD AS AC 7S 8D 9C JD', H, [['hundred', 10]]);
  is('KH KD KS KC 7S 8D 9C JD', -1, [['hundred', 20]]);
  is('9H 9D 9S 9C 7S 8D KC JD', -1, []); // four Nines score nothing
  is('7H 8H 9H 10H JH QH KH AH', -1, [['hundred', 20], ['siri', 4]]);
  is('KH QH JH 7S 8S 9S AD 10C', D, [['siri', 2], ['siri', 2]]);
  is('KH KD KS KC QH JH 10H 7S', D, [['hundred', 10], ['siri', 2]]);
});

test('only one team’s projects count: value, then four of a kind, then the top card, then the earlier player', () => {
  const p = (hand, seat, t = -1) => projects(c(hand), seat, t), who = (l, first) => scoring(l, first).map(x => x.seat);
  const siriLow = p('7H 8H 9H', 0), siriHigh = p('AS KS QS', 1), fifty = p('7D 8D 9D 10D', 2), run5 = p('AH KH QH JH 10H', 0), four = p('10H 10D 10S 10C', 1);
  assert.deepEqual(who([...siriLow, ...siriHigh], 0), [1]);
  assert.deepEqual(who([...siriLow, ...siriHigh, ...fifty], 0), [0, 2], 'the partner’s project counts too');
  assert.deepEqual(who([...run5, ...four], 0), [1]);
  const a = p('7H 8H 9H', 1), b = p('7S 8S 9S', 2);
  assert.deepEqual(who([...a, ...b], 1), [1]); assert.deepEqual(who([...a, ...b], 2), [2]);
  assert.deepEqual(scoring([], 0), []);
});

test('Balot: the King and Queen of trumps in one hand, unless they are inside that player’s Hundred', () => {
  const h = (a, b = '') => [c(a), c(b), [], []], of = (hands, t) => balotSeat(hands, t, hands.flatMap((x, o) => projects(x, o, t)));
  assert.equal(of(h('KH QH 7S'), H), 0); assert.equal(of(h('KH QH 7S'), -1), -1); assert.equal(of(h('KH 7S', 'QH'), H), -1);
  assert.equal(of(h('KH QH JH 10H'), H), 0, 'a Fifty keeps it');
  assert.equal(of(h('AH KH QH JH 10H'), H), -1); assert.equal(of(h('KH KD KS KC QH'), H), -1);
});

test('score sheet, Hokum: every split of the 162 adds up to 16 and follows the published rounding', () => {
  for (let r = 0; r <= 162; r++) {
    const t = tally({ raw: [162 - r, r], tricks: [4, 4], trump: H, by: 0 });
    const want = r % 10 <= 5 ? Math.floor(r / 10) : Math.ceil(r / 10); // nearest ten, a five goes down
    assert.equal(t.game[1], want, 'defenders with ' + r); assert.equal(t.game[0] + t.game[1], 16);
    assert.equal(t.made, r <= 81, 'the callers need at least half: defenders ' + r);
    assert.deepEqual(t.res, r <= 81 ? t.game : [0, 16]);
  }
});

test('score sheet, Sun: every split of the 130 adds up to 26, a five is not rounded', () => {
  for (let r = 0; r <= 130; r++) {
    const t = tally({ raw: [r, 130 - r], tricks: [4, 4], trump: -1, by: 1 }), u = r % 10;
    const want = u === 5 ? r / 5 : (u < 5 ? r - u : r + 10 - u) / 5;
    assert.equal(t.game[0], want, 'defenders with ' + r); assert.equal(t.game[0] + t.game[1], 26);
    assert.equal(t.made, r <= 65, 'defenders ' + r);
    assert.deepEqual(t.res, r <= 65 ? t.game : [26, 0]);
  }
});

test('score sheet: projects and Balot can save or sink a contract, and a failed contract loses them too', () => {
  const lost = tally({ raw: [70, 92], tricks: [3, 5], trump: H, by: 0 });
  assert.equal(lost.made, false);
  const saved = tally({ raw: [70, 92], tricks: [3, 5], trump: H, by: 0, proj: [5, 0], bal: [2, 0] });
  assert.equal(saved.made, true); assert.deepEqual(saved.res, [14, 9]);
  const sunk = tally({ raw: [92, 70], tricks: [5, 3], trump: H, by: 0, proj: [0, 10] });
  assert.equal(sunk.made, false); assert.deepEqual(sunk.res, [0, 26]);
  assert.deepEqual(tally({ raw: [60, 102], tricks: [3, 5], trump: H, by: 0, proj: [2, 0], bal: [2, 0] }).res, [0, 20]);
});

test('Kaboot: all eight tricks are worth 25 in Hokum and 44 in Sun, plus everything shown', () => {
  assert.deepEqual(tally({ raw: [162, 0], tricks: [8, 0], trump: H, by: 0, proj: [5, 0], bal: [2, 0] }).res, [32, 0]);
  assert.deepEqual(tally({ raw: [130, 0], tricks: [8, 0], trump: -1, by: 0 }).res, [44, 0]);
  assert.deepEqual(tally({ raw: [0, 162], tricks: [0, 8], trump: H, by: 0 }).res, [0, 25]);
});

const bidTable = (dealer, up = '9H') => { const s = fresh(3); const i = PACK.indexOf(kOf(up)); assert.ok(i >= 0); const pool = shuffle(PACK.filter(k => k !== kOf(up)), seeded(9)); return { ...s, dealer, turn: (dealer + 1) % 4, up: kOf(up), hands: range(4).map(o => pool.slice(o * 5, o * 5 + 5)), deck: pool.slice(20) }; };
const say = (s, b) => { // force a bid from any seat, through the same door
  const t = { ...s, turn: 0, dealer: (s.dealer - s.turn + 4) % 4, hands: range(4).map(i => s.hands[(s.turn + i) % 4]), says: range(4).map(i => s.says[(s.turn + i) % 4]), pend: s.pend ? { ...s.pend, seat: (s.pend.seat - s.turn + 4) % 4, ask: s.pend.ask.map(o => (o - s.turn + 4) % 4) } : null };
  const z = B.act(t, b), back = o => o < 0 ? o : (o + s.turn) % 4;
  if (!z) return z;
  return { ...z, turn: back(z.turn), dealer: s.dealer, by: back(z.by), taker: back(z.taker), hands: range(4).map(i => z.hands[(i - s.turn + 4) % 4]), says: range(4).map(i => z.says[(i - s.turn + 4) % 4]), pend: z.pend ? { ...z.pend, seat: back(z.pend.seat), ask: z.pend.ask.map(back) } : null };
};

test('bidding: Hokum takes the open suit, the others may lift it to Sun, then the caller confirms', () => {
  let s = bidTable(0); assert.equal(s.turn, 1);
  assert.deepEqual(B.offers(s, 1), ['pass', 'hokum0', 'sun']);
  s = say(s, 'hokum0');
  assert.deepEqual([s.phase, s.turn, s.pend.ask], ['bid', 2, [2, 3, 0]]);
  assert.deepEqual(B.offers(s, 2), ['pass', 'sun']);
  const over = say(s, 'sun');
  assert.deepEqual([over.phase, over.trump, over.by, over.taker], ['play', -1, 2, 2]);
  s = say(say(say(s, 'pass'), 'pass'), 'pass');
  assert.deepEqual([s.turn, B.offers(s, 1)], [1, ['keep', 'sun']]);
  const kept = say(s, 'keep');
  assert.deepEqual([kept.phase, kept.trump, kept.by, kept.turn], ['play', H, 1, 1], 'the dealer’s right leads');
  assert.ok(kept.hands[1].includes(kOf('9H'))); assert.deepEqual(kept.hands.map(h => h.length), [8, 8, 8, 8]);
  assert.equal(say(s, 'sun').trump, -1);
});

test('bidding: Ashkal is for the last two seats, never on an Ace, and gives the card to the partner', () => {
  let s = bidTable(0);
  assert.equal(say(s, 'ashkal'), null);
  s = say(say(s, 'pass'), 'pass'); // seat 3 sits on the dealer's left
  assert.ok(B.offers(s, 3).includes('ashkal')); assert.ok(B.offers(s, 0).includes('ashkal')); assert.ok(!B.offers(s, 1).includes('ashkal'));
  const z = say(s, 'ashkal');
  assert.deepEqual([z.trump, z.by, z.taker], [-1, 1, 1]); assert.ok(z.hands[1].includes(kOf('9H')));
  const ace = say(say(bidTable(0, 'AH'), 'pass'), 'pass');
  assert.ok(!B.offers(ace, 3).includes('ashkal'));
});

test('bidding: a second round may name any other suit; four more passes and the hand is dropped', () => {
  let s = bidTable(2);
  for (let i = 0; i < 4; i++) s = say(s, 'pass');
  assert.deepEqual([s.round, s.turn], [2, 3]);
  assert.deepEqual(B.offers(s, 3), ['pass', 'hokum1', 'hokum2', 'hokum3', 'sun']);
  let h = say(say(s, 'pass'), 'hokum2'); // only those who have not spoken in this round may lift it
  assert.deepEqual(h.pend.ask, [1, 2]);
  for (let i = 0; i < 4; i++) s = say(s, 'pass');
  assert.equal(s.phase, 'done'); assert.ok(s.sheet.none); assert.equal(B.over(s), null); assert.ok(B.check(s));
  const n = B.deal(B.start({}, seeded(4)), { to: 152 }, s);
  assert.equal(n.dealer, 3, 'the deal moves to the right');
});

test('a wrong card is refused with the reason', () => {
  const rej = (z, card) => B.act(z, 'hand', z.hands[0].indexOf(kOf(card))).rej;
  assert.equal(rej(table({ hands: ['7H AS', '8H', '9H', ''], trick: [[3, 'AH']] }), 'AS'), 'blFollow');
  assert.equal(rej(table({ trump: S, hands: ['7S JS', '', '', ''], trick: [[3, 'AS']] }), '7S'), 'blHigher');
  assert.equal(rej(table({ trump: S, hands: ['7S JS AD', '', '', ''], trick: [[3, 'AH']] }), 'AD'), 'blTrumpIt');
  assert.equal(rej(table({ trump: S, hands: ['7S JS AD', '', '', ''], trick: [[2, '8H'], [3, 'KS']] }), '7S'), 'blHigher');
  assert.equal(B.act(table({ hands: ['7H', '', '', ''], turn: 1 }), 'hand', 0), null, 'not your turn');
});

test('whole hands: every card point is counted once, and the match score follows the sheet', () => {
  let sun = 0, hokum = 0;
  for (const seed of range(60)) {
    const s = finishHand(fresh(seed));
    if (s.sheet.none) { assert.deepEqual(s.score, [0, 0]); continue; }
    s.trump < 0 ? sun++ : hokum++;
    assert.equal(s.sheet.raw[0] + s.sheet.raw[1], s.trump < 0 ? 130 : 162);
    assert.equal(s.tricks[0] + s.tricks[1], 8); assert.equal(s.won.flat().length, 32);
    assert.deepEqual(s.score, s.sheet.res);
    if (s.bal >= 0) assert.equal(s.bn, 2, 'both Balot cards were played');
    assert.ok(!(s.pp[0] && s.pp[1]), 'one team’s projects at most');
    assert.ok(s.sheet.made ? s.sheet.res[s.by % 2] >= s.sheet.res[1 - s.by % 2] || s.sheet.sweep >= 0 : s.sheet.res[s.by % 2] === 0);
  }
  assert.ok(sun > 3 && hokum > 10, 'both contracts are called: ' + sun + ' and ' + hokum);
});

test('a match runs to 152 with the deal moving round; a single hand stops after one', () => {
  for (const seed of [1, 2]) {
    let s = fresh(seed), hands = 0, dealer = s.dealer;
    const r = seeded(seed + 50);
    for (;;) {
      s = finishHand(s); hands++;
      if (B.over(s)) break;
      assert.deepEqual(B.actions(s).map(a => a.id)[0], 'next');
      const n = B.deal(B.start({}, r), { to: 152 }, s);
      assert.equal(n.dealer, (dealer + 1) % 4); assert.deepEqual(n.score, s.score); assert.equal(n.n, s.n + 1);
      dealer = n.dealer; s = n; assert.ok(hands < 80);
    }
    assert.ok(Math.max(...s.score) >= 152); assert.equal(B.over(s), s.score[0] > s.score[1] ? 'won' : 'lost');
    assert.ok(!B.actions(s).some(a => a.id === 'next'));
  }
  assert.equal(B.over({ ...fresh(1), phase: 'done', sheet: {}, score: [160, 160] }), null, 'level at the target: another hand');
  const one = { to: 1 };
  let s = finishHand(fresh(5, one)); let r = seeded(8);
  while (s.sheet.none) s = finishHand(B.deal(B.start(one, r), one, s));
  assert.ok(['won', 'lost', 'draw'].includes(B.over(s)));
});

test('fair play: a computer player’s bid and card do not change when the cards it cannot see change', () => {
  for (const seed of range(12)) {
    let s = fresh(100 + seed);
    while (s.phase !== 'done') {
      const me = s.turn, waiting = s.trick.length === 4;
      if (!waiting && me !== 0) {
        const r0 = seeded(seed + 1), hidden = [], others = range(4).filter(o => o !== me), open = s.shown >= 0 && s.taker !== me ? s.shown : -1;
        others.forEach(o => s.hands[o].forEach(k => { if (k !== open) hidden.push(k); })); hidden.push(...s.deck);
        const mix = shuffle(hidden.slice(), r0), take = n => mix.splice(0, n);
        const t = { ...s, hands: s.hands.map((h, o) => o === me ? h : h.includes(open) ? [open, ...take(h.length - 1)] : take(h.length)), calls: [], bal: -1 };
        t.deck = take(s.deck.length);
        const a = seeded(s.seed), b = seeded(s.seed);
        if (s.phase === 'bid') assert.equal(advise(t, me, b), advise(s, me, a)); else assert.equal(think(t, me, b), think(s, me, a));
      }
      const h = waiting || me !== 0 ? null : B.hint(s);
      s = h ? (s.phase === 'bid' ? B.act(s, h.bid.id) : B.act(s, 'hand', h.i)) : B.step(s);
    }
  }
});

test('the computer players are worth playing against: they beat a table that plays legal cards at random', () => {
  let good = 0, bad = 0;
  for (const seed of range(80)) {
    const r = seeded(seed), o = { to: 1 };
    let s = fresh(500 + seed, o);
    while (s.phase === 'bid') s = s.turn === 0 && !B.waiting(s) ? B.act(s, B.hint(s).bid.id) : B.step(s);
    while (s.phase !== 'done') { // you and Dog think, the other two do not
      if (s.trick.length === 4) { s = B.step(s); continue; }
      const L = legal(s, s.turn), k = s.turn % 2 ? L[r(L.length)] : think(s, s.turn, r);
      const z = structuredClone(s); z.hands[z.turn].splice(z.hands[z.turn].indexOf(k), 1); z.trick.push([z.turn, k]); z.turn = (z.turn + 1) % 4; s = z;
    }
    if (!s.sheet.none) { good += s.sheet.raw[0]; bad += s.sheet.raw[1]; }
  }
  assert.ok(good > bad * 1.25, 'thinking pays: ' + good + ' against ' + bad);
});

test('the view hides every card you may not see and marks the ones you cannot play', () => {
  for (const seed of range(8)) {
    let s = fresh(seed), n = 0;
    while (s.phase !== 'done') {
      for (const W of [304, 390, 768, 1132]) {
        const v = B.view(s, W, { index: 'auto' }), shown = v.cards.filter(x => x.k >= 0).map(x => x.k), may = [...s.hands[0], ...s.trick.map(t => t[1]), ...(s.up >= 0 ? [s.up] : [])];
        assert.deepEqual(shown.sort((a, b) => a - b), may.sort((a, b) => a - b));
        assert.equal(v.cards.length, 32);
        for (const x of v.cards) assert.ok(x.x >= 0 && x.x + v.M.cw <= v.M.W && x.y >= 0 && x.y + v.M.ch <= v.h, 'inside the table at ' + W);
        const hand = v.cards.filter(x => x.p === 'hand').sort((a, b) => a.i - b.i);
        for (let i = 1; i < hand.length; i++) assert.ok(hand[i].x - hand[i - 1].x >= v.M.cw * 0.6, 'index readable at ' + W);
      }
      if (s.phase === 'play' && s.turn === 0 && s.trick.length < 4) { const v = B.view(s, 390, {}); assert.deepEqual(v.cards.filter(x => x.p === 'hand' && !x.dim).map(x => x.k).sort(), legal(s, 0).sort()); n++; }
      const h = B.waiting(s) ? null : B.hint(s);
      s = h ? (s.phase === 'bid' ? B.act(s, h.bid.id) : B.act(s, 'hand', h.i)) : B.step(s);
    }
    if (!s.sheet.none) assert.equal(n, 8);
  }
});

test('a damaged save is refused', () => {
  const s = fresh(1); assert.ok(B.check(JSON.parse(JSON.stringify(s))));
  for (const bad of [{ hands: [[], [], [], []] }, { up: s.hands[0][0] }, { turn: 7 }, { score: [1] }, { phase: 'x' }, { score: [-1, 0] }, { deck: null }]) assert.equal(B.check({ ...s, ...bad }), false, JSON.stringify(bad));
});
