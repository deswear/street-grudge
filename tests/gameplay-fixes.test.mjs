import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

function loadEngineSandbox(includeGame = false, globals = {}) {
  const sandbox = {
    window: {},
    performance: { now: () => 1000 },
    addEventListener() {},
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
  };
  Object.assign(sandbox, globals);
  sandbox.window = sandbox;
  for (const rel of ['security.js', 'config.js', 'audio.js', 'world.js', 'fighters.js', 'sidefighter.js']) {
    vm.runInNewContext(read('src', rel), sandbox, { filename: rel });
  }
  if (includeGame) {
    for (const rel of ['booth.js', 'game.js']) vm.runInNewContext(read('src', rel), sandbox, { filename: rel });
  }
  return sandbox.StreetGrudge;
}

test('booth score reset requires a second press within four seconds', () => {
  let now = Date.UTC(2026, 11, 28, 12);
  const timers = new Map();
  let nextTimerId = 1;
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const data = new Map();
  const storage = {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); }
  };
  const button = { textContent: '' };
  const document = { getElementById(id) { return id === 'btnResetBoothScores' ? button : null; } };
  const SG = loadEngineSandbox(true, {
    document,
    Date: TestDate,
    localStorage: storage,
    setTimeout(callback, delay) {
      const id = nextTimerId++;
      timers.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  });
  SG.currentLang = 'en';

  const today = new Date(now).toISOString().slice(0, 10);
  const yesterday = new Date(now - 86400000).toISOString().slice(0, 10);
  const entries = [{ initials: 'AAA', score: 120, streak: 3, fastestKoSec: 12.5 }];
  SG.Booth.writeDailyLeaderboard(storage, today, entries);
  SG.Booth.writeDailyLeaderboard(storage, yesterday, entries);
  SG.Booth.writeBoothSettings(storage, { eventName: 'Local event', prizeLine: 'A prize' });
  storage.setItem('unrelated', 'keep');

  const game = Object.create(SG.StreetGrudgeGame.prototype);
  game.boothState = { dailyLeaderboards: { [today]: entries, [yesterday]: entries } };
  game.boothResetDeadline = 0;
  game.boothResetTimer = null;
  let leaderboardRenders = 0;
  game.renderBoothLeaderboard = () => { leaderboardRenders += 1; };

  game.resetTodayBoothScores();
  const firstTimerId = game.boothResetTimer;
  assert.equal(timers.get(firstTimerId).delay, 4000);
  assert.equal(button.textContent, SG.t('boothConfirmReset'));
  assert.equal(SG.Booth.readDailyLeaderboard(storage, today).length, 1);
  assert.equal(leaderboardRenders, 0);

  now += 4000;
  timers.get(firstTimerId).callback();
  assert.equal(button.textContent, SG.t('boothResetScores'));
  assert.equal(SG.Booth.readDailyLeaderboard(storage, today).length, 1);

  game.resetTodayBoothScores();
  const secondTimerId = game.boothResetTimer;
  assert.equal(button.textContent, SG.t('boothConfirmReset'));
  now += 3999;
  game.resetTodayBoothScores();

  assert.equal(SG.Booth.readDailyLeaderboard(storage, today).length, 0);
  assert.equal(SG.Booth.readDailyLeaderboard(storage, yesterday).length, 1);
  const savedSettings = SG.Booth.readBoothSettings(storage);
  assert.equal(savedSettings.eventName, 'Local event');
  assert.equal(savedSettings.prizeLine, 'A prize');
  assert.equal(storage.getItem('unrelated'), 'keep');
  assert.equal(game.boothState.dailyLeaderboards[today].length, 0);
  assert.equal(leaderboardRenders, 1);
  assert.equal(button.textContent, SG.t('boothResetScores'));
  assert.equal(timers.has(secondTimerId), false);
});

test('active Booth champions cannot change their hidden title pick, and challengers skip the champion fighter', () => {
  const SG = loadEngineSandbox(true);
  const game = Object.create(SG.StreetGrudgeGame.prototype);
  game.mode = 'booth';
  game.boothState = { kingPlayer: 1, kingFighterId: 'zeynep' };
  game.selectedFighterIdx = SG.PLAYABLE_ROSTER.findIndex((fighter) => fighter.id === 'kerem');
  game.titleFighter2Id = 'demir';
  game.renderFighterPicker = () => {};
  game.persistSettings = () => {};
  game.updateHeroFighterLabels = () => {};

  const hiddenSelection = game.selectedFighterIdx;
  assert.equal(game.selectTitleFighter(1, 1), false);
  assert.equal(game.selectedFighterIdx, hiddenSelection);
  assert.equal(game.selectTitleFighter(2, 1), true);
  assert.equal(game.titleFighter2Id, 'kadir');

  game.boothState = { kingPlayer: 2, kingFighterId: 'selin' };
  game.selectedFighterIdx = SG.PLAYABLE_ROSTER.findIndex((fighter) => fighter.id === 'kadir');
  game.titleFighter2Id = 'selin';
  assert.equal(game.selectTitleFighter(2, 1), false);
  assert.equal(game.selectTitleFighter(1, 1), true);
  assert.equal(SG.PLAYABLE_ROSTER[game.selectedFighterIdx].id, 'kerem');
});

test('SideFighterEngine uppercut (W+U), cyclone, shockwave, and triple_flame connect against grounded opponents', () => {
  const SG = loadEngineSandbox();
  const sfxStub = new Proxy({}, { get: () => () => {} });
  const gameStub = {
    keys: Object.create(null),
    viewW: 1280,
    viewH: 720,
    sfx: sfxStub,
    gameOver: false,
    pendingOutcome: null,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    walkedDist: 0,
    propsSmashed: 0,
    hitstop: 0,
    screenFlash: 0,
    flashColor: null,
    speedlineTimer: 0,
    showBanner() {},
    showSoundCue() {},
    endDay() {},
    scheduleEndDay() {},
  };

  const side = new SG.SideFighterEngine(gameStub);

  // 1) Uppercut (W + Special) hits grounded rival within reach
  side.start(false, SG.PLAYABLE_ROSTER[0], SG.RIVAL_ROSTER[0]);
  side.p1.floor = 1;
  side.p2.floor = 1;
  side.p1.x = 680;
  side.p2.x = 735;
  side.p1.facing = 1;
  const hpBeforeUppercut = side.p2.hp;
  gameStub.keys['KeyW'] = true;
  side.startSpecial(side.p1);
  gameStub.keys['KeyW'] = false;
  assert.equal(side.p1.attackType, 'uppercut');
  for (let i = 0; i < 20; i++) side.updateFighter(side.p1, side.p2, 1 / 60);
  assert.ok(side.p2.hp < hpBeforeUppercut, 'grounded rival must take damage from rising uppercut');
  assert.ok(side.p2.knockdown > 0, 'uppercut must knock down rival');

  // 2) Zeynep cyclone special rushes forward instead of whiffing vertical uppercut
  side.start(false, SG.PLAYABLE_ROSTER[2], SG.RIVAL_ROSTER[0]);
  side.p1.floor = 1;
  side.p2.floor = 1;
  side.p1.x = 680;
  side.p2.x = 760;
  side.p1.facing = 1;
  const hpBeforeCyclone = side.p2.hp;
  side.startSpecial(side.p1);
  assert.equal(side.p1.attackType, 'cyclone');
  for (let i = 0; i < 20; i++) side.updateFighter(side.p1, side.p2, 1 / 60);
  assert.ok(side.p2.hp < hpBeforeCyclone, 'Zeynep cyclone special must hit grounded rival');

  // 3) Demir shockwave hits grounded rival and Kadir triple_flame spawns 3 projectiles
  side.start(false, SG.PLAYABLE_ROSTER[1], SG.RIVAL_ROSTER[0]);
  side.p1.floor = 1;
  side.p2.floor = 1;
  side.p1.x = 680;
  side.p2.x = 790;
  side.p1.facing = 1;
  const hpBeforeShock = side.p2.hp;
  side.startSpecial(side.p1);
  assert.equal(side.p1.attackType, 'shockwave');
  for (let i = 0; i < 18; i++) side.updateFighter(side.p1, side.p2, 1 / 60);
  assert.ok(side.p2.hp < hpBeforeShock, 'Demir shockwave special must hit grounded rival');

  side.start(false, SG.PLAYABLE_ROSTER[3], SG.RIVAL_ROSTER[0]);
  side.startSpecial(side.p1);
  assert.equal(side.projectiles.length, 3, 'Kadir triple_flame must launch 3 flame projectiles');
});

test('hitstun prevents Perfect Parry and Guard in SideFighterEngine', () => {
  const SG = loadEngineSandbox();
  const sfxStub = new Proxy({}, { get: () => () => {} });
  const gameStub = {
    keys: { KeyL: true },
    viewW: 1280,
    viewH: 720,
    sfx: sfxStub,
    gameOver: false,
    pendingOutcome: null,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    walkedDist: 0,
    propsSmashed: 0,
    showBanner() {},
    showSoundCue() {},
    endDay() {},
    scheduleEndDay() {},
  };
  const side = new SG.SideFighterEngine(gameStub);
  side.start(false, SG.PLAYABLE_ROSTER[0], SG.RIVAL_ROSTER[0]);
  side.p1.floor = 1;
  side.p2.floor = 1;
  side.p1.hitstun = 0.3;
  side.p1.blocking = true;
  side.p1.parryWindow = 0.2;
  const hpBefore = side.p1.hp;
  side.applyHit(side.p2, side.p1, 'kick');
  assert.ok(hpBefore - side.p1.hp >= 12, 'fighter in hitstun cannot parry or block full hit damage');
});

test('CityWorld ejects entities cleanly from interior of parked_car AABB and SoundEngine skips suspended AudioContext', () => {
  const SG = loadEngineSandbox();
  const world = new SG.CityWorld();
  const car = world.props.find((p) => p.type === 'parked_car');
  assert.ok(car, 'expected parked_car prop in CityWorld');
  const ent = { x: car.x, y: car.y, r: 20 };
  world.resolveCircleCollisions(ent);
  const outsideX = Math.abs(ent.x - car.x) >= car.w / 2 + ent.r - 0.01;
  const outsideY = Math.abs(ent.y - car.y) >= car.h / 2 + ent.r - 0.01;
  assert.ok(outsideX || outsideY, 'entity inside parked_car center must be ejected outside AABB');

  let oscCount = 0;
  const sfx = new SG.SoundEngine();
  sfx.ctx = {
    state: 'suspended',
    currentTime: 0,
    createOscillator() { oscCount++; return {}; },
  };
  sfx.punchSwing();
  assert.equal(oscCount, 0, 'suspended AudioContext must not queue oscillators');
});

test('v3.2 SELİN lightning_blitz, Hydrant Air-Juggle Geyser, and BOSS_RIVAL AMİR TARIK work cleanly', () => {
  const SG = loadEngineSandbox();
  assert.equal(SG.PLAYABLE_ROSTER.length, 5, 'expected 5 playable fighters including SELİN');
  const selin = SG.PLAYABLE_ROSTER[4];
  assert.equal(selin.id, 'selin');
  assert.equal(selin.specialKind, 'lightning_blitz');
  assert.equal(SG.Security.normalizeSettings({ fighter: 4 }).fighter, 4, 'Security must persist fighter index 4 (SELİN)');
  assert.ok(SG.BOSS_RIVAL && SG.BOSS_RIVAL.isBoss && SG.BOSS_RIVAL.maxHp >= 170, 'BOSS_RIVAL AMİR TARIK must be defined');

  const sfxStub = new Proxy({}, { get: () => () => {} });
  const gameStub = {
    keys: Object.create(null),
    viewW: 1280,
    viewH: 720,
    sfx: sfxStub,
    gameOver: false,
    pendingOutcome: null,
    comboCount: 0,
    comboTimer: 0,
    score: 0,
    walkedDist: 0,
    propsSmashed: 0,
    hitstop: 0,
    screenFlash: 0,
    flashColor: null,
    speedlineTimer: 0,
    showBanner() {},
    showSoundCue() {},
    endDay() {},
    scheduleEndDay() {},
  };

  const side = new SG.SideFighterEngine(gameStub);
  side.start(false, selin, SG.BOSS_RIVAL);
  side.roundIntroTimer = 0;
  assert.equal(side.p2.isBoss, true, 'SideFighterEngine must preserve isBoss flag on AMİR TARIK');

  // 1) SELİN lightning_blitz lunges forward, surges Grudge, spawns bolt, and connects melee hit
  side.p1.floor = 1;
  side.p2.floor = 1;
  side.p1.x = 680;
  side.p2.x = 765;
  side.p1.facing = 1;
  side.p1.grudge = 75;
  const bossHpBefore = side.p2.hp;
  side.startSpecial(side.p1);
  assert.equal(side.p1.attackType, 'lightning_blitz');
  assert.equal(side.p1.grudge, 83, 'lightning_blitz must surge Grudge by +8%');
  assert.equal(side.projectiles.length, 1, 'lightning_blitz must spawn a fast lightning bolt');
  for (let i = 0; i < 16; i++) side.updateFighter(side.p1, side.p2, 1 / 60);
  assert.ok(side.p2.hp < bossHpBefore, 'SELİN lightning_blitz must damage Boss rival');

  // 2) Broken Fire Hydrant active geyser launches grounded fighter sky-high (vy = -650)
  const hydrant = side.props.find((p) => p.type === 'hydrant' && p.floor === 1);
  assert.ok(hydrant, 'expected street hydrant on floor 1');
  hydrant.broken = true;
  hydrant.sprayTimer = 10;
  side.p1.x = hydrant.x + 8;
  side.p1.y = 0;
  side.p1.vy = 0;
  side.p1.geyserCd = 0;
  side.p1.grudge = 60;
  side.update(1 / 60);
  assert.ok(side.p1.vy < -500, 'active hydrant geyser must launch grounded fighter upward for air-juggles');
  assert.ok(side.p1.grudge >= 69, 'hydrant geyser soaked-socks fury must increase Grudge');
});

function createMockDomSandbox() {
  const elements = new Map();
  const makeClassList = () => {
    const set = new Set();
    return {
      add(...cls) { cls.forEach((c) => set.add(c)); },
      remove(...cls) { cls.forEach((c) => set.delete(c)); },
      toggle(c, force) {
        const on = force === undefined ? !set.has(c) : !!force;
        if (on) set.add(c); else set.delete(c);
        return on;
      },
      contains(c) { return set.has(c); }
    };
  };
  const ctxStub = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'measureText') return (txt) => ({ width: String(txt).length * 8 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') {
        return () => ({ addColorStop() {} });
      }
      return () => {};
    }
  });

  const makeEl = (tag, id = '') => {
    const listeners = new Map();
    const el = {
      tag,
      id,
      className: '',
      textContent: '',
      style: {},
      dataset: {},
      width: 196,
      height: 144,
      offsetWidth: 100,
      isConnected: true,
      children: [],
      classList: makeClassList(),
      get firstChild() { return this.children[0] || null; },
      appendChild(ch) {
        if (ch && ch.isFragment) {
          this.children.push(...ch.children);
          ch.children = [];
        } else {
          this.children.push(ch);
        }
        return ch;
      },
      append(...nodes) { nodes.forEach((n) => this.appendChild(n)); },
      removeChild(ch) {
        const idx = this.children.indexOf(ch);
        if (idx >= 0) this.children.splice(idx, 1);
      },
      replaceChildren(...nodes) {
        this.children = [];
        nodes.forEach((n) => this.appendChild(n));
      },
      addEventListener(evt, fn) {
        if (!listeners.has(evt)) listeners.set(evt, []);
        listeners.get(evt).push(fn);
      },
      click() {
        const fns = listeners.get('click') || [];
        fns.forEach((fn) => fn({ preventDefault() {} }));
      },
      remove() { this.isConnected = false; },
      contains() { return false; },
      getContext() { return ctxStub; },
      querySelector(sel) {
        if (sel === '.modal-card') {
          if (!this._modalCard) this._modalCard = makeEl('div');
          return this._modalCard;
        }
        return null;
      }
    };
    el.ownerDocument = null;
    return el;
  };

  const doc = {
    hidden: false,
    activeElement: null,
    getElementById(id) {
      if (!elements.has(id)) {
        const el = makeEl('div', id);
        el.ownerDocument = doc;
        elements.set(id, el);
      }
      return elements.get(id);
    },
    createElement(tag) {
      const el = makeEl(tag);
      el.ownerDocument = doc;
      return el;
    },
    createDocumentFragment() {
      return {
        isFragment: true,
        children: [],
        appendChild(ch) { this.children.push(ch); return ch; }
      };
    },
    createTextNode(txt) { return { type: 'text', textContent: String(txt) }; },
    elementFromPoint() { return null; },
    addEventListener() {}
  };

  const sandbox = {
    window: null,
    document: doc,
    location: { search: '' },
    performance: { now: () => 1000 },
    innerWidth: 1280,
    innerHeight: 720,
    devicePixelRatio: 1,
    requestAnimationFrame() { return 1; },
    setTimeout() { return 1; },
    clearTimeout() {},
    addEventListener() {},
    URLSearchParams,
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Set,
    Map,
    JSON
  };
  sandbox.window = sandbox;

  for (const rel of [
    'security.js',
    'config.js',
    'audio.js',
    'world.js',
    'fighters.js',
    'renderer.js',
    'sidefighter.js',
    'game.js'
  ]) {
    vm.runInNewContext(read('src', rel), sandbox, { filename: rel });
  }
  return { SG: sandbox.StreetGrudge, doc };
}

test('v3.3 Security.normalizeSettings allows mode: arcade and rejects invalid modes', () => {
  const SG = loadEngineSandbox();
  const normArcade = SG.Security.normalizeSettings({ lang: 'en', mode: 'arcade', fighter: 4, muted: true, music: false });
  assert.equal(normArcade.mode, 'arcade');
  assert.equal(normArcade.lang, 'en');
  assert.equal(normArcade.fighter, 4);

  const normInvalid = SG.Security.normalizeSettings({ mode: 'arcade_exploit' });
  assert.equal(normInvalid.mode, 'sf1p');
});

test('v3.3 Arcade Ladder 6-stage progression, escalating rivals, Boss AMİR TARIK championship (+5000), and defeat/forgot resets', () => {
  const { SG, doc } = createMockDomSandbox();

  // 1) Verify SG.buildArcadeLadder structure: 5 distinct rivals escalating 0.95x -> 1.12x + Stage 6 Boss AMİR TARIK
  const ladder = SG.buildArcadeLadder();
  assert.equal(ladder.length, 6, 'Arcade Ladder must contain 6 stages');
  const firstFiveIds = ladder.slice(0, 5).map((r) => r.id);
  assert.equal(new Set(firstFiveIds).size, 5, 'Stages 1..5 must pick 5 distinct rivals from RIVAL_ROSTER');
  for (let i = 0; i < 5; i++) {
    assert.equal(ladder[i].arcadeStage, i + 1);
    assert.ok(!ladder[i].isBoss, `Stage ${i + 1} must be a regular street rival`);
    if (i > 0) {
      assert.ok(ladder[i].arcadeScale > ladder[i - 1].arcadeScale, 'rival scale must escalate across stages 1..5');
    }
  }
  assert.equal(ladder[0].arcadeScale, 0.95);
  assert.equal(ladder[4].arcadeScale, 1.12);
  assert.equal(ladder[5].id, 'boss_tarik');
  assert.equal(ladder[5].isBoss, true);
  assert.equal(ladder[5].arcadeStage, 6);

  // 2) Full 6-stage StreetGrudgeGame progression in mode: 'arcade'
  const game = new SG.StreetGrudgeGame();
  doc.getElementById('btnModeArcade').click();
  assert.equal(game.mode, 'arcade');

  game.startNewDay();
  assert.equal(game.arcadeStage, 1);
  assert.equal(doc.getElementById('zoneBadge').textContent, 'TUR 1/6');

  // Verify 6 safe DOM progress badges in #rivalChecklist (`▶` on active stage, `👑` on final boss)
  const checklist = doc.getElementById('rivalChecklist');
  assert.equal(checklist.classList.contains('hidden'), false);
  assert.equal(checklist.children.length, 6);
  assert.ok(checklist.children[0].textContent.startsWith('▶'), 'Stage 1 badge must show active ▶ marker');
  assert.ok(checklist.children[5].textContent.includes('👑'), 'Stage 6 badge must show Boss 👑 crown');

  // Progress through Stages 1..5, preserving cumulative score + adding +750 * stage bonus
  let expectedScore = 0;
  for (let stage = 1; stage <= 5; stage++) {
    assert.equal(game.arcadeStage, stage);
    assert.equal(doc.getElementById('zoneBadge').textContent, `TUR ${stage}/6`);
    assert.equal(game.sideEngine.p2.isBoss, false);
    assert.equal(game.sideEngine.p2.arcadeStage, stage);

    // Simulate combat points + KO victory
    game.score += 200;
    expectedScore += 200 + 750 * stage;
    game.sideEngine.p2.ko = true;
    game.endDay('victory');

    assert.equal(game.score, expectedScore, `Stage ${stage} clear must award +${750 * stage} stage bonus`);
    assert.equal(game.arcadeCanAdvance, true);
    assert.equal(doc.getElementById('statKos').textContent, `${stage} / 6`);
    assert.equal(
      doc.getElementById('btnPlayAgain').textContent,
      `SONRAKİ TUR (TUR ${stage + 1}/6) →`
    );
    assert.ok(checklist.children[stage - 1].textContent.startsWith('✓'), `Cleared stage ${stage} must display ✓`);

    // Click #btnPlayAgain to advance to next stage while keeping cumulative score!
    doc.getElementById('btnPlayAgain').click();
    assert.equal(game.score, expectedScore, 'Advancing to next Arcade stage must preserve tournament score');
    assert.equal(game.running, true);
    assert.equal(game.gameOver, false);
  }

  // 3) Stage 6 Final Boss: AMİR TARIK "MÜHÜR" + +5000 Championship Bonus!
  assert.equal(game.arcadeStage, 6);
  assert.equal(doc.getElementById('zoneBadge').textContent, 'FİNAL 6/6');
  assert.equal(game.sideEngine.p2.isBoss, true);
  assert.equal(game.sideEngine.p2.id, 'boss_tarik');
  assert.ok(checklist.children[5].textContent.includes('▶👑'), 'Active Final Boss badge must display ▶👑');

  // Switch to English mid-final and check EN localization
  game.toggleLang();
  assert.equal(doc.getElementById('zoneBadge').textContent, 'FINAL 6/6');
  game.toggleLang(); // back to TR
  assert.equal(doc.getElementById('zoneBadge').textContent, 'FİNAL 6/6');

  game.score += 400;
  expectedScore += 400 + 5000;
  game.sideEngine.p2.ko = true;
  game.endDay('victory');

  assert.equal(game.score, expectedScore, 'Defeating Final Boss AMİR TARIK must award +5000 Championship Bonus');
  assert.equal(game.arcadeCanAdvance, false);
  assert.equal(doc.getElementById('statKos').textContent, '6 / 6');
  assert.equal(doc.getElementById('endTitle').textContent, '🏆 ARCADE TURNUVA ŞAMPİYONU!');
  assert.ok(
    doc.getElementById('endModal').querySelector('.modal-card').classList.contains('arcade-champ-card'),
    'Champion endModal card must carry golden arcade-champ-card class'
  );
  assert.ok(checklist.children[5].textContent.startsWith('✓👑'), 'Defeated Final Boss badge must display ✓👑');

  // Clicking #btnPlayAgain after winning Championship starts a fresh tournament at Stage 1
  doc.getElementById('btnPlayAgain').click();
  assert.equal(game.arcadeStage, 1);
  assert.equal(game.score, 0);

  // 4) Defeat or Forgot mid-tournament resets streak and restarts from Stage 1
  game.score = 1200;
  game.endDay('victory'); // Clear Stage 1
  doc.getElementById('btnPlayAgain').click(); // Enter Stage 2
  assert.equal(game.arcadeStage, 2);
  game.endDay('defeat');
  assert.equal(game.arcadeCanAdvance, false);
  assert.equal(game.winStreak, 0);
  doc.getElementById('btnPlayAgain').click();
  assert.equal(game.arcadeStage, 1);
  assert.equal(game.score, 0);

  game.score = 900;
  game.endDay('forgot');
  assert.equal(game.arcadeCanAdvance, false);
  assert.equal(game.winStreak, 0);
});


