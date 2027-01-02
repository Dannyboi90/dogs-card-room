// Dog's Card Room: the shell around the table. Rules live in ./games, drawing in ./table.js.
import { GAMES, byId, defaults } from './games/index.js';
import { cryptoInt } from './cards.js';
import { Table } from './table.js';
import * as snd from './sound.js';
import DECK from './deck.js';
import CONFIG from './config.js';

const html = document.documentElement, LOC = html.dataset.loc || 'en', REL = html.dataset.rel || '';
const T = (await import('./i18n/' + LOC + '.js')).default;
const fmt = (s, o = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const asset = p => REL + 'assets/deck/' + p;
const cardName = k => k >= 0 ? fmt(T.card, { rank: T.ranks[k % 13], house: (T.housesOf || T.houses)[(k / 13) | 0] }) : '';

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter(x => x != null && x !== false));
  return e;
}

// ---- storage: local, versioned, one slot per game and mode --------------------------------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};
const SETTINGS = 'dcr:v1:settings';
const set = Object.assign({ v: 1, game: 'klondike', opts: {}, sound: false, vol: 0.7, music: false, mvol: 0.38, back: 0, index: 'auto', cue: false, first: true }, store.get(SETTINGS) || {});
if (!['auto', 'standard', 'large'].includes(set.index)) set.index = 'auto';
if (!DECK.backs[set.back]) set.back = 0;
let warned = false;
const keep = () => { if (!store.set(SETTINGS, set) && !warned) { warned = true; say(T.noSave); } };

// ---- page skeleton -------------------------------------------------------------------------
const room = document.getElementById('room');
room.replaceChildren();
const bGames = h('button', { class: 'pill game', type: 'button', 'aria-haspopup': 'dialog', onclick: openGames });
const modes = h('div', { class: 'modes', role: 'group' });
const tools = h('div', { class: 'tools' });
const dogline = h('p', { class: 'dogline', 'aria-hidden': 'true' });
const offer = h('button', { class: 'pill gold', type: 'button', hidden: true, onclick: () => { soundOn(true); newDeal(); } }, T.soundOffer);
const tableBox = h('div', { class: 'table', id: 'table', tabindex: '-1' });
const acts = h('div', { class: 'acts' });
const stats = h('dl', { class: 'stats' });
const status = h('p', { class: 'say', role: 'status', 'aria-live': 'polite' });
room.append(h('div', { class: 'bar' }, bGames, modes), tools, h('div', { class: 'lead' }, dogline, offer), tableBox, h('div', { class: 'under' }, acts, stats), status);

const tool = (key, fn, extra = {}) => h('button', { class: 'pill', type: 'button', onclick: fn, ...extra }, T[key]);
const bNew = tool('newDeal', () => askNew()), bRestart = tool('restart', () => newDeal({ restart: true }));
const bUndo = tool('undo', undo), bHint = tool('hint', hint), bInspect = tool('inspect', openInspect);
const bLearn = tool('learn', openLearn, { 'aria-haspopup': 'dialog' }), bHelp = tool('help', openHelp, { 'aria-haspopup': 'dialog' }), bSet = tool('settings', openSettings, { 'aria-haspopup': 'dialog' });
bLearn.classList.add('learn');
tools.append(bLearn, bUndo, bHint, bNew, bRestart, bInspect, bHelp, bSet);

function say(text) { status.textContent = text || ''; }
function quote(text) { dogline.textContent = text ? '“' + text + '”' : ''; dogline.hidden = !text; }

// ---- game state ----------------------------------------------------------------------------
let G = null, opt = {}, s = null, hist = [], start = null, sel = null, dests = [], ended = false, ticket = 0, autoT = 0, dogT = 0, undone = false, saidEight = false, lastW = 0;
const strip = x => { const z = { ...x }; delete z.ev; delete z.msg; delete z.k; return z; };
const slot = () => 'dcr:v1:' + G.id + ':' + G.opts.map(o => opt[o.k]).join('-');
const save = () => { if (!store.set(slot(), { v: 1, st: start, s: strip(s), h: hist.slice(-300), o: opt }) && !warned) { warned = true; say(T.noSave); } };
const width = () => Math.max(280, Math.floor(tableBox.clientWidth));
const sideways = matchMedia('(max-height:480px) and (orientation:landscape)'); // a phone on its side
const view = () => G.view(s, width(), { index: set.index, tall: sideways.matches ? document.documentElement.clientHeight : 0 });
const pileName = p => { if (!p) return ''; const [key, n] = G.pile(p); return key === 'pFound' ? fmt(T.pFound, { house: T.houses[n] }) : fmt(T[key], { n }); };

const table = new Table(tableBox, {
  back: () => asset(DECK.backs[set.back]),
  face: (k, big) => asset(big ? DECK.cards[k].big : DECK.cards[k].std),
  slot: q => asset(DECK.houses[q].slot),
  icon: q => asset(DECK.houses[q].light),
  cue: (n, el, lv) => snd.cue(n, el, lv),
  duck: sec => snd.duck(sec),
  stopFx: () => snd.stop(),
  dealt: () => { updateBars(); table.mark({ sel, targets: dests }); },
  label(c, n) {
    if (!c.up || c.k < 0) return fmt(T.downAt, { pile: pileName(c.p) });
    const card = cardName(c.k), color = c.k < 26 ? T.red : T.dark;
    if (c.done) return fmt(T.matched, { card });
    return n > 1 ? fmt(T.cardIn, { card, color, pile: pileName(c.p), i: c.i + 1, n }) : fmt(T.cardAt, { card, color, pile: pileName(c.p) });
  },
  spotLabel(sp) {
    if (sp.t === 'recycle') return T.hRecycle;
    if (sp.t === 'tag') return sp.pile ? pileName(sp.pile) + ': ' + sp.n : seatTag(sp);
    if (sp.t === 'house') return fmt(G.id === 'balot' ? T.blTrumpIs : T.e8House, { house: T.houses[sp.s] });
    return sp.t === 'stock' ? pileName(sp.id) : fmt(T.emptyPile, { pile: pileName(sp.id) });
  },
  tap, bg: clearSel, esc: clearSel,
  grab(p, i) {
    stopAuto();
    const ps = G.pick(s, p, i);
    if (!ps) return null;
    sel = ps; dests = G.dests(s, ps);
    return { sel, dests };
  },
  drop(ps, dest) {
    const ns = dest ? G.move(s, ps, dest) : null;
    if (ns) return commit(ns);
    sel = null; dests = [];
    draw('move', [['slide']]);
  },
});
table.felt.setAttribute('aria-label', T.table);

function draw(mode, cues) {
  table.render(view(), { mode, cues });
  table.mark({ sel, targets: dests });
  updateBars();
}

// Toolbar buttons outlive a redraw. One rebuilt while it is held down swallows the click (Dog's turn, a deal or
// "Finish for me" can redraw in the middle of a press), and one rebuilt under the keyboard drops the focus.
function syncButtons(box, items) {
  const have = new Map([...box.children].map(b => [b.dataset.key, b]));
  for (const [key, b] of have) if (!items.some(it => it.key === key)) b.remove();
  let next = box.firstElementChild;
  for (const it of items) {
    let b = have.get(it.key);
    if (!b) { b = h('button', { class: it.cls, type: 'button', 'data-key': it.key, onclick: () => b._run() }, it.label); box.insertBefore(b, next); }
    else if (b === next) next = b.nextElementSibling;
    else box.insertBefore(b, next);
    b._run = it.run;
    if (it.pressed != null) b.setAttribute('aria-pressed', String(it.pressed));
  }
}

let gameOnButton = ''; // id of the game whose name the games button currently shows
function updateBars() {
  if (gameOnButton !== G.id) { // the label changes only with the game, so a held press on it survives a redraw too
    gameOnButton = G.id;
    bGames.replaceChildren(h('span', { class: 'gi', 'aria-hidden': 'true' }, '▾'), T.g[G.id].n);
    bGames.setAttribute('aria-label', T.games + ': ' + T.g[G.id].n);
  }
  syncButtons(modes, G.opts.flatMap(o => o.v.map(v => ({ key: o.k + ':' + v, cls: 'pill seg', label: optLabel(o.k, v), pressed: opt[o.k] === v, run: () => setMode(o.k, v) }))));
  modes.hidden = !G.opts.length;
  bUndo.hidden = !G.caps.undo; bHint.hidden = !G.caps.hint; bInspect.hidden = !G.caps.inspect;
  bUndo.setAttribute('aria-disabled', String(!hist.length));
  stats.replaceChildren(...G.stats(s).flatMap(([k, v]) => [h('dt', {}, T[k]), h('dd', {}, typeof v === 'object' ? phrase(v) : String(v))]));
  const list = (G.actions ? G.actions(s) : []).slice();
  if (G.plan && !ended && G.plan(s)) list.push({ id: 'finish', label: 'finish' });
  syncButtons(acts, list.map(a => ({ key: a.id, cls: 'pill gold', label: phrase(a), run: () => action(a.id) })));
  if (list.length && document.activeElement === table.felt) acts.firstElementChild.focus({ preventScroll: true }); // the keyboard waited at the table for the next call
}
const phrase = a => fmt(T[a.label], { house: T.houses[a.q] }); // a button, a call or a contract, with its house if it has one
const optLabel = (k, v) => k === 'to' ? (v === 152 ? T.oMatch : T.oHand) : k === 'draw' ? T['oDraw' + v] : k === 'pairs' ? fmt(T.oPairs, { n: v }) : k === 'suits' ? (v === 1 ? T.oHouse1 : fmt(T.oHouses, { n: v })) : v === 9 ? T.oNine : T.oQuick;

function action(id) {
  const passing = G.id === 'eights' && id === 'pass' && acts.contains(document.activeElement);
  if (id === 'finish') return runPlan();
  if (id === 'next') newDeal({ carry: s });
  else if (id === 'sheet') return openSheet();
  else { const ns = G.act(s, id, -1); if (ns) commit(ns); }
  // Pass disappears during Dog's turn. Keep keyboard focus on the table until play resumes.
  if (passing && document.activeElement === document.body && !s.over) table.wait();
  if (G.id === 'balot' && document.activeElement === document.body) { const b = acts.querySelector('.pill') || table.cur; if (b) b.focus({ preventScroll: true }); else table.wait(); } // the pressed call is gone: keep the keyboard at the table
}

// ---- playing -------------------------------------------------------------------------------
function clearSel() { if (sel) { sel = null; dests = []; table.mark(); } }
function stopAuto() { autoT++; }

function tap(r) {
  stopAuto();
  if (G.id === 'eights' && s.need) return openHouse(); // an eight is waiting for its house
  const { p, i } = r;
  if (sel) {
    if (sel.p === p && sel.i === i) { // second tap on the selected card: the foundation shortcut, or let go
      const q = G.quick ? G.quick(s, p, i) : null;
      if (q) return commit(q);
      return clearSel();
    }
    if (dests.includes(p)) { const ns = G.move(s, sel, p); if (ns) return commit(ns); }
  }
  if (!r.on && !sel) return;
  const ns = G.act(s, p, i);
  if (ns) { sel = null; dests = []; return commit(ns); }
  const ps = i >= 0 ? G.pick(s, p, i) : null;
  if (ps) {
    const d = G.dests(s, ps);
    if (!d.length && !(G.quick && G.quick(s, p, i))) { clearSel(); say(T.noMove); snd.cue('square', r.el, 0.4); return; }
    sel = ps; dests = d;
    table.mark({ sel, targets: d });
    snd.cue('slide', r.el, 0.6);
    say(fmt(T.sel, { card: cardName(r.el._c.k) }));
  } else if (sel) { clearSel(); say(T.cant); snd.cue('square', r.el, 0.4); }
}

function commit(ns) {
  if (ns.rej) { say(T[ns.rej]); snd.cue('square', table.felt, 0.4); return false; }
  if (G.caps.undo) hist.push(JSON.stringify(strip(s)));
  s = ns; sel = null; dests = [];
  quote(''); offer.hidden = true;
  draw('move', ns.ev || []);
  announce(ns);
  const o = G.over(s);
  if (o && !ended) finish(o);
  if (G.id === 'golf' && s.done) hist = []; // a finished hole is final
  save();
  if (G.id === 'eights') eightsNext();
  if (G.id === 'balot') balotNext();
  return true;
}

function announce(ns) {
  if (G.id === 'eights') return sayEights(ns);
  if (G.id === 'balot') return sayBalot(ns);
  if (ns.msg) return say(fmt(T[ns.msg], { card: cardName(ns.k ?? -1), n: ns.hole, score: ns.scores ? ns.scores[ns.scores.length - 1] : '' }));
  const flip = (ns.ev || []).find(e => e[0] === 'flip');
  say(flip && G.id !== 'tripeaks' ? fmt(T.turned, { card: cardName(G.id === 'spider' ? ns.map[flip[1]] : flip[1]) }) : '');
}

function finish(o) {
  ended = true;
  const wonCue = (s.ev || []).some(e => e[0] === 'win');
  if (o === 'won') {
    const msg = G.id === 'pairs' ? fmt(T.pAll, { n: s.turns }) : G.id === 'eights' || G.id === 'balot' ? T.youWin : G.id === 'golf' ? T.gClear : fmt(T.wonIn, { n: s.moves });
    if (!wonCue) setTimeout(() => snd.cue('trill', table.felt, 0.8), 380);
    showWin(msg, G.id === 'pairs' ? T.dPairsWin : G.id === 'eights' ? T.dYouWin : G.id === 'balot' ? T.dBalotWin : T.dWin);
  } else if (o === 'lost') { if (G.id === 'eights') { say((s.blocked ? T.e8Blocked + ' ' : '') + T.dogWins); quote(T.dDogWins); } else if (G.id === 'balot') { say(T.blLost); quote(T.dBalotLost); } else { say(T.lost); quote(T.dLost); } }
  else if (o === 'draw') { say((G.id === 'eights' ? T.e8Blocked + ' ' : '') + T.tie); quote(T.dTie); }
  else if (o === 'end' && s.holes === 9) say(fmt(T.gCourse, { score: G.total(s) }));
  else if (o === 'hole' || o === 'end') ended = o === 'end';
}

function showWin(msg, line) {
  closeWin();
  say(msg + ' ' + line);
  const fan = h('div', { class: 'fan', 'aria-hidden': 'true' }, ...[0, 13, 26, 39].map(k => h('img', { src: asset(DECK.cards[k].std), alt: '' })));
  const again = h('button', { class: 'pill gold', type: 'button', onclick: () => newDeal() }, T.newDeal);
  const w = h('div', { class: 'win', role: 'group', 'aria-label': msg }, fan, h('blockquote', {}, '“' + line + '”'), h('p', {}, msg),
    h('div', { class: 'row' }, again, h('button', { class: 'pill', type: 'button', onclick: closeWin }, T.close)));
  w.addEventListener('keydown', e => { if (e.key === 'Escape') closeWin(); });
  tableBox.append(w);
}
function closeWin() { const w = tableBox.querySelector('.win'); if (w) w.remove(); }

function undo() {
  stopAuto();
  if (!G.caps.undo || !hist.length) return say(T.noUndo);
  s = JSON.parse(hist.pop()); sel = null; dests = []; ended = false; closeWin();
  draw('move', [['slide']]);
  say(T.undone);
  if (!undone) { undone = true; quote(T.dUndo); } else quote('');
  save();
}

function hint() {
  stopAuto(); clearSel();
  if (!G.caps.hint || table.busy) return;
  const x = G.hint(s);
  if (x.none) return say(x.dead ? T.hintDead : T.hintNone);
  table.flash([x.i >= 0 ? table.elAt(x.p, x.i) : table.spots.get(x.p), x.to ? table.topOf(x.to) : null]);
  say(fmt(T[x.why], { call: x.bid ? phrase(x.bid) : '', card: cardName(x.k ?? -1), card2: cardName(x.k2 ?? -1), pile: pileName(x.to) }));
}

function runPlan() {
  const plan = G.plan(s); if (!plan) return;
  const tk = ++autoT;
  (function step() {
    if (tk !== autoT || !plan.length) return;
    const st = plan.shift(), ns = st[0] === 'move' ? G.move(s, st[1], st[2]) : G.act(s, st[1], -1);
    if (!ns || ns.rej) return;
    commit(ns);
    if (plan.length) setTimeout(step, 130);
  })();
}

// ---- Crazy Eights: Dog's visible turns ------------------------------------------------------
function eightsNext() {
  clearTimeout(dogT);
  if (s.over) return;
  if (s.need) return openHouse();
  if (s.turn !== 'dog') return;
  const tk = ticket;
  dogT = setTimeout(() => { // a restart or a game switch cancels the pending turn
    if (tk !== ticket || G.id !== 'eights' || s.turn !== 'dog' || s.over) return;
    const ns = G.dogStep(s);
    if (ns) commit(ns);
  }, 950);
}
function sayEights(ns) {
  const L = ns.last; if (!L || ns.over) return;
  const card = cardName(L.k ?? -1), house = T.houses[L.suit ?? 0];
  let m = '';
  if (L.who === 'dog') {
    m = L.act === 'play' ? fmt(T.e8DogPlays, { card }) : L.act === 'eight' ? fmt(T.e8DogEight, { card, house }) : L.act === 'draw' ? T.e8DogDraws : T.e8DogPasses;
    if (L.act === 'eight' && !saidEight) { saidEight = true; quote(T.dEight); } // one dry line, not a running commentary
    if (ns.turn === 'you') m += ' ' + T.e8You;
  } else {
    m = L.act === 'eight' ? fmt(T.e8Named, { house }) : L.act === 'draw' ? fmt(T.e8Drew, { card }) : L.act === 'drawpass' ? fmt(T.e8DrewPass, { card }) : L.act === 'pass' ? T.e8Pass : ns.need ? T.e8Choose : '';
    if (ns.turn === 'dog') m += (m ? ' ' : '') + T.e8Dog;
  }
  say(m);
}
function openHouse() {
  dialog(T.e8Choose, (body, d) => {
    body.append(h('div', { class: 'houses' }, ...[0, 1, 2, 3].map(q => h('button', { class: 'housebtn', type: 'button', onclick: () => { d.close(); const ns = G.choose(s, q); if (ns) commit(ns); } },
      h('img', { src: asset(DECK.houses[q].icon), alt: '' }), T.houses[q]))));
  });
}

// ---- Balot: four seats, their calls, and the score sheet ------------------------------------
const seatName = o => [T.blYou, T.blRight, T.blDog, T.blLeft][o];
const callOf = c => c.b === 'pass' ? T.pass : c.b === 'sun' ? T.blSun : c.b === 'ashkal' ? T.blAshkal : fmt(T.blHokumOf, { house: T.houses[c.q] });
const projectName = t => T[{ siri: 'blSiri', fifty: 'blFifty', hundred: 'blHundred', four: 'blFour' }[t]];
const seatTag = sp => [[seatName(sp.seat), sp.deal ? T.blDealer : ''], [sp.say ? callOf(sp.say) : '', ...sp.calls.map(projectName)]].map(l => l.filter(Boolean).join(' · ')).filter(Boolean).join(sp.al === 'c' ? ' · ' : '\n'); // Left and Right share a row, so they get two short lines
function balotNext() { // the table takes its next step after a pause, unless a new deal or another game came first
  clearTimeout(dogT);
  const ms = G.waiting(s); if (!ms) return;
  const tk = ticket;
  dogT = setTimeout(() => { if (tk === ticket && G.id === 'balot') { const ns = G.step(s); if (ns) commit(ns); } }, ms);
}
function sayBalot(ns) {
  const L = ns.last; if (!L || G.over(ns)) return;
  if (L.act === 'end') { if (!document.querySelector('dialog[open]')) openSheet(); return say((ns.sheet.sweep >= 0 ? T.shSweep + ' ' : '') + (ns.sheet.made ? T.shMade : T.shMissed)); }
  if (L.act === 'none') return say(T.blNobody);
  const who = L.who == null ? '' : seatName(L.who);
  let m = L.act === 'bid' ? fmt(T.blSays, { who, what: callOf(L) }) : L.act === 'play' ? fmt(T.blSays, { who, what: cardName(L.k) }) : L.who === 0 ? T.blYours : fmt(T.blTakes, { who });
  if (L.bal) m += ' ' + fmt(T.blBalot, { who });
  if (L.show) m += ' ' + ns.show.map(p => fmt(T.blShows, { who: seatName(p.seat), what: projectName(p.type), n: p.v })).join(' ');
  if (ns.turn === 0 && ns.trick.length < 4) m += ' ' + (ns.phase === 'bid' ? T.blCall : T.e8You);
  say(m);
}
function openSheet() {
  const x = s.sheet; if (!x || x.none) return;
  dialog(T.blSheet, (body, d) => {
    const row = (name, a, b, cls) => h('tr', cls ? { class: cls } : {}, h('th', { scope: 'row' }, name), h('td', {}, String(a)), h('td', {}, String(b))), two = (name, v, cls) => row(name, v[0], v[1], cls);
    body.append(h('p', {}, fmt(T.blSays, { who: seatName(x.by), what: callOf({ b: x.trump < 0 ? 'sun' : 'hokum', q: x.trump }) }) + ' ' + (x.sweep >= 0 ? T.shSweep : x.made ? T.shMade : T.shMissed)),
      h('table', { class: 'sheet' }, h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, T.stUs), h('th', { scope: 'col' }, T.stThem))),
        h('tbody', {}, two(T.shPoints, x.raw), two(T.shGame, x.game), two(T.shProjects, x.proj), two(T.g.balot.n, x.bal), two(T.shHand, x.res, 'sum'), two(T.shMatch, s.score, 'sum'))),
      h('p', { class: 'note' }, x.trump < 0 ? T.shSun : T.shHokum),
      h('div', { class: 'row' }, G.over(s) ? null : h('button', { class: 'pill gold', type: 'button', autofocus: true, onclick: () => { d.close(); action('next'); } }, T.blNext), h('button', { class: 'pill', type: 'button', onclick: () => d.close() }, T.close)));
  });
}

// ---- deals, modes, games ------------------------------------------------------------------
function newDeal({ restart = false, carry = null } = {}) {
  ticket++; stopAuto(); clearTimeout(dogT); closeWin();
  if (!restart || !start) { start = G.start(opt, cryptoInt); if (carry) start.carry = strip(carry); } // a restart replays the same hole of the same course
  s = G.deal(start, opt, start.carry || null);
  hist = []; sel = null; dests = []; ended = false; undone = false; saidEight = false;
  save();
  say('');
  quote(set.first ? T.dFirst : G.id === 'pairs' ? T.dPairs : G.id === 'eights' ? T.dEights : G.id === 'balot' && s.n === 1 ? T.dBalot : '');
  if (set.first) { set.first = false; keep(); }
  offer.hidden = snd.isOn();
  updateBars();
  table.intro(view());
  if (G.id === 'balot') balotNext();
}

function load(id, { fresh = false } = {}) {
  ticket++; stopAuto(); clearTimeout(dogT); closeWin();
  G = byId(id);
  opt = { ...defaults(G), ...(set.opts[G.id] || {}) };
  for (const o of G.opts) if (!o.v.includes(opt[o.k])) opt[o.k] = o.d;
  set.game = G.id; keep();
  if (location.hash.slice(1) !== G.id) history.replaceState(null, '', '#' + G.id);
  document.querySelectorAll('.cnd-lang a').forEach(a => { a.hash = G.id; });
  document.title = T.g[G.id].n + ' | ' + T.title;
  const got = fresh ? null : store.get(slot());
  if (got && got.v === 1 && got.s && got.st && G.check(got.s)) { // restore only a structurally valid save
    s = got.s; start = got.st; hist = Array.isArray(got.h) ? got.h.filter(x => typeof x === 'string') : [];
    sel = null; dests = []; undone = false; ended = !!G.over(s) && G.over(s) !== 'hole';
    quote(''); offer.hidden = true;
    table.cardBox.replaceChildren(); table.cards.clear();
    draw('instant');
    say(T.resumed);
    if (G.id === 'eights') eightsNext();
    if (G.id === 'balot') balotNext();
  } else { if (got) store.del(slot()); start = null; newDeal(); }
}

function setMode(k, v) {
  if (opt[k] === v) return;
  const go = () => { set.opts[G.id] = { ...opt, [k]: v }; keep(); load(G.id, { fresh: started() }); };
  if (started() && !ended) confirmBox(T.askMode, go); else go(); // after the first action a mode change is a new game
}
const started = () => hist.length > 0 || !!(G.busy && G.busy(s)); // something would be lost
function askNew() { if (started() && !ended) confirmBox(T.askNew, () => newDeal()); else newDeal(); }

// ---- dialogs -------------------------------------------------------------------------------
function dialog(title, build, cls = '') {
  const opener = document.activeElement;
  const d = h('dialog', { class: 'dlg ' + cls, 'aria-label': title });
  const body = h('div', { class: 'db' });
  d.append(h('div', { class: 'dh' }, h('h2', {}, title), h('button', { class: 'x', type: 'button', 'aria-label': T.close, onclick: () => d.close() }, '×')), body);
  build(body, d);
  document.body.append(d);
  d.addEventListener('close', () => { d.remove(); if (opener && opener.isConnected) opener.focus(); });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.showModal();
  return d;
}
function confirmBox(text, yes) {
  dialog(T.title, (body, d) => body.append(h('p', {}, text), h('div', { class: 'row' },
    h('button', { class: 'pill', type: 'button', autofocus: true, onclick: () => d.close() }, T.keep),
    h('button', { class: 'pill gold', type: 'button', onclick: () => { d.close(); yes(); } }, T.newDeal))));
}
function openGames() {
  dialog(T.chooseGame, (body, d) => body.append(h('div', { class: 'gamelist' }, ...GAMES.map(g =>
    h('button', { class: 'gamebtn', type: 'button', 'aria-current': g.id === G.id ? 'true' : null, onclick: () => { d.close(); if (g.id !== G.id) load(g.id); } },
      h('strong', {}, T.g[g.id].n), h('span', {}, T.g[g.id].s))))));
}
let learning = false, lessonTries = 0;
function openLearn() { // the lessons load the first time someone asks for one; a failed download is asked for again under a new address
  if (learning) return;
  learning = true;
  const again = lessonTries ? '?retry=' + lessonTries : '', get = p => import(p + again);
  Promise.all([get('./lesson.js'), get('./odds.js'), get('./i18n/lessons/' + LOC + '.js')])
    .then(([m, odds, l]) => m.openLesson({ G, s, T, L: l.default, odds, h, fmt, dialog, asset, DECK, cardName, rint: cryptoInt, big: !!(table.v && table.v.M.big) }), () => { lessonTries++; say(T.learnFail); })
    .finally(() => { learning = false; });
}
function openHelp() {
  dialog(T.g[G.id].n, body => {
    body.append(h('h3', {}, T.rules), h('ul', {}, ...T.g[G.id].r.map(x => h('li', {}, x))),
      h('h3', {}, T.keyTitle),
      h('ul', { class: 'key' }, ...[0, 1, 2, 3].map(q => h('li', {}, h('img', { src: asset(DECK.houses[q].icon), alt: '' }),
        fmt(T.keyRow, { house: T.houses[q], classic: T.classic[q], color: q < 2 ? T.red : T.dark })))),
      h('p', {}, T.keyEx),
      h('h3', {}, T.howTitle), h('p', {}, T.how), h('p', {}, T.howQuick), h('p', {}, T.howInspect));
  });
}
function openSettings() {
  dialog(T.settings, body => {
    const toggle = (label, on, fn) => { const b = h('button', { class: 'pill seg', type: 'button', role: 'switch', 'aria-checked': String(on), onclick: () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(v)); fn(v); } }, label); return b; };
    const pickOne = (label, list, cur, fn) => { const sl = h('select', { onchange: e => fn(e.target.value) }, ...list.map(([v, t]) => h('option', { value: v, selected: String(v) === String(cur) }, t))); return h('label', { class: 'field' }, h('span', {}, label), sl); };
    const range = (label, v, fn) => h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(v * 100)), oninput: e => fn(e.target.value / 100) }));
    body.append(
      toggle(T.sSound, set.sound, v => soundOn(v)),
      range(T.sSoundLevel, set.vol, v => { set.vol = v; snd.level(v); keep(); }),
      CONFIG.music ? toggle(T.sMusic, set.music, v => musicOn(v)) : null,
      CONFIG.music ? range(T.sMusicLevel, set.mvol, v => { set.mvol = v; const fx = snd.engine(); if (fx) fx.setMusic(v); keep(); }) : null,
      pickOne(T.sBack, [[0, T.backMidnight], [1, T.backKeeper]], set.back, v => { set.back = +v; keep(); table.art(); }),
      pickOne(T.sIndex, [['auto', T.ixAuto], ['standard', T.ixStandard], ['large', T.ixLarge]], set.index, v => { set.index = v; keep(); draw('instant'); }),
      toggle(T.sCue, set.cue, v => { set.cue = v; keep(); table.felt.classList.toggle('cue', v); }),
      h('p', { class: 'note' }, T.sCueNote));
  });
}
function openInspect() {
  const v = view(), cols = [...new Set(v.cards.filter(c => c.p[0] === 't').map(c => c.p))].sort((a, b) => a.slice(1) - b.slice(1));
  if (!cols.length) return;
  dialog(T.inspect, (body, d) => {
    const pane = h('div', { class: 'inspect' });
    const show = p => {
      [...tabs.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.p === p)));
      const list = v.cards.filter(c => c.p === p && c.up && c.k >= 0);
      pane.replaceChildren(...list.map(c => h('button', { class: 'bigcard', type: 'button', 'aria-label': table.o.label(c, 2), onclick: () => { d.close(); const e = table.elAt(c.p, c.i); if (e) { tap({ p: c.p, i: c.i, on: true, el: e }); table.focus(e); } } },
        h('img', { src: asset(DECK.cards[c.k].big), alt: '' }))));
      if (!list.length) pane.append(h('p', {}, fmt(T.emptyPile, { pile: pileName(p) })));
    };
    const tabs = h('div', { class: 'modes', role: 'group' }, ...cols.map(p => h('button', { class: 'pill seg', type: 'button', 'data-p': p, 'aria-label': pileName(p), onclick: () => show(p) }, String(+p.slice(1) + 1))));
    body.append(tabs, pane);
    const cur = table.cur && table.cur._c && table.cur._c.p[0] === 't' ? table.cur._c.p : cols[0];
    show(cur);
  }, 'wide');
}

// ---- sound: off by default, each preference remembered ----------------------------------
function soundOn(v) {
  set.sound = v; keep(); offer.hidden = v || offer.hidden;
  if (!v) return snd.disable();
  snd.enable(set.vol).then(() => snd.cue('slide', table.felt, 0.8), () => { snd.disable(); set.sound = false; keep(); say(T.audioFail); });
}
function musicOn(v) {
  set.music = v; keep();
  if (!CONFIG.music) return;
  snd.enable(set.vol).then(() => { const fx = snd.engine(); fx.setMusic(set.mvol); return fx.music(v && !document.hidden, () => import('./music-loop.js').then(m => m.bytes()), 'ready'); }).catch(() => say(T.audioFail));
}
if (set.sound || (CONFIG.music && set.music)) { // a saved preference still needs one gesture before audio may start
  const wake = () => { removeEventListener('pointerdown', wake, true); removeEventListener('keydown', wake, true); if (set.sound) soundOn(true); if (set.music) musicOn(true); };
  addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true);
}

// ---- wiring --------------------------------------------------------------------------------
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !document.querySelector('dialog[open]')) { e.preventDefault(); undo(); } });
addEventListener('hashchange', () => { const id = location.hash.slice(1); if (GAMES.some(g => g.id === id) && id !== G.id) load(id); });
let resizeT = 0; // redraw on the next frame: resizing the table inside the observer's own callback raises a "ResizeObserver loop" error in Safari
new ResizeObserver(() => { cancelAnimationFrame(resizeT); resizeT = requestAnimationFrame(() => { const w = width(); if (w !== lastW && s) { lastW = w; if (table.busy) table.skip(); draw('instant'); } }); }).observe(tableBox);
table.felt.classList.toggle('cue', !!set.cue);
html.classList.add('ready');
try { sessionStorage.removeItem('dcr:retry'); } catch { /* storage unavailable */ } // guard.js may retry a later failed load
lastW = width();
load(GAMES.some(g => g.id === location.hash.slice(1)) ? location.hash.slice(1) : set.game);
(globalThis.requestIdleCallback || (f => setTimeout(f, 1200)))(() => { // warm the faces so a flip never waits for the network
  const big = !!(table.v && table.v.M.big);
  DECK.cards.forEach(c => { const im = new Image(); im.src = asset(big ? c.big : c.std); });
});
globalThis.__room = { get state() { return s; }, get game() { return G.id; }, table, snd, set }; // read-only handle for automated checks
