/**
 * Phone controllers for the published site, on Cloudflare's free plan.
 *
 *   npx wrangler deploy --config phone/wrangler.jsonc
 *
 * One Durable Object holds every room in memory and writes nothing to storage. A single
 * object stays under the free daily running time even when it is busy all day.
 * The same address also serves the game, to try a change before it is published.
 */
import lobbyModule from './lobby.js';

const { createLobby, createReader, PUBLISHED } = lobbyModule;
const MAX_TEXT = 8192;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return env.ASSETS.fetch(new URL('/index.html', url));
    if (url.pathname !== '/ws' || request.headers.get('Upgrade') !== 'websocket') return new Response('Not found', { status: 404 });
    // Other websites must not use this server
    if (![PUBLISHED, url.origin].includes(request.headers.get('Origin'))) return new Response('Forbidden', { status: 403 });
    return env.LOBBY.get(env.LOBBY.idFromName('all'), { locationHint: 'weur' }).fetch(request);
  }
};

export class Lobby {
  constructor() {
    this.lobby = createLobby();
    this.heartbeat = null;
  }

  fetch(request) {
    const leave = this.lobby.admit(request.headers.get('CF-Connecting-IP') || '');
    if (!leave) return new Response('Too many connections', { status: 429 });
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.accept();
    this.lobby.greet(createPeer(socket, leave));
    if (!this.heartbeat) this.heartbeat = setInterval(() => this.sweep(), this.lobby.sweepMs);
    return new Response(null, { status: 101, webSocket: client });
  }

  sweep() {
    this.lobby.sweep();
    if (!this.lobby.isEmpty()) return;
    // Nobody left: without the timer the object can go to sleep
    clearInterval(this.heartbeat);
    this.heartbeat = null;
  }
}

function createPeer(socket, leave) {
  const read = createReader();
  let open = true;
  const finish = () => {
    if (!open) return;
    open = false;
    leave();
    peer.onClose();
  };
  const peer = {
    lastSeen: Date.now(),
    onMessage() {},
    onClose() {},
    send(message) {
      if (open) socket.send(JSON.stringify(message));
    },
    close(code) {
      if (!open) return;
      socket.close(code);
      finish();
    }
  };
  socket.addEventListener('message', ({ data }) => {
    if (!open) return;
    peer.lastSeen = Date.now();
    const message = typeof data === 'string' && data.length <= MAX_TEXT ? read(data) : false;
    if (message === false) peer.close(4008);
    else if (message) peer.onMessage(message);
  });
  socket.addEventListener('close', () => {
    if (open) socket.close(1000);
    finish();
  });
  socket.addEventListener('error', finish);
  return peer;
}
