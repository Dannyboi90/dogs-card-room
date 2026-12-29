// Reproducible static build: src/ -> dist/. No bundler, no network, no runtime dependencies.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOCALES } from './locales.mjs';
import { cid } from '../src/js/cards.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src'), OUT = path.join(ROOT, 'dist'), A = path.join(OUT, 'assets');
// The site URL is only used for canonical, hreflang and sharing tags. Everything else is relative,
// so the same build works under a project path today and on a domain of its own later.
const SITE = (process.env.SITE_URL || 'https://dannyboi90.github.io/dogs-card-room/').replace(/\/?$/, '/');
const MAIN = 'https://catnamed.dog/';
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cp = (from, to) => fs.cpSync(from, to, { recursive: true });

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(A, { recursive: true });

// deck: the supplied exports, untouched; the manifest becomes an imported module (the page policy has connect-src 'none')
const deck = JSON.parse(fs.readFileSync(path.join(SRC, 'deck/deck.json'), 'utf8'));
for (const d of ['standard', 'large-index', 'backs', 'suits', 'slots']) cp(path.join(SRC, 'deck', d), path.join(A, 'deck', d));
if (deck.cards.length !== 52) throw new Error('deck.json must list 52 cards');
deck.cards.forEach((c, k) => { if (c.id !== cid(k)) throw new Error('deck order: expected ' + cid(k) + ' at ' + k + ', found ' + c.id); });
const suitFile = h => h.icon.replace(/\.svg$/, '-light.svg');
const deckModule = { cards: deck.cards.map(c => ({ id: c.id, std: c.standard, big: c.largeIndex })), backs: deck.backs, houses: deck.houses.map(h => ({ id: h.id, icon: h.icon, light: suitFile(h), slot: h.slot })) };
for (const f of [...deckModule.cards.flatMap(c => [c.std, c.big]), ...deckModule.backs, ...deckModule.houses.flatMap(h => [h.icon, h.light, h.slot])]) {
  if (!fs.existsSync(path.join(A, 'deck', f))) throw new Error('missing deck file ' + f);
}
cp(path.join(SRC, 'js'), path.join(A, 'js'));
fs.writeFileSync(path.join(A, 'js/deck.js'), '// Generated from the deck manifest at build time.\nexport default ' + JSON.stringify(deckModule) + ';\n');
const music = fs.existsSync(path.join(SRC, 'audio/music-loop.js'));
if (music) fs.copyFileSync(path.join(SRC, 'audio/music-loop.js'), path.join(A, 'js/music-loop.js'));
fs.writeFileSync(path.join(A, 'js/config.js'), 'export default ' + JSON.stringify({ music }) + ';\n');
cp(path.join(SRC, 'css'), path.join(A, 'css'));
cp(path.join(SRC, 'brand'), path.join(A, 'brand'));

// fonts: OFL families from npm, only the subsets the stylesheet names
fs.mkdirSync(path.join(A, 'fonts'));
const css = fs.readFileSync(path.join(SRC, 'css/room.css'), 'utf8');
const fontPkgs = new Set(), fontDir = pkg => path.join(ROOT, 'node_modules/@fontsource', pkg);
for (const m of css.matchAll(/url\("\.\.\/fonts\/([^"]+)"\)/g)) {
  const pkg = m[1].replace(/-(latin|latin-ext|cyrillic|arabic)-\d+-normal\.woff2$/, ''), from = path.join(fontDir(pkg), 'files', m[1]);
  if (!fs.existsSync(from)) throw new Error('missing font file ' + m[1] + ' (expected ' + path.relative(ROOT, from) + '; run npm ci)');
  fontPkgs.add(pkg);
  fs.copyFileSync(from, path.join(A, 'fonts', m[1]));
}
// The OFL asks that every copy of a font carries its copyright notice and the license itself. No license, no build.
function fontLicense(pkg) {
  const file = path.join(fontDir(pkg), 'LICENSE');
  if (!fs.existsSync(file)) throw new Error('missing license for the ' + pkg + ' font (expected ' + path.relative(ROOT, file) + '; run npm ci)');
  const text = fs.readFileSync(file, 'utf8').trim();
  if (!/SIL OPEN FONT LICENSE/i.test(text)) throw new Error('unexpected license text for the ' + pkg + ' font in ' + path.relative(ROOT, file));
  return text;
}
fs.writeFileSync(path.join(A, 'fonts/LICENSE.txt'), [...fontPkgs].sort().map(pkg => '===== ' + pkg + ' =====\n\n' + fontLicense(pkg) + '\n').join('\n'));

const editions = [];
for (const L of LOCALES) {
  const file = path.join(SRC, 'js/i18n', L.id + '.js');
  if (fs.existsSync(file)) editions.push({ ...L, T: (await import(pathToFileURL(file))).default });
  else console.warn('! edition not built, no strings yet: ' + L.id);
}
const alternates = editions.map(e => `<link rel="alternate" hreflang="${e.tag}" href="${SITE}${e.path}">`).join('') + `<link rel="alternate" hreflang="x-default" href="${SITE}">`;

function page(L) {
  const rel = L.path ? '../' : '', T = L.T, a = rel + 'assets/';
  const langs = editions.map(e => `<li><a lang="${e.tag}" dir="${e.dir}" hreflang="${e.tag}" href="${rel}${e.path || (rel ? '' : './')}"${e.id === L.id ? ' aria-current="page"' : ''}>${esc(e.name)}</a></li>`).join('');
  return `<!doctype html>
<html lang="${L.tag}" dir="${L.dir}" data-loc="${L.id}" data-rel="${rel}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T.title)} | catnamed.dog</title>
<meta name="description" content="${esc(T.desc)}">
<meta name="color-scheme" content="light dark">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(T.title)}">
<meta property="og:description" content="${esc(T.desc)}">
<meta property="og:url" content="${SITE}${L.path}">
<link rel="canonical" href="${SITE}${L.path}">
${alternates}
<link rel="icon" type="image/svg+xml" href="${a}brand/favicon.svg">
<link rel="stylesheet" href="${a}css/room.css">
<link rel="modulepreload" href="${a}js/app.js">
<link rel="modulepreload" href="${a}js/table.js">
<link rel="modulepreload" href="${a}js/i18n/${L.id}.js">
<script defer src="${a}js/guard.js"></script>
<script type="module" src="${a}js/app.js"></script>
</head>
<body>
<a class="skip" href="#table">${esc(T.skip)}</a>
<header class="mast">
<a class="brand" href="${MAIN}${L.path}" aria-label="${esc(T.home)}"><picture><source srcset="${a}brand/wordmark-dark.svg" media="(prefers-color-scheme: dark)"><img src="${a}brand/wordmark-light.svg" alt="catnamed.dog" width="153" height="44"></picture></a>
<h1 translate="no">${esc(T.title)}</h1>
<details class="cnd-lang" lang="${L.tag}" dir="${L.dir}"><summary aria-label="${esc(T.language)}: ${esc(L.name)}"><span>${esc(L.name)}</span><span aria-hidden="true">▾</span></summary><ul aria-label="${esc(T.language)}">${langs}</ul></details>
</header>
<main id="room"><noscript><p>${esc(T.noscript)}</p></noscript><p id="reload" class="reload" hidden><a class="pill" href="">${esc(T.newDeal)}</a></p></main>
<footer><p>${esc(T.privacy)}</p><p><a href="${MAIN}${L.path}">${esc(T.back)}</a> · ${esc(T.sfx)}</p></footer>
</body>
</html>
`;
}
for (const L of editions) {
  fs.mkdirSync(path.join(OUT, L.path), { recursive: true });
  fs.writeFileSync(path.join(OUT, L.path, 'index.html'), page(L));
}
const en = editions[0].T;
fs.writeFileSync(path.join(OUT, '404.html'), `<!doctype html><html lang="en-US"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Not found | ${esc(en.title)}</title></head><body><h1>That card is not in this deck.</h1><p><a href="${SITE}">${esc(en.title)}</a></p></body></html>\n`);
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: ' + SITE + 'sitemap.xml\n');
fs.writeFileSync(path.join(OUT, 'sitemap.xml'), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + editions.map(e => '  <url><loc>' + SITE + e.path + '</loc></url>').join('\n') + '\n</urlset>\n');
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
let n = 0, bytes = 0;
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else { n++; bytes += fs.statSync(p).size; } } })(OUT);
console.log(`built ${editions.length} editions, ${n} files, ${(bytes / 1048576).toFixed(2)} MB, music ${music ? 'on' : 'off'} -> dist/`);
