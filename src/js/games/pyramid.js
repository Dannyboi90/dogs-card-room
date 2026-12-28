import { val, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];
const rowOf = i => { let r = 0; while ((r + 1) * (r + 2) / 2 <= i) r++; return r; };
export function kids(i) { const r = rowOf(i), c = i - r * (r + 1) / 2; return r < 6 ? [(r + 1) * (r + 2) / 2 + c, (r + 1) * (r + 2) / 2 + c + 1] : []; }
const free = (s, i) => s.pyr[i] >= 0 && kids(i).every(j => s.pyr[j] < 0);
const cardAt = (s, p) => p === 'waste' ? top(s.waste) : s.pyr[+p.slice(1)];

export default {
  id: 'pyramid',
  caps: { undo: 1, hint: 1, inspect: 0 },
  opts: [],
  start: (o, rint) => ({ order: shuffle(range(52), rint) }),
  deal: st => ({ pyr: st.order.slice(0, 28), stock: st.order.slice(28).reverse(), waste: [], out: [], rec: 0, moves: 0 }),

  free,
  act(s, p) {
    if (p === 'stock') {
      if (s.stock.length) { const z = clone(s), c = z.stock.pop(); z.waste.push(c); z.moves++; z.ev = [['deal', c]]; return z; }
      if (!s.waste.length) return null;
      if (s.rec >= 2) return { rej: 'pyNoRecycle' };
      const z = clone(s); // two recycles after the first pass, same order, no shuffle
      z.stock = z.waste.reverse(); z.waste = []; z.rec++; z.moves++; z.ev = [['square']]; z.msg = 'kRecycled';
      return z;
    }
    const ok = p === 'waste' ? s.waste.length > 0 : p[0] === 'p' && free(s, +p.slice(1));
    if (!ok || val(cardAt(s, p)) !== 13) return null;
    const z = clone(s), c = cardAt(z, p); // an uncovered King leaves on its own
    if (p === 'waste') z.waste.pop(); else z.pyr[+p.slice(1)] = -1;
    z.out.push(c); z.moves++; z.ev = [[this.won(z) ? 'win' : 'found', c]];
    return z;
  },

  pick(s, p) {
    if (p === 'waste') return s.waste.length ? { p, i: s.waste.length - 1, n: 1 } : null;
    return p[0] === 'p' && free(s, +p.slice(1)) ? { p, i: 0, n: 1 } : null;
  },

  dests(s, sel) {
    const a = cardAt(s, sel.p), out = [];
    for (let i = 0; i < 28; i++) if ('p' + i !== sel.p && free(s, i) && val(s.pyr[i]) + val(a) === 13) out.push('p' + i);
    if (sel.p !== 'waste' && s.waste.length && val(top(s.waste)) + val(a) === 13) out.push('waste');
    return out;
  },

  move(s, sel, d) {
    if (!sel || !this.pick(s, sel.p) || !this.dests(s, sel).includes(d)) return null;
    const z = clone(s), a = cardAt(z, sel.p), b = cardAt(z, d);
    for (const p of [sel.p, d]) { if (p === 'waste') z.waste.pop(); else z.pyr[+p.slice(1)] = -1; }
    z.out.push(a, b); z.moves++; z.ev = [[this.won(z) ? 'win' : 'found', b]];
    return z;
  },

  won: s => s.pyr.every(k => k < 0),
  options(s) { // every removal available right now
    const src = range(28).filter(i => free(s, i)).map(i => 'p' + i), out = [];
    if (s.waste.length) src.push('waste');
    for (const p of src) {
      if (val(cardAt(s, p)) === 13) out.push([p]);
      else for (const d of this.dests(s, { p })) if (p < d || d === 'waste') out.push([p, d]);
    }
    return out;
  },
  over(s) {
    if (this.won(s)) return 'won';
    return !s.stock.length && (s.rec >= 2 || !s.waste.length) && !this.options(s).length ? 'lost' : null;
  },

  hint(s) {
    const o = this.options(s);
    if (o.length) {
      const [a, b] = o[0];
      return b ? { p: a, i: 0, to: b, k: cardAt(s, a), k2: cardAt(s, b), why: 'hPair' } : { p: a, i: 0, k: cardAt(s, a), why: 'hKing' };
    }
    if (s.stock.length) return { p: 'stock', i: s.stock.length - 1, why: 'hDraw' };
    if (s.waste.length && s.rec < 2) return { p: 'stock', i: -1, why: 'hRecycle' };
    return { none: 1, dead: 1 };
  },

  stats: s => [['stLeft', s.pyr.filter(k => k >= 0).length], ['stStock', s.stock.length], ['stRecycles', 2 - s.rec]],

  check(s) {
    try {
      const all = [...s.pyr.filter(k => k >= 0), ...s.stock, ...s.waste, ...s.out];
      return s.pyr.length === 28 && s.rec >= 0 && s.rec <= 2 && all.length === 52 && new Set(all).size === 52 && all.every(k => Number.isInteger(k) && k >= 0 && k < 52);
    } catch { return false; }
  },

  pile: p => p === 'stock' ? ['pStock'] : p === 'waste' ? ['pWaste'] : p === 'out' ? ['pOut'] : ['pRow', rowOf(+p.slice(1)) + 1],

  view(s, W, set) {
    const M = metrics(W, 7, { ...set, max: 104 }), { cw, ch, g } = M, cards = [], spots = [], y0 = g, dy = Math.round(ch * 0.44);
    s.pyr.forEach((k, i) => {
      if (k < 0) return;
      const r = rowOf(i), c = i - r * (r + 1) / 2;
      cards.push({ n: k, k, x: Math.round(M.x(3) + (c - r / 2) * (cw + g)), y: y0 + r * dy, z: r * 10 + c, p: 'p' + i, i: 0, up: 1, on: free(s, i) });
    });
    const canTurn = s.waste.length && s.rec < 2;
    spots.push({ id: 'stock', x: M.x(0), y: y0, t: s.stock.length ? 'stock' : canTurn ? 'recycle' : 'none', on: !!(s.stock.length || canTurn) });
    spots.push({ id: 'waste', x: M.x(1), y: y0, t: 'waste' });
    spots.push({ id: 'out', x: M.x(6), y: y0, t: 'out' });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: M.x(0), y: y0, z: i, p: 'stock', i, up: 0, on: i === s.stock.length - 1 }));
    s.waste.forEach((n, i) => cards.push({ n, k: n, x: M.x(1), y: y0, z: i, p: 'waste', i, up: 1, on: i === s.waste.length - 1 }));
    s.out.forEach((n, i) => cards.push({ n, k: n, x: M.x(6), y: y0, z: i, p: 'out', i, up: 1, on: 0 }));
    return { cards, spots, h: y0 + 6 * dy + ch + g, M, deck: [M.x(0), y0] };
  },
};
