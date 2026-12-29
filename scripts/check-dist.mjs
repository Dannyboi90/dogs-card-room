// Release gate for dist/: every edition present, every reference local and resolvable, nothing private or external inside.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES } from './locales.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
if (!fs.existsSync(OUT)) { console.error('dist/ is missing. Run npm run build first.'); process.exit(1); }
const errs = [], files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push(p); } })(OUT);
const rel = p => path.relative(OUT, p);
const ALLOWED = new Set(['.html', '.js', '.css', '.svg', '.webp', '.woff2', '.txt', '.xml', '']);
const EXTERNAL = /^https:\/\/(catnamed\.dog\/|dannyboi90\.github\.io\/dogs-card-room\/)/;
const SOURCES = ['https://doi.org/10.1613/jair.1.17167', 'https://arxiv.org/abs/1208.4854', 'https://www.pagat.com/jass/baloot.html']; // cited by the lessons as plain links, never loaded
const PRIVATE = /drive\.google|docs\.google|suno\.com|elevenlabs\.io|\/home\/|\/tmp\/|\/Users\/|anthropic\.com|claude\.ai|sourceMappingURL|Start-Here|BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20}|sk-[A-Za-z0-9]{20}/i;

for (const f of files) {
  const ext = path.extname(f);
  if (!ALLOWED.has(ext) || (ext === '' && path.basename(f) !== '.nojekyll')) errs.push('unexpected file type: ' + rel(f));
  if (['.html', '.js', '.css', '.svg', '.txt', '.xml'].includes(ext)) {
    const text = fs.readFileSync(f, 'utf8'), scan = path.basename(f) === 'fx.js' ? text.replace(/const PCM = '[^']*';/, '') : text;
    const m = scan.match(PRIVATE);
    if (m) errs.push('private or development reference "' + m[0] + '" in ' + rel(f));
    const citesOnly = rel(f) === 'assets/fonts/LICENSE.txt'; // the font licenses name their sources; nothing loads them
    for (const u of citesOnly ? [] : scan.match(/https?:\/\/[^\s"'<>)]+/g) || []) {
      if (rel(f) === 'assets/js/lesson.js' && SOURCES.includes(u)) continue;
      if (!EXTERNAL.test(u) && !/^http:\/\/www\.(w3|sitemaps)\.org\//.test(u)) errs.push('external URL ' + u + ' in ' + rel(f));
    }
    if (/(href|src|srcset)="\/[^/]/.test(scan) || /url\(\s*["']?\//.test(scan)) errs.push('root-absolute URL in ' + rel(f));
    if (ext === '.svg' && /<script|onload=|href="http/i.test(text)) errs.push('active content in ' + rel(f));
  }
  if (ext === '.webp') { // exported art carries pixels only
    const b = fs.readFileSync(f);
    if (b.includes('EXIF') || b.includes('XMP ') || b.includes('ICCP')) errs.push('metadata chunk in ' + rel(f));
  }
}

for (const L of LOCALES) {
  const file = path.join(OUT, L.path, 'index.html');
  if (!fs.existsSync(file)) { errs.push('missing edition ' + L.id); continue; }
  const html = fs.readFileSync(file, 'utf8'), dir = path.dirname(file);
  if (!html.includes(`<html lang="${L.tag}" dir="${L.dir}"`)) errs.push(L.id + ': lang or dir');
  if (!/Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src 'none'/.test(html)) errs.push(L.id + ': content policy');
  if (/<script(?![^>]*\bsrc=)[^>]*>/.test(html) || /<style|\sstyle="|\son[a-z]+="/.test(html)) errs.push(L.id + ': inline script, style or handler');
  if ((html.match(/rel="alternate" hreflang=/g) || []).length !== LOCALES.length + 1) errs.push(L.id + ': hreflang set');
  for (const m of html.matchAll(/(?:href|src|srcset)="([^"]+)"/g)) {
    const u = m[1];
    if (/^https?:/.test(u)) { if (!EXTERNAL.test(u)) errs.push(L.id + ': external link ' + u); continue; }
    if (u.startsWith('#')) continue;
    const target = path.join(dir, u.split('#')[0]);
    if (!fs.existsSync(target) && !fs.existsSync(path.join(target, 'index.html'))) errs.push(L.id + ': broken reference ' + u);
  }
  const js = path.join(OUT, 'assets/js/i18n', L.id + '.js');
  if (!fs.existsSync(js)) errs.push(L.id + ': strings module missing');
  if (!fs.existsSync(path.join(OUT, 'assets/js/i18n/lessons', L.id + '.js'))) errs.push(L.id + ': lessons module missing');
}
const count = d => fs.readdirSync(path.join(OUT, 'assets/deck', d)).length;
if (count('standard') !== 52 || count('large-index') !== 52 || count('backs') !== 2 || count('suits') !== 8 || count('slots') !== 4) errs.push('deck file counts');
for (const m of fs.readFileSync(path.join(OUT, 'assets/css/room.css'), 'utf8').matchAll(/url\("([^"]+)"\)/g)) if (!fs.existsSync(path.join(OUT, 'assets/css', m[1]))) errs.push('css reference ' + m[1]);
const cfg = fs.readFileSync(path.join(OUT, 'assets/js/config.js'), 'utf8');
if (/"music":true/.test(cfg) && !fs.existsSync(path.join(OUT, 'assets/js/music-loop.js'))) errs.push('music is on without a loop file');
const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log(errs.length ? 'dist FAIL\n' + errs.join('\n') : `dist OK: ${files.length} files, ${(bytes / 1048576).toFixed(2)} MB, ${LOCALES.length} editions, music ${/"music":true/.test(cfg) ? 'on' : 'off'}`);
process.exit(errs.length ? 1 : 0);
