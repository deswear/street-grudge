/**
 * The published site's phone route on this computer: the lobby from phone/lobby.js behind
 * a plain Node server that also serves the game. For phone/preview.js and the tests; the
 * real one is phone/worker.mjs.
 *
 *   PORT=8792 node phone/rooms.js
 *
 * ALLOWED_ORIGINS (comma separated) names other pages that may connect.
 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { createLobby, PUBLISHED } = require('./lobby.js');
const { acceptPeer, listen, resolvePublicFile, TYPES } = require('./relay.js');

const ROOT = path.resolve(__dirname, '..');

function createRooms(options = {}) {
  const origins = new Set(options.origins || [PUBLISHED]);
  const lobby = createLobby(options.limits);

  function ownPage(file, req) {
    const name = String(req.headers.host || '');
    const page = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (!/^[a-z0-9.-]+(?::\d+)?$/i.test(name)) return page;
    const plain = /^(?:localhost|127\.0\.0\.1)(?::|$)/.test(name);
    const [, server] = /name="phone-server" content="([^"]+)"/.exec(page);
    return page.replaceAll(server, `${plain ? 'ws' : 'wss'}://${name}`);
  }

  const server = http.createServer((req, res) => {
    const reply = (status, type, body, headers = {}) => {
      res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const { pathname } = new URL(req.url, 'http://rooms');
    if (req.method !== 'GET' && req.method !== 'HEAD') reply(405, 'text/plain', 'Method not allowed');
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
    const address = (options.behindCloudflare && req.headers['cf-connecting-ip']) || req.socket.remoteAddress || '';
    const leave = known && wsKey && req.url === '/ws' ? lobby.admit(address) : null;
    if (!leave) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    socket.once('close', leave);
    const peer = acceptPeer(socket, wsKey, head);
    lobby.greet(peer);
    peer.drain();
  });

  const heartbeat = setInterval(lobby.sweep, lobby.sweepMs);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  const stop = () => {
    lobby.close(1001);
    server.close();
    server.closeAllConnections();
  };
  return { server, rooms: lobby.rooms, stop };
}

module.exports = { createRooms };

if (require.main === module) {
  const { PORT, ALLOWED_ORIGINS } = process.env;
  const app = createRooms({
    origins: ALLOWED_ORIGINS ? ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()) : undefined
  });
  listen(app.server, Number(PORT) || 8792, 1).then((port) => console.log(`Phone rooms on port ${port}`), (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  process.once('SIGTERM', () => app.stop());
}
