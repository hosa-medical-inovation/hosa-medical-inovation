import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';

const root = fileURLToPath(new URL('./app/', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2'
};
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  // The development server serves only the app's known files.
  const allowed = ['index.html', 'styles.css', 'app.mjs', 'model.mjs', 'pad.mjs', 'sw.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'fonts/bricolage-grotesque-latin.woff2'];
  if (!allowed.includes(name)) { res.writeHead(404).end('Not found'); return; }
  try {
    const body = await readFile(resolve(root, name));
    res.writeHead(200, { 'Content-Type': types[extname(name)] }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, host, () => console.log('FistFree at http://' + (host === '0.0.0.0' ? 'localhost' : host) + ':' + port));
