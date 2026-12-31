import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const source = await readFile(new URL('../app/sw.js', import.meta.url), 'utf8');
const scope = 'https://example.test/fistfree/';

function worker() {
  const handlers = {};
  const buckets = new Map();
  let claimed = false;
  const key = request => new URL(typeof request === 'string' ? request : request.url, scope).href;
  const caches = {
    async open(name) {
      if (!buckets.has(name)) buckets.set(name, new Map());
      const entries = buckets.get(name);
      return {
        async addAll(paths) { for (const path of paths) entries.set(key(path), 'cached:' + path); },
        async match(request) { return entries.get(key(request)); }
      };
    },
    async keys() { return [...buckets.keys()]; },
    async delete(name) { return buckets.delete(name); }
  };
  const self = {
    registration: { scope },
    addEventListener(name, handler) { handlers[name] = handler; },
    async skipWaiting() {},
    clients: { async claim() { claimed = true; } }
  };
  runInNewContext(source, {
    self, caches, fetch: async () => { throw new Error('offline'); },
    Response: { error: () => 'network-error' }, encodeURIComponent
  });
  return {
    handlers, buckets, get claimed() { return claimed; },
    async lifecycle(name) {
      let pending;
      handlers[name]({ waitUntil(p) { pending = p; } });
      await pending;
    },
    async request(path, mode = 'cors') {
      let pending;
      handlers.fetch({
        request: { url: new URL(path, scope).href, method: 'GET', mode },
        respondWith(p) { pending = p; }
      });
      return pending ? await pending : undefined;
    }
  };
}

test('installed shell serves cached assets and navigation when offline', async () => {
  const w = worker();
  await w.lifecycle('install');
  assert.equal(await w.request('./app.mjs'), 'cached:./app.mjs');
  assert.equal(await w.request('./model.mjs'), 'cached:./model.mjs');
  assert.equal(await w.request('./missing', 'navigate'), 'cached:./index.html');
  assert.equal(await w.request('./missing'), 'network-error');
  assert.equal(await w.request('https://other.test/file'), undefined);
});

test('activation claims clients and leaves unrelated caches intact', async () => {
  const w = worker();
  await w.lifecycle('install');
  const prefix = 'fistfree-classroom-' + encodeURIComponent(scope) + '-';
  w.buckets.set(prefix + 'old', new Map());
  w.buckets.set('another-app', new Map());
  await w.lifecycle('activate');
  assert.equal(w.claimed, true);
  assert.equal(w.buckets.has(prefix + 'old'), false);
  assert.equal(w.buckets.has('another-app'), true);
});
