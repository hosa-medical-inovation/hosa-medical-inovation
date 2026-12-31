import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';

const app = new URL('../app/', import.meta.url);

test('all app shell assets exist for offline installation', async () => {
  const sw = await readFile(new URL('sw.js', app), 'utf8');
  const match = sw.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(match);
  const paths = [...match[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1] || 'index.html');
  for (const path of ['index.html', 'styles.css', 'app.mjs', 'model.mjs', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png']) {
    assert.ok(paths.includes(path), path + ' must be cached');
    await access(new URL(path, app));
  }
});

test('manifest starts within the app and page references local assets', async () => {
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', app), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  const html = await readFile(new URL('index.html', app), 'utf8');
  assert.match(html, /aria-labelledby="session-title"/);
  assert.match(html, /aria-labelledby="results-title"/);
  assert.match(html, /School simulation only/);
});
