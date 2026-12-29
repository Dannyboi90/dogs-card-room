// Counts how many random deals can be won under this room's own rules by a player who can see every card.
// Dog quotes these figures in her lessons for the games whose rules here differ from the published studies.
// Usage: node scripts/count-winnable.mjs [golf|tripeaks|pyramid] [deals] [seed]
import { near, seeded, shuffle, range, val } from '../src/js/cards.js';
import { kids as peakKids } from '../src/js/games/tripeaks.js';
import { kids as pyrKids } from '../src/js/games/pyramid.js';

const LIMIT = 6_000_000; // positions per deal before a deal is reported as undecided

function golf(o) { // seven columns of five, King next to Ace, no redeal
  const t = range(7).map(c => range(5).map(i => o[c + 7 * i])), stock = o.slice(36), seen = new Set();
  const go = (h, at, w) => {
    if (h.every(n => !n)) return true;
    const key = (h.reduce((a, n) => a * 6 + n, 0) * 17 + at) * 13 + val(w);
    if (seen.has(key)) return false;
    seen.add(key);
    for (let c = 0; c < 7; c++) if (h[c] && near(t[c][h[c] - 1], w)) { const n = h.slice(); n[c]--; if (go(n, at, t[c][h[c] - 1])) return true; }
    return at < stock.length && go(h, at + 1, stock[at]);
  };
  return go([5, 5, 5, 5, 5, 5, 5], 0, o[35]);
}
function tripeaks(o) { // King next to Ace, no redeal
  const cover = range(28).map(i => peakKids(i).reduce((m, j) => m | 1 << j, 0)), stock = o.slice(29), seen = new Set();
  const go = (gone, at, w) => {
    if ((gone & 7) === 7) return true;
    const key = (gone * 24 + at) * 13 + val(w);
    if (seen.has(key)) return false;
    seen.add(key);
    for (let i = 0; i < 28; i++) if (!(gone >> i & 1) && (gone & cover[i]) === cover[i] && near(o[i], w) && go(gone | 1 << i, at, o[i])) return true;
    return at < stock.length && go(gone, at + 1, stock[at]);
  };
  return go(0, 0, o[28]);
}
function pyramid(o) { // draw one at a time, two recycles, only the pyramid has to go
  const cover = range(28).map(i => pyrKids(i).reduce((m, j) => m | 1 << j, 0)), v = o.map(val), seen = new Set();
  // A card and everything above or below it in the pyramid can never leave as a pair. If no other partner is left, it is stuck.
  const under = range(28).map(() => 0); for (let i = 27; i >= 0; i--) for (const j of pyrKids(i)) under[i] |= 1 << j | under[j];
  const mates = range(28).map(i => range(28).filter(j => v[i] + v[j] === 13 && !(under[i] >> j & 1) && !(under[j] >> i & 1)).reduce((m, j) => m | 1 << j, 0));
  const spare = range(28).map(i => range(24).filter(j => v[i] + v[28 + j] === 13).reduce((m, j) => m | 1 << j, 0));
  const stuck = (gone, used) => { for (let i = 0; i < 28; i++) if (!(gone >> i & 1) && v[i] !== 13 && !(mates[i] & ~gone) && !(spare[i] & ~used)) return true; return false; };
  const list = [[0, 0, 0, 0]]; // pyramid cards gone, stock cards gone, cards drawn in this pass, recycles used
  while (list.length) {
    let [gone, used, at, rec] = list.pop();
    let more = true, top = -1;
    while (more) { // a King in reach always leaves: nothing else can use it
      more = false; top = -1;
      for (let i = 0; i < 28; i++) if (v[i] === 13 && !(gone >> i & 1) && (gone & cover[i]) === cover[i]) { gone |= 1 << i; more = true; }
      for (let j = at - 1; j >= 0; j--) if (!(used >> j & 1)) { top = j; break; }
      if (top >= 0 && v[28 + top] === 13) { used |= 1 << top; more = true; }
    }
    if (gone & 1) return true;
    if (stuck(gone, used)) continue;
    const key = ((BigInt(gone) << 24n | BigInt(used)) * 25n + BigInt(at)) * 3n + BigInt(rec);
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > LIMIT) return null;
    let more2 = -1; for (let j = at; j < 24; j++) if (!(used >> j & 1)) { more2 = j; break; }
    if (more2 >= 0) list.push([gone, used, more2 + 1, rec]); else if (rec < 2 && top >= 0) list.push([gone, used, 0, rec + 1]);
    const open = range(28).filter(i => !(gone >> i & 1) && (gone & cover[i]) === cover[i]);
    for (const i of open) {
      for (const j of open) if (i < j && v[i] + v[j] === 13) list.push([gone | 1 << i | 1 << j, used, at, rec]);
      if (top >= 0 && v[i] + v[28 + top] === 13) list.push([gone | 1 << i, used | 1 << top, at, rec]);
    }
  }
  return false;
}
const SOLVE = { golf, tripeaks, pyramid };
const [, , which, n = '1000', seed = '2026'] = process.argv;
for (const g of which ? [which] : Object.keys(SOLVE)) {
  if (!SOLVE[g]) { console.error('unknown game ' + g + ': use ' + Object.keys(SOLVE).join(', ')); process.exit(1); }
  const r = seeded(+seed); let won = 0, lost = 0, open = 0;
  for (let i = 0; i < +n; i++) { const w = SOLVE[g](shuffle(range(52), r)); if (w === null) open++; else if (w) won++; else lost++; }
  const p = won / (won + lost), e = 1.96 * Math.sqrt(p * (1 - p) / (won + lost));
  console.log(g + ': ' + won + ' of ' + (won + lost) + ' deals winnable, ' + (100 * p).toFixed(1) + '% (95% range ' + (100 * (p - e)).toFixed(1) + ' to ' + (100 * (p + e)).toFixed(1) + '%), undecided ' + open);
}
