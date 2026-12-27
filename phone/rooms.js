/**
 * Phone controllers for the published site: brings a game window and its phones together.
 *
 *   PORT=8792 node phone/rooms.js
 *
 * Runs on one small public server. The game window makes up a random room code and shows it
 * as a QR code. Nothing is stored: rooms live in memory and close after five minutes
 * without a phone or without the game. It also serves the game itself, so a change can be tried before it is published.
 * Environment: PORT, ALLOWED_ORIGINS (comma separated), and BEHIND=cloudflare or BEHIND=google
 * to read the visitor's address from the header that proxy sets.
 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { acceptPeer, createRoom, listen, resolvePublicFile, TYPES } = require('./relay.js');

const ROOT = path.resolve(__dirname, '..');
const PUBLISHED = 'https://deswear.github.io';
const PUBLIC_SERVER = 'street-grudge-phones-382722681382.europe-west1.run.app';
const CODE = /^[A-Za-z0-9_-]{22}$/;
const LIMITS = {
  rooms: 60,
  sockets: 200,
  socketsPerAddress: 20,
  connectsPerMinute: 60,
  helloMs: 5000,
  emptyMs: 5 * 60 * 1000,
  silenceMs: 5000,
  sweepMs: 1000
};

function createRooms(options = {}) {
  const limits = { ...LIMITS, ...options.limits };
  const origins = new Set(options.origins || [PUBLISHED]);
  const rooms = new Map();
  // Addresses are kept for a minute at most, only to count, and never written anywhere
  const visitors = new Map();
  let sockets = 0;

  function addressOf(req) {
    const own = req.socket.remoteAddress || '';
    if (options.behind === 'cloudflare') return req.headers['cf-connecting-ip'] || own;
    // Google adds the real address at the end; anything before it came from the visitor
    if (options.behind === 'google') return String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || own;
    return own;
  }

  function admit(address) {
    const now = Date.now();
    const seen = visitors.get(address) || { since: now, connects: 0, open: 0 };
    if (now - seen.since > 60000) {
      seen.since = now;
      seen.connects = 0;
    }
    seen.connects += 1;
    visitors.set(address, seen);
    if (sockets >= limits.sockets || seen.open >= limits.socketsPerAddress || seen.connects > limits.connectsPerMinute) return null;
    sockets += 1;
    seen.open += 1;
    return () => {
      sockets -= 1;
      seen.open -= 1;
    };
  }

  function openRoom(peer, code, secret) {
    let entry = rooms.get(code);
    // Only the window that opened a room may come back to it
    if (entry && entry.secret !== secret) {
      peer.close(4003);
      return;
    }
    if (!entry) {
      if (rooms.size >= limits.rooms) {
        peer.close(4006);
        return;
      }
      entry = { secret, usedAt: Date.now(), room: createRoom({ welcome: (host) => host.send({ t: 'hello' }), silenceMs: limits.silenceMs }) };
      rooms.set(code, entry);
    }
    entry.room.joinHost(peer);
  }

  function enter(peer, message) {
    const code = message.r;
    if (typeof code !== 'string' || !CODE.test(code)) peer.close(4003);
    else if (message.t === 'open' && typeof message.s === 'string' && CODE.test(message.s)) openRoom(peer, code, message.s);
    else if (message.t === 'enter' && rooms.has(code)) rooms.get(code).room.joinPad(peer);
    else peer.close(4004);
  }

  function ownPage(file, req) {
    const name = String(req.headers.host || '');
    const page = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (!/^[a-z0-9.-]+(?::\d+)?$/i.test(name)) return page;
    const plain = /^(?:localhost|127\.0\.0\.1)(?::|$)/.test(name);
    return page.replaceAll(`wss://${PUBLIC_SERVER}`, `${plain ? 'ws' : 'wss'}://${name}`)
      .replaceAll(`https://${PUBLIC_SERVER}`, `${plain ? 'http' : 'https'}://${name}`);
  }

  const server = http.createServer((req, res) => {
    const reply = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const { pathname } = new URL(req.url, 'http://rooms');
    if (req.method !== 'GET' && req.method !== 'HEAD') reply(405, 'text/plain', 'Method not allowed');
    // The published page asks for this early, because an idle server is switched off and needs time to start
    else if (pathname === '/wake') reply(204, 'text/plain', '', origins.has(req.headers.origin) ? { 'Access-Control-Allow-Origin': req.headers.origin } : {});
    else if (pathname === '/' || pathname === '/index.html') reply(200, TYPES['.html'], ownPage('index.html', req));
    else if (pathname === '/phone/pad.html') reply(200, TYPES['.html'], ownPage('phone/pad.html', req));
    else {
      const file = resolvePublicFile(pathname);
      if (!file) reply(404, 'text/plain', 'Not found');
      else {
        fs.readFile(file, (error, body) => {
          if (error) reply(404, 'text/plain', 'Not found');
          else reply(200, TYPES[path.extname(file).toLowerCase()], body);
        });
      }
    }
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const { origin, host } = req.headers;
    const wsKey = req.headers['sec-websocket-key'];
    const known = origins.has(origin) || [`http://${host}`, `https://${host}`].includes(origin);
    const leave = known && wsKey && req.url === '/ws' ? admit(addressOf(req)) : null;
    if (!leave) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    socket.once('close', leave);
    const peer = acceptPeer(socket, wsKey, head);
    // The code comes in the first message, not in the address, so it is in no access log
    const silent = setTimeout(() => peer.close(4003), limits.helloMs);
    silent.unref();
    peer.onClose = () => clearTimeout(silent);
    peer.onMessage = (message) => {
      clearTimeout(silent);
      enter(peer, message);
    };
    peer.drain();
  });

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const [code, entry] of rooms) {
      entry.room.sweep();
      if (entry.room.inUse()) entry.usedAt = now;
      else if (now - entry.usedAt > limits.emptyMs) {
        rooms.delete(code);
        entry.room.close(4005);
      }
    }
    for (const [address, seen] of visitors) if (!seen.open && now - seen.since > 60000) visitors.delete(address);
  }, limits.sweepMs);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  const stop = () => {
    for (const { room } of rooms.values()) room.close(1001);
    server.close();
    server.closeAllConnections();
  };
  return { server, rooms, stop };
}

module.exports = { createRooms };

if (require.main === module) {
  const { PORT, ALLOWED_ORIGINS, BEHIND } = process.env;
  const app = createRooms({
    origins: ALLOWED_ORIGINS ? ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()) : undefined,
    behind: BEHIND
  });
  listen(app.server, Number(PORT) || 8792, 1).then((port) => console.log(`Phone rooms on port ${port}`), (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  process.once('SIGTERM', () => app.stop());
}
