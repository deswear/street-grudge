import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const Booth = createRequire(import.meta.url)(path.join(ROOT, 'src', 'booth.js'));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const ROOFTOP = 2;

function createWorld({ seed = 'rooftop', mode = 'booth' } = {}) {
  const math = Object.create(Math);
  math.random = Booth.createSeededRandom(seed);
  const sandbox = { Math: math, performance: { now: () => 0 }, console, Date, Number, String, Array, Object, Set, Map, JSON };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.StreetGrudge = {};
  for (const file of ['src/security.js', 'src/booth.js', 'src/config.js', 'src/rooftop.js', 'src/sidefighter.js']) {
    vm.runInNewContext(read(file), sandbox, { filename: file });
  }
  const SG = sandbox.StreetGrudge;
  const noop = () => {};
  const game = {
    mode, viewW: 1280, viewH: 720, keys: Object.create(null), score: 0, comboCount: 0, comboTimer: 0,
    walkedDist: 0, propsSmashed: 0, hitstop: 0, screenFlash: 0, flashColor: null, speedlineTimer: 0,
    pendingOutcome: null, gameOver: false, sfx: new Proxy({}, { get: () => noop }),
    showBanner: noop, showSoundCue: noop, restartAttractDemo: noop,
    scheduleEndDay(outcome) { this.pendingOutcome = outcome; }
  };
  const engine = new SG.SideFighterEngine(game);
  const fighter = (id) => SG.PLAYABLE_ROSTER.find((f) => f.id === id);
  return { SG, game, engine, start: (options) => engine.start(true, fighter('zeynep'), fighter('selin'), options) };
}

function recordingContext() {
  const texts = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get(store, key) {
      if (key === 'fillText') return (text) => texts.push(String(text));
      if (key === 'measureText') return (text) => ({ width: String(text).length * 9 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
      return key in store ? store[key] : () => {};
    },
    set(store, key, value) { store[key] = value; return true; }
  });
  return { ctx, texts };
}

test('Rooftop is the third arena and there is no fourth one', () => {
  const { SG } = createWorld();
  assert.deepEqual(Array.from(SG.ARENAS, (a) => a.id), ['street', 'subway', 'rooftop']);
  assert.equal(SG.Rooftop.FLOOR, ROOFTOP);
});

test('Each round moves the rooftop from golden hour to night', () => {
  const { SG } = createWorld();
  const ids = [1, 2, 3].map((n) => SG.Rooftop.PHASES[SG.Rooftop.phaseForRound(n)].id);
  assert.deepEqual(ids, ['golden', 'dusk', 'night']);
  assert.equal(SG.Rooftop.phaseForRound(99), 2);
  assert.equal(SG.Rooftop.phaseForRound(undefined), 0);
});

test('A match that starts on the rooftop stays there, a street start still ends there', () => {
  const party = createWorld();
  party.start({ mode: 'booth', stageFloor: ROOFTOP, roundsToWin: 2, matchTimeLimit: 35 });
  assert.deepEqual(Array.from(party.engine.roundRotation), [2, 2, 2]);

  const street = createWorld();
  street.start({ mode: 'booth', stageFloor: 1, roundsToWin: 2, matchTimeLimit: 35 });
  assert.deepEqual(Array.from(street.engine.roundRotation), [1, 0, 2]);
});

test('Crowd hype follows the angrier fighter and peaks on a knockout', () => {
  const { computeHype } = createWorld().SG.Rooftop;
  const settle = (a, b) => { let h = 0.2; for (let i = 0; i < 600; i += 1) h = computeHype(a, b, h, 1 / 60); return h; };
  const calm = settle({ grudge: 10 }, { grudge: 10 });
  const angry = settle({ grudge: 10 }, { grudge: 95 });
  assert.ok(angry > calm + 0.4);
  assert.ok(settle({ grudge: 0, ko: true }, { grudge: 0 }) > 0.99);
  assert.ok(Number.isFinite(computeHype(null, null, undefined, 1 / 60)));
});

test('Crowd wave peaks as it reaches a fan and mirrors when direction reverses', () => {
  const { fanWaveHeight } = createWorld().SG.Rooftop;
  const duration = 1.75;
  const left = 360;
  const right = 1440;
  const fanX = 900;
  const pulseHalfWidth = Math.min(0.18, duration * 0.09);
  const arrival = pulseHalfWidth + (duration - 2 * pulseHalfWidth) * (fanX - left) / (right - left);
  const before = fanWaveHeight(fanX, left, right, 1, arrival - duration * 0.1, duration);
  const peak = fanWaveHeight(fanX, left, right, 1, arrival, duration);
  const after = fanWaveHeight(fanX, left, right, 1, arrival + duration * 0.1, duration);

  assert.equal(before, 0);
  assert.equal(peak, 1);
  assert.equal(after, 0);
  assert.equal(
    fanWaveHeight(left + right - fanX, left, right, -1, arrival, duration),
    peak
  );
});

test('Wave reaches and settles at both visible crowd edges for either camera position and direction', () => {
  const { fanWaveHeight, visibleCrowdBounds } = createWorld().SG.Rooftop;
  const duration = 1.75;
  for (const camX of [250, 720, 1190]) {
    const view = { x: 0, y: 0, w: 900, h: 720, camX, stageW: 1440 };
    const bounds = visibleCrowdBounds(view);
    const place = createWorld().SG.Rooftop.layout(0, 0, 900, 720, camX, 1440, 0, 0);
    assert.ok(bounds.left <= Math.max(0, -place.x / place.scale));
    assert.ok(bounds.right >= Math.min(1440, (900 - place.x) / place.scale));
    for (const dir of [-1, 1]) {
      for (const x of [bounds.left, (bounds.left + bounds.right) / 2, bounds.right]) {
        const samples = Array.from({ length: 176 }, (_, i) => fanWaveHeight(x, bounds.left, bounds.right, dir, i / 100, duration));
        assert.ok(Math.max(...samples) > 0.9, `fan ${x} must be reached`);
        assert.equal(samples[0], 0);
        assert.equal(samples[175], 0);
      }
    }
  }
});

test('Rooftop crowd-wave popup copy is localized', () => {
  const { SG } = createWorld();
  assert.equal(SG.I18N.en.airDraft, 'CROWD WAVE!!');
  assert.equal(SG.I18N.tr.airDraft, 'TRİBÜN DALGASI!!');
});

test('Only an active rooftop draft exposes crowd-wave timing, direction, and origin', () => {
  const rooftop = createWorld();
  rooftop.start({ mode: 'booth', stageFloor: ROOFTOP, roundsToWin: 1 });
  rooftop.engine.p1.x = 500;
  rooftop.engine.p2.x = 640;
  rooftop.engine.p1.facing = 1;
  rooftop.engine.p1.grudge = 100;
  rooftop.engine.startSpecial(rooftop.engine.p1);

  assert.deepEqual({ ...rooftop.engine.getRooftopState().crowdWave }, {
    elapsed: 0,
    duration: 1.75,
    direction: 1,
    originX: 452
  });
  rooftop.engine.receiptFreezeTimer = 0;
  rooftop.engine.update(0.2);
  assert.ok(Math.abs(rooftop.engine.getRooftopState().crowdWave.elapsed - 0.2) < 1e-12);

  const subway = createWorld();
  subway.start({ mode: 'booth', stageFloor: 0, roundsToWin: 1 });
  subway.engine.p1.grudge = 100;
  subway.engine.startSpecial(subway.engine.p1);
  assert.equal(subway.engine.stageHazard.kind, 'express');
  assert.equal(subway.engine.getRooftopState().crowdWave, undefined);
});

test('Story lines name the two fighters and leave no placeholder behind', () => {
  const { SG } = createWorld();
  const acts = [...SG.STORY_ACTS, ...SG.ROOFTOP_ACTS, SG.BOSS_ACT];
  for (const act of acts) {
    for (const line of [act.headlineEn, act.headlineTr, ...act.banterEn, ...act.banterTr]) {
      assert.doesNotMatch(SG.Rooftop.fillStoryText(line, 'ZEYNEP', 'SELIN'), /[{}]/);
    }
  }
  assert.equal(SG.getStoryAct(ROOFTOP, 3).id, 'act3-night');
  assert.equal(SG.getStoryAct(ROOFTOP, 1, true).id, 'boss');
});

test('Every big screen view draws, and the leaders view shows the streak to beat', () => {
  const { SG } = createWorld();
  const view = { x: 0, y: 0, w: 1440, h: 810, camX: 720, stageW: 1440 };
  const base = { time: 4, lang: 'en', hype: 0.9, phase: 2 };
  for (const name of ['title', 'bracket', 'blank']) SG.Rooftop.draw(recordingContext().ctx, view, { ...base, view: name });
  const { ctx, texts } = recordingContext();
  SG.Rooftop.draw(ctx, view, { ...base, view: 'leaders', leaders: [{ initials: 'ZEY', streak: 4, score: 9000 }] });
  assert.ok(texts.some((line) => line.includes('ZEY')), texts.join('|'));
  assert.ok(texts.some((line) => /x4/i.test(line)), texts.join('|'));
});

test('The front-row reason index points at the same line in both languages', () => {
  const { SG } = createWorld();
  assert.match(SG.I18N.en.reasons[SG.ROOFTOP_REASON_IDX], /front-row seat/);
  assert.match(SG.I18N.tr.reasons[SG.ROOFTOP_REASON_IDX], /ön sıra/);
});

test('On-screen copy matches the real round length', () => {
  const { SG } = createWorld();
  assert.equal(Booth.BOOTH_ROUND_SEC, 35);
  assert.equal(Booth.BOOTH_ROUNDS_TO_WIN, 2);
  const copy = JSON.stringify(SG.I18N) + read('index.html');
  assert.doesNotMatch(copy, /\b75\s?(s|sn|sec|seconds|saniye)\b/i);
  assert.match(SG.I18N.en.boothMatchSub, /35/);
  assert.match(SG.I18N.tr.boothMatchSub, /35/);
  assert.deepEqual(Object.keys(SG.I18N.en).sort(), Object.keys(SG.I18N.tr).sort());
});

test('The AI tries a banned special once and then stops', () => {
  const { engine, start } = createWorld();
  const draft = Booth.createDraftSession({ seed: 'ban' });
  Booth.applyBan(draft, 1, 'special');
  Booth.applyBan(draft, 2, 'dash');
  start({ mode: 'booth', stageFloor: ROOFTOP, draft: draft.resolved });
  const calls = [];
  engine.startSpecial = () => calls.push('special');
  engine.startAttack = (_, kind) => calls.push(kind);
  engine.p2.superMeter = 0;
  for (let i = 0; i < 4; i += 1) engine.aiSpecial(engine.p2);
  assert.deepEqual(calls, ['special', 'kick', 'kick', 'kick']);
});

test('Victory card hides META without a rate and prints the scan label under the code', () => {
  const calls = [];
  const canvas = {
    getContext: () => ({
      fillRect() {}, strokeRect() {},
      fillText(text, x, y) { calls.push({ text: String(text), y }); },
      measureText: (text) => ({ width: String(text).length * 9 })
    })
  };
  Booth.renderBoothVictoryCard(canvas, {
    winnerInitials: 'ZEY', streak: 1, score: 100, replayUrl: '?mode=booth&lang=en&seed=ROOFTOP',
    bans: [{ id: 'dash', metaPercent: null, matches: 1 }]
  });
  const ban = calls.find((c) => c.text.startsWith('NO DASH'));
  assert.equal(ban.text, 'NO DASH');
  const stamp = calls.find((c) => c.text === 'APPROVED');
  const scan = calls.find((c) => c.text === 'SCAN TO REPLAY');
  assert.ok(scan.y > stamp.y + 200);
});

test('Big lettering uses the plain weight when Impact is installed and bold when it is not', () => {
  const contextWith = (impactWidth) => ({
    font: '',
    measureText() { return { width: this.font.includes('Impact') ? impactWidth : 140 }; }
  });
  const windows = createWorld().SG.Booth;
  assert.match(windows.bigFont(contextWith(96), 40), /^400 40px Impact/);
  const phone = createWorld().SG.Booth;
  assert.match(phone.bigFont(contextWith(140), 40), /^900 40px Impact/);
});

test('A new fight popup replaces the ones it would cover', () => {
  const { engine } = createWorld();
  const words = () => engine.popups.map((pp) => pp.text).join();
  engine.popups = [];
  engine.spawnPopup(590, -196, 'POW!', '#fff', 1, ROOFTOP);
  engine.spawnPopup(590, -206, 'KRAK!!', '#fff', 1.25, ROOFTOP);
  assert.equal(words(), 'KRAK!!');
  engine.spawnPopup(590, -246, 'CROWD WAVE!!', '#fff', 1.18, ROOFTOP);
  engine.spawnPopup(1100, -212, 'BLOCK!', '#fff', 1, ROOFTOP);
  assert.equal(words(), 'KRAK!!,CROWD WAVE!!,BLOCK!');
});
