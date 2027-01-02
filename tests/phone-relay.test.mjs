import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import http from 'node:http';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { startTunnel, findTunnelUrl, download } = require('../phone/tunnel.js');
const { createRelay, listen, lanAddresses, resolvePublicFile } = require('../phone/relay.js');

// The plain HTTP answer to a WebSocket request: 101 when it is let in, 403 when it is refused
function handshakeStatus(port, route, origin) {
  return new Promise((resolve, reject) => {
    const headers = {
      origin, connection: 'Upgrade', upgrade: 'websocket',
      'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ=='
    };
    const req = http.get({ host: '127.0.0.1', port, path: route, headers });
    req.on('response', (res) => { res.resume(); resolve(res.statusCode); });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve(res.statusCode); });
    req.on('error', reject);
  });
}

async function start(t) {
  const relay = createRelay({ key: 'testkey', addresses: ['127.0.0.1'] });
  const port = await listen(relay.server, 20000 + Math.floor(Math.random() * 20000));
  t.after(() => relay.stop());
  const open = (route, origin = `http://127.0.0.1:${port}`) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}${route}`, { headers: { origin } });
    const inbox = [];
    const waiting = [];
    const settle = () => {
      for (const wait of [...waiting]) {
        const at = inbox.findIndex(wait.match);
        if (at < 0) continue;
        waiting.splice(waiting.indexOf(wait), 1);
        wait.resolve(inbox.splice(at, 1)[0]);
      }
    };
    socket.addEventListener('message', (event) => { inbox.push(JSON.parse(event.data)); settle(); });
    let opened = false;
    socket.addEventListener('open', () => { opened = true; });
    const closed = new Promise((resolve) => {
      socket.addEventListener('close', (event) => resolve(event.code));
      // Some Node versions report a refused connection only as an error, without a close event
      socket.addEventListener('error', () => { if (!opened) resolve(1006); });
    });
    return {
      closed,
      close: () => socket.close(),
      send: (message) => socket.send(typeof message === 'string' ? message : JSON.stringify(message)),
      next: (type) => new Promise((resolve) => { waiting.push({ match: (m) => m.t === type, resolve }); settle(); })
    };
  };
  return { port, open, relay };
}

test('button states reach the game with the right player number, and leaving is reported', async (t) => {
  const { open } = await start(t);
  const host = open('/ws/host');
  assert.match((await host.next('hello')).links[0], /^http:\/\/127\.0\.0\.1:\d+\/pad\?k=testkey$/);
  const first = open('/ws/pad?k=testkey');
  assert.equal((await first.next('slot')).slot, 0);
  const second = open('/ws/pad?k=testkey');
  assert.equal((await second.next('slot')).slot, 1);

  second.send({ t: 's', b: 5, n: 3 });
  assert.deepEqual(await host.next('s'), { t: 's', slot: 1, b: 5, n: 3 });

  first.close();
  assert.deepEqual(await host.next('leave'), { t: 'leave', slot: 0 });
  const replacement = open('/ws/pad?k=testkey');
  assert.equal((await replacement.next('slot')).slot, 0);
});

test('a third phone, a wrong key and a foreign page are turned away', { timeout: 10000 }, async (t) => {
  const { port, open } = await start(t);
  const pads = [open('/ws/pad?k=testkey'), open('/ws/pad?k=testkey')];
  await Promise.all(pads.map((pad) => pad.next('slot')));
  assert.equal(await open('/ws/pad?k=testkey').closed, 4001);
  assert.equal(await open('/ws/pad?k=wrong').closed, 4003);
  assert.equal(await handshakeStatus(port, '/ws/host', `http://127.0.0.1:${port}`), 101);
  assert.equal(await handshakeStatus(port, '/ws/host', 'https://example.com'), 403);
  assert.equal(await open('/ws/host', 'https://example.com').closed, 1006);
});

test('malformed and oversized messages never reach the game', async (t) => {
  const { open } = await start(t);
  const host = open('/ws/host');
  await host.next('hello');
  const pad = open('/ws/pad?k=testkey');
  await pad.next('slot');
  for (const bad of ['{', '[]', 'null', '{"t":"s","b":"1"}', '{"t":"s","b":1.5}']) pad.send(bad);
  pad.send({ t: 's', b: 0x7ffff });
  assert.deepEqual(await host.next('s'), { t: 's', slot: 0, b: 0xffff, n: 0 });
  pad.send('x'.repeat(9000));
  assert.equal(await pad.closed, 1002);
  await host.next('leave');
});

test('the delay check goes to the game window and back', async (t) => {
  const { open } = await start(t);
  const host = open('/ws/host');
  await host.next('hello');
  const pad = open('/ws/pad?k=testkey');
  await pad.next('slot');
  pad.send({ t: 'ping', n: 12.5 });
  assert.deepEqual(await host.next('ping'), { t: 'ping', slot: 0, n: 12.5 });
  host.send({ t: 'pong', slot: 0, n: 12.5 });
  assert.deepEqual(await pad.next('pong'), { t: 'pong', n: 12.5 });
});

test('only public game files are served', async (t) => {
  assert.equal(path.basename(resolvePublicFile('/src/game.js')), 'game.js');
  for (const hidden of ['/.git/config', '/phone/relay.js', '/src/../.git/config', '/src/%2e%2e/package.json', '/README.md', '/%']) {
    assert.equal(resolvePublicFile(hidden), null, hidden);
  }
  const { port } = await start(t);
  const game = await (await fetch(`http://127.0.0.1:${port}/`)).text();
  assert.match(game, /phone\/host\.js/);
  assert.equal((await fetch(`http://127.0.0.1:${port}/.git/config`)).status, 404);
});

test('the code on screen prefers the Wi-Fi address over virtual adapters', () => {
  const entry = (address, internal = false) => [{ family: 'IPv4', address, internal }];
  assert.deepEqual(lanAddresses({
    lo: entry('127.0.0.1', true),
    'vEthernet (WSL)': entry('172.20.0.1'),
    'VirtualBox Host-Only': entry('192.168.56.1'),
    'Wi-Fi': entry('192.168.1.20')
  }), ['192.168.1.20', '192.168.56.1', '172.20.0.1']);
});

test('an unnamed virtual adapter loses to the address that goes online', () => {
  const entry = (address) => [{ family: 'IPv4', address, internal: false }];
  const adapters = { 'Ethernet 2': entry('192.168.56.1'), 'Wi-Fi': entry('10.0.0.7') };
  assert.deepEqual(lanAddresses(adapters, '10.0.0.7'), ['10.0.0.7', '192.168.56.1']);
});

test('through the tunnel a phone can join, but nobody can take over the game window', async (t) => {
  const { port } = await start(t);
  const name = 'some-random-words.trycloudflare.com';
  const ask = (route, headers = {}) => new Promise((resolve, reject) => {
    const req = http.request({ port, host: '127.0.0.1', path: route, headers: { host: name, ...headers } });
    req.on('response', (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('upgrade', (res, socket) => { socket.destroy(); resolve({ status: 101 }); });
    req.on('error', reject);
    req.end();
  });
  const upgrade = {
    connection: 'Upgrade', upgrade: 'websocket', origin: `https://${name}`,
    'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ=='
  };
  assert.equal((await ask('/ws/pad?k=testkey', upgrade)).status, 101);
  assert.equal((await ask('/ws/host', upgrade)).status, 403);
  assert.equal((await ask('/ws/host', { ...upgrade, host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'cf-connecting-ip': '203.0.113.9' })).status, 403);
  assert.doesNotMatch((await ask('/')).body, /phone\/host\.js/);
});

test('the Wi-Fi code is there at once, and the public link comes first once the tunnel is open', async (t) => {
  const relay = createRelay({ key: 'testkey', addresses: ['127.0.0.1'], internet: true });
  await listen(relay.server, 20000 + Math.floor(Math.random() * 20000));
  t.after(() => relay.stop());
  assert.match((await relay.getLinks())[0], /^http:\/\/127/);
  relay.setPublicUrl('https://some-random-words.trycloudflare.com');
  assert.equal((await relay.getLinks())[0], 'https://some-random-words.trycloudflare.com/pad?k=testkey');
  relay.setPublicUrl('');
  assert.match((await relay.getLinks())[0], /^http:\/\/127/);
});

test('the tunnel address is used only when it is published, and a failing program is reported', async () => {
  assert.equal(findTunnelUrl('error https://api.trycloudflare.com/tunnel'), null);
  const run = (script, isPublished) => startTunnel(1, {
    program: process.execPath, args: ['-e', script], isPublished, pollMs: 20, readyMs: 3000
  });
  let asked = 0;
  const tunnel = await run(
    "console.error('|  https://some-random-words.trycloudflare.com  |\\nINF Registered tunnel connection'); setInterval(() => {}, 1000)",
    async () => { asked += 1; return asked === 3; }
  );
  tunnel.stop();
  assert.equal(tunnel.url, 'https://some-random-words.trycloudflare.com');
  assert.equal(asked, 3);
  const blind = await run(
    "console.error('https://some-random-words.trycloudflare.com INF Registered tunnel connection'); setInterval(() => {}, 1000)",
    async () => null
  );
  blind.stop();
  assert.equal(blind.url, tunnel.url);
  await assert.rejects(run("console.error('https://some-random-words.trycloudflare.com'); setInterval(() => {}, 1000)", async () => true), /7844/);
  await assert.rejects(run('process.exit(3)', async () => true), /kapandi \(3\)/);
});

test('a download that stops halfway is given up instead of waiting forever', async (t) => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-length': 8 });
    if (req.url === '/whole') res.end('12345678');
    else res.write('1234');
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal(String(await download(`${base}/whole`, () => {}, 2000)), '12345678');
  await assert.rejects(download(`${base}/half`, () => {}, 200), /indirme durdu/);
});

test('the ban screen sends move names to the phones, and a tapped move goes to the game', async (t) => {
  const { open } = await start(t);
  const host = open('/ws/host');
  await host.next('hello');
  const pad = open('/ws/pad?k=testkey');
  await pad.next('phase');
  host.send({ t: 'phase', v: 'draft', lang: 'tr', moves: ['A', 'x'.repeat(90)], bans: [1, 'no'] });
  assert.deepEqual(await pad.next('phase'), { t: 'phase', v: 'draft', lang: 'tr', moves: ['A', 'x'.repeat(40)], bans: [1, -1] });
  for (const i of ['1', -1, 9, 1.5]) pad.send({ t: 'ban', i });
  pad.send({ t: 'ban', i: 1 });
  assert.deepEqual(await host.next('ban'), { t: 'ban', slot: 0, i: 1 });
});

test('a broken address is refused and the relay keeps running', async (t) => {
  const { port } = await start(t);
  const pageStatus = (route) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: route }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(await pageStatus('//'), 404);
  assert.equal(await handshakeStatus(port, '//', `http://127.0.0.1:${port}`), 403);
  assert.equal(await pageStatus('/pad'), 200);
});
