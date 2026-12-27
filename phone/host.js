/**
 * Phones as controllers, in the game window. When phone/relay.js serves the page the code is
 * there at once. On the published site a button asks phone/rooms.js for a room first, and
 * without that server the game plays as it always did.
 * Each phone shows up as a standard gamepad, so every screen that already
 * works with a gamepad works with a phone and the game code stays as it is.
 */
(function () {
  'use strict';

  const SG = window.StreetGrudge;
  const relay = document.querySelector('meta[name="phone-relay"]');
  const server = document.querySelector('meta[name="phone-server"]');
  // Opened from a folder there is no address a phone could open, and a phone needs no second one
  if (!relay && (!server || !location.protocol.startsWith('http') || matchMedia('(hover: none) and (pointer: coarse)').matches)) return;

  // A sleeping free server needs about a minute
  const GIVE_UP_MS = 100000;
  const RETRY_MS = 3000;
  const BUTTONS = 16;
  const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
  const randomCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const phones = [null, null];
  const direct = [null, null];
  const lastSeq = [0, 0];
  const nativeGamepads = typeof navigator.getGamepads === 'function'
    ? navigator.getGamepads.bind(navigator)
    : () => [];

  const toPad = (mask) => ({
    axes: [0, 0],
    buttons: Array.from({ length: BUTTONS }, (_, i) => ({ pressed: (mask & (1 << i)) !== 0 }))
  });

  // Phones keep the player number printed on their screen; real pads take what is left
  navigator.getGamepads = () => {
    const real = Array.from(nativeGamepads() || []).filter(Boolean);
    return phones.map((phone) => phone || real.shift() || null);
  };

  const poll = () => {
    if (window.streetGrudgeGame) window.streetGrudgeGame.pollGamepads();
  };

  // Acting on arrival, not on the next frame, keeps a quick tap from being lost
  function setButtons(slot, mask) {
    phones[slot] = toPad(mask);
    poll();
  }

  function receive(slot, message) {
    if (!phones[slot]) return;
    // Two routes can overlap for a moment. Older news must not undo newer.
    if (message.n && message.n <= lastSeq[slot]) return;
    lastSeq[slot] = message.n || 0;
    setButtons(slot, message.b);
  }

  // A direct link to the phone skips the relay and, on the same Wi-Fi, the internet
  async function answerDirect(slot, offer) {
    if (direct[slot]) direct[slot].close();
    const link = new RTCPeerConnection(RTC_CONFIG);
    direct[slot] = link;
    link.addEventListener('datachannel', ({ channel }) => {
      channel.addEventListener('message', (event) => {
        if (direct[slot] !== link) return;
        const message = JSON.parse(event.data);
        if (message.t === 's') receive(slot, message);
        else if (message.t === 'ping') channel.send(JSON.stringify({ t: 'pong', n: message.n }));
      });
    });
    try {
      await link.setRemoteDescription({ type: 'offer', sdp: offer });
      await link.setLocalDescription(await link.createAnswer());
      await gathered(link);
      if (direct[slot] === link) socket.send(JSON.stringify({ t: 'rtc', slot, d: link.localDescription.sdp }));
    } catch (_) {
      link.close();
    }
  }

  function gathered(link) {
    if (link.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
      setTimeout(resolve, 2000);
      link.addEventListener('icegatheringstatechange', () => {
        if (link.iceGatheringState === 'complete') resolve();
      });
    });
  }

  // The phone lists the moves by name, so one tap is the whole choice
  function ban(slot, idx) {
    const game = window.streetGrudgeGame;
    const draft = game && game.draftSession;
    const move = SG.Booth.BAN_POOL[idx];
    if (!phones[slot] || !draft || draft.locked || !move) return;
    SG.Booth.applyBan(draft, slot + 1, move.id);
    // With one phone nobody else is choosing, so do not wait for the clock
    const alone = Array.from(navigator.getGamepads()).filter(Boolean).length < 2;
    if (draft.locked) game.launchBoothMatch();
    else if (alone) game.lockBoothDraft();
    else game.renderDraftModal();
    syncScreen();
  }

  function removePhone(slot) {
    if (direct[slot]) direct[slot].close();
    direct[slot] = null;
    lastSeq[slot] = 0;
    if (!phones[slot]) return;
    setButtons(slot, 0);
    phones[slot] = null;
    renderCard();
  }

  // --- join card -----------------------------------------------------------
  const card = document.createElement('aside');
  card.className = 'phone-card font-pixel';
  const code = document.createElement('canvas');
  code.className = 'phone-qr';
  const label = document.createElement('div');
  const ask = document.createElement('button');
  ask.type = 'button';
  ask.className = 'phone-ask font-pixel';
  card.append(code, label, ask);
  document.body.appendChild(card);

  // Published site only: off until someone asks, then the room of this window
  let room = null;
  let askedAt = 0;
  let trouble = '';
  let session = null;
  let linkIdx = 0;

  function drawCode() {
    const link = session.links[linkIdx];
    code.hidden = !link;
    if (!link) return;
    const matrix = SG.Booth.generateQrMatrix(link);
    const quiet = 4;
    const cell = 6;
    code.width = code.height = (matrix.length + quiet * 2) * cell;
    const ctx = code.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, code.width, code.height);
    ctx.fillStyle = '#0f172a';
    matrix.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) ctx.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
    }));
  }

  function renderCard() {
    // Key names on the big screen only confuse someone holding a phone
    document.body.classList.toggle('phone-joined', phones.some(Boolean));
    const tr = SG.currentLang === 'tr';
    code.hidden = !wasOnline || !session.links.length;
    ask.hidden = Boolean(relay || room);
    label.hidden = !ask.hidden && !trouble;
    if (!ask.hidden) {
      ask.textContent = tr ? 'TELEFONLA OYNA' : 'PLAY WITH PHONES';
      if (trouble === 'failed') label.textContent = tr ? 'Telefon bağlantısı şu an yok. Klavye çalışıyor.' : 'Phones are not available now. The keyboard works.';
      if (trouble === 'expired') label.textContent = tr ? 'Kodun süresi doldu.' : 'The code has expired.';
      return;
    }
    if (room && !wasOnline) {
      label.textContent = tr ? 'Kod hazırlanıyor. İlk açılış 1 dakika sürebilir.' : 'Preparing the code. The first time can take a minute.';
      return;
    }
    if (!wasOnline) {
      label.textContent = tr ? 'Bağlantı yok. Siyah pencere açık mı?' : 'No connection. Is the black window open?';
      return;
    }
    const next = phones.findIndex((phone) => !phone);
    if (!session.links.length && session.waiting) label.textContent = tr ? 'Kod hazırlanıyor…' : 'Preparing the code…';
    else if (!session.links.length) label.textContent = tr ? 'Wi-Fi yok' : 'No Wi-Fi';
    else {
      label.textContent = tr ? `P${next + 1}: telefonla oyna` : `P${next + 1}: play on your phone`;
      if (session.waiting) {
        label.textContent += tr ? ' (aynı Wi-Fi). Açılmazsa bekle, kod birazdan değişecek' : ' (same Wi-Fi). If it does not open, wait for a new code';
      } else if (session.failed) label.textContent += tr ? ' (yalnız aynı Wi-Fi)' : ' (same Wi-Fi only)';
    }
  }

  // A laptop can sit on several networks. Clicking the code tries the next one.
  card.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!session || session.links.length < 2) return;
    linkIdx = (linkIdx + 1) % session.links.length;
    card.title = new URL(session.links[linkIdx]).hostname;
    drawCode();
  });

  // --- relay connection ----------------------------------------------------
  let socket = null;
  let sentPhase = '';
  let wasOnline = null;
  let shownLang = '';

  function phaseOf(game) {
    if (game.inAttractMode) return 'menu';
    if (game.draftSession && !game.draftSession.locked) return 'draft';
    if (game.gameOver) return 'end';
    if (!game.running) return 'menu';
    return game.paused ? 'pause' : 'fight';
  }

  function syncScreen() {
    const game = window.streetGrudgeGame;
    if (!game) return;
    const phase = phaseOf(game);
    const online = Boolean(session && socket && socket.readyState === WebSocket.OPEN);
    // Shown without a connection too: an empty corner tells nobody what is wrong
    card.classList.toggle('phone-card-on', phase === 'menu' && phones.includes(null));
    if (online !== wasOnline) {
      wasOnline = online;
      renderCard();
    }
    const news = { t: 'phase', v: phase, lang: SG.currentLang };
    if (phase === 'draft') {
      const pool = SG.Booth.BAN_POOL;
      news.moves = pool.map((move) => (SG.currentLang === 'tr' ? move.labelTr : move.labelEn));
      news.bans = [1, 2].map((actor) => pool.findIndex((move) => move.id === game.draftSession.bansByActor[actor]));
    }
    if (SG.currentLang !== shownLang) {
      shownLang = SG.currentLang;
      renderCard();
    }
    const stamp = JSON.stringify(news);
    if (!online || stamp === sentPhase) return;
    sentPhase = stamp;
    socket.send(stamp);
    renderCard();
  }

  function connect() {
    socket = new WebSocket(relay ? `ws://${location.host}/ws/host` : `${server.content}/ws`);
    const own = socket;
    if (room) own.addEventListener('open', () => own.send(JSON.stringify({ t: 'open', r: room.code, s: room.secret })));
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.t === 's') receive(message.slot, message);
      else if (message.t === 'ban') ban(message.slot, message.i);
      else if (message.t === 'rtc') answerDirect(message.slot, message.d);
      else if (message.t === 'ping') own.send(JSON.stringify({ t: 'pong', slot: message.slot, n: message.n }));
      else if (message.t === 'join') {
        phones[message.slot] = toPad(0);
        lastSeq[message.slot] = 0;
        renderCard();
      } else if (message.t === 'leave') removePhone(message.slot);
      else if (message.t === 'hello') {
        session = room ? { links: [new URL(`phone/pad.html#r=${room.code}`, location.href).href] } : message;
        askedAt = 0;
        sentPhase = '';
        linkIdx = 0;
        drawCode();
        syncScreen();
        renderCard();
      }
    });
    socket.addEventListener('close', (event) => {
      phones.forEach((_, slot) => removePhone(slot));
      syncScreen();
      // 4000: another game window took over
      if (event.code === 4000) return;
      if (relay) setTimeout(connect, 1000);
      else reopen(event.code);
    });
  }

  function reopen(closeCode) {
    askedAt = askedAt || performance.now();
    const expired = closeCode === 4005;
    if (expired || performance.now() - askedAt > GIVE_UP_MS) {
      trouble = expired ? 'expired' : 'failed';
      room = null;
      session = null;
      renderCard();
    } else setTimeout(connect, RETRY_MS);
  }

  if (!relay) {
    // Pressing it must not also start a match
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'keydown']) card.addEventListener(type, (event) => event.stopPropagation());
    ask.addEventListener('click', () => {
      ask.blur();
      room = { code: randomCode(), secret: randomCode() };
      trouble = '';
      askedAt = performance.now();
      renderCard();
      connect();
    });
    // Wake the server as soon as somebody is really here, so the code is quick when they ask
    const wake = () => {
      for (const type of ['pointermove', 'keydown']) window.removeEventListener(type, wake);
      fetch(`${server.content.replace(/^ws/, 'http')}/wake`, { credentials: 'omit' }).catch(() => {});
    };
    for (const type of ['pointermove', 'keydown']) window.addEventListener(type, wake);
  }

  window.addEventListener('DOMContentLoaded', () => {
    if (relay) connect();
    setInterval(syncScreen, 100);
  });
})();
