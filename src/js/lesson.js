// Dog's lessons: how to play, and the math behind it. Loaded the first time a player asks for a lesson.
// Words live in ./i18n/lessons and numbers in ./odds.js; the shell loads both and hands them over. Pictures are real cards.
import { kOf } from './cards.js';

const PAPERS = { jair: 'https://doi.org/10.1613/jair.1.17167', pairs: 'https://arxiv.org/abs/1208.4854', pagat: 'https://www.pagat.com/jass/baloot.html' };
// Dog's portrait, then one picture per step. '_' is an empty space, '#' a face-down card.
export const PICTURES = {
  klondike: { dog: 'AH', steps: ['AH 2H 3H … KH', '7D → 8S ✓', 'KC → _ ✓', '# → 5H'] },
  freecell: { dog: 'AC', steps: ['9H 4C KD 2S', '6H → 7S ✓', '_ _ 5C _', 'AH 2H 3H … KH'] },
  pairs: { dog: 'QC', steps: ['# # # #', 'QC QC ✓', 'QC QS ✗', '5D → #'] },
  tripeaks: { dog: 'AS', steps: ['# # 6H', '7S → 8D ✓', 'KC → AH ✓', '# → 9C'] },
  pyramid: { dog: 'KC', steps: ['8H + 5S = 13', 'QD + AC = 13', 'KS = 13', '# → 6D'] },
  spider: { dog: 'JC', steps: ['8S → 9H ✓', '8S 7S 6S ✓', 'KS QS … AS', '_'] },
  golf: { dog: 'JS', steps: ['9C 4H QS', '5D → 6C ✓', 'KD → AS ✓', '# → JH'] },
  eights: { dog: 'AD', steps: ['JH → 4H ✓', '4C → 4H ✓', '8S → 4H ✓', '# → 2D'] },
  balot: { dog: 'KH', steps: ['9H', 'JH 9H AH 10H KH QH 8H 7H', '7H → AS ✓', 'KH QH ✓'] },
};
const SOURCE = { klondike: 'jair', freecell: 'jair', pairs: 'pairs', spider: 'jair', balot: 'pagat' };
const SOURCE_NAME = { jair: 'Blake & Gent, JAIR 85 (2026)', pairs: 'Velleman & Warrington (2012)', pagat: 'pagat.com' };
// FreeCell deals that can be won with 0, 1, 2, 3 and 4 cells, in percent (Blake & Gent).
const CELLS = [0.2, 19.3, 79.5, 99.4, 99.999];
const SUMS = ['62 + 3 × 30 + 10 = 162 → 16', '4 × 30 + 10 = 130 → 26'];

const iso = x => '\u2066' + x + '\u2069'; // numbers keep their own direction inside right-to-left text
const pct = p => iso((p > 0.99 && p < 1 ? '> 99' : p < 0.01 && p > 0 ? '< 1' : String(Math.round(p * 100))) + '%');

export function openLesson({ G, s, T, L, odds: { ODDS, experiment, live, run }, h, fmt, dialog, asset, DECK, cardName, rint, big }) {
  const words = L[G.id], pic = PICTURES[G.id], face = k => asset(big ? DECK.cards[k].big : DECK.cards[k].std);
  const card = k => h('img', { src: face(k), alt: '', width: 52, height: 73 });
  const figure = line => {
    const names = line.split(' ').filter(t => /^(10|[2-9AJQK])[HDSC]$/.test(t)).map(t => cardName(kOf(t)));
    return h('div', { class: 'fig', ...(names.length ? { role: 'img', 'aria-label': names.join(', ') } : { 'aria-hidden': 'true' }) }, ...line.split(' ').map(t =>
      t === '_' ? h('span', { class: 'gap' }) : t === '#' ? h('img', { src: asset(DECK.backs[0]), alt: '', width: 52, height: 73 })
        : /^(10|[2-9AJQK])[HDSC]$/.test(t) ? card(kOf(t)) : h('b', { class: t === '✓' ? 'yes' : t === '✗' ? 'no' : null }, t)));
  };
  const bar = (name, share, text, cls) => { const i = h('i', cls ? { class: cls } : {}); i.style.width = Math.max(0.4, share * 100) + '%'; return [h('span', {}, name), h('div', {}, i), h('span', {}, text)]; };

  function how() {
    return [h('ol', { class: 'steps' }, ...words.s.map((x, i) => h('li', {}, h('p', {}, h('span', {}, x)), figure(pic.steps[i])))),
      h('div', { class: 'box' }, h('h3', {}, L.tip), h('p', {}, words.t))];
  }

  function math() {
    const odds = ODDS[G.id], out = [], reply = h('div', { class: 'steps', role: 'status' });
    const truth = odds ? Math.round(odds.p * 100) : run(3, 1), opts = odds ? odds.opts : [4, 6, 8], unit = odds ? '%' : '';
    const guesses = h('div', { class: 'guess', role: 'group', 'aria-label': words.q }, ...opts.map(o => h('button', { class: 'pill', type: 'button', 'aria-pressed': 'false', onclick: () => answer(o) }, iso(o + unit))));
    function answer(o) {
      [...guesses.children].forEach((b, i) => { b.setAttribute('aria-pressed', String(opts[i] === o)); b.classList.toggle('truth', opts[i] === truth); b.classList.toggle('missed', opts[i] === o && o !== truth); });
      const f = odds ? (odds.f ? odds.f + ' = ' : '') + (odds.p * 100).toFixed(1) + '%' : '(3 + 1) × 2 = 8';
      reply.replaceChildren(h('p', {}, h('strong', {}, (o === truth ? L.right : L.wrong) + ' '), words.a), h('p', { class: 'formula' }, f));
      if (odds) {
        const said = h('p', {}), bars = h('div', { class: 'bars', 'aria-hidden': 'true' });
        reply.append(h('button', { class: 'pill gold', type: 'button', onclick: () => {
          const n = experiment(G.id, rint);
          said.textContent = fmt(L.dealt, { n: iso(n), e: iso(Math.round(odds.p * 1000)) });
          bars.replaceChildren(...bar(L.cards, n / 1000, String(n)), ...bar(L.math, odds.p, String(Math.round(odds.p * 1000)), 'said'));
        } }, L.deal), said, bars);
      } else reply.append(h('h3', {}, L.cells), h('div', { class: 'bars' }, ...CELLS.flatMap((p, i) => bar(String(i), p / 100, p + '%'))));
    }
    out.push(h('p', {}, h('strong', {}, words.q)), h('p', { class: 'note' }, L.guess), guesses, reply);
    out.push(h('div', { class: 'box' }, h('h3', {}, L.use), h('p', {}, words.u), ...(G.id === 'balot' ? SUMS.map((x, i) => h('p', { class: 'formula' }, iso([T.blHokum, T.blSun][i]) + ': ' + x)) : [])));
    const x = live(G, s), now = x.key ? fmt(L[x.key], { ...Object.fromEntries(Object.entries(x).map(([k, v]) => [k, iso(v)])), house: T.houses[x.q], p: x.key === 'liveBid' ? pct(2 / 26) : pct(x.m / x.n) }) : x.n ? fmt(L.live, { n: iso(x.n), m: iso(x.m), p: pct(x.m / x.n) }) : L.liveNone;
    out.push(h('div', { class: 'box live' }, h('h3', {}, L.now), h('p', {}, now), h('p', { class: 'note' }, L.fair)));
    const src = SOURCE[G.id];
    out.push(h('div', { class: 'box' }, h('h3', {}, L.known), h('p', {}, words.f), src ? h('p', { class: 'note' }, L.source + ': ', h('a', { href: PAPERS[src], target: '_blank', rel: 'noopener noreferrer', dir: 'ltr' }, SOURCE_NAME[src])) : null));
    return out;
  }

  dialog(T.g[G.id].n, (body, d) => {
    const pane = h('div', { class: 'db' }), tabs = [[L.how, how], [L.math, math]].map(([name, fill], i) => h('button', { class: 'pill seg', type: 'button', 'aria-pressed': String(!i), onclick: () => show(i) }, name));
    const fills = [how, math];
    function show(i) { tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); pane.replaceChildren(...fills[i]().filter(Boolean)); d.scrollTop = 0; }
    body.append(h('div', { class: 'teacher' }, card(kOf(pic.dog)), h('blockquote', {}, '“' + words.o + '”')), h('div', { class: 'modes', role: 'group', 'aria-label': T.learn }, ...tabs), pane,
      h('div', { class: 'row' }, h('button', { class: 'pill', type: 'button', onclick: () => d.close() }, L.back)));
    show(0);
  }, 'lesson');
}
