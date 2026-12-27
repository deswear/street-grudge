/**
 * Phone controllers: a small local server for the laptop at the booth.
 *
 *   node phone/relay.js [--port=8791] [--host=192.168.1.20] [--internet] [--open]
 *
 * It serves the game to this computer, the controller page to phones on the same
 * Wi-Fi, and passes button states between them. No packages, no internet.
 * With --internet the phones come in through phone/tunnel.js instead.
 * The published game uses phone/rooms.js on a small public server instead.
 */
'use strict';

const crypto = require('node:crypto');
const dgram = require('node:dgram');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { startTunnel } = require('./tunnel.js');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_PORT = 8791;
const PORT_TRIES = 10;
const MAX_PADS = 2;
const MAX_PAYLOAD = 8192;
const MAX_RTC = 7000;
const MESSAGES_PER_SEC = 100;
const MESSAGE_BURST = 200;
const HEARTBEAT_MS = 1000;
const SILENCE_MS = 3000;
const NO_PHONE_HINT_MS = 45000;
const BUTTON_MASK = 0xffff;
const PHASES = new Set(['menu', 'draft', 'fight', 'pause', 'end']);
const MAX_MOVES = 9;
const MAX_MOVE_NAME = 40;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};
const VIRTUAL_ADAPTER = /vethernet|virtualbox|vmware|docker|wsl|hyper-v|tailscale|zerotier|^br-|^veth|^utun|^tun|^tap/i;

/** The address this computer uses to go online. Connecting a UDP socket sends nothing. */
function routedAddress() {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const done = (address) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => done(''));
    socket.connect(53, '192.0.2.1', () => done(socket.address().address));
  });
}

/** IPv4 addresses a phone could reach, most likely first. */
function lanAddresses(interfaces = os.networkInterfaces(), routed = '') {
  const found = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family !== 'IPv4' || entry.internal || entry.address.startsWith('169.254.')) continue;
      // Windows calls VirtualBox adapters plain "Ethernet 2", so the name alone is not enough
      const rank = (VIRTUAL_ADAPTER.test(name) ? 10 : 0) - (entry.address === routed ? 5 : 0)
        + (entry.address.startsWith('192.168.') ? 0 : entry.address.startsWith('10.') ? 1 : 2);
      found.push({ address: entry.address, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((entry) => entry.address);
}

function isLoopback(address) {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

/** Tunnel traffic also arrives from this computer, but under its public name. */
function isThisComputer(req) {
  const name = String(req.headers.host || '').replace(/:\d+$/, '');
  return isLoopback(req.socket.remoteAddress) && ['localhost', '127.0.0.1'].includes(name)
    && !req.headers['cf-connecting-ip'];
}

/** Only the game's own public files; everything else in the folder stays private. */
function resolvePublicFile(urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch (_) {
    return null;
  }
  if (!/^\/(?:(?:src|assets)\/[\w./-]+|phone\/(?:pad\.(?:css|js)|host\.(?:css|js))|styles\.css|favicon\.ico)$/.test(decoded)) return null;
  if (decoded.split('/').some((part) => part === '..' || part === '.')) return null;
  return TYPES[path.extname(decoded).toLowerCase()] ? path.join(ROOT, decoded) : null;
}

function encodeFrame(opcode, payload) {
  const body = Buffer.from(payload);
  const head = body.length < 126
    ? Buffer.from([0x80 | opcode, body.length])
    : Buffer.from([0x80 | opcode, 126, body.length >> 8, body.length & 0xff]);
  return Buffer.concat([head, body]);
}

/** The slice of RFC 6455 this needs: short, unfragmented, masked client frames. */
class Peer {
  constructor(socket, head) {
    this.socket = socket;
    this.buffer = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
    this.open = true;
    this.lastSeen = Date.now();
    this.budget = MESSAGE_BURST;
    this.budgetAt = Date.now();
    this.onMessage = () => {};
    this.onClose = () => {};
    socket.setNoDelay(true);
    socket.setTimeout(0);
    socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });
    socket.on('error', () => this.finish());
    socket.on('close', () => this.finish());
  }

  drain() {
    while (this.open && this.buffer.length >= 2) {
      const opcode = this.buffer[0] & 0x0f;
      const final = (this.buffer[0] & 0x80) !== 0;
      const masked = (this.buffer[1] & 0x80) !== 0;
      let length = this.buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (this.buffer.length < 4) return;
        length = this.buffer.readUInt16BE(2);
        offset = 4;
      }
      if (!final || !masked || length > MAX_PAYLOAD) {
        this.close(1002);
        return;
      }
      if (this.buffer.length < offset + 4 + length) return;
      const mask = this.buffer.subarray(offset, offset + 4);
      const body = Buffer.from(this.buffer.subarray(offset + 4, offset + 4 + length));
      for (let i = 0; i < body.length; i += 1) body[i] ^= mask[i & 3];
      this.buffer = this.buffer.subarray(offset + 4 + length);
      this.lastSeen = Date.now();
      if (opcode === 0x8) this.close(1000);
      else if (opcode === 0x9) this.write(0xa, body);
      else if (opcode === 0x1) this.receive(body.toString('utf8'));
    }
  }

  receive(text) {
    // Fingers never get near this rate; a script would
    const now = Date.now();
    this.budget = Math.min(MESSAGE_BURST, this.budget + ((now - this.budgetAt) / 1000) * MESSAGES_PER_SEC);
    this.budgetAt = now;
    this.budget -= 1;
    if (this.budget < 0) {
      this.close(4008);
      return;
    }
    let message;
    try {
      message = JSON.parse(text);
    } catch (_) {
      return;
    }
    if (message && typeof message === 'object' && !Array.isArray(message)) this.onMessage(message);
  }

  write(opcode, payload) {
    if (this.open && this.socket.writable) this.socket.write(encodeFrame(opcode, payload));
  }

  send(message) {
    this.write(0x1, JSON.stringify(message));
  }

  close(code) {
    if (!this.open) return;
    this.write(0x8, Buffer.from([code >> 8, code & 0xff]));
    this.finish();
  }

  finish() {
    if (!this.open) return;
    this.open = false;
    this.socket.end();
    // A phone that left the Wi-Fi never answers, so do not wait for it
    setTimeout(() => this.socket.destroy(), 500).unref();
    this.onClose();
  }
}

function acceptPeer(socket, wsKey, head) {
  const accept = crypto.createHash('sha1').update(wsKey + WS_GUID).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  return new Peer(socket, head);
}

/**
 * One game window and up to two phones. Used by this file for the laptop at the booth
 * and by phone/rooms.js for the published site.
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

function createRelay(options = {}) {
  const key = options.key || crypto.randomBytes(6).toString('hex');
  const onPhone = options.onPhone || (() => {});
  // undefined: no tunnel wanted. null: still opening. After that, the address, or '' if it failed.
  let publicUrl = options.internet ? null : undefined;
  // Read again for every game window: the laptop may have changed Wi-Fi since the start
  const findAddresses = async () => options.addresses || lanAddresses(os.networkInterfaces(), await routedAddress());
  const room = createRoom({ welcome: sendLinks, onPhone });

  async function getLinks() {
    const { port } = server.address();
    const local = (await findAddresses()).map((address) => `http://${address}:${port}`);
    return (publicUrl ? [publicUrl, ...local] : local).map((base) => `${base}/phone/pad.html?k=${key}`);
  }

  async function sendLinks(peer) {
    peer.send({ t: 'hello', links: await getLinks(), waiting: publicUrl === null, failed: publicUrl === '' });
  }

  function setPublicUrl(url) {
    publicUrl = url;
    room.refresh();
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://relay');
    const reply = (status, type, body) => {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      reply(405, 'text/plain', 'Method not allowed');
      return;
    }
    const isGame = url.pathname === '/' || url.pathname === '/index.html';
    if (isGame && !isThisComputer(req)) {
      res.writeHead(302, { Location: '/phone/pad.html' });
      res.end();
      return;
    }
    if (url.pathname === '/phone/pad.html') {
      onPhone('opened', isThisComputer(req) ? 'bu bilgisayar' : isLoopback(req.socket.remoteAddress) ? 'internet' : req.socket.remoteAddress);
      reply(200, TYPES['.html'], fs.readFileSync(path.join(__dirname, 'pad.html')));
      return;
    }
    if (isGame) {
      const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<meta name="phone-server"[^>]*>/, '<meta name="phone-relay" content="here" />');
      reply(200, TYPES['.html'], page);
      return;
    }
    const file = resolvePublicFile(url.pathname);
    if (!file) {
      reply(404, 'text/plain', 'Not found');
      return;
    }
    fs.readFile(file, (error, body) => {
      if (error) reply(404, 'text/plain', 'Not found');
      else reply(200, TYPES[path.extname(file).toLowerCase()], body);
    });
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const url = new URL(req.url, 'http://relay');
    // A web page from somewhere else must not be able to drive the game
    const ownOrigin = [`http://${req.headers.host}`, `https://${req.headers.host}`].includes(req.headers.origin);
    const asHost = url.pathname === '/ws/host' && isThisComputer(req);
    const asPad = url.pathname === '/ws/pad';
    const wsKey = req.headers['sec-websocket-key'];
    if (!ownOrigin || !wsKey || !(asHost || asPad)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    const peer = acceptPeer(socket, wsKey, head);
    if (asHost) room.joinHost(peer);
    else if (url.searchParams.get('k') === key) room.joinPad(peer);
    else peer.close(4003);
    peer.drain();
  });

  const heartbeat = setInterval(room.sweep, HEARTBEAT_MS);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  const stop = () => {
    room.close(1001);
    server.close();
    server.closeAllConnections();
  };
  return { server, getLinks, setPublicUrl, key, findAddresses, stop };
}

function listen(server, port, tries = PORT_TRIES) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening);
      if (error.code === 'EADDRINUSE' && tries > 1) resolve(listen(server, port + 1, tries - 1));
      else reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      resolve(server.address().port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '0.0.0.0');
  });
}

function openBrowser(url) {
  const [command, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(command, args, { detached: true, stdio: 'ignore' });
  child.on('error', () => {});
  child.unref();
}

/** Windows blocks phones on a network marked Public. Reads the setting, changes nothing. */
function warnAboutPublicNetwork() {
  if (process.platform !== 'win32') return;
  execFile('powershell.exe', ['-NoProfile', '-Command', '(Get-NetConnectionProfile).NetworkCategory'],
    { windowsHide: true, timeout: 15000 }, (error, output) => {
      if (error || !/Public|^0\s*$/m.test(output)) return;
      console.log('\nDIKKAT: Windows bu agi "Ortak" sayiyor, telefonu engelleyebilir.');
      console.log('Ayarlar > Ag ve Internet > Wi-Fi > ag ozellikleri > "Ozel ag" sec.');
    });
}

async function main(argv) {
  const option = (name) => (argv.find((arg) => arg.startsWith(`--${name}=`)) || '').split('=')[1];
  const port = Number(option('port')) || DEFAULT_PORT;
  const forced = option('host');
  let reached = false;
  // Plain ASCII: the Windows console garbles Turkish letters
  const onPhone = (event, detail) => {
    if (event === 'opened') {
      if (!reached) console.log(`\nTelefon bilgisayara ulasti (${detail}). Ag sorunu yok.`);
      reached = true;
    } else console.log(`P${detail + 1} baglandi.`);
  };
  const internet = argv.includes('--internet');
  const relay = createRelay({ onPhone, internet, ...(forced ? { addresses: [forced] } : {}) });
  const used = await listen(relay.server, port);
  const gameUrl = `http://localhost:${used}/`;
  console.log(`Oyun (bu bilgisayarda):  ${gameUrl}`);
  console.log('Oynarken bu pencere acik kalsin. Ctrl+C kapatir.');
  if (argv.includes('--open')) openBrowser(gameUrl);

  if (internet) {
    console.log('\nEkrandaki ilk kod ayni Wi-Fi icin. Her yerden calisan kod hazirlaniyor, birkac dakika surebilir...');
    try {
      const tunnel = await startTunnel(used, {
        log: console.log,
        onExit: () => relay.setPublicUrl('')
      });
      relay.setPublicUrl(tunnel.url);
      console.log(`Hazir. Oyundaki kodu okut ya da ac:\n${(await relay.getLinks())[0]}`);
      return;
    } catch (error) {
      relay.setPublicUrl('');
      console.log(`Internet baglantisi acilamadi: ${error.message}. Ayni Wi-Fi ile devam.`);
    }
  }

  const links = await relay.getLinks();
  if (!links.length) console.log('Ag bulunamadi. Wi-Fi\'a baglan, sonra bunu yeniden ac.');
  links.forEach((link, i) => console.log(`${i ? 'Olmazsa bunu dene:     ' : 'Telefon (ayni Wi-Fi):   '} ${link}`));
  warnAboutPublicNetwork();
  setTimeout(() => {
    if (reached) return;
    console.log('\nHenuz hicbir telefon ulasmadi. Telefon ayni Wi-Fi\'da mi, mobil veri kapali mi?');
    console.log('Yine olmazsa pencereyi kapat, TELEFONLA_OYNA.bat ile ac: o yol ag ayari istemez.');
  }, NO_PHONE_HINT_MS).unref();
}

module.exports = { acceptPeer, createRoom, createRelay, listen, lanAddresses, openBrowser, resolvePublicFile, TYPES };

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
