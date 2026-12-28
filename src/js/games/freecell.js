import { val, suit, altOn, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];

export default {
  id: 'freecell',
  caps: { undo: 1, hint: 1, inspect: 1 },
  opts: [],
  start: (o, rint) => ({ order: shuffle(range(52), rint) }),

  // All 52 face up: columns of 7, 7, 7, 7, 6, 6, 6, 6.
  deal(st) {
    const t = [[], [], [], [], [], [], [], []];
    st.order.forEach((k, i) => t[i % 8].push(k));
    return { t, cells: [-1, -1, -1, -1], f: [[], [], [], []], moves: 0 };
  },

  act: () => null,

  lead(s, sel) { return sel.p[0] === 'c' ? s.cells[+sel.p.slice(1)] : s.t[+sel.p.slice(1)][sel.i]; },

  pick(s, p, i) {
    if (p[0] === 'c') return s.cells[+p.slice(1)] >= 0 ? { p, i: 0, n: 1 } : null;
    if (p[0] !== 't') return null;
    const a = s.t[+p.slice(1)];
    if (i < 0 || i >= a.length) return null;
    for (let j = i; j < a.length - 1; j++) if (!altOn(a[j + 1], a[j])) return null;
    return { p, i, n: a.length - i };
  },

  // Largest run that can travel to column `dest`: (free cells + 1) * 2^(empty helper columns).
  // The destination is never a helper, and the source still holds its cards, so it is never counted.
  capacity(s, dest) {
    const cells = s.cells.filter(x => x < 0).length;
    const cols = s.t.filter((col, c) => !col.length && 't' + c !== dest).length;
    return (cells + 1) * 2 ** cols;
  },

  dests(s, sel) {
    const lead = this.lead(s, sel), out = [];
    s.t.forEach((col, c) => {
      const d = 't' + c;
      if (d === sel.p) return;
      if ((col.length ? altOn(lead, top(col)) : true) && sel.n <= this.capacity(s, d)) out.push(d);
    });
    if (sel.n === 1) {
      if (sel.p[0] !== 'c') s.cells.forEach((x, j) => { if (x < 0) out.push('c' + j); });
      if (s.f[suit(lead)].length === val(lead) - 1) out.push('f' + suit(lead));
    }
    return out;
  },

  move(s, from, d) {
    const sel = from && this.pick(s, from.p, from.i); // the run's size always comes from the rules, never from the caller
    if (!sel || !this.dests(s, sel).includes(d)) return null;
    const z = clone(s);
    let cards;
    if (sel.p[0] === 'c') { cards = [z.cells[+sel.p.slice(1)]]; z.cells[+sel.p.slice(1)] = -1; }
    else cards = z.t[+sel.p.slice(1)].splice(sel.i);
    if (d[0] === 't') { z.t[+d.slice(1)].push(...cards); z.ev = [['slide', cards[0]]]; }
    else if (d[0] === 'c') { z.cells[+d.slice(1)] = cards[0]; z.ev = [['slide', cards[0]]]; }
    else { const f = z.f[+d.slice(1)]; f.push(cards[0]); z.ev = [[f.length === 13 ? 'house' : 'found', cards[0]]]; }
    z.moves++;
    return z;
  },

  quick(s, p, i) {
    const sel = this.pick(s, p, i);
    if (!sel || sel.n !== 1) return null;
    return this.move(s, sel, 'f' + suit(this.lead(s, sel)));
  },

  won: s => s.f.every(a => a.length === 13),
  over(s) { return this.won(s) ? 'won' : null; },

  hint(s) {
    const all = [];
    const add = (p, i) => { const sel = this.pick(s, p, i); if (sel) for (const d of this.dests(s, sel)) all.push({ sel, d, k: this.lead(s, sel) }); };
    s.cells.forEach((x, j) => add('c' + j, 0));
    s.t.forEach((col, c) => { for (let i = 0; i < col.length; i++) add('t' + c, i); });
    if (!all.length) return { none: 1, dead: 1 };
    const score = m => {
      const fromT = m.sel.p[0] === 't', a = fromT ? s.t[+m.sel.p.slice(1)] : null;
      const clean = fromT && (m.sel.i === 0 || !altOn(a[m.sel.i], a[m.sel.i - 1])); // the whole ordered run moves
      const full = m.d[0] === 't' && s.t[+m.d.slice(1)].length > 0;
      if (m.d[0] === 'f') return val(m.k) <= 2 ? 100 : 70;
      if (!fromT && full) return 65;
      if (clean && full && m.sel.i > 0) return 60;
      if (clean && full) return 50;
      if (!fromT && m.d[0] === 't') return 15;
      if (clean && m.d[0] === 't' && m.sel.i > 0) return 20;
      if (m.d[0] === 'c' && m.sel.i > 0) return 10;
      return 0;
    };
    let best = null, bs = 0;
    for (const m of all) { const v = score(m); if (v > bs) { bs = v; best = m; } }
    if (!best) return { none: 1, dead: 0 };
    return { p: best.sel.p, i: best.sel.i, to: best.d, k: best.k, why: best.d[0] === 'f' ? 'hFound' : best.d[0] === 'c' ? 'hCell' : 'hMove' };
  },

  plan(s) {
    if (this.won(s)) return null;
    let z = s;
    const steps = [];
    for (let guard = 0; guard < 60 && !this.won(z); guard++) {
      let m = null;
      const look = (p, i, k) => { if (!m && k >= 0 && z.f[suit(k)].length === val(k) - 1) m = [{ p, i, n: 1 }, 'f' + suit(k)]; };
      z.t.forEach((col, c) => { if (col.length) look('t' + c, col.length - 1, top(col)); });
      z.cells.forEach((k, j) => look('c' + j, 0, k));
      if (!m) return null;
      z = this.move(z, m[0], m[1]); steps.push(['move', m[0], m[1]]);
    }
    return this.won(z) ? steps : null;
  },

  stats: s => [['stMoves', s.moves], ['stCells', s.cells.filter(x => x < 0).length]],

  check(s) {
    try {
      const all = [...s.cells.filter(x => x >= 0), ...s.f.flat(), ...s.t.flat()];
      if (all.length !== 52 || new Set(all).size !== 52 || all.some(k => !Number.isInteger(k) || k < 0 || k > 51)) return false;
      if (s.t.length !== 8 || s.cells.length !== 4 || s.f.length !== 4) return false;
      return !s.f.some((a, q) => a.some((k, i) => k !== q * 13 + i));
    } catch { return false; }
  },

  pile(p) { return p[0] === 'c' ? ['pCell', +p.slice(1) + 1] : p[0] === 'f' ? ['pFound', +p.slice(1)] : ['pCol', +p.slice(1) + 1]; },

  view(s, W, set) {
    const M = metrics(W, 8, set), { ch, g } = M, cards = [], spots = [], y0 = g, ty = y0 + ch + g * 2;
    s.cells.forEach((k, j) => {
      spots.push({ id: 'c' + j, x: M.x(j), y: y0, t: 'cell', on: 1 });
      if (k >= 0) cards.push({ n: k, k, x: M.x(j), y: y0, z: 1, p: 'c' + j, i: 0, up: 1, on: 1 });
    });
    for (let q = 0; q < 4; q++) {
      spots.push({ id: 'f' + q, x: M.x(4 + q), y: y0, t: 'found', s: q, on: 1 });
      s.f[q].forEach((n, i) => cards.push({ n, k: n, x: M.x(4 + q), y: y0, z: i, p: 'f' + q, i, up: 1, on: 0 }));
    }
    let h = ty + ch;
    s.t.forEach((col, c) => {
      spots.push({ id: 't' + c, x: M.x(c), y: ty, t: 'slot', on: 1 });
      col.forEach((n, i) => cards.push({ n, k: n, x: M.x(c), y: ty + i * M.fu, z: i, p: 't' + c, i, up: 1, on: 1 }));
      if (col.length) h = Math.max(h, ty + (col.length - 1) * M.fu + ch);
    });
    return { cards, spots, h: h + g, M, deck: [M.x(0), y0] };
  },
};
