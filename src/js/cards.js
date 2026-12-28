// Card model shared by every game. A card is an integer 0..51:
// suit = floor(k / 13) in the order H, D, S, C (Paws, Fish, Moons, Boxes), rank value = k % 13 + 1.
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['H', 'D', 'S', 'C'];
export const val = k => (k % 13) + 1;
export const suit = k => (k / 13) | 0;
export const red = k => k < 26;
export const cid = k => RANKS[k % 13] + SUITS[(k / 13) | 0];
export const kOf = id => SUITS.indexOf(id.slice(-1)) * 13 + RANKS.indexOf(id.slice(0, -1));
export const range = n => Array.from({ length: n }, (_, i) => i);
export const clone = s => JSON.parse(JSON.stringify(s));

// Unbiased Fisher-Yates. rint(n) must return a uniform integer in [0, n).
export function shuffle(a, rint) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = rint(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Uniform integer from the platform's secure generator, with rejection sampling (no modulo bias).
export function cryptoInt(n) {
  const limit = Math.floor(0x100000000 / n) * n, b = new Uint32Array(1);
  let x;
  do { globalThis.crypto.getRandomValues(b); x = b[0]; } while (x >= limit);
  return x % n;
}

// Small deterministic generator for fixtures and for Dog's tie-breaks (state carries the seed).
export function seeded(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rint = n => Math.floor(next() * n);
  rint.seed = () => a;
  return rint;
}

// a may be placed on b in an alternating-color descending build.
export const altOn = (a, b) => red(a) !== red(b) && val(a) + 1 === val(b);
// ranks one apart, with King and Ace adjacent when wrap is on.
export const near = (a, b, wrap = true) => {
  const d = Math.abs(val(a) - val(b));
  return d === 1 || (wrap && d === 12);
};

// Layout helpers. M = metrics for the current table width.
export function metrics(W, cols, o = {}) {
  const g = o.gap || Math.max(3, Math.min(14, Math.round(W * 0.012)));
  const cw = Math.max(o.min || 24, Math.min(o.max || 112, Math.floor((W - g * (cols + 1)) / cols)));
  const ch = Math.round(cw * 1.4);
  const big = o.index === 'large' ? true : o.index === 'standard' ? false : cw < 85;
  const total = cols * cw + (cols - 1) * g;
  const x0 = Math.max(g, Math.round((W - total) / 2));
  return {
    W: Math.max(W, total + 2 * g), cw, ch, g, big, x0,
    fu: Math.round(ch * (big ? 0.31 : 0.215)), // exposed strip for a face-up card
    fd: Math.max(5, Math.round(ch * 0.1)),     // exposed strip for a face-down card
    x: c => x0 + c * (cw + g),
  };
}
