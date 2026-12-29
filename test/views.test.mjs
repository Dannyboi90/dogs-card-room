import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, defaults } from '../src/js/games/index.js';
import { seeded } from '../src/js/cards.js';

const WIDTHS = [304, 320, 374, 390, 430, 768, 1024, 1132, 1440];

test('every game lays out inside its table at every width, with unique cards and hidden identities kept hidden', () => {
  for (const G of GAMES) for (const o of G.opts.length ? G.opts[0].v.map(v => ({ ...defaults(G), [G.opts[0].k]: v })) : [{}]) for (const W of WIDTHS) {
    const s = G.deal(G.start(o, seeded(5)), o), v = G.view(s, W, { index: 'auto' }), { cw, ch } = v.M, where = G.id + ' ' + JSON.stringify(o) + ' @' + W;
    assert.equal(new Set(v.cards.map(c => c.n)).size, v.cards.length, where + ' unique instances');
    assert.ok(Math.abs(ch / cw - 1.4) < 0.03, where + ' 5:7 ratio');
    for (const c of v.cards) {
      assert.ok(c.x >= 0 && c.x + cw <= v.M.W + 0.5, where + ' x in table: ' + c.p + ':' + c.i + ' x=' + c.x);
      assert.ok(c.y >= 0 && c.y + ch <= v.h + 0.5, where + ' y in table: ' + c.p + ':' + c.i);
      if (!c.up) assert.equal(c.k, -1, where + ' a face-down card exposes no identity');
    }
    if (W >= 320 || G.id !== 'spider') assert.ok(v.M.W <= W, where + ' no sideways scroll: needs ' + v.M.W);
    // exposed index strips in tableau columns: at least 20% of the card for standard faces, 30% for large-index faces
    const cols = {};
    for (const c of v.cards) if (c.p[0] === 't') (cols[c.p] ||= []).push(c);
    for (const list of Object.values(cols)) {
      list.sort((a, b) => a.i - b.i);
      for (let i = 1; i < list.length; i++) if (list[i - 1].up) assert.ok(list[i].y - list[i - 1].y >= ch * (v.M.big ? 0.3 : 0.2) - 0.5, where + ' index strip');
    }
    for (const sp of v.spots) assert.ok(sp.y >= 0 && sp.y <= v.h && sp.x >= -0.5 && sp.x + cw <= v.M.W + 0.5, where + ' spot ' + sp.id);
  }
});

test('Klondike Draw 3 leaves room for the whole waste fan, last drawn on top', async () => {
  const K = (await import('../src/js/games/klondike.js')).default;
  for (const W of [304, 374, 1132]) {
    let s = K.deal(K.start({}, seeded(2)), { draw: 3 });
    s = K.act(s, 'stock');
    const v = K.view(s, W, { index: 'auto' }), w = v.cards.filter(c => c.p === 'waste').sort((a, b) => a.i - b.i), f0 = v.spots.find(x => x.id === 'f0');
    assert.ok(w[1].x > w[0].x && w[2].x > w[1].x && w[2].z > w[1].z);
    assert.ok(w[2].x + v.M.cw <= f0.x, 'the fan stops before the foundations at ' + W);
    const step = (w[1].x - w[0].x) / v.M.cw;
    assert.ok(v.M.big ? Math.abs(step - 0.39) < 0.03 : Math.abs(step - 0.46) < 0.03, 'fan step ' + step);
    if (v.M.big) assert.ok(Math.abs((w[1].y - w[0].y) / v.M.ch - 0.3) < 0.03); // stepped fan on phones
    const tops = v.cards.filter(c => c.p[0] === 't');
    assert.ok(Math.min(...tops.map(c => c.y)) >= w[2].y + v.M.ch, 'the fan never covers the columns');
  }
});
