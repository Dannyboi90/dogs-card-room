// The numbers Dog teaches. Exact values, a fair experiment for each one, and the odds on the table in play.
// Nothing here reads a hidden card: live() is given a game and its state and counts only what the player can see.
import { val, suit, near, altOn, range, shuffle } from './cards.js';
import { PACK, pts } from './games/balot.js';

const choose = (n, k) => { let c = 1; for (let i = 1; i <= k; i++) c = c * (n - k + i) / i; return c; };
const none = (pool, good, draws) => choose(pool - good, draws) / choose(pool, draws); // chance that no good card turns up
const top = a => a[a.length - 1];
const pack = r => shuffle(range(52), r);

function noThirteen(cards) { // chance that this many random cards hold no King and no two that make 13
  let poly = [1];
  for (let pair = 0; pair < 6; pair++) { // Ace-Queen, Two-Jack ... Six-Seven: cards from one side only, or neither
    const out = Array(poly.length + 4).fill(0);
    poly.forEach((a, i) => { for (let j = 0; j <= 4; j++) out[i + j] += a * (j ? 2 * choose(4, j) : 1); });
    poly = out;
  }
  return poly[cards] / choose(52, cards);
}
function noNeighbors(cards, copies) { // chance that no two of the cards are one rank apart (King and Ace are not neighbors here)
  let off = [1], on = [0]; // ways so far, by cards used, with the last rank unused or used
  const add = (a, b) => range(Math.max(a.length, b.length)).map(i => (a[i] || 0) + (b[i] || 0));
  for (let rank = 0; rank < 13; rank++) {
    const used = Array(off.length + copies).fill(0);
    off.forEach((a, i) => { for (let j = 1; j <= copies; j++) used[i + j] += a * choose(copies, j); });
    [off, on] = [add(off, on), used];
  }
  return ((off[cards] || 0) + (on[cards] || 0)) / choose(13 * copies, cards);
}

// opts: the three guesses in percent. Exactly one is the rounded truth.
export const ODDS = {
  klondike: { p: 1 - none(52, 4, 7), opts: [13, 45, 75], f: '1 − (48/52 × 47/51 × … × 42/46)', trial: r => pack(r).slice(0, 7).some(k => val(k) === 1) },
  pairs: { p: 1 / 19, opts: [5, 10, 25], f: '1 ÷ 19', trial: r => { const d = shuffle(range(20), r); return d[0] >> 1 === d[1] >> 1; } },
  tripeaks: { p: 8 / 51, opts: [4, 16, 33], f: '(4 + 4) ÷ 51', trial: r => { const d = pack(r); return near(d[0], d[1]); } },
  pyramid: { p: 1 - noThirteen(7), opts: [48, 71, 93], f: '', trial: r => { const v = pack(r).slice(0, 7).map(val); return v.some((a, i) => a === 13 || v.some((b, j) => j > i && a + b === 13)); } },
  spider: { p: 1 - noNeighbors(10, 8), opts: [50, 75, 99], f: '', trial: r => { const v = shuffle(range(104), r).slice(0, 10).map(n => n % 13); return v.some(a => v.includes(a + 1)); } },
  golf: { p: 1 - none(51, 8, 7), opts: [52, 72, 91], f: '1 − (43/51 × 42/50 × … × 37/45)', trial: r => { const d = pack(r); return d.slice(1, 8).some(k => near(k, d[0])); } },
  // The starter skips Eights, so the two ways to be stuck multiply: no Eight in hand, and no match among the other cards.
  eights: { p: 1 - none(52, 4, 7) * none(47, 14, 7), opts: [60, 81, 96], f: '1 − 0.550 × 0.068', trial: r => { const d = pack(r), up = d.slice(14).find(k => val(k) !== 8); return d.slice(0, 7).some(k => val(k) === 8 || val(k) === val(up) || suit(k) === suit(up)); } },
  balot: { p: 7 / 31, opts: [6, 23, 50], f: '7 ÷ 31', trial: r => { const d = shuffle(PACK.slice(), r), i = d.indexOf(12), j = d.indexOf(11); return i >> 3 === j >> 3; } },
};
export const experiment = (id, r, n = 1000) => { let hits = 0; for (let i = 0; i < n; i++) if (ODDS[id].trial(r)) hits++; return hits; };
export const run = (cells, columns) => (cells + 1) * 2 ** columns; // FreeCell capacity, counting only empty helper columns

// ---- the table in play ---------------------------------------------------------------------
// { n, m }: n cards are hidden, m of them would give a play. Or a game's own line: { key, ...values }.
export function live(G, s) {
  const unseen = seen => range(52).filter(k => !seen.includes(k));
  const count = (list, ok) => ({ n: list.length, m: list.filter(ok).length });
  if (G.id === 'freecell') {
    const c = s.cells.filter(k => k < 0).length, e = s.t.filter(col => !col.length).length;
    // The quiz asks about capacity. The live table needs an actual landing place.
    let x = 0;
    s.t.forEach((col, j) => {
      for (let i = 0; i < col.length - x; i++) {
        const selection = G.pick(s, 't' + j, i);
        if (selection && G.dests(s, selection).some(dest => dest.startsWith('t'))) {
          x = selection.n;
          break;
        }
      }
    });
    return { key: 'liveRun', c, e, x };
  }
  if (G.id === 'pairs') { const down = G.view(s, 600, {}).cards.filter(c => !c.up).length, n = s.face.length === 1 ? down : down - 1; return n > 0 ? { key: 'livePair', n, m: 1 } : { n: 0, m: 0 }; }
  if (G.id === 'golf') { const ends = s.t.filter(c => c.length).map(top); return count(s.done ? [] : unseen([...s.t.flat(), ...s.waste]), k => ends.some(e => near(e, k))); }
  if (G.id === 'tripeaks') { const open = range(28).filter(i => G.open(s, i)).map(i => s.pos[i]); return count(unseen([...open, ...s.waste]), k => s.stock.length ? open.some(e => near(e, k)) : near(k, top(s.waste))); }
  if (G.id === 'pyramid') { const open = range(28).filter(i => G.free(s, i)).map(i => s.pyr[i]), left = s.pyr.filter(k => k >= 0); return count(s.rec || !s.stock.length ? [] : unseen([...left, ...s.waste, ...s.out]), k => val(k) === 13 || open.some(e => val(e) + val(k) === 13)); }
  if (G.id === 'eights') return s.over ? { n: 0, m: 0 } : count(unseen([...s.hand, ...s.pile]), k => val(k) === 8 || suit(k) === s.suit || val(k) === val(top(s.pile)));
  if (G.id === 'klondike') {
    const up = s.t.flatMap((c, i) => c.slice(c.length - s.up[i])), ends = s.t.map(c => c.length ? top(c) : -1), high = s.f.map(f => f.length);
    return count(unseen([...up, ...s.waste, ...s.f.flat(), ...(s.passes ? s.stock : [])]), k => // after one pass you have seen the whole stock
      high[suit(k)] === val(k) - 1 || ends.some(e => e < 0 ? val(k) === 13 : altOn(k, e)));
  }
  if (G.id === 'spider') { // two packs, so ranks are counted, eight of each
    const face = n => s.map[n], left = Array(13).fill(8), take = n => { left[val(face(n)) - 1]--; };
    s.t.forEach((c, i) => c.slice(c.length - s.up[i]).forEach(take)); s.runs.flat().forEach(take);
    const ends = s.t.filter(c => c.length).map(c => val(face(top(c)))), gap = s.t.some(c => !c.length);
    return { n: left.reduce((a, b) => a + b, 0), m: left.reduce((a, b, i) => a + (gap || ends.includes(i + 2) || ends.includes(i) ? b : 0), 0) };
  }
  if (G.id === 'balot') {
    if (s.phase === 'bid') { const q = suit(s.up), mine = s.hands[0].filter(k => suit(k) === q).length + 1; return { key: 'liveBid', q, x: mine, y: 8 - mine }; }
    const got = [0, 1].map(t => s.won[t].reduce((a, k) => a + pts(k, s.trump), 0)), all = s.trump < 0 ? 130 : 162;
    return s.phase === 'done' ? { n: 0, m: 0 } : { key: 'livePts', a: got[0], b: got[1], x: all - got[0] - got[1], y: all, h: all / 2 };
  }
  return { n: 0, m: 0 };
}
