import { near, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];

// Nine Lives: a forgiving Golf with King and Ace adjacent. Score is the cards left on each hole.
export default {
  id: 'golf',
  caps: { undo: 1, hint: 1, inspect: 0 },
  opts: [{ k: 'holes', v: [1, 9], d: 1 }],
  start: (o, rint) => ({ order: shuffle(range(52), rint) }),

  // carry = the finished previous hole of the same course, if any.
  deal(st, o, carry) {
    const t = range(7).map(() => []);
    for (let i = 0; i < 35; i++) t[i % 7].push(st.order[i]);
    const holes = o.holes === 9 ? 9 : 1, next = carry && carry.done && carry.holes === holes && carry.hole < holes;
    return { t, waste: [st.order[35]], stock: st.order.slice(36).reverse(), holes, hole: next ? carry.hole + 1 : 1, scores: next ? carry.scores.slice() : [], done: 0, moves: 0 };
  },

  playable: s => range(7).filter(c => s.t[c].length && near(top(s.t[c]), top(s.waste))),

  // A finished hole records its score exactly once; a done state accepts no further actions.
  settle(z) {
    const left = z.t.flat().length;
    if (z.done) return;
    if (!left || (!z.stock.length && !this.playable(z).length)) {
      z.done = 1; z.scores.push(left);
      z.msg = left ? 'gHoleOver' : 'gClear';
      z.ev.push([left ? 'square' : 'win', top(z.waste)]);
    }
  },

  act(s, p) {
    if (s.done) return null;
    if (p === 'stock') {
      if (!s.stock.length) return null;
      const z = clone(s), c = z.stock.pop();
      z.waste.push(c); z.moves++; z.ev = [['deal', c]];
      this.settle(z);
      return z;
    }
    if (p[0] !== 't') return null;
    const c = +p.slice(1);
    if (!s.t[c].length) return null;
    if (!near(top(s.t[c]), top(s.waste))) return { rej: 'tpNo' };
    const z = clone(s), k = z.t[c].pop();
    z.waste.push(k); z.moves++; z.ev = [['slide', k]];
    this.settle(z);
    return z;
  },

  pick: () => null, dests: () => [], move: () => null,
  total: s => s.scores.reduce((a, b) => a + b, 0),
  won: s => !!s.done && s.hole >= s.holes && s.scores[s.scores.length - 1] === 0 && s.holes === 1,
  over(s) { return !s.done ? null : s.hole < s.holes ? 'hole' : this.won(s) ? 'won' : 'end'; },
  actions(s) { return s.done && s.hole < s.holes ? [{ id: 'next', label: 'next' }] : []; },

  hint(s) {
    if (s.done) return { none: 1, dead: 1 };
    const a = this.playable(s);
    if (a.length) return { p: 't' + a[0], i: s.t[a[0]].length - 1, k: top(s.t[a[0]]), why: 'hPlay' };
    return s.stock.length ? { p: 'stock', i: s.stock.length - 1, why: 'hDraw' } : { none: 1, dead: 1 };
  },

  stats(s) {
    const a = [['stLeft', s.t.flat().length], ['stStock', s.stock.length]];
    if (s.holes === 9) a.unshift(['stHole', s.hole + ' / 9'], ['stScore', this.total(s)]);
    return a;
  },

  check(s) {
    try {
      const all = [...s.t.flat(), ...s.stock, ...s.waste];
      if (all.length !== 52 || new Set(all).size !== 52 || all.some(k => !Number.isInteger(k) || k < 0 || k > 51)) return false;
      return s.t.length === 7 && s.waste.length >= 1 && [1, 9].includes(s.holes) && s.hole >= 1 && s.hole <= s.holes
        && s.scores.length === s.hole - 1 + (s.done ? 1 : 0) && s.scores.every(x => Number.isInteger(x) && x >= 0 && x <= 35);
    } catch { return false; }
  },

  pile: p => p === 'stock' ? ['pStock'] : p === 'waste' ? ['pWaste'] : ['pCol', +p.slice(1) + 1],

  view(s, W, set) {
    const M = metrics(W, 7, { ...set, max: 104 }), { ch, g } = M, cards = [], spots = [], y0 = g, ty = y0 + ch + g * 2;
    spots.push({ id: 'stock', x: M.x(2), y: y0, t: s.stock.length ? 'stock' : 'none', on: !!s.stock.length && !s.done });
    spots.push({ id: 'waste', x: M.x(3), y: y0, t: 'waste' });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: M.x(2), y: y0, z: i, p: 'stock', i, up: 0, on: i === s.stock.length - 1 && !s.done }));
    s.waste.forEach((n, i) => cards.push({ n, k: n, x: M.x(3), y: y0, z: i, p: 'waste', i, up: 1, on: 0 }));
    s.t.forEach((col, c) => {
      spots.push({ id: 't' + c, x: M.x(c), y: ty, t: 'slot' });
      col.forEach((n, i) => cards.push({ n, k: n, x: M.x(c), y: ty + i * M.fu, z: i, p: 't' + c, i, up: 1, on: i === col.length - 1 && !s.done }));
    });
    return { cards, spots, h: ty + 4 * M.fu + ch + g, M, deck: [M.x(2), y0] };
  },
};
