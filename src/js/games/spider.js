import { val, suit, shuffle, range, clone, metrics } from '../cards.js';

const top = a => a[a.length - 1];
const HOUSES = { 1: [2], 2: [2, 0], 4: [2, 0, 1, 3] }; // Moons; Moons and Paws; all four

export default {
  id: 'spider',
  caps: { undo: 1, hint: 1, inspect: 1 },
  opts: [{ k: 'suits', v: [1, 2, 4], d: 1 }],

  // Eight complete rank runs, 104 distinct instances. map[n] is the card shown by instance n.
  start(o, rint) {
    const hs = HOUSES[o.suits] || HOUSES[1], map = [];
    for (let c = 0; c < 8 / hs.length; c++) for (const h of hs) for (let r = 0; r < 13; r++) map.push(h * 13 + r);
    return { order: shuffle(range(104), rint), map, suits: hs.length };
  },

  deal(st) {
    const t = range(10).map(() => []);
    let j = 0;
    for (let r = 0; r < 6; r++) for (let c = 0; c < 10; c++) if (r < 5 || c < 4) t[c].push(st.order[j++]);
    return { suits: st.suits, map: st.map.slice(), t, up: Array(10).fill(1), stock: st.order.slice(54).reverse(), runs: [], moves: 0 };
  },

  // Remove every exposed K-to-A run of one house, flip what it uncovers, repeat until stable.
  sweep(z, ev) {
    for (let again = true; again;) {
      again = false;
      z.t.forEach((col, c) => {
        if (col.length < 13 || z.up[c] < 13) return;
        const run = col.slice(-13), K = n => z.map[n];
        if (val(K(run[0])) !== 13 || run.some((n, i) => val(K(n)) !== 13 - i || suit(K(n)) !== suit(K(run[0])))) return;
        col.splice(-13); z.runs.push(run); z.up[c] -= 13;
        ev.push(['house', run[0]]);
        if (col.length && !z.up[c]) { z.up[c] = 1; ev.push(['flip', top(col)]); }
        again = true;
      });
    }
    if (z.runs.length === 8) ev.push(['win', z.runs[7][0]]);
  },

  act(s, p) {
    if (p !== 'stock' || !s.stock.length) return null;
    if (s.t.some(col => !col.length) && s.t.flat().length >= 10) return { rej: 'spNeedFill' };
    const z = clone(s), ev = [];
    for (let c = 0; c < 10 && z.stock.length; c++) { const n = z.stock.pop(); z.t[c].push(n); z.up[c]++; ev.push(['deal', n]); }
    z.moves++;
    this.sweep(z, ev);
    z.ev = ev;
    return z;
  },

  pick(s, p, i) {
    if (p[0] !== 't') return null;
    const c = +p.slice(1), a = s.t[c], K = n => s.map[n];
    if (i < a.length - s.up[c] || i >= a.length) return null;
    for (let j = i; j < a.length - 1; j++) if (val(K(a[j + 1])) + 1 !== val(K(a[j])) || suit(K(a[j + 1])) !== suit(K(a[j]))) return null;
    return { p, i, n: a.length - i };
  },

  dests(s, sel) {
    const lead = s.map[s.t[+sel.p.slice(1)][sel.i]], out = [];
    s.t.forEach((col, c) => {
      if ('t' + c !== sel.p && (!col.length || val(s.map[top(col)]) === val(lead) + 1)) out.push('t' + c);
    });
    return out;
  },

  move(s, from, d) {
    const sel = from && this.pick(s, from.p, from.i); // the run's size always comes from the rules, never from the caller
    if (!sel || !this.dests(s, sel).includes(d)) return null;
    const z = clone(s), a = +sel.p.slice(1), b = +d.slice(1), cards = z.t[a].splice(sel.i), ev = [['slide', cards[0]]];
    z.up[a] -= cards.length;
    if (z.t[a].length && !z.up[a]) { z.up[a] = 1; ev.push(['flip', top(z.t[a])]); }
    z.t[b].push(...cards); z.up[b] += cards.length; z.moves++;
    this.sweep(z, ev); // the whole cascade belongs to this one undo step
    z.ev = ev;
    return z;
  },

  won: s => s.runs.length === 8,
  over(s) { return this.won(s) ? 'won' : null; },

  hint(s) {
    const all = [], K = n => s.map[n];
    s.t.forEach((col, c) => {
      for (let i = col.length - s.up[c]; i < col.length; i++) {
        const sel = this.pick(s, 't' + c, i);
        if (sel) for (const d of this.dests(s, sel)) all.push({ sel, d, k: K(col[i]) });
      }
    });
    const score = m => {
      const c = +m.sel.p.slice(1), a = s.t[c], i = m.sel.i, dc = s.t[+m.d.slice(1)];
      const joined = i > 0 && i > a.length - s.up[c] && val(K(a[i - 1])) === val(m.k) + 1 && suit(K(a[i - 1])) === suit(m.k); // already under its own parent
      const frees = i === a.length - s.up[c] && i > 0;
      if (!dc.length) return frees ? 55 : 0;
      const same = suit(K(top(dc))) === suit(m.k);
      if (joined) return 0;
      return (same ? 80 : 40) + (frees ? 15 : 0);
    };
    let best = null, bs = 0;
    for (const m of all) { const v = score(m); if (v > bs) { bs = v; best = m; } }
    if (best) return { p: best.sel.p, i: best.sel.i, to: best.d, k: best.k, why: bs % 40 >= 15 ? 'hReveal' : 'hMove' };
    if (s.stock.length) return { p: 'stock', i: s.stock.length - 1, why: 'hDeal' };
    return { none: 1, dead: all.length ? 0 : 1 };
  },

  stats: s => [['stMoves', s.moves], ['stRuns', s.runs.length + ' / 8'], ['stDeals', s.stock.length / 10]],

  check(s) {
    try {
      const all = [...s.t.flat(), ...s.stock, ...s.runs.flat()], count = Array(52).fill(0);
      if (all.length !== 104 || new Set(all).size !== 104 || s.map.length !== 104 || s.t.length !== 10) return false;
      if (all.some(n => !Number.isInteger(n) || n < 0 || n > 103)) return false;
      s.map.forEach(k => count[k]++);
      const hs = HOUSES[s.suits];
      if (!hs || count.some((c, k) => c !== (hs.includes(suit(k)) ? 8 / hs.length : 0))) return false;
      return s.t.every((col, c) => s.up[c] <= col.length && (!col.length || s.up[c] >= 1)) && s.stock.length % 10 === 0;
    } catch { return false; }
  },

  pile: p => p === 'stock' ? ['pStock'] : p[0] === 'r' ? ['pRun', +p.slice(1) + 1] : ['pCol', +p.slice(1) + 1],

  view(s, W, set) {
    const M = metrics(W, 10, { ...set, min: 28, max: 96, gap: W < 420 ? 2 : 0 }), { ch, g } = M, cards = [], spots = [], y0 = g, ty = y0 + ch + g * 2;
    for (let r = 0; r < 8; r++) {
      spots.push({ id: 'r' + r, x: M.x(r), y: y0, t: 'run' });
      (s.runs[r] || []).forEach((n, i) => cards.push({ n, k: s.map[n], x: M.x(r), y: y0, z: i, p: 'r' + r, i, up: 1, on: 0 }));
    }
    spots.push({ id: 'stock', x: M.x(9), y: y0, t: s.stock.length ? 'stock' : 'none', on: !!s.stock.length, n: s.stock.length / 10 });
    s.stock.forEach((n, i) => cards.push({ n, k: -1, x: M.x(9) - Math.floor(i / 10) * Math.min(4, g), y: y0, z: i, p: 'stock', i, up: 0, on: i === s.stock.length - 1 }));
    let h = ty + ch;
    s.t.forEach((col, c) => {
      spots.push({ id: 't' + c, x: M.x(c), y: ty, t: 'slot', on: 1 });
      let y = ty;
      const down = col.length - s.up[c];
      col.forEach((n, i) => {
        const up = i >= down;
        cards.push({ n, k: up ? s.map[n] : -1, x: M.x(c), y, z: i, p: 't' + c, i, up: +up, on: up });
        if (i < col.length - 1) y += up ? M.fu : M.fd;
      });
      h = Math.max(h, y + ch);
    });
    return { cards, spots, h: h + g, M, deck: [M.x(9), y0] };
  },
};
