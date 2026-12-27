/**
 * Who may talk to whom: one game window with its phones (a room), and all rooms of the
 * published site (the lobby). No Node or browser parts, so the same rules run on the
 * booth laptop (phone/relay.js), in the preview (phone/rooms.js) and on Cloudflare
 * (phone/worker.mjs). A peer is anything with send, close, lastSeen, onMessage and onClose.
 */
'use strict';

const MAX_PADS = 2;
const MAX_RTC = 7000;
const MESSAGES_PER_SEC = 100;
const MESSAGE_BURST = 200;
const SILENCE_MS = 3000;
const BUTTON_MASK = 0xffff;
const PHASES = new Set(['menu', 'draft', 'fight', 'pause', 'end']);
const MAX_MOVES = 9;
const MAX_MOVE_NAME = 40;
const PUBLISHED = 'https://deswear.github.io';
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

/** Turns one peer's texts into messages. null: not a message. false: far too many. */
function createReader() {
  let budget = MESSAGE_BURST;
  let budgetAt = Date.now();
  return (text) => {
    // Fingers never get near this rate; a script would
    const now = Date.now();
    budget = Math.min(MESSAGE_BURST, budget + ((now - budgetAt) / 1000) * MESSAGES_PER_SEC);
    budgetAt = now;
    budget -= 1;
    if (budget < 0) return false;
    try {
      const message = JSON.parse(text);
      return message && typeof message === 'object' && !Array.isArray(message) ? message : null;
    } catch (_) {
      return null;
    }
  };
}

/**
 * One game window and up to two phones. Used by phone/relay.js for the laptop at the booth
 * and by the lobby below for the published site.
 */
function createRoom({ welcome, onPhone = () => {}, silenceMs = SILENCE_MS }) {
  const pads = new Array(MAX_PADS).fill(null);
  let host = null;
  let phase = { t: 'phase', v: 'menu', lang: 'en' };

  const isRtc = (message) => typeof message.d === 'string' && message.d.length <= MAX_RTC;
  const toHost = (message) => { if (host) host.send(message); };
  const toPads = (message) => { for (const pad of pads) if (pad) pad.send(message); };

  function joinHost(peer) {
    // A reloaded or second game window takes over from the old one
    const previous = host;
    host = peer;
    if (previous) previous.close(4000);
    peer.onClose = () => {
      if (host !== peer) return;
      host = null;
      toPads({ t: 'host', on: false });
    };
    peer.onMessage = (message) => {
      if (host !== peer) return;
      if (message.t === 'phase' && PHASES.has(message.v)) {
        phase = { t: 'phase', v: message.v, lang: message.lang === 'tr' ? 'tr' : 'en' };
        if (message.v === 'draft' && Array.isArray(message.moves) && Array.isArray(message.bans)) {
          phase.moves = message.moves.slice(0, MAX_MOVES).map((name) => String(name).slice(0, MAX_MOVE_NAME));
          phase.bans = pads.map((_, slot) => (Number.isInteger(message.bans[slot]) ? message.bans[slot] : -1));
        }
        toPads(phase);
      } else if (message.t === 'pong' && pads[message.slot] && Number.isFinite(message.n)) {
        pads[message.slot].send({ t: 'pong', n: message.n });
      } else if (message.t === 'rtc' && pads[message.slot] && isRtc(message)) {
        pads[message.slot].send({ t: 'rtc', d: message.d });
      }
    };
    welcome(peer);
    pads.forEach((pad, slot) => { if (pad) peer.send({ t: 'join', slot }); });
    toPads({ t: 'host', on: true });
  }

  function joinPad(peer) {
    const slot = pads.indexOf(null);
    if (slot < 0) {
      peer.close(4001);
      return;
    }
    pads[slot] = peer;
    peer.onClose = () => {
      pads[slot] = null;
      toHost({ t: 'leave', slot });
    };
    peer.onMessage = (message) => {
      if (message.t === 's' && Number.isInteger(message.b)) {
        toHost({ t: 's', slot, b: message.b & BUTTON_MASK, n: Number.isInteger(message.n) ? message.n : 0 });
      } else if (message.t === 'ban' && Number.isInteger(message.i) && message.i >= 0 && message.i < MAX_MOVES) {
        toHost({ t: 'ban', slot, i: message.i });
      } else if (message.t === 'rtc' && isRtc(message)) toHost({ t: 'rtc', slot, d: message.d });
      else if (message.t === 'ping' && Number.isFinite(message.n)) toHost({ t: 'ping', slot, n: message.n });
    };
    peer.send({ t: 'slot', slot });
    peer.send({ t: 'host', on: Boolean(host) });
    peer.send(phase);
    toHost({ t: 'join', slot });
    onPhone('joined', slot);
  }

  return {
    joinHost,
    joinPad,
    inUse: () => Boolean(host) && pads.some(Boolean),
    refresh: () => { if (host) welcome(host); },
    // Phones ping every second. One that went silent must not leave a button held down.
    sweep() {
      for (const pad of pads) if (pad && Date.now() - pad.lastSeen > silenceMs) pad.close(4002);
    },
    close(code) {
      if (host) host.close(code);
      for (const pad of pads) if (pad) pad.close(code);
    }
  };
}

/**
 * All rooms of the published site. The game window makes up the room code and shows it as
 * a QR code. Rooms live in memory only and close after five minutes without a phone or
 * without the game.
 */
function createLobby(options = {}) {
  const limits = { ...LIMITS, ...options };
  const rooms = new Map();
  // Addresses are kept for a minute at most, only to count, and never written anywhere
  const visitors = new Map();
  let sockets = 0;

  /** Returns what to call when the connection ends, or null when there are too many. */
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

  /** The code comes in the first message, not in the address, so it is in no access log. */
  function greet(peer) {
    const silent = setTimeout(() => peer.close(4003), limits.helloMs);
    peer.onClose = () => clearTimeout(silent);
    peer.onMessage = (message) => {
      clearTimeout(silent);
      enter(peer, message);
    };
  }

  function sweep() {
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
  }

  return {
    rooms,
    admit,
    greet,
    sweep,
    sweepMs: limits.sweepMs,
    isEmpty: () => !sockets && !rooms.size,
    close(code) {
      for (const { room } of rooms.values()) room.close(code);
    }
  };
}

module.exports = { createLobby, createReader, createRoom, PUBLISHED };
