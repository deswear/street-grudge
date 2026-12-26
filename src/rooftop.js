/**
 * Street Grudge — Rooftop Watch Party arena.
 * Everything here is drawn in code: no image files, team names or logos from outside the game.
 * The scene is authored at 1440x810. Slow-changing layers are cached on offscreen canvases.
 */
window.StreetGrudge = window.StreetGrudge || {};

(function (SG) {
  'use strict';

  const W = 1440;
  const H = 810;
  const FLOOR = 2;
  const TAU = Math.PI * 2;
  const INK = '#14203a';
  const PARAPET_Y = 556;
  const DECK_Y = 612;
  const SCREEN = Object.freeze({ x: 400, y: 214, w: 640, h: 244 });
  const CACHE_SCALE = 1.5;
  const FONT_MONO = '"Courier New", monospace';

  // One sky per round: the party runs from golden hour into the night.
  const PHASES = Object.freeze([
    Object.freeze({
      id: 'golden', sky: ['#4aaee8', '#a6dcf6', '#ffe0b8', '#ff9f6e'], cloud: ['#ffffff', '#ffe6d3', '#e9b6b4'],
      edge: '#b98a9c', tower: '#6f86ad', towerLit: '#ffe9a8', litRatio: 0.3, sun: 'rgba(255, 238, 184, 0.95)', deck: ['#a7b7ca', '#7388a4'],
      wall: ['#6c86a8', '#4c6486'], shade: 'rgba(30, 58, 110, 0.16)', bulb: 0.45, stars: 0, crowdShade: 'rgba(38, 70, 124, 0.30)'
    }),
    Object.freeze({
      id: 'dusk', sky: ['#27449a', '#7d62b8', '#ee8aa4', '#ffb585'], cloud: ['#ffd3cf', '#c790bd', '#7a63a8'],
      edge: '#58478a', tower: '#46518c', towerLit: '#ffe08a', litRatio: 0.55, sun: 'rgba(255, 196, 160, 0.8)', deck: ['#8189b0', '#4d5788'],
      wall: ['#5a689c', '#3a4678'], shade: 'rgba(34, 32, 96, 0.24)', bulb: 0.8, stars: 26, crowdShade: 'rgba(34, 34, 100, 0.42)'
    }),
    Object.freeze({
      id: 'night', sky: ['#081230', '#12295c', '#2a5b9e', '#69b2e4'], cloud: ['#a9d4f2', '#5484bd', '#2b4c86'],
      edge: '#1c3566', tower: '#1f3566', towerLit: '#ffe08a', litRatio: 0.75, sun: 'rgba(190, 226, 250, 0.55)', deck: ['#5d7299', '#2f4069'],
      wall: ['#40588a', '#263a66'], shade: 'rgba(8, 18, 52, 0.32)', bulb: 1, stars: 90, crowdShade: 'rgba(8, 20, 60, 0.50)'
    })
  ]);

  // Invented teams. They only exist on this rooftop.
  const BRACKET = Object.freeze({
    left: Object.freeze(['LATE BUS', 'ROOF CATS']),
    right: Object.freeze(['NIGHT SHIFT', 'FERRY FIVE']),
    finalists: Object.freeze(['ROOF CATS', 'NIGHT SHIFT'])
  });

  function phaseForRound(roundNumber) {
    const round = Number.isInteger(roundNumber) && roundNumber > 0 ? roundNumber : 1;
    return Math.min(PHASES.length - 1, round - 1);
  }

  // Small deterministic generator so the scenery is identical on every machine and every reload.
  function seeded(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let v = Math.imul(s ^ (s >>> 15), s | 1);
      v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
  }

  function computeHype(p1, p2, previous, dt) {
    const g1 = p1 && Number.isFinite(p1.grudge) ? p1.grudge : 0;
    const g2 = p2 && Number.isFinite(p2.grudge) ? p2.grudge : 0;
    const knockedOut = !!((p1 && p1.ko) || (p2 && p2.ko));
    const target = knockedOut ? 1 : 0.15 + 0.75 * (Math.max(0, Math.min(100, Math.max(g1, g2))) / 100);
    const from = Number.isFinite(previous) ? previous : 0.2;
    const rate = target > from ? 6 : 1.4;
    return from + (target - from) * Math.min(1, Math.max(0, dt) * rate);
  }

  function fanWaveHeight(fanX, left, right, direction, elapsed, duration) {
    if (![fanX, left, right, direction, elapsed, duration].every(Number.isFinite) || elapsed <= 0 || elapsed >= duration || duration <= 0 || right <= left || fanX < left || fanX > right) return 0;
    const dir = direction < 0 ? -1 : 1;
    const pulseHalfWidth = Math.min(0.18, duration * 0.09);
    const fraction = dir > 0 ? (fanX - left) / (right - left) : (right - fanX) / (right - left);
    const arrival = pulseHalfWidth + fraction * (duration - 2 * pulseHalfWidth);
    const delta = Math.abs(elapsed - arrival);
    return delta >= pulseHalfWidth ? 0 : 1 - delta / pulseHalfWidth;
  }

  function fillStoryText(text, p1Name, p2Name) {
    return String(text == null ? '' : text).split('{P1}').join(p1Name).split('{P2}').join(p2Name);
  }

  /* ---------- drawing helpers ---------- */

  function linear(ctx, y0, y1, colors) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }

  function box(ctx, x, y, w, h, fill, line = 3) {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
    if (line > 0) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = line;
      ctx.strokeRect(x, y, w, h);
    }
  }

  function poly(ctx, pts, fill, line = 3) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (line > 0) { ctx.strokeStyle = INK; ctx.lineWidth = line; ctx.stroke(); }
  }

  // Cel-shaded cloud: one silhouette, two lighter passes clipped inside it.
  function cloud(ctx, puffs, baseY, tones, edge) {
    const trace = (dx, dy, grow) => {
      ctx.beginPath();
      for (const [x, y, r] of puffs) {
        const rr = Math.max(1, r * grow);
        ctx.moveTo(x + dx * r + rr, y + dy * r);
        ctx.arc(x + dx * r, y + dy * r, rr, 0, TAU);
      }
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W, -H, W * 4, H + baseY);
    ctx.clip();
    trace(0, 0, 1);
    ctx.strokeStyle = edge;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = tones[2];
    ctx.fill();
    ctx.clip();
    trace(-0.06, -0.2, 0.96);
    ctx.fillStyle = tones[1];
    ctx.fill();
    trace(-0.14, -0.4, 0.84);
    ctx.fillStyle = tones[0];
    ctx.fill();
    ctx.restore();
  }

  function cloudBank(rand, y, minR, maxR, step) {
    const puffs = [];
    for (let x = 0; x < W; x += step * (0.7 + rand() * 0.6)) {
      puffs.push([x, y + (rand() - 0.5) * maxR * 0.7, minR + rand() * (maxR - minR)]);
    }
    // Repeat the first and last puffs outside the frame so the bank can scroll without a seam.
    return puffs.concat(puffs.map(([x, py, r]) => [x - W, py, r]), puffs.map(([x, py, r]) => [x + W, py, r]));
  }

  function tower(ctx, rand, x, y, w, phase) {
    box(ctx, x, y, w, 520 - y, phase.tower, 2.5);
    ctx.fillStyle = 'rgba(10, 20, 50, 0.22)';
    ctx.fillRect(x + w * 0.68, y, w * 0.32, 520 - y);
    for (let wy = y + 14; wy < 470; wy += 17) {
      for (let wx = x + 9; wx < x + w - 12; wx += 15) {
        ctx.fillStyle = rand() < phase.litRatio ? phase.towerLit : 'rgba(255, 255, 255, 0.13)';
        ctx.fillRect(wx, wy, 8, 9);
      }
    }
    if (rand() > 0.4) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y - 38); ctx.stroke();
      ctx.fillStyle = '#ff6b6b';
      ctx.beginPath(); ctx.arc(x + w / 2, y - 40, 3.5, 0, TAU); ctx.fill();
    }
  }

  function paintSky(ctx, phase) {
    const rand = seeded(1919);
    ctx.fillStyle = linear(ctx, 0, 540, phase.sky);
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < phase.stars; i += 1) {
      ctx.globalAlpha = 0.35 + rand() * 0.6;
      ctx.fillRect(rand() * W, rand() * 300, 1.5 + rand() * 1.5, 1.5 + rand() * 1.5);
    }
    ctx.globalAlpha = 1;
    const sun = ctx.createRadialGradient(300, 432, 12, 300, 432, 330);
    sun.addColorStop(0, phase.sun);
    sun.addColorStop(0.16, phase.sun);
    sun.addColorStop(0.2, phase.sun.replace(/[\d.]+\)$/, '0.32)'));
    sun.addColorStop(1, phase.sun.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = sun;
    ctx.fillRect(0, 60, 700, 520);
    // High wisps, then tower tops above the cloud line
    cloud(ctx, [[930, 118, 26], [968, 104, 36], [1012, 112, 30], [1050, 122, 20]], 126, phase.cloud, phase.edge);
    cloud(ctx, [[196, 160, 20], [226, 148, 30], [262, 156, 24]], 164, phase.cloud, phase.edge);
    [[262, 330, 62], [336, 372, 48], [1072, 316, 70], [1150, 356, 54], [1212, 300, 58], [20, 352, 60], [1392, 344, 60]]
      .forEach(([x, y, w]) => tower(ctx, rand, x, y, w, phase));
    cloud(ctx, cloudBank(rand, 474, 34, 62, 58), 620, phase.cloud, phase.edge);
  }

  function paintDrift(ctx, phase) {
    const rand = seeded(77);
    cloud(ctx, cloudBank(rand, 520, 30, 56, 62), 640, phase.cloud, phase.edge);
  }

  function truss(ctx, x, top, bottom) {
    box(ctx, x, top, 34, bottom - top, '#33486e', 3);
    ctx.fillStyle = '#5f7aa6';
    ctx.fillRect(x + 3, top + 3, 6, bottom - top - 6);
    ctx.strokeStyle = '#93abd0';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let y = top + 6, i = 0; y < bottom - 34; y += 34, i += 1) {
      ctx.moveTo(x + (i % 2 ? 29 : 6), y);
      ctx.lineTo(x + (i % 2 ? 6 : 29), y + 34);
    }
    ctx.stroke();
  }

  function pennant(ctx, x, y, h, color, accent) {
    poly(ctx, [[x, y], [x + 46, y], [x + 46, y + h], [x + 23, y + h - 22], [x, y + h]], color, 3);
    // Front-row seat mark: the thing everyone is fighting over
    ctx.fillStyle = accent;
    ctx.fillRect(x + 13, y + 24, 6, 34);
    ctx.fillRect(x + 13, y + 40, 21, 6);
    ctx.fillRect(x + 29, y + 40, 5, 18);
    ctx.fillRect(x + 8, y + 72, 30, 4);
    ctx.fillRect(x + 8, y + 82, 30, 4);
  }

  function paintSet(ctx, phase) {
    // Water tower
    [[104, 392, 86, 562], [150, 392, 150, 562], [196, 392, 214, 562]].forEach(([x0, y0, x1, y1]) => {
      ctx.strokeStyle = INK; ctx.lineWidth = 12;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#7a5a44'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    });
    box(ctx, 88, 268, 124, 128, '#b07a50', 4);
    for (let i = 1; i < 6; i += 1) {
      ctx.fillStyle = i > 3 ? 'rgba(50, 24, 30, 0.38)' : 'rgba(50, 24, 30, 0.18)';
      ctx.fillRect(88 + i * 20, 270, i > 3 ? 20 : 3, 124);
    }
    ctx.fillStyle = INK;
    ctx.fillRect(86, 294, 128, 5);
    ctx.fillRect(86, 364, 128, 5);
    poly(ctx, [[76, 270], [150, 212], [224, 270]], '#8a5a3e', 4);
    poly(ctx, [[150, 212], [224, 270], [166, 270]], 'rgba(40, 18, 30, 0.35)', 0);

    // Stairwell hut
    box(ctx, 1222, 372, 190, 200, '#b4606a', 4);
    ctx.strokeStyle = 'rgba(60, 20, 40, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 390; y < 560; y += 15) {
      ctx.beginPath(); ctx.moveTo(1224, y); ctx.lineTo(1410, y); ctx.stroke();
      for (let x = 1232 + ((y / 15) % 2) * 14; x < 1408; x += 28) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 15); ctx.stroke();
      }
    }
    box(ctx, 1210, 356, 214, 20, '#55698f', 4);
    box(ctx, 1290, 424, 70, 146, '#35557f', 4);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(1306, 440, 38, 34);
    ctx.strokeRect(1306, 440, 38, 34);
    box(ctx, 1282, 392, 88, 22, '#0b1a38', 3);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = SG.Booth.bigFont(ctx, 14);
    ctx.textAlign = 'center';
    ctx.fillText('ROOF DECK', 1326, 409, 78);
    ctx.textAlign = 'left';

    // Screen frame between two truss towers
    truss(ctx, 352, 168, 580);
    truss(ctx, 1054, 168, 580);
    box(ctx, 340, 176, 760, 20, '#33486e', 3);
    for (let x = 430; x < 1040; x += 116) box(ctx, x, 194, 30, 14, '#1b2947', 2.5);
    box(ctx, SCREEN.x - 12, SCREEN.y - 8, SCREEN.w + 24, SCREEN.h + 18, '#101c36', 4);
    pennant(ctx, 300, 206, 132, '#38bdf8', '#ffffff');
    pennant(ctx, 1094, 206, 132, '#f8fafc', '#0284c7');

    // Festoon lights
    [[150, 214, 352, 186, 46], [1088, 186, 1320, 356, 40]].forEach(([x0, y0, x1, y1, sag]) => {
      const mx = (x0 + x1) / 2;
      const my = Math.max(y0, y1) + sag;
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, x1, y1); ctx.stroke();
      for (let i = 1; i < 9; i += 1) {
        const u = i / 9;
        const bx = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * mx + u * u * x1;
        const by = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * my + u * u * y1 + 7;
        const glow = ctx.createRadialGradient(bx, by, 2, bx, by, 24);
        glow.addColorStop(0, `rgba(255, 228, 140, ${0.75 * phase.bulb})`);
        glow.addColorStop(1, 'rgba(255, 228, 140, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(bx - 24, by - 24, 48, 48);
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(bx, by, 5, 0, TAU); ctx.fill();
        ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      }
    });
  }

  function paintDeck(ctx, phase) {
    // Parapet
    ctx.fillStyle = linear(ctx, PARAPET_Y, DECK_Y, phase.wall);
    ctx.fillRect(0, PARAPET_Y, W, DECK_Y - PARAPET_Y);
    ctx.strokeStyle = 'rgba(12, 24, 54, 0.35)';
    ctx.lineWidth = 2;
    for (let x = 60; x < W; x += 120) {
      ctx.beginPath(); ctx.moveTo(x, PARAPET_Y + 14); ctx.lineTo(x, DECK_Y); ctx.stroke();
    }
    box(ctx, -6, PARAPET_Y - 5, W + 12, 15, '#dbe8f5', 3);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, PARAPET_Y + 26, W, 8);

    // Deck with perspective joints and painted fight ring
    ctx.fillStyle = linear(ctx, DECK_Y, H, phase.deck);
    ctx.fillRect(0, DECK_Y, W, H - DECK_Y);
    ctx.strokeStyle = 'rgba(16, 30, 62, 0.28)';
    ctx.lineWidth = 2;
    for (let i = -9; i <= 9; i += 1) {
      ctx.beginPath(); ctx.moveTo(W / 2 + i * 104, DECK_Y); ctx.lineTo(W / 2 + i * 190, H); ctx.stroke();
    }
    [644, 690, 752].forEach((y) => { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); });
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.66)';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.ellipse(W / 2, 706, 560, 66, 0, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.ellipse(W / 2, 706, 526, 57, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(12, 24, 54, 0.32)';
    ctx.fillRect(0, DECK_Y, W, 7);
    ctx.fillStyle = phase.shade;
    ctx.fillRect(0, DECK_Y, W, H - DECK_Y);
  }

  function paintSeat(ctx, phase) {
    // The last front-row seat, with its own spotlight
    const cx = W / 2;
    const beam = ctx.createLinearGradient(0, 470, 0, 650);
    beam.addColorStop(0, 'rgba(255, 246, 200, 0)');
    beam.addColorStop(1, `rgba(255, 246, 200, ${0.22 + phase.bulb * 0.2})`);
    poly(ctx, [[cx - 14, 470], [cx + 14, 470], [cx + 62, 650], [cx - 62, 650]], beam, 0);
    ctx.fillStyle = `rgba(255, 246, 200, ${0.3 + phase.bulb * 0.18})`;
    ctx.beginPath(); ctx.ellipse(cx, 650, 62, 11, 0, 0, TAU); ctx.fill();
    ctx.lineCap = 'round';
    const leg = (x0, y0, x1, y1) => {
      ctx.strokeStyle = INK; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    };
    leg(cx - 20, 584, cx - 26, 650); leg(cx + 20, 584, cx + 26, 650);
    leg(cx - 22, 620, cx + 18, 650); leg(cx + 22, 620, cx - 18, 650);
    ctx.lineCap = 'butt';
    box(ctx, cx - 25, 574, 50, 26, '#38bdf8', 3.5);
    poly(ctx, [[cx - 25, 614], [cx + 25, 614], [cx + 31, 626], [cx - 31, 626]], '#0ea5e9', 3.5);
    ctx.fillStyle = '#ffffff';
    ctx.font = SG.Booth.bigFont(ctx, 17);
    ctx.textAlign = 'center';
    ctx.fillText('A1', cx, 594);
    ctx.textAlign = 'left';
  }

  /* ---------- cached layers ---------- */

  const cache = { phase: -1, sky: null, drift: null, set: null, deck: null };

  // Each layer keeps only the band [top, bottom] that can be seen, so slow laptops copy fewer pixels
  const BAND = {
    sky: [0, PARAPET_Y + 6],
    drift: [440, PARAPET_Y + 6],
    set: [0, PARAPET_Y + 6],
    deck: [464, H]
  };

  function layer(paint, phase, [top, bottom], opaque = false) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = W * CACHE_SCALE;
    c.height = Math.ceil((bottom - top) * CACHE_SCALE);
    const g = c.getContext && c.getContext('2d', { alpha: !opaque });
    if (!g) return null;
    g.scale(CACHE_SCALE, CACHE_SCALE);
    g.translate(0, -top);
    paint(g, phase);
    return c;
  }

  function paintFloor(ctx, phase) {
    paintDeck(ctx, phase);
    paintSeat(ctx, phase);
  }

  function ensureCache(phaseIdx) {
    if (cache.phase === phaseIdx) return;
    const phase = PHASES[phaseIdx];
    cache.phase = phaseIdx;
    cache.sky = layer(paintSky, phase, BAND.sky, true);
    cache.drift = layer(paintDrift, phase, BAND.drift);
    cache.set = layer(paintSet, phase, BAND.set);
    cache.deck = layer(paintFloor, phase, BAND.deck);
  }

  function put(ctx, canvas, paint, phase, band, x = 0) {
    if (canvas) {
      ctx.drawImage(canvas, x, band[0], W, canvas.height / CACHE_SCALE);
    } else {
      ctx.save();
      ctx.translate(x, 0);
      paint(ctx, phase);
      ctx.restore();
    }
  }

  /* ---------- crowd ---------- */

  const CROWD = (() => {
    const rand = seeded(4242);
    const shirts = ['#38bdf8', '#f8fafc', '#0ea5e9', '#bae6fd', '#fb923c', '#facc15', '#f472b6', '#34d399', '#e2e8f0', '#7dd3fc'];
    const skins = ['#f6d0a8', '#e3ae80', '#c68a5c', '#96603f', '#6f4630'];
    const hairs = ['#1c1917', '#3f2a1d', '#7a4a24', '#111827', '#d9a441', '#9f3a2a'];
    const people = [];
    [{ y: 536, step: 47, size: 0.92 }, { y: 562, step: 53, size: 1.08 }].forEach((row, rowIdx) => {
      for (let x = 8 + rowIdx * 22; x < W + 20; x += row.step * (0.84 + rand() * 0.32)) {
        people.push({
          x, y: row.y + rand() * 8, size: row.size * (0.93 + rand() * 0.14),
          shirt: shirts[Math.floor(rand() * shirts.length)],
          skin: skins[Math.floor(rand() * skins.length)],
          hair: hairs[Math.floor(rand() * hairs.length)],
          style: Math.floor(rand() * 4),
          prop: rand(),
          phase: rand() * TAU,
          tempo: 5.2 + rand() * 2.4
        });
      }
    });
    return people;
  })();

  function drawFan(ctx, fan, t, hype, night, waveHeight) {
    const beat = Math.abs(Math.sin(t * fan.tempo * 0.5 + fan.phase));
    const hop = beat * (2 + hype * 15) + waveHeight * 24;
    const armsUp = waveHeight > 0 || hype > 0.3 + ((fan.phase * 7) % 1) * 0.55;
    ctx.save();
    ctx.translate(fan.x, fan.y - hop);
    ctx.scale(fan.size, fan.size);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';

    if (armsUp) {
      const swing = Math.sin(t * fan.tempo + fan.phase) * 0.22;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 13, -16);
        ctx.rotate(side * (0.34 + swing * side));
        ctx.fillStyle = fan.skin;
        ctx.fillRect(-4, -34, 8, 36);
        ctx.strokeRect(-4, -34, 8, 36);
        if (fan.prop < 0.34) {
          ctx.fillStyle = side < 0 ? '#38bdf8' : '#f8fafc';
          ctx.fillRect(-5, -68, 10, 36);
          ctx.strokeRect(-5, -68, 10, 36);
        } else if (night && fan.prop > 0.7 && side > 0) {
          ctx.fillStyle = '#e0f2fe';
          ctx.fillRect(-6, -52, 12, 19);
          ctx.strokeRect(-6, -52, 12, 19);
        }
        ctx.restore();
      }
    }
    // Shoulders and shirt
    ctx.fillStyle = fan.shirt;
    ctx.beginPath();
    ctx.moveTo(-20, 44); ctx.lineTo(-20, -8);
    ctx.quadraticCurveTo(-18, -20, -7, -20);
    ctx.lineTo(7, -20);
    ctx.quadraticCurveTo(18, -20, 20, -8);
    ctx.lineTo(20, 44); ctx.closePath();
    ctx.fill(); ctx.stroke();
    // Head
    ctx.fillStyle = fan.skin;
    ctx.beginPath(); ctx.arc(0, -32, 13, 0, TAU); ctx.fill(); ctx.stroke();
    // Hair or cap
    ctx.fillStyle = fan.style === 3 ? '#0ea5e9' : fan.hair;
    ctx.beginPath();
    if (fan.style === 1) {
      ctx.arc(0, -35, 14.5, Math.PI * 0.86, Math.PI * 2.14);
      ctx.lineTo(14, -20); ctx.lineTo(9, -33); ctx.lineTo(-9, -33); ctx.lineTo(-14, -20);
    } else {
      ctx.arc(0, -34, 14, Math.PI, TAU);
      if (fan.style === 3) ctx.lineTo(20, -33);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (fan.style === 2) { ctx.beginPath(); ctx.arc(0, -50, 6, 0, TAU); ctx.fill(); ctx.stroke(); }
    // Face
    ctx.fillStyle = INK;
    ctx.fillRect(-6, -32, 3, 3.5);
    ctx.fillRect(3, -32, 3, 3.5);
    if (armsUp) { ctx.beginPath(); ctx.ellipse(0, -24.5, 3.6, 2 + beat * 2.4, 0, 0, TAU); ctx.fill(); }
    else ctx.fillRect(-3, -25.5, 6, 2);
    ctx.restore();
  }

  function drawCrowd(ctx, t, hype, phase, phaseIdx, wave, bounds) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, PARAPET_Y + 2);
    ctx.clip();
    for (const fan of CROWD) {
      const waveHeight = wave
        ? fanWaveHeight(fan.x, bounds.left, bounds.right, wave.direction, wave.elapsed, wave.duration)
        : 0;
      drawFan(ctx, fan, t, hype, phaseIdx > 0, waveHeight);
    }
    // Push the crowd back so the fighters stay the brightest thing on the deck
    const haze = ctx.createLinearGradient(0, 440, 0, PARAPET_Y);
    haze.addColorStop(0, phase.crowdShade.replace(/[\d.]+\)$/, '0)'));
    haze.addColorStop(0.45, phase.crowdShade);
    haze.addColorStop(1, phase.crowdShade);
    ctx.fillStyle = haze;
    ctx.fillRect(0, 440, W, PARAPET_Y - 440);
    ctx.restore();
  }

  /* ---------- big screen ---------- */

  function text(ctx, str, x, y, size, color, align = 'center', maxW = 600, font = null) {
    ctx.font = font ? `900 ${size}px ${font}` : SG.Booth.bigFont(ctx, size);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y, maxW);
  }

  function screenHeader(ctx, t, left, right) {
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, SCREEN.w, 30);
    if (Math.floor(t * 1.6) % 2 === 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(18, 15, 5.5, 0, TAU); ctx.fill();
    }
    text(ctx, left, 32, 21, 17, '#ffffff', 'left', 380);
    text(ctx, right, SCREEN.w - 16, 21, 17, '#e0f2fe', 'right', 200);
  }

  function screenBracket(ctx, t, tr) {
    screenHeader(ctx, t, tr ? 'ÇATI KUPASI · BÜYÜK FİNAL' : 'ROOFTOP CUP · GRAND FINAL', tr ? 'BU AKŞAM' : 'TONIGHT');
    const row = (name, x, y, on, align) => {
      text(ctx, name, x, y, 20, on ? '#ffffff' : '#64809f', align, 150);
      ctx.fillStyle = on ? '#38bdf8' : '#29456b';
      ctx.fillRect(align === 'left' ? x : x - 150, y + 8, 150, 3);
    };
    const inFinal = (name) => BRACKET.finalists.includes(name);
    BRACKET.left.forEach((n, i) => row(n, 24, 84 + i * 82, inFinal(n), 'left'));
    BRACKET.right.forEach((n, i) => row(n, SCREEN.w - 24, 84 + i * 82, inFinal(n), 'right'));
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(174, 175); ctx.lineTo(196, 175); ctx.lineTo(196, 134); ctx.lineTo(222, 134);
    ctx.moveTo(SCREEN.w - 174, 93); ctx.lineTo(SCREEN.w - 196, 93); ctx.lineTo(SCREEN.w - 196, 134); ctx.lineTo(SCREEN.w - 222, 134);
    ctx.stroke();
    text(ctx, BRACKET.finalists[0], SCREEN.w / 2, 104, 32, '#ffffff', 'center', 184);
    text(ctx, 'VS', SCREEN.w / 2, 138, 22, '#fde047', 'center', 60);
    text(ctx, BRACKET.finalists[1], SCREEN.w / 2, 174, 32, '#ffffff', 'center', 184);
    text(ctx, tr ? 'ÖN SIRAYA TEK BİLET KALDI' : 'ONE FRONT-ROW PASS LEFT', SCREEN.w / 2, 226, 19, '#7dd3fc', 'center', 560);
  }

  function screenTitle(ctx, t) {
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    for (let x = -200 + ((t * 22) % 100); x < SCREEN.w + 100; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, SCREEN.h); ctx.lineTo(x + 120, 0); ctx.lineTo(x + 158, 0); ctx.lineTo(x + 38, SCREEN.h);
      ctx.closePath(); ctx.fill();
    }
    text(ctx, 'STREET', SCREEN.w / 2, 112, 104, '#ffffff', 'center', 590);
    text(ctx, 'GRUDGE', SCREEN.w / 2, 216, 104, '#38bdf8', 'center', 590);
  }

  function screenLeaders(ctx, t, leaders, tr) {
    screenHeader(ctx, t, tr ? 'BUGÜNÜN EN İYİLERİ' : 'BEST TODAY', tr ? 'SERİ' : 'STREAK');
    leaders.slice(0, 4).forEach((entry, i) => {
      const y = 70 + i * 34;
      const color = i ? '#bae6fd' : '#fde047';
      text(ctx, String(i + 1), 40, y, 26, '#64809f', 'left', 30);
      text(ctx, entry.initials, 90, y, 28, color, 'left', 120);
      text(ctx, Number(entry.score || 0).toLocaleString('en-US'), 400, y, 24, '#64809f', 'right', 200);
      text(ctx, `x${entry.streak}`, SCREEN.w - 40, y, 28, color, 'right', 100);
    });
    const top = leaders[0];
    text(ctx, tr ? `${top.initials} x${top.streak} SERİSİNİ GEÇ` : `BEAT ${top.initials} x${top.streak}`, SCREEN.w / 2, 226, 34, '#ffffff', 'center', 560);
  }

  function screenStory(ctx, t, state, tr) {
    screenHeader(ctx, t, state.story.act, tr ? 'ÇATI KAMERASI' : 'ROOF CAM');
    text(ctx, state.story.headline, SCREEN.w / 2, 96, 33, '#ffffff', 'center', 600);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(SCREEN.w / 2 - 40, 116, 80, 4);
    state.story.banter.forEach((line, i) => {
      text(ctx, line, SCREEN.w / 2, 162 + i * 36, 21, i ? '#bae6fd' : '#fde68a', 'center', 600, FONT_MONO);
    });
  }

  function screenFight(ctx, t, state, tr) {
    screenHeader(ctx, t, tr ? 'ÇATI KAMERASI · CANLI' : 'ROOF CAM · LIVE', state.roundLabel);
    [[state.p1, 0, 1], [state.p2, SCREEN.w, -1]].forEach(([p, edge, dir]) => {
      if (!p) return;
      const hot = p.grudge >= 70;
      const panel = ctx.createLinearGradient(edge, 0, edge + dir * 250, 0);
      panel.addColorStop(0, hot ? 'rgba(239, 68, 68, 0.72)' : 'rgba(14, 165, 233, 0.5)');
      panel.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = panel;
      ctx.fillRect(dir > 0 ? 0 : SCREEN.w - 250, 30, 250, SCREEN.h - 30);
      if (p.sprite) {
        // Close-up: head and shoulders of the real fighter sprite
        const w = p.sprite.naturalWidth || p.sprite.width;
        const h = p.sprite.naturalHeight || p.sprite.height;
        ctx.save();
        ctx.beginPath(); ctx.rect(0, 30, SCREEN.w, SCREEN.h - 72); ctx.clip();
        ctx.translate(edge + dir * 118, 38 + Math.sin(t * 3 + edge) * 2);
        ctx.scale(dir, 1);
        ctx.drawImage(p.sprite, 0, 0, w, h * 0.62, -165, 0, 330, 330 * (h * 0.62) / w);
        ctx.restore();
      }
      ctx.fillStyle = 'rgba(7, 18, 38, 0.72)';
      ctx.fillRect(dir > 0 ? 0 : SCREEN.w - 170, SCREEN.h - 72, 170, 32);
      text(ctx, p.name, edge + dir * 16, SCREEN.h - 48, 25, '#ffffff', dir > 0 ? 'left' : 'right', 144);
    });
    text(ctx, state.shout || 'VS', SCREEN.w / 2, 130, state.shout ? 40 : 58, state.shout ? '#fde047' : '#ffffff', 'center', 210);
    text(ctx, tr ? 'ÖDÜL: A1 KOLTUĞU' : 'PRIZE: SEAT A1', SCREEN.w / 2, 164, 18, '#7dd3fc', 'center', 200);

    ctx.save();
    ctx.beginPath(); ctx.rect(0, SCREEN.h - 40, SCREEN.w, 40); ctx.clip();
    ctx.fillStyle = '#071226';
    ctx.fillRect(0, SCREEN.h - 40, SCREEN.w, 40);
    ctx.font = `900 18px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#bae6fd';
    const ticker = `${state.ticker}   ·   `;
    const len = Math.max(200, ctx.measureText(ticker).width || 200);
    for (let x = -((t * 62) % len); x < SCREEN.w; x += len) ctx.fillText(ticker, x, SCREEN.h - 14);
    ctx.restore();
  }

  function screenKo(ctx, t, state, tr) {
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(0, 0, SCREEN.w, SCREEN.h);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    for (let x = -160 + ((t * 60) % 80); x < SCREEN.w + 80; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, SCREEN.h); ctx.lineTo(x + 110, 0); ctx.lineTo(x + 146, 0); ctx.lineTo(x + 36, SCREEN.h);
      ctx.closePath(); ctx.fill();
    }
    text(ctx, state.koTitle, SCREEN.w / 2, 140, 106, '#ffffff', 'center', 560);
    text(ctx, tr ? `${state.winnerName} KOLTUĞA YAKLAŞTI` : `${state.winnerName} IS CLOSER TO THE SEAT`, SCREEN.w / 2, 198, 26, '#fde047', 'center', 590);
  }

  function drawScreen(ctx, t, state) {
    const tr = state.lang === 'tr';
    ctx.save();
    ctx.translate(SCREEN.x, SCREEN.y);
    ctx.beginPath();
    ctx.rect(0, 0, SCREEN.w, SCREEN.h);
    ctx.clip();
    ctx.fillStyle = linear(ctx, 0, SCREEN.h, ['#0c2146', '#0a1730']);
    ctx.fillRect(0, 0, SCREEN.w, SCREEN.h);
    if (state.view === 'ko') screenKo(ctx, t, state, tr);
    else if (state.view === 'story' && state.story) screenStory(ctx, t, state, tr);
    else if (state.view === 'fight') screenFight(ctx, t, state, tr);
    else if (state.view === 'title') screenTitle(ctx, t);
    else if (state.view === 'leaders' && state.leaders && state.leaders.length) screenLeaders(ctx, t, state.leaders, tr);
    else if (state.view !== 'blank') screenBracket(ctx, t, tr);
    ctx.fillStyle = 'rgba(4, 10, 26, 0.16)';
    for (let y = 0; y < SCREEN.h; y += 4) ctx.fillRect(0, y, SCREEN.w, 1.3);
    ctx.restore();
    ctx.textAlign = 'left';
  }

  /* ---------- scene ---------- */

  function layout(vx, vy, vw, vh, camX, stageW, sx, sy) {
    const scale = Math.max((vw + 4) / W, (vh + 4) / H, 1);
    const drawW = W * scale;
    const raw = vx + vw / 2 - camX + (stageW - drawW) / 2 + sx;
    return {
      scale,
      x: Math.max(vx + vw - drawW, Math.min(vx, raw)),
      y: vy + vh - H * scale + sy
    };
  }

  function visibleCrowdBounds(view) {
    const place = layout(view.x, view.y, view.w, view.h, view.camX, view.stageW, view.shakeX || 0, view.shakeY || 0);
    return {
      left: Math.max(0, (view.x - place.x) / place.scale - 40),
      right: Math.min(W + 20, (view.x + view.w - place.x) / place.scale + 40)
    };
  }

  // The big screen carries the game title, so callers must know when a small window cuts it off.
  function isScreenVisible(vw, vh) {
    const place = layout(0, 0, vw, vh, W / 2, W, 0, 0);
    return place.x + SCREEN.x * place.scale >= 0
      && place.x + (SCREEN.x + SCREEN.w) * place.scale <= vw
      && place.y + SCREEN.y * place.scale >= 0;
  }

  function draw(ctx, view, state) {
    const phaseIdx = Math.max(0, Math.min(PHASES.length - 1, state.phase | 0));
    const phase = PHASES[phaseIdx];
    const t = state.time;
    ensureCache(phaseIdx);
    const place = layout(view.x, view.y, view.w, view.h, view.camX, view.stageW, view.shakeX || 0, view.shakeY || 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(view.x, view.y, view.w, view.h);
    ctx.clip();
    ctx.translate(place.x, place.y);
    ctx.scale(place.scale, place.scale);
    put(ctx, cache.sky, paintSky, phase, BAND.sky);
    const drift = (t * 9) % W;
    put(ctx, cache.drift, paintDrift, phase, BAND.drift, drift);
    put(ctx, cache.drift, paintDrift, phase, BAND.drift, drift - W);
    put(ctx, cache.set, paintSet, phase, BAND.set);
    drawScreen(ctx, t, state);
    drawCrowd(ctx, t, state.hype, phase, phaseIdx, state.crowdWave, visibleCrowdBounds(view));
    put(ctx, cache.deck, paintFloor, phase, BAND.deck);
    ctx.restore();
  }

  SG.Rooftop = Object.freeze({
    FLOOR, W, H, PHASES, BRACKET, CROWD_SIZE: CROWD.length,
    phaseForRound, computeHype, fanWaveHeight, visibleCrowdBounds, fillStoryText, layout, isScreenVisible, draw
  });
})(window.StreetGrudge);
