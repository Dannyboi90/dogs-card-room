// The table draws whatever a game's view() describes and turns pointer, touch and keyboard input into taps and drops.
// It holds no rules. The resting layout always comes from game state; animation only travels toward it.
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, cls) => { const x = document.createElement(tag); if (cls) x.className = cls; return x; };
const at = (x, y) => 'translate3d(' + x + 'px,' + y + 'px,0)';
const EASE = 'cubic-bezier(.2,.75,.15,1)';
const CUES = { deal: ['deal', 0.62], flip: ['flip', 0.9], flipd: ['slide', 0.8], slide: ['slide', 1], found: ['square', 0.62], pair: ['square', 0.75], house: ['square', 0.95], square: ['square', 0.74], win: ['trill', 0.8] };
const MARKS = ['♥', '♦', '♠', '♣'];
const FACE_RETRY_MS = [1500, 4000];

export class Table {
  constructor(root, o) {
    this.root = root; this.o = o;
    this.felt = el('div', 'felt'); this.felt.dir = 'ltr';
    this.felt.setAttribute('role', 'group');
    this.spotBox = el('div', 'spots'); this.cardBox = el('div', 'cards');
    this.felt.append(this.spotBox, this.cardBox); root.append(this.felt);
    this.cards = new Map(); this.spots = new Map(); this.timers = []; this.seq = 0; this.busy = false; this.v = null; this.cur = null;
    this.bind();
    addEventListener('online', () => this.reviveFaces());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.reviveFaces(); });
  }

  // Faces that gave up while the connection was down get another round of tries.
  reviveFaces() {
    for (const e of this.cards.values()) if (e._f._stuck) { e._f._stuck = false; e._f._tries = 0; e._refetchFace(); }
  }

  later(fn, ms) { const t = setTimeout(() => { this.timers = this.timers.filter(x => x !== t); fn(); }, ms); this.timers.push(t); }
  halt() { this.timers.forEach(clearTimeout); this.timers = []; }

  size(v) {
    const st = this.felt.style, { cw, ch } = v.M;
    st.setProperty('--cw', cw + 'px'); st.setProperty('--ch', ch + 'px');
    st.height = Math.ceil(v.h) + 'px'; st.width = v.M.W + 'px';
    this.felt.classList.toggle('big', !!v.M.big);
  }

  mkCard(n, x, y) {
    const e = el('div', 'card'), inn = el('span', 'in'), b = el('img', 'b'), f = el('img', 'f'), m = el('span', 'badge');
    b.alt = ''; f.alt = ''; b.draggable = false; f.draggable = false; b.src = this.o.back(); b.decoding = 'async';
    // A face the network dropped is asked for again: twice on a timer, then whenever the connection returns
    // (see reviveFaces). The card stays playable by name the whole time.
    const refetchFace = () => { if (e._k >= 0 && e.isConnected) { f.removeAttribute('src'); f.src = this.o.face(e._k, e._big); } }; // cleared first: some engines ignore an unchanged address
    f.addEventListener('load', () => { f._tries = 0; f._stuck = false; });
    f.addEventListener('error', () => {
      if (e._k < 0) return;
      f._tries = (f._tries || 0) + 1;
      if (f._tries <= FACE_RETRY_MS.length) setTimeout(refetchFace, FACE_RETRY_MS[f._tries - 1]); else f._stuck = true;
    });
    inn.append(b, f); e.append(inn, m);
    e.setAttribute('role', 'button'); e.tabIndex = -1;
    e._n = n; e._k = -1; e._x = x; e._y = y; e._f = f; e._b = b; e._m = m; e._refetchFace = refetchFace;
    e.style.transform = at(x, y);
    this.cardBox.append(e); this.cards.set(n, e);
    return e;
  }

  face(e, k, big) {
    if (k < 0 || (e._k === k && e._big === big)) return;
    e._k = k; e._big = big; e._f._tries = 0; e._f._stuck = false; e._f.src = this.o.face(k, big);
    const q = (k / 13) | 0;
    e._m.textContent = MARKS[q]; e._m.className = 'badge ' + (q < 2 ? 'r' : 'd');
  }

  // mode: 'move' animates changes, 'deal' staggers a fresh deal, 'instant' jumps (resize, restore, reduced motion).
  render(v, { mode = 'move', cues = [] } = {}) {
    this.halt(); this.v = v; this.size(v);
    const anim = mode !== 'instant' && !reduced(), big = !!v.M.big, { cw, ch } = v.M;
    const live = new Set(), count = {};
    for (const c of v.cards) count[c.p] = (count[c.p] || 0) + 1;
    for (const s of v.spots) {
      live.add(s.id);
      let e = this.spots.get(s.id);
      if (!e) { e = el('div'); e.setAttribute('role', s.t === 'tag' ? 'note' : 'button'); e.append(el('span', 'ico')); this.spotBox.append(e); this.spots.set(s.id, e); }
      e._s = s; e._x = s.x; e._y = s.y; e._id = s.id; e.dataset.id = s.id;
      e.className = 'spot ' + s.t + (s.on ? ' on' : '') + (s.t === 'tag' ? ' ' + s.al + (s.now ? ' now' : '') : '');
      e.style.transform = at(s.x, s.y);
      e.style.backgroundImage = s.t === 'found' ? 'url("' + this.o.slot(s.s) + '")' : s.t === 'house' ? 'url("' + this.o.icon(s.s) + '")' : '';
      e.firstChild.textContent = s.t === 'tag' ? (s.pile ? '×' + s.n : this.o.spotLabel(s)) : s.t === 'recycle' ? '↻' : s.n ? String(s.n) : '';
      e._cov = !!count[s.id]; // a spot under cards is not a stop of its own
      if (s.t === 'tag') { if (s.pile) e.setAttribute('aria-label', this.o.spotLabel(s)); continue; } // a name beside a seat reads as plain text
      e.setAttribute('aria-label', this.o.spotLabel(s));
      e.setAttribute('aria-disabled', s.on ? 'false' : 'true');
      if (e._cov) e.setAttribute('aria-hidden', 'true'); else e.removeAttribute('aria-hidden');
    }
    for (const [id, e] of this.spots) if (!live.has(id)) { e.remove(); this.spots.delete(id); }

    const seen = new Set(), moving = [];
    for (const c of v.cards) {
      seen.add(c.n);
      const fresh = !this.cards.has(c.n), e = this.cards.get(c.n) || this.mkCard(c.n, v.deck[0], v.deck[1]);
      e._c = c; e.dataset.p = c.p; e.dataset.i = c.i;
      if (c.k >= 0) this.face(e, c.k, big);
      const was = e.classList.contains('up');
      if (was !== !!c.up || fresh) e._flip = !!c.up !== was;
      if (e._x !== c.x || e._y !== c.y || (e._a && e._a.playState === 'running')) moving.push(e);
      e.classList.toggle('done', !!c.done);
      e.classList.toggle('on', !!c.on);
      e.classList.toggle('dim', !!c.dim);
      e.setAttribute('aria-label', this.o.label(c, count[c.p]));
      e.setAttribute('aria-disabled', c.on ? 'false' : 'true');
    }
    for (const [n, e] of this.cards) if (!seen.has(n)) { e.remove(); this.cards.delete(n); }

    // order of travel: a deal goes round by round; a move keeps pile order
    moving.sort((a, b) => mode === 'deal' ? (a._c.i - b._c.i) || (a._c.x - b._c.x) : a._c.z - b._c.z);
    const step = mode === 'deal' ? Math.max(14, Math.min(64, Math.round(1150 / Math.max(1, moving.length)))) : moving.length > 3 ? Math.min(34, Math.round(360 / moving.length)) : moving.length > 1 ? 24 : 0;
    const delayOf = new Map();
    let total = 0;
    moving.forEach((e, j) => {
      const c = e._c, delay = anim ? j * step : 0;
      let fx = e._x, fy = e._y;
      if (e._a) {
        if (e._a.playState === 'running') { const r = e.getBoundingClientRect(), f = this.felt.getBoundingClientRect(); fx = r.left - f.left; fy = r.top - f.top; }
        e._a.cancel(); e._a = null;
      }
      e._x = c.x; e._y = c.y; e.style.transform = at(c.x, c.y);
      delayOf.set(c.n, delay);
      if (!anim || (fx === c.x && fy === c.y)) return;
      const dist = Math.hypot(c.x - fx, c.y - fy), ms = Math.round(180 + Math.min(150, dist * 0.22)), lift = Math.min(18, dist * 0.07);
      e.style.zIndex = 600 + j;
      const a = e.animate([
        { transform: at(fx, fy) + ' rotate(' + (mode === 'deal' ? -6 : 0) + 'deg)' },
        { transform: at(fx + (c.x - fx) * 0.6, fy + (c.y - fy) * 0.6 - lift) + ' rotate(' + (mode === 'deal' ? 3 : 0) + 'deg)', offset: 0.55 },
        { transform: at(c.x, c.y) + ' rotate(0deg)' }], { duration: ms, delay, easing: EASE, fill: 'backwards' });
      e._a = a; total = Math.max(total, delay + ms);
      a.finished.then(() => { if (e._a === a) { e._a = null; e.style.zIndex = e._c.z + 1; } }, () => {});
    });
    for (const c of v.cards) {
      const e = this.cards.get(c.n);
      if (!e._a) e.style.zIndex = c.z + 1;
      if (e._flip !== undefined) {
        const d = delayOf.get(c.n) || 0;
        e.firstChild.style.transitionDelay = anim ? d + 'ms' : '0ms';
        e.classList.toggle('up', !!c.up);
        if (!c.up && c.k < 0 && e._k >= 0) { // a card turned face down forgets its picture, even if another move interrupts
          e._k = -1;
          const forget = () => { if (e._k < 0) { e._f.removeAttribute('src'); e._m.textContent = ''; } };
          if (anim) setTimeout(forget, d + 320); else forget();
        }
        e._flip = undefined;
      }
    }
    this.dealTime = total;

    // sounds and small flourishes follow the accepted action, in step with the cards
    let dealt = 0;
    for (const [name, n] of cues) {
      const map = CUES[name]; if (!map) continue;
      const e = n === undefined ? null : this.cards.get(n), d = anim ? (delayOf.get(n) || 0) : 0;
      if (name === 'deal' && step && step < 30 && dealt++ % 2) continue; // thin out very fast deals
      const lag = name === 'flip' ? d + (anim ? 110 : 0) : name === 'deal' || name === 'slide' || name === 'flipd' ? d : d + (anim ? 170 : 0);
      this.later(() => {
        this.o.cue(map[0], e || this.felt, map[1]);
        if (e && (name === 'found' || name === 'house' || name === 'pair')) { e.classList.remove('glint'); void e.offsetWidth; e.classList.add('glint'); }
      }, lag);
    }
    this.refocus();
  }

  // Roving tabindex: one stop in the table, arrows move inside it.
  focusables() { return [...this.cards.values()].filter(e => e._c && e._c.on).concat([...this.spots.values()].filter(e => e._s.on && !e._cov)); }
  refocus() {
    const list = this.focusables(), had = this.felt.contains(document.activeElement) ? document.activeElement : null;
    let cur = this.cur && list.includes(this.cur) ? this.cur : null;
    if (had && !list.includes(had)) { // the focused card stopped being playable: stay in its pile if possible
      const p = had._c ? had._c.p : had._id;
      cur = list.filter(e => (e._c ? e._c.p : e._id) === p).pop() || this.nearest(had, list) || list[0] || null;
    }
    cur = cur || list[0] || null;
    for (const e of this.cards.values()) e.tabIndex = -1;
    for (const e of this.spots.values()) e.tabIndex = -1;
    if (cur) cur.tabIndex = 0;
    this.cur = cur;
    if (had && cur && had !== cur) cur.focus({ preventScroll: true });
  }
  nearest(from, list) {
    let best = null, bd = Infinity;
    for (const e of list) { const d = Math.hypot(e._x - from._x, e._y - from._y); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  focus(e) { if (!e) return; if (this.cur) this.cur.tabIndex = -1; e.tabIndex = 0; this.cur = e; e.focus(); }
  wait() { // nothing here can be played yet: the table itself holds the focus until something can
    this.felt.tabIndex = -1;
    this.felt.addEventListener('blur', () => this.felt.removeAttribute('tabindex'), { once: true });
    this.felt.focus({ preventScroll: true });
  }
  elAt(p, i) {
    for (const e of this.cards.values()) if (e._c.p === p && e._c.i === i) return e;
    return this.spots.get(p) || null;
  }
  topOf(p) { let t = null; for (const e of this.cards.values()) if (e._c.p === p && (!t || e._c.i > t._c.i)) t = e; return t || this.spots.get(p) || null; }

  mark({ sel = null, targets = [] } = {}) {
    for (const e of this.cards.values()) {
      const s = !!sel && e._c.p === sel.p && e._c.i >= sel.i && e._c.i < sel.i + sel.n;
      e.classList.toggle('sel', s); e.classList.remove('target');
      if (e._c.on) e.setAttribute('aria-pressed', s ? 'true' : 'false'); else e.removeAttribute('aria-pressed');
    }
    for (const e of this.spots.values()) e.classList.remove('target');
    for (const p of targets) { const t = this.topOf(p); if (t) t.classList.add('target'); }
  }

  flash(list) {
    const els = list.filter(Boolean);
    els.forEach(e => e.classList.add('hinted'));
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => els.forEach(e => e.classList.remove('hinted')), 2600);
  }

  art() { // back or index size changed: swap pictures, keep play
    for (const e of this.cards.values()) { e._b.src = this.o.back(); if (e._k >= 0) { const k = e._k; e._k = -1; this.face(e, k, !!this.v.M.big); } }
  }

  // New deal: riffle two packets, square the deck, then deal from the real stock position. Any input skips it.
  async intro(v) {
    const ticket = ++this.seq;
    this.halt(); this.busy = true;
    this.cardBox.replaceChildren(); this.cards.clear(); this.cur = null;
    this.v = v; this.size(v); this.mark();
    if (!reduced()) {
      const g = el('div', 'ghost');
      for (let i = 0; i < 3; i++) { const im = el('img'); im.alt = ''; im.src = this.o.back(); g.append(im); }
      g.style.transform = at(v.deck[0], v.deck[1]);
      this.felt.append(g); this.ghost = g;
      this.o.cue('shuffle', g, 1); this.o.duck(1.3);
      await Promise.all([...g.children].map((im, i) => im.animate([
        { transform: 'rotate(0)' }, { transform: 'translateX(' + (i - 1) * 46 + '%) rotate(' + (i - 1) * 16 + 'deg)' },
        { transform: 'translateY(' + (i - 1) * 6 + '%) rotate(' + (1 - i) * 8 + 'deg)' }, { transform: 'translateX(' + (1 - i) * 24 + '%) rotate(' + (1 - i) * 10 + 'deg)' },
        { transform: 'rotate(0)' }], { duration: 1150, easing: EASE }).finished.catch(() => {})));
      if (ticket !== this.seq) return;
      g.remove(); this.ghost = null;
      this.o.cue('square', this.felt, 0.74);
    }
    if (ticket !== this.seq) return;
    const cues = v.cards.filter(c => c.x !== v.deck[0] || c.y !== v.deck[1]).map(c => ['deal', c.n]);
    this.render(v, { mode: 'deal', cues });
    await new Promise(ok => setTimeout(ok, this.dealTime || 0));
    if (ticket !== this.seq) return; // a skip or a newer deal already finished this one
    this.busy = false; this.o.dealt();
  }
  skip() {
    if (!this.busy) return false;
    this.seq++;
    if (this.ghost) { this.ghost.remove(); this.ghost = null; }
    this.o.stopFx();
    this.render(this.v, { mode: 'instant' });
    this.busy = false; this.o.dealt();
    return true;
  }

  pileRect(id) {
    const s = this.spots.get(id), { cw, ch } = this.v.M;
    let x = s ? s._x : null, y0 = s ? s._y : Infinity, y1 = s ? s._y : -Infinity;
    for (const e of this.cards.values()) if (e._c.p === id) { x = x ?? e._c.x; y0 = Math.min(y0, e._c.y); y1 = Math.max(y1, e._c.y); x = Math.max(x, e._c.x); }
    return x === null ? null : { x, y: y0, w: cw, h: y1 - y0 + ch };
  }

  bind() {
    const f = this.felt, hit = e => { const t = e.target.closest ? e.target.closest('.card,.spot') : null; return t && f.contains(t) ? t : null; };
    const ref = t => t._c ? { p: t._c.p, i: t._c.i, on: t._c.on, el: t } : { p: t._id, i: -1, on: t._s.on, el: t };
    const endDrag = (drop) => {
      const d = this.drag; this.drag = null;
      if (!d) return;
      d.els.forEach(e => { e._x += d.dx; e._y += d.dy; e.classList.remove('drag'); });
      let best = null, area = 0;
      if (drop) {
        const { cw, ch } = this.v.M, lx = d.els[0]._x, ly = d.els[0]._y;
        for (const id of d.dests) {
          const r = this.pileRect(id); if (!r) continue;
          const w = Math.min(lx + cw, r.x + r.w) - Math.max(lx, r.x), h = Math.min(ly + ch, r.y + r.h) - Math.max(ly, r.y);
          if (w > 0 && h > 0 && w * h > area) { area = w * h; best = id; }
        }
      }
      this.o.drop(d.sel, best);
    };
    f.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      if (this.busy) { this.skip(); this.down = null; return; }
      const t = hit(e);
      clearTimeout(this.hold);
      this.down = { t, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch', armed: false, dead: false };
      if (this.down.touch && t && t._c) this.hold = setTimeout(() => { if (this.down) this.down.armed = true; }, 160);
    });
    f.addEventListener('pointermove', e => {
      const d = this.down;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (this.drag) { this.drag.dx = dx; this.drag.dy = dy; this.drag.els.forEach(c => { c.style.transform = at(c._x + dx, c._y + dy); }); return; }
      if (d.dead || d.tapOnly || !d.t || !d.t._c || Math.hypot(dx, dy) < (d.touch ? 10 : 6)) return;
      if (d.touch && !d.armed && Math.abs(dy) > Math.abs(dx)) { d.dead = true; return; } // a vertical swipe is a scroll
      const got = this.o.grab(d.t._c.p, d.t._c.i);
      if (!got) { d.tapOnly = true; return; } // nothing to drag here: keep it a tap
      const els = [...this.cards.values()].filter(c => c._c.p === got.sel.p && c._c.i >= got.sel.i && c._c.i < got.sel.i + got.sel.n).sort((a, b) => a._c.i - b._c.i);
      els.forEach((c, j) => { if (c._a) { c._a.cancel(); c._a = null; } c.classList.add('drag'); c.style.zIndex = 800 + j; });
      this.drag = { sel: got.sel, dests: got.dests, els, dx, dy };
      try { f.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      this.mark({ sel: got.sel, targets: got.dests });
      this.o.cue('slide', d.t, 0.7);
    });
    f.addEventListener('pointerup', e => {
      clearTimeout(this.hold);
      const d = this.down; this.down = null;
      if (this.drag) return endDrag(true);
      if (!d || d.dead || d.id !== e.pointerId) return;
      const t = hit(e);
      if (d.t && t === d.t) this.o.tap(ref(t)); else if (!d.t && !t) this.o.bg();
    });
    f.addEventListener('pointercancel', () => { clearTimeout(this.hold); this.down = null; if (this.drag) endDrag(false); });
    f.addEventListener('touchmove', e => { if (this.drag || (this.down && this.down.armed)) e.preventDefault(); }, { passive: false });
    f.addEventListener('dragstart', e => e.preventDefault());
    f.addEventListener('click', e => { if (e.detail === 0) { const t = hit(e); if (t && !this.busy) this.o.tap(ref(t)); } }); // assistive technology activation
    f.addEventListener('focusin', e => { const t = hit(e); if (t && t !== this.cur) { if (this.cur) this.cur.tabIndex = -1; t.tabIndex = 0; this.cur = t; } });
    f.addEventListener('keydown', e => {
      const t = hit(e); if (!t) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (this.busy) this.skip(); else this.o.tap(ref(t)); return; }
      if (e.key === 'Escape') { this.o.esc(); return; }
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      let best = null, bs = Infinity;
      for (const c of this.focusables()) {
        if (c === t) continue;
        const dx = c._x - t._x, dy = c._y - t._y, main = dx * dir[0] + dy * dir[1], side = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
        if (main < 3) continue;
        const score = main + side * 2.6;
        if (score < bs) { bs = score; best = c; }
      }
      this.focus(best);
    });
  }
}
