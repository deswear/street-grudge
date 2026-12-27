/**
 * Runs in the game window, only when phone/relay.js serves the page.
 * Each phone shows up as a standard gamepad, so every screen that already
 * works with a gamepad works with a phone and the game code stays as it is.
 */
(function () {
  'use strict';

  const SG = window.StreetGrudge;
  const BUTTONS = 16;
  const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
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
    draft.secret = true;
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
  card.append(code, label);
  document.body.appendChild(card);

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
      if (!game.draftSession.secret && phones.some(Boolean)) {
        game.draftSession.secret = true;
        game.renderDraftModal();
      }
      const pool = SG.Booth.BAN_POOL;
      news.moves = pool.map((move) => (SG.currentLang === 'tr' ? move.labelTr : move.labelEn));
      news.bans = [1, 2].map((actor) => pool.findIndex((move) => move.id === game.draftSession.bansByActor[actor]));
    }
    const stamp = JSON.stringify(news);
    if (!online || stamp === sentPhase) return;
    sentPhase = stamp;
    socket.send(stamp);
    renderCard();
  }

  function connect() {
    socket = new WebSocket(`ws://${location.host}/ws/host`);
    const own = socket;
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
        session = message;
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
      if (event.code !== 4000) setTimeout(connect, 1000);
    });
  }

  window.addEventListener('DOMContentLoaded', () => {
    connect();
    setInterval(syncScreen, 100);
  });
})();
