import { near, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];
// Cards that cover position i. Rows hold 3, 6, 9 and 10 cards (indexes 0-2, 3-8, 9-17, 18-27).
export function kids(i) {
  if (i < 3) return [3 + 2 * i, 4 + 2 * i];
  if (i < 9) { const r = i - 3, b = Math.floor(r / 2) * 3 + (r % 2); return [9 + b, 10 + b]; }
  if (i < 18) return [i + 9, i + 10];
  return [];
}
const open = (s, i) => s.pos[i] >= 0 && kids(i).every(j => s.pos[j] < 0);

export default {
  id: 'tripeaks',
  caps: { undo: 1, hint: 1, inspect: 0 },
  opts: [],
  start: (o, rint) => ({ order: shuffle(range(52), rint) }),
  deal: st => ({ pos: st.order.slice(0, 28), waste: [st.order[28]], stock: st.order.slice(29).reverse(), streak: 0, best: 0, moves: 0 }),

  open,
  act(s, p) {
    if (p === 'stock') {
      if (!s.stock.length) return null;
      const z = clone(s), c = z.stock.pop();
      z.waste.push(c); z.streak = 0; z.moves++; z.ev = [['deal', c]];
      return z;
    }
    if (p[0] !== 'k') return null;
    const i = +p.slice(1);
    if (!open(s, i)) return null;
    if (!near(s.pos[i], top(s.waste))) return { rej: 'tpNo' };
    const z = clone(s), c = z.pos[i];
    z.pos[i] = -1; z.waste.push(c); z.streak++; z.best = Math.max(z.best, z.streak); z.moves++;
    z.ev = [[z.streak > 1 ? 'found' : 'slide', c]];
    for (let j = 0; j < 28; j++) if (open(z, j) && !open(s, j)) z.ev.push(['flip', z.pos[j]]);
    if (this.won(z)) z.ev.push(['win', c]);
    return z;
  },

  pick: () => null, dests: () => [], move: () => null,
  won: s => s.pos.every(k => k < 0),
  playable: s => range(28).filter(i => open(s, i) && near(s.pos[i], top(s.waste))),
  over(s) { return this.won(s) ? 'won' : !s.stock.length && !this.playable(s).length ? 'lost' : null; },

  hint(s) {
    const a = this.playable(s);
    if (a.length) return { p: 'k' + a[0], i: 0, k: s.pos[a[0]], why: 'hPlay' };
    return s.stock.length ? { p: 'stock', i: s.stock.length - 1, why: 'hDraw' } : { none: 1, dead: 1 };
  },

  stats: s => [['stLeft', s.pos.filter(k => k >= 0).length], ['stStock', s.stock.length], ['stStreak', s.streak]],

  check(s) {
    try {
      const all = [...s.pos.filter(k => k >= 0), ...s.stock, ...s.waste];
      return s.pos.length === 28 && s.waste.length >= 1 && all.length === 52 && new Set(all).size === 52 && all.every(k => Number.isInteger(k) && k >= 0 && k < 52);
    } catch { return false; }
  },

  pile: p => p === 'stock' ? ['pStock'] : p === 'waste' ? ['pWaste'] : ['pGrid', +p.slice(1) + 1],

  view(s, W, set) {
    // Ten across on the bottom row. On narrow tables the row overlaps sideways so the cards stay readable.
    const tight = W < 620, M0 = metrics(W, tight ? 7 : 10, { ...set, max: tight ? 64 : 100 }), { cw, ch, g } = M0;
    const step = tight ? Math.floor((M0.W - 2 * g - cw) / 9) : cw + g, x0 = Math.round((W - (9 * step + cw)) / 2), y0 = g, dy = Math.round(ch * 0.52);
    const ux = i => i < 3 ? 1.5 + 3 * i : i < 9 ? Math.floor((i - 3) / 2) * 3 + ((i - 3) % 2) + 1 : i < 18 ? i - 9 + 0.5 : i - 18;
    const row = i => i < 3 ? 0 : i < 9 ? 1 : i < 18 ? 2 : 3;
    const cards = [], spots = [];
    s.pos.forEach((k, i) => {
      if (k < 0) return;
      const up = open(s, i);
      cards.push({ n: k, k: up ? k : -1, x: Math.round(x0 + ux(i) * step), y: y0 + row(i) * dy, z: row(i) * 10 + (i % 10), p: 'k' + i, i: 0, up: +up, on: up });
    });
    const by = y0 + 3 * dy + ch + g * 2, mid = Math.round(W / 2);
    spots.push({ id: 'stock', x: mid - cw - g, y: by, t: s.stock.length ? 'stock' : 'none', on: !!s.stock.length });
    spots.push({ id: 'waste', x: mid + g, y: by, t: 'waste' });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: mid - cw - g, y: by, z: i, p: 'stock', i, up: 0, on: i === s.stock.length - 1 }));
    s.waste.forEach((n, i) => cards.push({ n, k: n, x: mid + g, y: by, z: i, p: 'waste', i, up: 1, on: 0 }));
    return { cards, spots, h: by + ch + g, M: M0, deck: [mid - cw - g, by] };
  },
};
