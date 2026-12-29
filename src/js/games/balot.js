import { val, suit, shuffle, range, clone, seeded, metrics } from '../cards.js';

// Balot, the Saudi partnership game. Rules follow the set published at pagat.com/jass/baloot.html, without doubling.
// Seats run counterclockwise: 0 you, 1 the player on your right, 2 Dog (your partner), 3 the player on your left.
export const PACK = range(52).filter(k => val(k) === 1 || val(k) >= 7); // Seven to Ace, 32 cards
const PLAIN = [7, 8, 9, 11, 12, 13, 10, 1], TRUMP = [7, 8, 12, 13, 10, 1, 9, 11], RUN = [7, 8, 9, 10, 11, 12, 13, 1]; // weakest first
const SUN_PTS = { 1: 11, 10: 10, 13: 4, 12: 3, 11: 2 }, TRUMP_PTS = { 11: 20, 9: 14, 1: 11, 10: 10, 13: 4, 12: 3 };
const next = seat => (seat + 1) % 4;
const team = seat => seat % 2; // 0: you and Dog, 1: the other two
export const pts = (k, trump) => (suit(k) === trump ? TRUMP_PTS : SUN_PTS)[val(k)] || 0;
export const power = (k, trump) => suit(k) === trump ? 10 + TRUMP.indexOf(val(k)) : PLAIN.indexOf(val(k));
const beats = (a, b, trump) => suit(a) === suit(b) ? power(a, trump) > power(b, trump) : suit(a) === trump;
const winning = z => z.trick.reduce((b, t) => beats(t[1], b[1], z.trump) ? t : b); // [seat, card] on top of the trick
const played = (z, k) => z.won[0].includes(k) || z.won[1].includes(k) || z.trick.some(t => t[1] === k);
// Nothing left in play can beat this plain card within its own suit.
const master = (z, k) => PLAIN.slice(PLAIN.indexOf(val(k)) + 1).every(v => played(z, suit(k) * 13 + v - 1));

export function legal(z, seat = z.turn) {
  const h = z.hands[seat], t = z.trick;
  if (!t.length) return h.slice();
  const led = suit(t[0][1]), same = h.filter(k => suit(k) === led);
  if (z.trump < 0) return same.length ? same : h.slice();
  const top = winning(z), mate = team(top[0]) === team(seat);
  const over = h.filter(k => suit(k) === z.trump && beats(k, top[1], z.trump));
  if (led === z.trump) return !same.length ? h.slice() : !mate && over.length ? over : same; // go higher if an opponent is winning
  if (same.length) return same;
  if (mate && (t.length === 3 || master(z, top[1]))) return h.slice(); // your partner already has it
  return over.length ? over : h.slice(); // trump it, and beat any trump already there
}

// ---- projects ------------------------------------------------------------------------------
const WORTH = { siri: [4, 2], fifty: [10, 5], hundred: [20, 10], four: [40, 40] }; // [Sun, Hokum]
export function projects(hand, seat, trump) {
  const sun = trump < 0, found = [], add = (type, set, cards, high) => found.push({ seat, type, set, cards, high, v: WORTH[type][sun ? 0 : 1] });
  for (const v of [1, 13, 12, 11, 10]) {
    const four = hand.filter(k => val(k) === v);
    if (four.length === 4) add(v === 1 && sun ? 'four' : 'hundred', 1, four, RUN.indexOf(v));
  }
  for (let q = 0; q < 4; q++) for (let a = 0; a < 8; a++) for (const [n, type] of [[3, 'siri'], [4, 'fifty'], [5, 'hundred']]) {
    if (a + n > 8) continue;
    const run = RUN.slice(a, a + n).map(v => q * 13 + v - 1);
    if (run.every(k => hand.includes(k))) add(type, 0, run, a + n - 1);
  }
  let best = [];
  const sum = l => l.reduce((a, p) => a + p.v * 100 + p.high, 0);
  found.forEach((a, i) => { // at most two, and no card in both
    if (sum([a]) > sum(best)) best = [a];
    found.slice(i + 1).forEach(b => { if (!a.cards.some(k => b.cards.includes(k)) && sum([a, b]) > sum(best)) best = [a, b]; });
  });
  return best.sort((a, b) => b.v - a.v || b.set - a.set || b.high - a.high);
}
// The better project scores: value, then four of a kind over a run, then the higher top card, then the earlier player.
const outranks = (a, b, first) => a.v - b.v || a.set - b.set || a.high - b.high || (b.seat - first + 4) % 4 - (a.seat - first + 4) % 4;
export function scoring(all, first) { // the projects that count: every project of the team that holds the best one
  if (!all.length) return [];
  const top = all.reduce((b, p) => outranks(p, b, first) > 0 ? p : b);
  return all.filter(p => team(p.seat) === team(top.seat));
}
// The King and Queen of trumps in one hand. They do not count again inside that player's Hundred.
export function balotSeat(hands, trump, all) {
  if (trump < 0) return -1;
  const pair = [trump * 13 + 12, trump * 13 + 11], seat = hands.findIndex(h => pair.every(k => h.includes(k)));
  return seat >= 0 && all.some(p => p.seat === seat && p.type === 'hundred' && p.cards.some(k => pair.includes(k))) ? -1 : seat;
}

// ---- scoring -------------------------------------------------------------------------------
// raw: card points by team, the last trick's ten included. Returns the whole score sheet of the hand.
export function tally({ raw, tricks, trump, by, proj = [0, 0], bal = [0, 0] }) {
  const d = team(by), c = 1 - d, sun = trump < 0, all = sun ? 26 : 16, r = raw[c], u = r % 10, game = [0, 0], res = [0, 0];
  game[c] = sun ? (u === 5 ? r / 5 : Math.round(r / 10) * 2) : Math.floor((r + 4) / 10); // in Hokum a five rounds down
  game[d] = all - game[c];
  const tot = [0, 1].map(t => game[t] + proj[t] + bal[t]), extra = proj[0] + proj[1] + bal[0] + bal[1];
  const sweep = tricks[0] === 8 ? 0 : tricks[1] === 8 ? 1 : -1;
  const made = tot[d] > tot[c] || (tot[d] === tot[c] && !(sun ? u >= 1 && u <= 4 : u >= 2 && u <= 5)); // level: whoever lost more in the rounding wins
  if (sweep >= 0) res[sweep] = (sun ? 44 : 25) + extra;
  else if (made) { res[0] = tot[0]; res[1] = tot[1]; } else res[c] = all + extra;
  return { raw, game, proj, bal, res, made, sweep, by, trump };
}

const sorted = (h, trump) => h.slice().sort((a, b) => [0, 2, 1, 3].indexOf(suit(a)) - [0, 2, 1, 3].indexOf(suit(b)) || power(b, trump) - power(a, trump));
const rawOf = (z, last) => [0, 1].map(t => z.won[t].reduce((a, k) => a + pts(k, z.trump), 0) + (last === t ? 10 : 0));

function put(z, seat, k) { // no rules here: the caller has checked them
  const h = z.hands[seat];
  if (z.trick.length && suit(k) !== suit(z.trick[0][1])) z.void[seat] |= 1 << suit(z.trick[0][1]); // everyone saw that
  h.splice(h.indexOf(k), 1); z.trick.push([seat, k]); z.turn = next(seat);
}
function collect(z) {
  const [seat] = winning(z), t = team(seat);
  z.won[t].push(...z.trick.map(x => x[1])); z.tricks[t]++; z.trick = []; z.turn = seat;
  return seat;
}

// ---- what the computer players think ------------------------------------------------------
// A seat knows its own cards, everything on the table, who took the open card and who has run out of a suit.
// It imagines the rest at random, plays each idea out many times and keeps the one that scores best.
function imagine(z, me, r) {
  const x = { hands: [[], [], [], []], trick: z.trick.map(t => t.slice()), won: [z.won[0].slice(), z.won[1].slice()], tricks: z.tricks.slice(), void: z.void.slice(), trump: z.trump, by: z.by, turn: z.turn };
  x.hands[me] = z.hands[me].slice();
  const others = [1, 2, 3].map(i => (me + i) % 4), shown = z.shown >= 0 && z.taker !== me && !played(z, z.shown) ? z.shown : -1;
  const pool = PACK.filter(k => !z.hands[me].includes(k) && !played(z, k) && k !== shown);
  for (let tries = 0; ; tries++) {
    shuffle(pool, r);
    let at = 0, ok = true;
    for (const o of others) {
      const has = shown >= 0 && z.taker === o ? [shown] : [], n = z.hands[o].length - has.length;
      x.hands[o] = has.concat(pool.slice(at, at += n));
      if (x.hands[o].some(k => k !== shown && z.void[o] >> suit(k) & 1)) ok = false;
    }
    if (ok || tries > 24) return x;
  }
}
function habit(x) { // a quick, sensible card for playing an imagined hand to its end
  const L = legal(x), t = x.trump, cost = k => pts(k, t) * 100 + power(k, t), cheap = l => l.reduce((b, k) => cost(k) < cost(b) ? k : b);
  if (L.length === 1) return L[0];
  if (!x.trick.length) {
    const tr = L.filter(k => suit(k) === t), sure = L.filter(k => suit(k) !== t && master(x, k));
    if (t >= 0 && team(x.by) === team(x.turn) && tr.length > 1) { const top = tr.reduce((b, k) => power(k, t) > power(b, t) ? k : b); if (TRUMP.slice(power(top, t) - 9).every(v => played(x, t * 13 + v - 1))) return top; }
    return sure.length ? sure[0] : cheap(L.some(k => suit(k) !== t) ? L.filter(k => suit(k) !== t) : L);
  }
  const top = winning(x), mate = team(top[0]) === team(x.turn), win = L.filter(k => beats(k, top[1], t));
  if (mate && (x.trick.length === 3 || suit(top[1]) === t || master(x, top[1]))) return L.reduce((b, k) => pts(k, t) > pts(b, t) && suit(k) !== t ? k : b, cheap(L)); // feed the partner
  if (win.length) return x.trick.length === 3 ? win.reduce((b, k) => pts(k, t) > pts(b, t) ? k : b) : win.reduce((b, k) => suit(k) !== t && master(x, k) ? k : b, cheap(win));
  return cheap(L);
}
function playOut(x, us, extra) {
  let last = -1;
  while (x.trick.length || x.hands.some(h => h.length)) {
    if (x.trick.length === 4) { last = team(collect(x)); continue; }
    put(x, x.turn, habit(x));
  }
  const s = tally({ raw: rawOf(x, last), tricks: x.tricks, trump: x.trump, by: x.by, ...extra });
  return s.res[us] - s.res[1 - us];
}
export function think(z, me, r, rounds = 16) {
  const L = legal(z, me);
  if (L.length === 1) return L[0];
  const score = L.map(() => 0), extra = { proj: z.pp, bal: [0, 0] };
  for (let n = 0; n < rounds; n++) {
    const deal = imagine(z, me, r);
    L.forEach((k, j) => { const x = { ...deal, hands: deal.hands.map(h => h.slice()), trick: deal.trick.slice(), won: deal.won.map(w => w.slice()), tricks: deal.tricks.slice(), void: deal.void.slice() }; put(x, me, k); score[j] += playOut(x, team(me), extra); });
  }
  return L[score.indexOf(Math.max(...score))];
}
// What a contract is worth to seat me, on average, in match points.
function worth(z, me, r, { trump, by, taker }, rounds = 26) {
  let sum = 0;
  const first = next(z.dealer);
  for (let n = 0; n < rounds; n++) {
    const pool = shuffle(PACK.filter(k => !z.hands[me].includes(k) && k !== z.up), r), hands = [[], [], [], []];
    for (let o = 0; o < 4; o++) {
      const h = o === me ? z.hands[me].slice() : [];
      if (o === taker) h.push(z.up);
      while (h.length < 8) h.push(pool.pop());
      hands[o] = h;
    }
    const all = scoring(hands.flatMap((h, o) => projects(h, o, trump)), first), proj = [0, 0], bal = [0, 0], b = balotSeat(hands, trump, all);
    all.forEach(p => { proj[team(p.seat)] += p.v; }); if (b >= 0) bal[team(b)] = 2;
    sum += playOut({ hands, trick: [], won: [[], []], tricks: [0, 0], void: [0, 0, 0, 0], trump, by, turn: first }, team(me), { proj, bal });
  }
  return sum / rounds;
}
const BOLD = 1; // a computer player calls when the contract is worth at least this many points on average
export function advise(z, me, r) {
  const o = offers(z, me), rate = b => worth(z, me, r, b === 'sun' ? { trump: -1, by: me, taker: me } : b === 'ashkal' ? { trump: -1, by: (me + 2) % 4, taker: (me + 2) % 4 } : { trump: +b.slice(5), by: me, taker: me });
  if (z.pend) {
    const now = worth(z, me, r, { trump: z.pend.q, by: z.pend.seat, taker: z.pend.seat }), sun = rate('sun');
    return sun > now + BOLD && sun > 0 ? 'sun' : o.includes('keep') ? 'keep' : 'pass';
  }
  let best = 'pass', top = BOLD;
  for (const b of o) if (b !== 'pass') { const w = rate(b); if (w > top) { top = w; best = b; } }
  return best;
}

// ---- bidding -------------------------------------------------------------------------------
// While a Hokum is waiting, the others may only take it over as Sun. Then its caller keeps it or turns it into Sun.
export function offers(z, seat) {
  if (z.pend) return z.pend.ask.length ? ['pass', 'sun'] : ['keep', 'sun'];
  const late = seat === z.dealer || next(seat) === z.dealer; // the dealer and the player on the dealer's left
  if (z.round === 1) return ['pass', 'hokum' + suit(z.up), 'sun', ...(late && val(z.up) !== 1 ? ['ashkal'] : [])];
  return ['pass', ...range(4).filter(q => q !== suit(z.up)).map(q => 'hokum' + q), 'sun'];
}
function award(z, trump, by, taker) { // deal the rest: two to whoever takes the open card, three to everyone else
  Object.assign(z, { trump, by, taker, shown: z.up, pend: null, phase: 'play', turn: next(z.dealer) });
  z.hands[taker].push(z.up); z.up = -1;
  for (let i = 1; i <= 4; i++) { const o = (z.dealer + i) % 4; while (z.hands[o].length < 8) { const k = z.deck.pop(); z.hands[o].push(k); z.ev.push(['deal', k]); } }
  z.hands = z.hands.map(h => sorted(h, trump));
  z.calls = z.hands.flatMap((h, o) => projects(h, o, trump));
  z.bal = balotSeat(z.hands, trump, z.calls);
}
function bid(s, b) {
  const z = clone(s), me = z.turn, q = b.startsWith('hokum') ? +b.slice(5) : -1;
  z.ev = []; z.last = { act: 'bid', who: me, b: q >= 0 ? 'hokum' : b, q: z.pend && b === 'keep' ? z.pend.q : q };
  z.says[me] = { b: z.last.b, q: z.last.q };
  if (b === 'sun') award(z, -1, me, me);
  else if (b === 'ashkal') award(z, -1, (me + 2) % 4, (me + 2) % 4);
  else if (b === 'keep') award(z, z.pend.q, me, me);
  else if (q >= 0) {
    const turnOrder = [1, 2, 3, 4].map(i => (z.dealer + i) % 4);
    z.pend = { seat: me, q, ask: z.round === 1 ? turnOrder.filter(o => o !== me) : turnOrder.slice(turnOrder.indexOf(me) + 1) };
    z.turn = z.pend.ask.length ? z.pend.ask[0] : me;
  } else if (z.pend) { z.pend.ask.shift(); z.turn = z.pend.ask.length ? z.pend.ask[0] : z.pend.seat; }
  else if (me === z.dealer) { // the last to speak
    if (z.round === 1) { z.round = 2; z.turn = next(z.dealer); z.says = [null, null, null, null]; } else { z.phase = 'done'; z.sheet = { none: 1 }; z.last = { act: 'none' }; }
  } else z.turn = next(me);
  return z;
}

function lay(s, k) {
  const z = clone(s), me = z.turn;
  z.ev = [['slide', k]]; z.last = { act: 'play', who: me, k };
  put(z, me, k);
  if (me === z.bal && suit(k) === z.trump && val(k) >= 12 && ++z.bn === 2) z.last.bal = 1; // the second of the pair
  return z;
}
function sweepUp(s) {
  const z = clone(s), cards = z.trick.map(t => t[1]), first = !z.tricks[0] && !z.tricks[1], who = collect(z);
  z.ev = [['square', cards[0]]]; z.last = { act: 'take', who };
  if (first) { // the second trick: the better projects are shown and counted
    z.show = scoring(z.calls, next(z.dealer)); z.last.show = z.show.length;
    z.show.forEach(p => { z.pp[team(p.seat)] += p.v; });
  }
  if (!z.hands.some(h => h.length)) {
    const bal = [0, 0]; if (z.bal >= 0) bal[team(z.bal)] = 2;
    z.sheet = tally({ raw: rawOf(z, team(who)), tricks: z.tricks, trump: z.trump, by: z.by, proj: z.pp, bal });
    z.sheet.last = team(who);
    z.score = z.score.map((a, t) => a + z.sheet.res[t]);
    z.phase = 'done'; z.last = { act: 'end' };
    if (z.sheet.res[0] > z.sheet.res[1]) z.ev.push(['win', cards[0]]);
  }
  return z;
}

export default {
  id: 'balot',
  caps: { undo: 0, hint: 1, inspect: 0 },
  opts: [{ k: 'to', v: [152, 1], d: 152 }],
  start: (o, rint) => ({ order: shuffle(PACK.slice(), rint), dealer: rint(4), seed: rint(0x7fffffff) }),

  // Three cards each, then two, from the dealer's right. The next card is turned up. carry = the match so far.
  deal(st, o, carry) {
    const dealer = carry ? next(carry.dealer) : st.dealer, hands = [[], [], [], []];
    let at = 0;
    for (const n of [3, 2]) for (let i = 1; i <= 4; i++) { hands[(dealer + i) % 4].push(...st.order.slice(at, at + n)); at += n; }
    return {
      to: o.to === 1 ? 1 : 152, dealer, turn: next(dealer), phase: 'bid', round: 1, hands: hands.map(h => sorted(h, -1)), up: st.order[20], deck: st.order.slice(21).reverse(),
      pend: null, says: [null, null, null, null], trump: -1, by: -1, taker: -1, shown: -1, trick: [], won: [[], []], tricks: [0, 0], void: [0, 0, 0, 0],
      calls: [], show: [], pp: [0, 0], bal: -1, bn: 0, sheet: null, score: carry ? carry.score.slice() : [0, 0], n: carry ? carry.n + 1 : 1, seed: st.seed, last: null,
    };
  },

  legal, offers,
  waiting: s => s.phase === 'play' && s.trick.length === 4 ? 1150 : s.phase !== 'done' && s.turn !== 0 ? (s.phase === 'bid' ? 900 : 720) : 0, // how long until the table moves by itself
  step(s) { // one visible step by the table or by a computer player
    if (!this.waiting(s)) return null;
    if (s.trick.length === 4) return sweepUp(s);
    const r = seeded(s.seed), z = s.phase === 'bid' ? bid(s, advise(s, s.turn, r)) : lay(s, think(s, s.turn, r));
    z.seed = r.seed();
    return z;
  },
  act(s, p, i) {
    if (s.phase === 'done' || s.turn !== 0 || s.trick.length === 4) return null;
    if (s.phase === 'bid') return offers(s, 0).includes(p) ? bid(s, p) : null;
    const k = p === 'hand' ? s.hands[0][i] : undefined;
    if (k === undefined) return null;
    const L = legal(s, 0);
    if (L.includes(k)) return lay(s, k);
    return { rej: L.some(c => suit(c) === suit(s.trick[0][1])) ? (suit(k) === suit(s.trick[0][1]) ? 'blHigher' : 'blFollow') : suit(k) === s.trump ? 'blHigher' : 'blTrumpIt' };
  },

  pick: () => null, dests: () => [], move: () => null,
  over(s) {
    if (s.phase !== 'done' || s.sheet.none) return null;
    const [a, b] = s.score;
    if (s.to === 1) return a > b ? 'won' : a < b ? 'lost' : 'draw';
    return Math.max(a, b) < 152 || a === b ? null : a > b ? 'won' : 'lost';
  },
  won(s) { return this.over(s) === 'won'; },
  busy(s) { return s.n > 1 || s.phase !== 'bid' || s.says.some(Boolean); }, // a match worth asking about before it is cleared
  actions(s) {
    if (s.phase === 'done') return [...(this.over(s) ? [] : [{ id: 'next', label: 'blNext' }]), ...(s.sheet.none ? [] : [{ id: 'sheet', label: 'blSheet' }])];
    if (s.phase !== 'bid' || s.turn !== 0) return [];
    return offers(s, 0).map(b => b.startsWith('hokum') ? { id: b, label: 'blHokumOf', q: +b.slice(5) } : b === 'keep' ? { id: b, label: 'blKeep', q: s.pend.q } : { id: b, label: b === 'pass' ? 'pass' : b === 'sun' ? 'blSun' : 'blAshkal' });
  },
  hint(s) {
    if (s.phase === 'done' || s.turn !== 0 || s.trick.length === 4) return { none: 1, dead: 0 };
    const r = seeded(s.seed);
    if (s.phase === 'bid') { const b = advise(s, 0, r), a = this.actions(s).find(x => x.id === b); return { p: 'up', i: 0, why: 'blHint', bid: a }; }
    const k = think(s, 0, r);
    return { p: 'hand', i: s.hands[0].indexOf(k), k, why: 'hPlay' };
  },
  stats: s => [['stUs', s.score[0]], ['stThem', s.score[1]], ...(s.by >= 0 ? [['stCall', s.trump < 0 ? { label: 'blSun' } : { label: 'blHokumOf', q: s.trump }]] : [])],

  check(s) {
    try {
      const all = [...s.hands.flat(), ...s.deck, ...(s.up >= 0 ? [s.up] : []), ...s.won.flat(), ...s.trick.map(t => t[1])];
      return all.length === 32 && new Set(all).size === 32 && all.every(k => PACK.includes(k)) && ['bid', 'play', 'done'].includes(s.phase) && [1, 152].includes(s.to)
        && [s.dealer, s.turn].every(o => Number.isInteger(o) && o >= 0 && o < 4) && s.score.length === 2 && s.score.every(x => Number.isInteger(x) && x >= 0)
        && s.trump >= -1 && s.trump < 4 && s.trick.length <= 4 && s.void.length === 4 && s.says.length === 4 && Array.isArray(s.calls) && Array.isArray(s.show) && s.pp.length === 2
        && (s.phase !== 'bid' || s.up >= 0) && (s.phase !== 'done' || !!s.sheet) && (s.phase !== 'play' || s.by >= 0);
    } catch { return false; }
  },

  pile: p => ({ hand: ['pHand'], h1: ['blRightHand'], h2: ['pDog'], h3: ['blLeftHand'], deck: ['pStock'], up: ['blUp'], trick: ['blTrick'], w0: ['blUs'], w1: ['blThem'] })[p] || ['blTrick'],

  view(s, W, set) {
    const most = set && set.tall ? Math.max(44, Math.min(88, Math.floor((set.tall - 106) / 5.55))) : 88; // your hand and the trick have to fit a sideways phone together
    const M = metrics(W, 6, { ...set, max: most }), { cw, ch, g } = M, cards = [], spots = [], mid = Math.round((M.W - cw) / 2), wide = Math.min(M.W, Math.round(cw * 8.4)), left = Math.round((M.W - wide) / 2) + g, right = M.W - left - cw, line = 20; // on a wide table the seats stay together
    const y1 = g + ch + line + 4, half = Math.round(ch * 0.48), y2 = y1 + 2 * half + ch + 2 * line + 4, back = Math.round(cw * 0.24), side = Math.round((2 * half) / 7);
    const tag = (seat, x, y, al) => spots.push({ id: 's' + seat, x, y, t: 'tag', seat, al, on: 0, say: s.says[seat] && s.phase === 'bid' ? s.says[seat] : seat === s.by && s.phase !== 'bid' ? { b: s.trump < 0 ? 'sun' : 'hokum', q: s.trump } : null, deal: seat === s.dealer && s.phase !== 'play', now: s.phase !== 'done' && s.trick.length < 4 && s.turn === seat,
      calls: s.phase !== 'play' ? [] : (s.show.length ? s.show : !s.tricks[0] && !s.tricks[1] && s.trick.some(t => t[0] === seat) ? s.calls : []).filter(p => p.seat === seat).map(p => p.type) });
    tag(2, mid, y1 - line, 'c'); tag(3, left, y1 + 2 * half + ch + 3, 'l'); tag(1, right, y1 + 2 * half + ch + 3, 'r'); tag(0, mid, y2 + ch + 3, 'c'); // your own name goes under your cards: a call and a project can make the names above them long
    s.hands[2].forEach((n, i) => cards.push({ n, k: -1, x: Math.round(mid + (i - (s.hands[2].length - 1) / 2) * back), y: g, z: i, p: 'h2', i, up: 0, on: 0 }));
    for (const [seat, x] of [[3, left], [1, right]]) s.hands[seat].forEach((n, i) => cards.push({ n, k: -1, x, y: y1 + i * side, z: i, p: 'h' + seat, i, up: 0, on: 0 }));
    s.won.forEach((w, t) => {
      const x = t ? left : right;
      spots.push({ id: 'w' + t, x, y: g, t: 'none', on: 0 });
      if (s.tricks[t]) spots.push({ id: 'n' + t, x, y: y1 - line, t: 'tag', al: t ? 'l' : 'r', on: 0, pile: 'w' + t, n: s.tricks[t] });
      w.forEach((n, i) => cards.push({ n, k: -1, x, y: g, z: i, p: 'w' + t, i, up: 0, on: 0 }));
    });
    if (s.phase === 'bid' || (s.phase === 'done' && s.up >= 0)) {
      const dx = mid - Math.round((cw + g) / 2), ux = mid + Math.round((cw + g) / 2);
      spots.push({ id: 'deck', x: dx, y: y1 + half, t: 'none' });
      s.deck.forEach((n, i) => cards.push({ n, k: -1, x: dx, y: y1 + half, z: i, p: 'deck', i, up: 0, on: 0 }));
      cards.push({ n: s.up, k: s.up, x: ux, y: y1 + half, z: 0, p: 'up', i: 0, up: 1, on: 0 });
    } else if (s.trump >= 0 && !s.trick.length) spots.push({ id: 'house', x: mid, y: y1 + half, t: 'house', s: s.trump });
    const at = [[mid, y1 + 2 * half], [mid + cw + g, y1 + half], [mid, y1], [mid - cw - g, y1 + half]];
    s.trick.forEach(([seat, n], i) => cards.push({ n, k: n, x: at[seat][0], y: at[seat][1], z: 40 + i, p: 'trick', i, up: 1, on: 0 }));
    const h = s.hands[0], step = Math.min(cw + g, h.length > 1 ? Math.floor((M.W - 2 * g - cw) / (h.length - 1)) : 0), x0 = Math.round((M.W - (step * (h.length - 1) + cw)) / 2);
    const mine = s.phase === 'play' && s.turn === 0 && s.trick.length < 4, can = mine ? legal(s, 0) : h;
    h.forEach((n, i) => cards.push({ n, k: n, x: x0 + i * step, y: y2, z: i, p: 'hand', i, up: 1, on: mine, dim: !can.includes(n) }));
    return { cards, spots, h: y2 + ch + line + g, M, deck: [mid - Math.round((cw + g) / 2), y1 + half] };
  },
};
