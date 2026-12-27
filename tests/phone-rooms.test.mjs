import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRooms } = require('../phone/rooms.js');
const { listen } = require('../phone/relay.js');

const SITE = 'https://deswear.github.io';
const CODE = 'a'.repeat(22);
const SECRET = 'b'.repeat(22);

async function start(t, limits, options = {}) {
  const app = createRooms({ limits, ...options });
  const port = await listen(app.server, 20000 + Math.floor(Math.random() * 20000));
  t.after(() => app.stop());
  const open = (first, origin = SITE, headers = {}) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { origin, ...headers } });
    const inbox = [];
    let wake = () => {};
    socket.addEventListener('message', (event) => { inbox.push(JSON.parse(event.data)); wake(); });
    if (first) socket.addEventListener('open', () => socket.send(JSON.stringify(first)));
    socket.addEventListener('error', () => {});
    return {
      closed: new Promise((resolve) => { socket.addEventListener('close', (event) => resolve(event.code)); }),
      close: () => socket.close(),
      send: (message) => socket.send(JSON.stringify(message)),
      async next(type) {
        for (;;) {
          const at = inbox.findIndex((message) => message.t === type);
          if (at >= 0) return inbox.splice(at, 1)[0];
          await new Promise((resolve) => { wake = resolve; });
        }
      }
    };
  };
  const host = (code = CODE, secret = SECRET) => open({ t: 'open', r: code, s: secret });
  const phone = (code = CODE) => open({ t: 'enter', r: code });
  return { app, port, open, host, phone };
}

test('a phone reaches only the game window whose code it scanned', async (t) => {
  const { host, phone } = await start(t);
  const other = 'c'.repeat(22);
  const [mine, theirs] = [host(), host(other)];
  await Promise.all([mine.next('hello'), theirs.next('hello')]);
  const pad = phone(other);
  await pad.next('slot');
  pad.send({ t: 's', b: 5, n: 1 });
  assert.deepEqual(await theirs.next('s'), { t: 's', slot: 0, b: 5, n: 1 });
  const own = phone();
  await own.next('slot');
  own.send({ t: 's', b: 9, n: 1 });
  assert.equal((await mine.next('s')).b, 9);
});

test('unknown codes, a stolen room, foreign pages and silent connections are turned away', async (t) => {
  const { open, host, phone } = await start(t, { helloMs: 100 });
  const mine = host();
  await mine.next('hello');
  assert.equal(await phone('d'.repeat(22)).closed, 4004);
  assert.equal(await phone('short').closed, 4003);
  assert.equal(await host(CODE, 'x'.repeat(22)).closed, 4003);
  assert.equal(await open({ t: 'open', r: CODE, s: SECRET }, 'https://example.com').closed, 1006);
  assert.equal(await open(null).closed, 4003);
});

test('the same window gets its room and its phones back after a dropped connection or a restart', async (t) => {
  const first = await start(t);
  const before = first.host();
  await before.next('hello');
  const pad = first.phone();
  await pad.next('slot');
  before.close();
  assert.equal((await pad.next('host')).on, true);
  assert.equal((await pad.next('host')).on, false);
  assert.equal((await first.host().next('join')).slot, 0);

  const restarted = await start(t);
  await restarted.host().next('hello');
  assert.equal((await restarted.phone().next('slot')).slot, 0);
});

test('a room without a phone expires, one in use stays', async (t) => {
  const { app, host, phone } = await start(t, { emptyMs: 250, sweepMs: 40 });
  const other = 'c'.repeat(22);
  const [empty, used] = [host(), host(other)];
  await used.next('hello');
  const pad = phone(other);
  await pad.next('slot');
  assert.equal(await empty.closed, 4005);
  assert.deepEqual([...app.rooms.keys()], [other]);
});

test('one address cannot open connections without end, and floods are cut off', async (t) => {
  const { open, host } = await start(t, { connectsPerMinute: 3 }, { behind: 'google' });
  const from = (address) => open({ t: 'enter', r: CODE }, SITE, { 'x-forwarded-for': `made-up, ${address}` });
  assert.deepEqual(await Promise.all([from('a').closed, from('a').closed, from('a').closed]), [4004, 4004, 4004]);
  assert.equal(await from('a').closed, 1006);
  assert.equal(await from('b').closed, 4004);
  const loud = host();
  await loud.next('hello');
  for (let i = 0; i < 400; i += 1) loud.send({ t: 'x' });
  assert.equal(await loud.closed, 4008);
});

test('the number of rooms has a limit', async (t) => {
  const { host } = await start(t, { rooms: 1 });
  await host().next('hello');
  assert.equal(await host('c'.repeat(22)).closed, 4006);
});

test('the preview serves the game with its own address, and only the published site may wake it', async (t) => {
  const { port } = await start(t);
  const get = (path, headers = {}) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    }).on('error', reject);
  });
  const page = (await get('/', { host: 'preview.example.org' })).body;
  assert.match(page, /name="phone-server" content="wss:\/\/preview\.example\.org"/);
  assert.doesNotMatch(page, /street-grudge-phones/);
  assert.doesNotMatch((await get('/', { host: 'x"><script>' })).body, /x"><script>/);
  assert.equal((await get('/phone/rooms.js')).status, 404);
  assert.equal((await get('/wake', { origin: SITE })).headers['access-control-allow-origin'], SITE);
  assert.equal((await get('/wake', { origin: 'https://example.com' })).headers['access-control-allow-origin'], undefined);
});

test('both pages and the security rule name the same server', () => {
  const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const pad = fs.readFileSync(new URL('../phone/pad.html', import.meta.url), 'utf8');
  const [, server] = /name="phone-server" content="(wss:\/\/[^"]+)"/.exec(index);
  assert.ok(pad.includes(`content="${server}"`));
  const connect = /connect-src ([^;]+);/.exec(index)[1].split(' ');
  assert.deepEqual(connect, ["'self'", 'data:', 'blob:', server, server.replace('wss', 'https')]);
});
