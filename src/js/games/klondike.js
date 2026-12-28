import { val, suit, altOn, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];
const pileOf = (s, p) => p === 'waste' ? s.waste : p[0] === 't' ? s.t[+p.slice(1)] : p[0] === 'f' ? s.f[+p.slice(1)] : null;

export default {
  id: 'klondike',
  caps: { undo: 1, hint: 1, inspect: 1 },
  opts: [{ k: 'draw', v: [1, 3], d: 1 }],
  start: (o, rint) => ({ order: shuffle(range(52), rint) }),

  // Seven columns dealt in rounds; the rest is the stock with order[28] next to draw.
  deal(st, o) {
    const q = st.order, t = [[], [], [], [], [], [], []];
    let j = 0;
    for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) t[c].push(q[j++]);
    return { draw: o.draw === 3 ? 3 : 1, t, up: [1, 1, 1, 1, 1, 1, 1], f: [[], [], [], []], stock: q.slice(28).reverse(), waste: [], fan: 0, moves: 0, passes: 0 };
  },

  act(s, p) {
    if (p !== 'stock') return null;
    if (s.stock.length) {
      const z = clone(s), n = Math.min(z.draw, z.stock.length), ev = [];
      for (let j = 0; j < n; j++) { const c = z.stock.pop(); z.waste.push(c); ev.push(['deal', c]); }
      z.fan = n; z.moves++; z.ev = ev;
      return z;
    }
    if (s.waste.length) { // turn the whole waste over, same order, no shuffle, no draw
      const z = clone(s);
      z.stock = z.waste.reverse(); z.waste = []; z.fan = 0; z.passes++; z.moves++;
      z.ev = [['square']]; z.msg = 'kRecycled';
      return z;
    }
    return null;
  },

  pick(s, p, i) {
    const a = pileOf(s, p);
    if (!a || i < 0 || i >= a.length) return null;
    if (p[0] === 't') {
      if (i < a.length - s.up[+p.slice(1)]) return null;
      for (let j = i; j < a.length - 1; j++) if (!altOn(a[j + 1], a[j])) return null;
      return { p, i, n: a.length - i };
    }
    return i === a.length - 1 ? { p, i, n: 1 } : null;
  },

  dests(s, sel) {
    const lead = pileOf(s, sel.p)[sel.i], out = [];
    s.t.forEach((col, c) => {
      if ('t' + c === sel.p) return;
      if (col.length ? altOn(lead, top(col)) : val(lead) === 13) out.push('t' + c);
    });
    if (sel.n === 1 && sel.p[0] !== 'f' && s.f[suit(lead)].length === val(lead) - 1) out.push('f' + suit(lead));
    return out;
  },

  move(s, from, d) {
    const sel = from && this.pick(s, from.p, from.i); // the run's size always comes from the rules, never from the caller
    if (!sel || !this.dests(s, sel).includes(d)) return null;
    const z = clone(s), a = pileOf(z, sel.p), cards = a.splice(sel.i), ev = [];
    if (sel.p[0] === 't') {
      const c = +sel.p.slice(1);
      z.up[c] -= cards.length;
      if (!z.up[c] && a.length) { z.up[c] = 1; ev.push(['flip', top(a)]); } // auto-reveal, same undo step
    }
    if (sel.p === 'waste') z.fan = z.waste.length ? Math.max(1, z.fan - 1) : 0;
    if (d[0] === 't') { const c = +d.slice(1); z.t[c].push(...cards); z.up[c] += cards.length; ev.unshift(['slide', cards[0]]); }
    else { const f = z.f[+d.slice(1)]; f.push(cards[0]); ev.unshift([f.length === 13 ? 'house' : 'found', cards[0]]); }
    z.moves++; z.ev = ev;
    return z;
  },

  quick(s, p, i) {
    const sel = this.pick(s, p, i);
    if (!sel || sel.n !== 1 || p[0] === 'f') return null;
    return this.move(s, sel, 'f' + suit(pileOf(s, p)[i]));
  },

  won: s => s.f.every(a => a.length === 13),
  over(s) { return this.won(s) ? 'won' : null; },

  // One legal move and why, from visible cards only.
  hint(s) {
    const all = [], down = c => s.t[c].length - s.up[c];
    const add = (p, i) => { const sel = this.pick(s, p, i); if (sel) for (const d of this.dests(s, sel)) all.push({ sel, d, k: pileOf(s, p)[i] }); };
    if (s.waste.length) add('waste', s.waste.length - 1);
    s.t.forEach((col, c) => { for (let i = down(c); i < col.length; i++) add('t' + c, i); });
    const score = m => {
      const fromT = m.sel.p[0] === 't', c = fromT ? +m.sel.p.slice(1) : -1, whole = fromT && m.sel.i === down(c), frees = whole && down(c) > 0;
      if (m.d[0] === 'f') return val(m.k) <= 2 ? 100 : frees ? 90 : 40;
      if (frees) return 80;
      if (m.sel.p === 'waste') return 60;
      return 0;
    };
    let best = null, bs = 0;
    for (const m of all) { const v = score(m); if (v > bs) { bs = v; best = m; } }
    if (best) return { p: best.sel.p, i: best.sel.i, to: best.d, k: best.k, why: best.d[0] === 'f' ? 'hFound' : bs >= 80 ? 'hReveal' : 'hMove' };
    const pool = [...s.stock, ...s.waste];
    const playable = k => s.f[suit(k)].length === val(k) - 1 || s.t.some(col => col.length ? altOn(k, top(col)) : val(k) === 13);
    const seen = !s.stock.length || s.passes > 0; // the player has seen every stock card by now
    if (!all.length && seen && !pool.some(playable)) return { none: 1, dead: 1 };
    if (s.stock.length) return { p: 'stock', i: s.stock.length - 1, why: 'hDraw' };
    if (s.waste.length) return { p: 'stock', i: -1, why: 'hRecycle' };
    return { none: 1, dead: all.length ? 0 : 1 };
  },

  // Verified finish: only offered when the whole remaining sequence plays out to a win.
  plan(s) {
    if (this.won(s) || s.t.some((c, i) => c.length - s.up[i] > 0)) return null;
    let z = s, idle = 0;
    const steps = [];
    for (let guard = 0; guard < 800 && !this.won(z); guard++) {
      let m = null;
      const look = (p, a) => { if (!m && a.length) { const k = top(a); if (z.f[suit(k)].length === val(k) - 1) m = [{ p, i: a.length - 1, n: 1 }, 'f' + suit(k)]; } };
      z.t.forEach((col, c) => look('t' + c, col)); look('waste', z.waste);
      if (m) { z = this.move(z, m[0], m[1]); steps.push(['move', m[0], m[1]]); idle = 0; continue; }
      if ((!z.stock.length && !z.waste.length) || idle > z.stock.length + z.waste.length + 2) return null;
      z = this.act(z, 'stock'); steps.push(['act', 'stock']); idle++;
    }
    return this.won(z) ? steps : null;
  },

  stats: s => [['stMoves', s.moves], ['stStock', s.stock.length], ['stPasses', s.passes]],

  check(s) {
    try {
      const all = [...s.stock, ...s.waste, ...s.f.flat(), ...s.t.flat()];
      if (all.length !== 52 || new Set(all).size !== 52 || all.some(k => !Number.isInteger(k) || k < 0 || k > 51)) return false;
      if (s.t.length !== 7 || s.f.length !== 4 || (s.draw !== 1 && s.draw !== 3)) return false;
      if (s.f.some((a, q) => a.some((k, i) => k !== q * 13 + i))) return false;
      return s.t.every((col, c) => {
        const u = s.up[c];
        if (!Number.isInteger(u) || u > col.length || (col.length && u < 1)) return false;
        for (let i = col.length - u; i < col.length - 1; i++) if (!altOn(col[i + 1], col[i])) return false;
        return true;
      });
    } catch { return false; }
  },

  pile(p) { return p === 'stock' ? ['pStock'] : p === 'waste' ? ['pWaste'] : p[0] === 'f' ? ['pFound', +p.slice(1)] : ['pCol', +p.slice(1) + 1]; },

  view(s, W, set) {
    const M = metrics(W, 7, set), { cw, ch, g } = M, cards = [], spots = [], y0 = g;
    const d3 = s.draw === 3, fx = d3 ? Math.round((M.big ? 0.39 : 0.46) * cw) : 0, fy = d3 && M.big ? Math.round(0.3 * ch) : 0;
    const ty = y0 + ch + 2 * fy + g * 2;
    spots.push({ id: 'stock', x: M.x(0), y: y0, t: s.stock.length ? 'stock' : s.waste.length ? 'recycle' : 'none', on: !!(s.stock.length || s.waste.length) });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: M.x(0), y: y0, z: i, p: 'stock', i, up: 0, on: i === s.stock.length - 1 }));
    spots.push({ id: 'waste', x: M.x(1), y: y0, t: 'waste' });
    const wl = s.waste.length, f = Math.min(s.fan || 1, wl);
    s.waste.forEach((n, i) => { const j = Math.max(0, i - (wl - f)); cards.push({ n, k: n, x: M.x(1) + j * fx, y: y0 + j * fy, z: i, p: 'waste', i, up: 1, on: i === wl - 1 }); });
    for (let q = 0; q < 4; q++) {
      spots.push({ id: 'f' + q, x: M.x(3 + q), y: y0, t: 'found', s: q, on: 1 });
      s.f[q].forEach((n, i) => cards.push({ n, k: n, x: M.x(3 + q), y: y0, z: i, p: 'f' + q, i, up: 1, on: i === s.f[q].length - 1 }));
    }
    let h = ty + ch;
    s.t.forEach((col, c) => {
      spots.push({ id: 't' + c, x: M.x(c), y: ty, t: 'slot', on: 1 });
      let y = ty;
      const down = col.length - s.up[c];
      col.forEach((n, i) => {
        const up = i >= down;
        cards.push({ n, k: up ? n : -1, x: M.x(c), y, z: i, p: 't' + c, i, up: +up, on: up });
        y += up ? M.fu : M.fd;
      });
      if (col.length) h = Math.max(h, y - (s.up[c] ? M.fu : M.fd) + ch);
    });
    return { cards, spots, h: h + g, M, deck: [M.x(0), y0] };
  },
};
