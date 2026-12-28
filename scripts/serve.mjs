// Local preview that mirrors the GitHub Pages project path: http://localhost:4173/dogs-card-room/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), PREFIX = process.env.BASE_PATH || '/dogs-card-room/', PORT = +(process.env.PORT || 4173);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' };
const sendText = (res, code, text) => { if (!res.headersSent) res.writeHead(code, { 'content-type': TYPES['.txt'] }); res.end(text); };
function serveFile(req, res) {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!url.startsWith(PREFIX)) { res.writeHead(302, { location: PREFIX }); return res.end(); }
  let file = path.join(DIST, url.slice(PREFIX.length));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return sendText(res, 403, 'Forbidden'); // nothing outside dist/, not even a neighbor named dist-something
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!url.endsWith('/')) { res.writeHead(301, { location: url + '/' }); return res.end(); }
    file = path.join(file, 'index.html');
  }
  if (!fs.existsSync(file)) { const body = fs.readFileSync(path.join(DIST, '404.html')); res.writeHead(404, { 'content-type': TYPES['.html'] }); return res.end(body); }
  const stream = fs.createReadStream(file);
  stream.once('open', () => res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }));
  stream.on('error', () => sendText(res, 500, 'Could not read the file. Is a build running?')); // the file went away mid-request
  stream.pipe(res);
}
http.createServer((req, res) => {
  // A malformed address or a build in progress must not stop the preview.
  try { serveFile(req, res); }
  catch (e) { sendText(res, e instanceof URIError ? 400 : 500, e instanceof URIError ? 'Bad request' : 'Not available. Run npm run build first.'); }
}).on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? 'Port ' + PORT + ' is already in use. Set PORT to another number.' : 'Preview server: ' + e.message);
  process.exit(1);
}).listen(PORT, () => console.log('http://localhost:' + PORT + PREFIX));
