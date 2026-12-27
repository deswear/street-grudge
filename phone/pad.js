/** The controller page. Sends one number, the set of held buttons, whenever it changes. */
(function () {
  'use strict';

  // Standard gamepad button numbers
  const UP = 12;
  const DOWN = 13;
  const LEFT = 14;
  const RIGHT = 15;
  const DEAD_ZONE = 0.22;
  const PING_MS = 1000;
  const LOST_AFTER = 4;
  // The start button sits where a move appears a moment later
  const TAP_GUARD_MS = 350;
  const DIRECT_SILENCE_MS = 2500;
  const RTC_CONFIG = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
  const TEXT = {
    en: {
      menu: '◀ ▶ fighter, any button starts',
      draft: 'Tap one move. Your rival cannot use it in this match',
      rival: 'You chose. Waiting for your rival',
      taken: 'your rival took this',
      fight: '',
      pause: 'Paused. START continues',
      end: 'PUNCH plays again, KICK goes to the title',
      wait: 'Connecting…',
      lost: 'Cannot reach the computer. Same Wi-Fi? Scan the code again',
      offline: 'No connection. Trying again',
      gone: 'This code is no longer open. Scan the one on the screen',
      noHost: 'Open the game on the computer',
      full: 'Both players are already in',
      badKey: 'Scan the code on the screen',
      buttons: { 4: 'BLOCK', 2: 'SPECIAL', 5: 'DASH', 0: 'PUNCH', 1: 'KICK' }
    },
    tr: {
      menu: '◀ ▶ dövüşçü, herhangi bir tuş başlatır',
      draft: 'Bir harekete dokun, rakibin bu maçta onu yapamasın',
      rival: 'Seçtin. Rakibin bekleniyor',
      taken: 'bunu rakibin seçti',
      fight: '',
      pause: 'Durdu. START devam ettirir',
      end: 'YUMRUK tekrar oynar, TEKME menüye döner',
      wait: 'Bağlanıyor…',
      lost: 'Bilgisayara ulaşılamıyor. Aynı Wi-Fi mı? Kodu yeniden okut',
      offline: 'Bağlantı yok. Yeniden deneniyor',
      gone: 'Bu kod kapandı. Ekrandaki kodu okut',
      noHost: 'Bilgisayarda oyunu aç',
      full: 'İki oyuncu da bağlı',
      badKey: 'Ekrandaki kodu okut',
      buttons: { 4: 'BLOK', 2: 'ÖZEL', 5: 'ATIL', 0: 'YUMRUK', 1: 'TEKME' }
    }
  };

  const pad = document.getElementById('pad');
  const stick = document.getElementById('stick');
  const list = document.getElementById('moves');
  const hint = document.getElementById('hint');
  const player = document.getElementById('player');
  const delay = document.getElementById('delay');
  const buttons = [...document.querySelectorAll('button[data-bit]')];
  const arrows = { [UP]: '.up', [DOWN]: '.down', [LEFT]: '.left', [RIGHT]: '.right' };
  // On the published site the code sits behind the # and never reaches the web server
  const room = new URLSearchParams(location.hash.slice(1)).get('r') || '';
  const key = new URLSearchParams(location.search).get('k') || '';
  const address = room
    ? `${document.querySelector('meta[name="phone-server"]').content}/ws`
    : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/pad?k=${encodeURIComponent(key)}`;

  let lang = /^tr\b/i.test(navigator.language) ? 'tr' : 'en';
  let status = 'wait';
  let phase = 'menu';
  let moves = [];
  let bans = [-1, -1];
  let slot = 0;
  let listedAt = 0;
  let hostOn = false;
  let socket = null;
  let sent = 0;
  let failures = 0;
  let seq = 0;
  let link = null;
  let channel = null;
  let lastPong = 0;
  const touches = new Map();

  function render() {
    const text = TEXT[lang];
    document.documentElement.lang = lang;
    const choosing = !status && hostOn && phase === 'draft' && moves.length > 0;
    const news = choosing && bans[slot] >= 0 ? 'rival' : phase;
    hint.textContent = status ? text[status] : (hostOn ? text[news] : text.noHost);
    if (choosing && !document.body.classList.contains('choosing')) listedAt = performance.now();
    document.body.classList.toggle('choosing', choosing);
    list.replaceChildren(...(choosing ? moves : []).map((name, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.dataset.move = i;
      button.disabled = bans[1 - slot] === i;
      if (button.disabled) {
        const note = document.createElement('small');
        note.textContent = text.taken;
        button.append(note);
      }
      button.classList.toggle('mine', bans[slot] === i);
      return button;
    }));
    document.body.classList.toggle('offline', Boolean(status) || !hostOn);
    for (const button of buttons) {
      const name = text.buttons[button.dataset.bit];
      if (name) button.textContent = name;
    }
  }

  // --- touch ---------------------------------------------------------------
  function stickMask(x, y) {
    const box = stick.getBoundingClientRect();
    const dx = (x - box.left - box.width / 2) / (box.width / 2);
    const dy = (y - box.top - box.height / 2) / (box.height / 2);
    if (Math.hypot(dx, dy) < DEAD_ZONE) return 0;
    // Eight directions, 45 degrees each
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    let mask = 0;
    if (Math.abs(sector) <= 1) mask |= 1 << RIGHT;
    if (Math.abs(sector) >= 3) mask |= 1 << LEFT;
    if (sector >= 1 && sector <= 3) mask |= 1 << DOWN;
    if (sector <= -1 && sector >= -3) mask |= 1 << UP;
    return mask;
  }

  function buttonMask(x, y) {
    const hit = document.elementFromPoint(x, y);
    const button = hit && hit.closest('button[data-bit]');
    return button ? 1 << Number(button.dataset.bit) : 0;
  }

  function sendState() {
    seq += 1;
    const text = JSON.stringify({ t: 's', b: sent, n: seq });
    if (channel) channel.send(text);
    else if (socket && socket.readyState === WebSocket.OPEN) socket.send(text);
  }

  function send() {
    let mask = 0;
    for (const touch of touches.values()) mask |= touch.mask;
    if (mask === sent) return;
    const pressed = mask & ~sent;
    sent = mask;
    sendState();
    if (pressed && navigator.vibrate) navigator.vibrate(12);
    for (const button of buttons) button.classList.toggle('on', (mask & (1 << Number(button.dataset.bit))) !== 0);
    for (const bit of Object.keys(arrows)) stick.querySelector(arrows[bit]).classList.toggle('on', (mask & (1 << bit)) !== 0);
  }

  function track(event) {
    const touch = touches.get(event.pointerId);
    if (!touch) return;
    touch.mask = touch.onStick ? stickMask(event.clientX, event.clientY) : buttonMask(event.clientX, event.clientY);
    send();
  }

  pad.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    // A thumb that starts on the stick keeps steering even if it slides off it
    touches.set(event.pointerId, { onStick: stick.contains(event.target), mask: 0 });
    track(event);
  });
  list.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const button = event.target.closest('button[data-move]');
    if (!button || button.disabled || performance.now() - listedAt < TAP_GUARD_MS) return;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ t: 'ban', i: Number(button.dataset.move) }));
    if (navigator.vibrate) navigator.vibrate(12);
  });
  window.addEventListener('pointermove', track);
  const release = (event) => {
    if (touches.delete(event.pointerId)) send();
  };
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  const releaseAll = () => {
    touches.clear();
    send();
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseAll();
    else if (!socket) connect();
  });
  document.addEventListener('contextmenu', (event) => event.preventDefault());
  document.addEventListener('gesturestart', (event) => event.preventDefault());

  // Android hides the address bar in full screen; iPhones refuse and stay as they are
  pad.addEventListener('pointerup', () => {
    const root = document.documentElement;
    if (document.fullscreenElement || !root.requestFullscreen || !matchMedia('(pointer: coarse)').matches) return;
    root.requestFullscreen({ navigationUI: 'hide' })
      .then(() => screen.orientation.lock('landscape'))
      .catch(() => {});
  });

  // --- connection ----------------------------------------------------------
  // The relay always works. Next to it the phone tries a direct link, which is faster
  // on the same Wi-Fi, and quietly stays on the relay when that fails.
  function dropDirect() {
    const wasUsed = Boolean(channel);
    channel = null;
    if (link) link.close();
    link = null;
    if (wasUsed) sendState();
  }

  async function offerDirect(own) {
    dropDirect();
    if (typeof RTCPeerConnection !== 'function') return;
    const attempt = new RTCPeerConnection(RTC_CONFIG);
    link = attempt;
    const opening = attempt.createDataChannel('pad');
    opening.addEventListener('open', () => {
      if (link !== attempt) return;
      channel = opening;
      lastPong = performance.now();
      sendState();
    });
    opening.addEventListener('close', () => { if (link === attempt) dropDirect(); });
    opening.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (link !== attempt || message.t !== 'pong') return;
      lastPong = performance.now();
      showDelay(message.n);
    });
    try {
      await attempt.setLocalDescription(await attempt.createOffer());
      if (attempt.iceGatheringState !== 'complete') {
        await new Promise((resolve) => {
          setTimeout(resolve, 2000);
          attempt.addEventListener('icegatheringstatechange', () => {
            if (attempt.iceGatheringState === 'complete') resolve();
          });
        });
      }
      if (link === attempt && own.readyState === WebSocket.OPEN) {
        own.send(JSON.stringify({ t: 'rtc', d: attempt.localDescription.sdp }));
      }
    } catch (_) {
      if (link === attempt) dropDirect();
    }
  }

  function showDelay(since) {
    delay.textContent = `${Math.round(performance.now() - since)} ms`;
  }

  const RETRY = { 4001: 'full', 4003: 'badKey', 4004: 'gone', 4005: 'gone' };

  function connect() {
    if (!key && !room) {
      status = 'badKey';
      render();
      return;
    }
    const own = new WebSocket(address);
    socket = own;
    if (room) own.addEventListener('open', () => own.send(JSON.stringify({ t: 'enter', r: room })));
    own.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.t === 'pong') {
        if (!channel) showDelay(message.n);
        return;
      }
      if (message.t === 'rtc') {
        if (link && link.signalingState === 'have-local-offer') {
          link.setRemoteDescription({ type: 'answer', sdp: message.d }).catch(dropDirect);
        }
        return;
      }
      if (message.t === 'slot') {
        status = '';
        failures = 0;
        slot = message.slot;
        player.textContent = `P${message.slot + 1}`;
        document.body.classList.toggle('p2', message.slot === 1);
        if (sent) sendState();
      } else if (message.t === 'host') {
        hostOn = message.on;
        if (hostOn) offerDirect(own);
        else dropDirect();
      } else if (message.t === 'phase') {
        phase = message.v;
        lang = message.lang;
        moves = message.moves || [];
        bans = message.bans || [-1, -1];
      }
      render();
    });
    own.addEventListener('close', (event) => {
      if (socket !== own) return;
      socket = null;
      dropDirect();
      failures += 1;
      status = RETRY[event.code] || (failures >= LOST_AFTER ? (room ? 'offline' : 'lost') : 'wait');
      delay.textContent = '';
      render();
      // An old code never becomes valid again
      if (event.code !== 4003 && event.code !== 4005) setTimeout(() => { if (!socket && !document.hidden) connect(); }, Math.min(1000 * failures, 5000));
    });
  }

  setInterval(() => {
    if (channel && performance.now() - lastPong > DIRECT_SILENCE_MS) dropDirect();
    const text = JSON.stringify({ t: 'ping', n: performance.now() });
    if (channel) channel.send(text);
    // Also over the relay: its silence means the phone is gone
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(text);
  }, PING_MS);

  render();
  connect();
})();
