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

function loadEngineSandbox() {
  const sandbox = {
    window: {},
    performance: { now: () => 1000 },
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
  };
  sandbox.window = sandbox;
  for (const rel of ['security.js', 'config.js', 'audio.js', 'world.js', 'fighters.js', 'sidefighter.js']) {
    vm.runInNewContext(read('src', rel), sandbox, { filename: rel });
  }
  return sandbox.StreetGrudge;
}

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
  side.p1.x = 2000;
  side.p2.x = 2055;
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
  side.p1.x = 2000;
  side.p2.x = 2080;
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
  side.p1.x = 2000;
  side.p2.x = 2110;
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
