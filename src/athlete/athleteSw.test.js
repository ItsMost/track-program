import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, test } from 'vitest';

const ORIGIN = 'https://lab.test';
const abs = (r) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href;
let net, stores, handlers;
const html = (v) => `<script type="module" src="/assets/athlete-${v}.js"></script><link rel="stylesheet" href="/assets/athlete-${v}.css"><link rel="icon" href="/icon.png">`;
const deploy = (v) => {
  net = {
    '/athlete/': html(v), [`/assets/athlete-${v}.js`]: `js ${v}`,
    [`/assets/athlete-${v}.css`]: 'a{src:url(/assets/plex-latin-400.woff2) format("woff2"),url(/assets/plex-latin-400.woff)}b{src:url(/assets/plex-greek-400.woff2)}',
    '/assets/plex-latin-400.woff2': 'font', '/athlete-manifest.json': '{}', '/icon.png': 'png',
  };
};
const boot = (file) => {
  handlers = {};
  const caches = {
    open: async (n) => {
      const m = (stores[n] ??= new Map());
      return {
        match: async (r) => m.get(abs(r))?.clone(), put: async (r, res) => void m.set(abs(r), res),
        keys: async () => [...m.keys()].map((url) => ({ url })), delete: async (r) => m.delete(abs(r)),
        addAll: async () => {},
      };
    },
    keys: async () => Object.keys(stores), delete: async (n) => delete stores[n],
  };
  const fetch = async (r) => {
    if (!net) throw new TypeError('offline');
    const body = net[new URL(abs(r)).pathname];
    return new Response(body ?? 'nope', { status: body === undefined ? 404 : 200 });
  };
  const self = { location: { origin: ORIGIN }, addEventListener: (n, f) => { handlers[n] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } };
  vm.runInNewContext(readFileSync(file, 'utf8'), { self, caches, fetch, URL, Response, Request: class { constructor(u) { this.url = u; } }, Promise, setTimeout, clearTimeout, console, Set });
};
const fire = async (name, props = {}) => {
  const waits = []; let answer;
  handlers[name]({ waitUntil: (p) => waits.push(p), respondWith: (p) => { answer = p; }, ...props });
  const res = await answer;
  for (let i = 0; i < waits.length; i++) await waits[i];
  return res;
};
const get = (path, mode = 'cors') => fire('fetch', { request: { url: ORIGIN + path, method: 'GET', mode } });

beforeEach(() => { stores = {}; });

describe('athlete offline file', () => {
  beforeEach(async () => { deploy('v1'); boot('public/athlete-sw.js'); await fire('install'); await fire('activate'); });

  test('after one visit the page, code, styles and used fonts open without internet', async () => {
    net = null;
    expect(await (await get('/athlete/', 'navigate')).text()).toContain('athlete-v1.js');
    expect(await (await get('/athlete', 'navigate')).text()).toContain('athlete-v1.js');
    expect(await (await get('/assets/athlete-v1.js')).text()).toBe('js v1');
    expect(await (await get('/assets/plex-latin-400.woff2')).text()).toBe('font');
  });

  test('online always opens the newest version, and that one then works offline', async () => {
    deploy('v2');
    expect(await (await get('/athlete/', 'navigate')).text()).toContain('athlete-v2.js');
    net = null;
    expect(await (await get('/athlete/', 'navigate')).text()).toContain('athlete-v2.js');
    expect(await (await get('/assets/athlete-v2.js')).text()).toBe('js v2');
  });

  test('a half-downloaded new version does not replace the working one', async () => {
    deploy('v2');
    delete net['/assets/athlete-v2.js'];
    await get('/athlete/', 'navigate');
    net = null;
    expect(await (await get('/athlete/', 'navigate')).text()).toContain('athlete-v1.js');
  });

  test('it leaves the database and other sites alone', async () => {
    let touched = false;
    handlers.fetch({ request: { url: 'https://db.test/rest/v1/rpc/x', method: 'POST', mode: 'cors' }, respondWith: () => { touched = true; }, waitUntil() {} });
    expect(touched).toBe(false);
  });
});

test("the coach's offline file does not delete the athlete copy", async () => {
  stores = { 'tracklab-athlete-v1': new Map(), 'track-field-lab-v0': new Map() };
  boot('public/sw.js');
  await fire('activate');
  expect(Object.keys(stores)).toEqual(['tracklab-athlete-v1']);
});
