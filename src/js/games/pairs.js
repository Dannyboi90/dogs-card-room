import { val, shuffle, range, clone, metrics } from '../cards.js';

// Midnight Pairs. A tile's identity stays out of the view until it is face up.
export default {
  id: 'pairs',
  caps: { undo: 0, hint: 0, inspect: 0 },
  opts: [{ k: 'pairs', v: [6, 10, 15], d: 6 }],

  // Sample P different cards without replacement, duplicate each, shuffle the tiles.
  start(o, rint) {
    const P = [6, 10, 15].includes(o.pairs) ? o.pairs : 6;
    const pool = P <= 10 ? range(52).filter(k => [1, 11, 12, 13].includes(val(k))) : range(52); // illustrated Aces and courts on smaller boards
    const set = shuffle(pool, rint).slice(0, P);
    return { tiles: shuffle([...set, ...set], rint) };
  },

  deal(st) {
    const n = st.tiles.length;
    return { P: n / 2, tiles: st.tiles.slice(), face: [], done: Array(n).fill(0), turns: 0, matched: 0, mis: 0 };
  },

  act(s, p) {
    if (p === 'back') { // tap-to-continue after a mismatch
      if (!s.mis) return null;
      const z = clone(s);
      z.ev = z.face.map(j => ['flipd', j]); z.face = []; z.mis = 0; z.msg = 'pAgain';
      return z;
    }
    if (p[0] !== 'g') return null;
    const j = +p.slice(1);
    if (!(j >= 0 && j < s.tiles.length) || s.done[j]) return null;
    const z = clone(s), ev = [];
    if (z.mis) { // a third tap first turns the mismatched pair back
      const same = z.face.includes(j);
      z.face.forEach(x => ev.push(['flipd', x]));
      z.face = []; z.mis = 0;
      if (same) { z.ev = ev; z.msg = 'pAgain'; return z; }
    }
    if (z.face.includes(j)) return null; // a tile never matches itself
    z.face.push(j); ev.push(['flip', j]);
    if (z.face.length === 2) {
      z.turns++;
      const [a, b] = z.face;
      if (z.tiles[a] === z.tiles[b]) { z.done[a] = z.done[b] = 1; z.matched++; z.face = []; ev.push([z.matched === z.P ? 'win' : 'pair', j]); z.msg = 'pMatch'; z.k = z.tiles[a]; }
      else { z.mis = 1; z.msg = 'pMismatch'; }
    } else { z.msg = 'pFirst'; z.k = z.tiles[j]; }
    z.ev = ev;
    return z;
  },

  pick: () => null, dests: () => [], move: () => null,
  won: s => s.matched === s.P,
  over(s) { return this.won(s) ? 'won' : null; },
  actions: s => s.mis ? [{ id: 'back', label: 'turnBack' }] : [],
  stats: s => [['stPairs', s.matched + ' / ' + s.P], ['stTurns', s.turns]],

  check(s) {
    try {
      const n = s.tiles.length, count = {};
      if (![12, 20, 30].includes(n) || s.P !== n / 2 || s.done.length !== n) return false;
      for (const k of s.tiles) { if (!Number.isInteger(k) || k < 0 || k > 51) return false; count[k] = (count[k] || 0) + 1; }
      return Object.values(count).every(c => c === 2) && s.face.length <= 2 && s.face.every(j => j >= 0 && j < n && !s.done[j]);
    } catch { return false; }
  },

  pile: p => ['pGrid', +p.slice(1) + 1],

  view(s, W, set) {
    const n = s.tiles.length, wide = W >= 560;
    const cols = { 12: 4, 20: wide ? 5 : 4, 30: wide ? 6 : 5 }[n];
    const M = metrics(W, cols, { ...set, max: { 12: 116, 20: 98, 30: 84 }[n] }), { cw, ch, g } = M, cards = [], gap = Math.max(g, 6);
    const x0 = Math.round((W - (cols * cw + (cols - 1) * gap)) / 2);
    s.tiles.forEach((k, j) => {
      const up = s.done[j] || s.face.includes(j);
      cards.push({ n: j, k: up ? k : -1, x: x0 + (j % cols) * (cw + gap), y: gap + Math.floor(j / cols) * (ch + gap), z: 1, p: 'g' + j, i: 0, up: +!!up, on: !s.done[j], done: !!s.done[j] });
    });
    const rows = Math.ceil(n / cols);
    return { cards, spots: [], h: gap * 2 + rows * (ch + gap), M, deck: [Math.round(W / 2 - cw / 2), gap + Math.round((rows * (ch + gap)) / 2 - ch / 2)] };
  },
};
