'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Booth = require('../src/booth.js');

const ROOT = path.resolve(__dirname, '..');
const FRAME_STEP_SEC = 1 / 60;
const BAN_PAIRS = Object.freeze([
  Object.freeze(['dash', 'parry']),
  Object.freeze(['special', 'super']),
  Object.freeze(['hydrant', 'dash']),
  Object.freeze(['parry', 'special']),
  Object.freeze(['super', 'hydrant']),
  Object.freeze(['dash', 'special']),
  Object.freeze(['parry', 'super']),
  Object.freeze(['special', 'hydrant']),
  Object.freeze(['super', 'dash']),
  Object.freeze(['hydrant', 'parry'])
]);

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function createSimulationContext(seed) {
  const deterministicMath = Object.create(Math);
  deterministicMath.random = Booth.createSeededRandom(seed);
  const sandbox = {
    Math: deterministicMath,
    performance: { now: () => 0 },
    console,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.StreetGrudge = {};

  for (const relativePath of ['src/security.js', 'src/booth.js', 'src/config.js', 'src/sidefighter.js']) {
    vm.runInNewContext(read(relativePath), sandbox, { filename: relativePath });
  }

  const noop = () => {};
  const game = {
    mode: 'booth',
    viewW: 1280,
    viewH: 720,
    keys: Object.create(null),
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    walkedDist: 0,
    propsSmashed: 0,
    hitstop: 0,
    screenFlash: 0,
    flashColor: null,
    speedlineTimer: 0,
    pendingOutcome: null,
    gameOver: false,
    sfx: new Proxy({}, { get: () => noop }),
    showBanner: noop,
    showSoundCue: noop,
    scheduleEndDay(outcome) { this.pendingOutcome = outcome; },
    restartAttractDemo: noop
  };
  const engine = new sandbox.StreetGrudge.SideFighterEngine(game);
  return { engine, game, Booth: sandbox.StreetGrudge.Booth, roster: sandbox.StreetGrudge.PLAYABLE_ROSTER };
}

function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function runBoothTelemetrySimulation(matchCount = 30) {
  const totalMatches = Math.max(1, Math.min(30, Math.trunc(Number(matchCount) || 30)));
  const abilityTotals = Object.fromEntries(Booth.BAN_POOL.map((ban) => [ban.id, { wins: 0, matches: 0 }]));
  const matchResults = [];
  let durationTotal = 0;
  let koMatches = 0;
  let hitTotal = 0;
  let specialTotal = 0;

  for (let matchIndex = 0; matchIndex < totalMatches; matchIndex += 1) {
    const seed = `telemetry-${matchIndex + 1}`;
    const pair = BAN_PAIRS[matchIndex % BAN_PAIRS.length];
    const { engine, game, Booth: SandboxBooth, roster } = createSimulationContext(seed);
    const draft = SandboxBooth.createDraftSession({ seed });
    SandboxBooth.applyBan(draft, 1, pair[0]);
    SandboxBooth.applyBan(draft, 2, pair[1]);
    const p1 = roster.find((fighter) => fighter.id === 'zeynep');
    const p2 = roster.find((fighter) => fighter.id === 'selin');
    const telemetry = SandboxBooth.createMatchTelemetry({
      mode: 'booth',
      p1Fighter: p1.id,
      p2Fighter: p2.id,
      bans: draft.resolved.allBanned
    });

    engine.start(true, p1, p2, {
      mode: 'booth',
      seed,
      draft: draft.resolved,
      attractMode: true,
      telemetry
    });

    const maxFrames = Math.ceil(SandboxBooth.BOOTH_MATCH_DURATION_SEC / FRAME_STEP_SEC);
    for (let frame = 0; frame < maxFrames && !engine.p1.ko && !engine.p2.ko && !game.pendingOutcome; frame += 1) {
      engine.update(FRAME_STEP_SEC);
    }

    const knockedOut = engine.p1.ko || engine.p2.ko;
    const winner = engine.p1.ko ? 2 : (engine.p2.ko ? 1 : (
      engine.p1.hp / engine.p1.maxHp > engine.p2.hp / engine.p2.maxHp + 0.001 ? 1 :
        (engine.p2.hp / engine.p2.maxHp > engine.p1.hp / engine.p1.maxHp + 0.001 ? 2 : 0)
    ));
    const durationSec = roundTo(Math.min(engine.roundTime, SandboxBooth.BOOTH_MATCH_DURATION_SEC));
    const result = SandboxBooth.finalizeTelemetry(telemetry, {
      winner,
      reason: knockedOut ? 'ko' : 'timeup',
      durationSec
    });

    durationTotal += result.durationSec;
    hitTotal += result.hits;
    specialTotal += result.specials;
    if (knockedOut) koMatches += 1;
    for (const actor of [1, 2]) {
      const banId = draft.resolved.bansByActor[actor];
      abilityTotals[banId].matches += 1;
      if (winner === actor) abilityTotals[banId].wins += 1;
    }
    matchResults.push({
      match: matchIndex + 1,
      winner,
      reason: result.reason,
      durationSec: result.durationSec,
      hits: result.hits,
      specials: result.specials,
      bans: Array.from(result.bans)
    });
  }

  const banWinRates = Object.fromEntries(Object.entries(abilityTotals).map(([id, value]) => [id, {
    wins: value.wins,
    matches: value.matches,
    percent: value.matches > 0 ? roundTo(value.wins / value.matches * 100, 1) : null
  }]));
  const summary = {
    matchCount: totalMatches,
    avgDurationSec: roundTo(durationTotal / totalMatches),
    koRate: roundTo(koMatches / totalMatches, 3),
    koMatches,
    averageHits: roundTo(hitTotal / totalMatches, 2),
    averageSpecials: roundTo(specialTotal / totalMatches, 2),
    banWinRates
  };
  return { summary, matches: matchResults };
}

if (require.main === module) {
  const { summary } = runBoothTelemetrySimulation(30);
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

module.exports = { BAN_PAIRS, runBoothTelemetrySimulation };