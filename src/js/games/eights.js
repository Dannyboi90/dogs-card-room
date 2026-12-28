import { val, suit, shuffle, range, clone, seeded, metrics } from '../cards.js';

const top = a => a[a.length - 1];
const legal = (s, k) => val(k) === 8 || suit(k) === s.suit || val(k) === val(top(s.pile));
const canDraw = s => s.stock.length > 0 || s.pile.length > 1;

// When the stock runs out, the discard pile except its top card is shuffled into a new stock.
function drawOne(z) {
  if (!z.stock.length) {
    const r = seeded(z.seed);
    z.stock = shuffle(z.pile.splice(0, z.pile.length - 1), r);
    z.seed = r.seed();
  }
  return z.stock.pop();
}

function endTurn(z, stuck) {
  if (!z.hand.length) z.over = 'you';
  else if (!z.dog.length) z.over = 'dog';
  else {
    z.passes = stuck ? z.passes + 1 : 0;
    if (z.passes >= 2) { // both players passed with nothing to draw: fewest cards wins
      z.over = z.hand.length < z.dog.length ? 'you' : z.hand.length > z.dog.length ? 'dog' : 'draw';
      z.blocked = 1;
    }
  }
  z.turn = z.turn === 'you' ? 'dog' : 'you'; z.drew = 0; z.drawn = -1;
  if (z.over) z.ev.push([z.over === 'you' ? 'win' : 'square', top(z.pile)]);
}

export default {
  id: 'eights',
  caps: { undo: 0, hint: 1, inspect: 0 },
  opts: [],
  start: (o, rint) => ({ order: shuffle(range(52), rint), seed: rint(0x7fffffff) }),

  // Seven cards each, the first non-eight from the remainder face up, 37 in the stock.
  deal(st) {
    const rest = st.order.slice(14), i = rest.findIndex(k => val(k) !== 8), starter = rest.splice(i, 1)[0];
    return { hand: st.order.slice(0, 7), dog: st.order.slice(7, 14), stock: rest.reverse(), pile: [starter], suit: suit(starter), turn: 'you', drew: 0, drawn: -1, need: 0, passes: 0, over: null, seed: st.seed, last: null };
  },

  legal, canDraw,
  act(s, p, i) {
    if (s.over || s.turn !== 'you' || s.need) return null;
    const mine = s.hand.some(k => legal(s, k));
    if (p === 'hand') {
      const k = s.hand[i];
      if (k === undefined) return null;
      if (!legal(s, k)) return { rej: 'e8NoPlay' };
      const z = clone(s);
      z.hand.splice(i, 1); z.pile.push(k); z.ev = [['slide', k]]; z.last = { who: 'you', act: 'play', k };
      if (val(k) === 8 && z.hand.length) z.need = 1; // an eight always asks for a house
      else { z.suit = suit(k); endTurn(z); }
      return z;
    }
    if (p === 'stock' || p === 'pass') {
      if (mine) return { rej: 'e8HavePlay' };
      if (p === 'pass' && !s.drew && canDraw(s)) return { rej: 'hDraw' }; // with no play, draw first
      const z = clone(s);
      z.ev = [];
      if (p === 'stock' && !s.drew && canDraw(s)) {
        const n = drawOne(z);
        z.hand.push(n); z.drew = 1; z.drawn = n; z.ev.push(['deal', n]); z.last = { who: 'you', act: 'draw', k: n };
        if (!legal(z, n)) { z.last = { who: 'you', act: 'drawpass', k: n }; endTurn(z); }
        return z;
      }
      z.last = { who: 'you', act: 'pass' };
      endTurn(z, !s.drew); // passing without having been able to draw counts toward a block
      return z;
    }
    return null;
  },

  choose(s, q) {
    if (!s.need || !Number.isInteger(q) || q < 0 || q > 3) return null;
    const z = clone(s);
    z.suit = q; z.need = 0; z.ev = [['found', top(z.pile)]]; z.last = { who: 'you', act: 'eight', k: top(z.pile), suit: q };
    endTurn(z);
    return z;
  },

  // Dog's turn, one visible step at a time. She reads her own hand, the top discard and the house in play. Nothing else.
  dogStep(s) {
    if (s.over || s.turn !== 'dog') return null;
    const z = clone(s), r = seeded(z.seed), count = [0, 0, 0, 0];
    z.ev = [];
    z.dog.forEach(k => { if (val(k) !== 8) count[suit(k)]++; });
    const can = z.dog.filter(k => legal(z, k)), plain = can.filter(k => val(k) !== 8);
    const pickBest = list => { const m = Math.max(...list.map(k => count[suit(k)])), b = list.filter(k => count[suit(k)] === m); return b[r(b.length)]; };
    if (plain.length) { // her longest house first; ties vary
      const k = pickBest(plain);
      z.dog.splice(z.dog.indexOf(k), 1); z.pile.push(k); z.suit = suit(k); z.ev.push(['slide', k]); z.last = { who: 'dog', act: 'play', k };
      endTurn(z);
    } else if (can.length) { // an eight, saved for trouble
      const k = can[r(can.length)];
      z.dog.splice(z.dog.indexOf(k), 1); z.pile.push(k);
      count.fill(0); z.dog.forEach(c => { if (val(c) !== 8) count[suit(c)]++; });
      const m = Math.max(...count), b = range(4).filter(q => count[q] === m);
      z.suit = b[r(b.length)]; z.ev.push(['found', k]); z.last = { who: 'dog', act: 'eight', k, suit: z.suit };
      endTurn(z);
    } else if (!z.drew && canDraw(z)) {
      z.dog.push(drawOne(z)); z.drew = 1; z.ev.push(['deal', top(z.dog)]); z.last = { who: 'dog', act: 'draw' };
    } else {
      z.last = { who: 'dog', act: 'pass' };
      endTurn(z, !z.drew);
    }
    z.seed = r.seed();
    return z;
  },

  pick: () => null, dests: () => [], move: () => null,
  won: s => s.over === 'you',
  over: s => s.over === 'you' ? 'won' : s.over === 'dog' ? 'lost' : s.over === 'draw' ? 'draw' : null,
  actions(s) {
    if (s.over || s.turn !== 'you' || s.need || s.hand.some(k => legal(s, k))) return [];
    return s.drew || !canDraw(s) ? [{ id: 'pass', label: 'pass' }] : [];
  },

  hint(s) {
    if (s.over || s.turn !== 'you') return { none: 1, dead: 0 };
    if (s.need) return { p: 'pile', i: s.pile.length - 1, why: 'e8Choose' };
    const i = s.hand.findIndex(k => legal(s, k) && val(k) !== 8), j = i >= 0 ? i : s.hand.findIndex(k => legal(s, k));
    if (j >= 0) return { p: 'hand', i: j, k: s.hand[j], why: 'hPlay' };
    return !s.drew && canDraw(s) ? { p: 'stock', i: s.stock.length - 1, why: 'hDraw' } : { p: 'pass', i: 0, why: 'hPass' };
  },

  stats: s => [['stYou', s.hand.length], ['stDog', s.dog.length], ['stStock', s.stock.length]],

  check(s) {
    try {
      const all = [...s.hand, ...s.dog, ...s.stock, ...s.pile];
      return all.length === 52 && new Set(all).size === 52 && all.every(k => Number.isInteger(k) && k >= 0 && k < 52)
        && s.pile.length >= 1 && s.suit >= 0 && s.suit < 4 && ['you', 'dog'].includes(s.turn) && [null, 'you', 'dog', 'draw'].includes(s.over);
    } catch { return false; }
  },

  pile: p => p === 'stock' ? ['pStock'] : p === 'pile' ? ['pPile'] : p === 'dog' ? ['pDog'] : ['pHand'],

  view(s, W, set) {
    const M = metrics(W, 7, { ...set, max: 104 }), { cw, ch, g } = M, cards = [], spots = [], y0 = g, inner = M.W - 2 * g;
    const fan = (n, small) => { // x of each card in a centered fan that never leaves the table
      const w = small ? Math.round(cw * 0.7) : cw, step = n > 1 ? Math.min(w + g, Math.floor((inner - w) / (n - 1))) : 0, x0 = Math.round((M.W - (step * (n - 1) + w)) / 2);
      return i => x0 + i * step;
    };
    const dx = fan(s.dog.length, 0);
    s.dog.forEach((n, i) => cards.push({ n, k: -1, x: dx(i), y: y0, z: i, p: 'dog', i, up: 0, on: 0 }));
    const my = y0 + ch + g * 2, mine = s.turn === 'you' && !s.over && !s.need;
    spots.push({ id: 'stock', x: M.x(2), y: my, t: s.stock.length ? 'stock' : 'none', on: mine });
    spots.push({ id: 'pile', x: M.x(3), y: my, t: 'waste' });
    spots.push({ id: 'house', x: M.x(4), y: my, t: 'house', s: s.suit });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: M.x(2), y: my, z: i, p: 'stock', i, up: 0, on: mine && i === s.stock.length - 1 }));
    s.pile.forEach((n, i) => cards.push({ n, k: n, x: M.x(3), y: my, z: i, p: 'pile', i, up: 1, on: 0 }));
    const hy = my + ch + g * 2, order = range(s.hand.length).sort((a, b) => s.hand[a] - s.hand[b]);
    const perRow = Math.max(1, Math.floor((inner - cw) / Math.round(cw * 0.42)) + 1), rows = Math.ceil(order.length / perRow) || 1;
    order.forEach((i, j) => {
      const r = Math.floor(j / perRow), inRow = Math.min(perRow, order.length - r * perRow), hx = fan(inRow, 0);
      cards.push({ n: s.hand[i], k: s.hand[i], x: hx(j - r * perRow), y: hy + r * Math.round(ch * 0.62), z: j, p: 'hand', i, up: 1, on: mine });
    });
    return { cards, spots, h: hy + (rows - 1) * Math.round(ch * 0.62) + ch + g, M, deck: [M.x(2), my] };
  },
};
