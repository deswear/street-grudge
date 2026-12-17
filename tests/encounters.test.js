'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Encounters = require(path.join(ROOT, 'src', 'encounters.js'));

test('clampWaveLevel clamps negative, zero, non-finite, float, and high overflow waves', () => {
  assert.equal(Encounters.clampWaveLevel(-4), 1);
  assert.equal(Encounters.clampWaveLevel(0), 1);
  assert.equal(Encounters.clampWaveLevel(Number.NaN), 1);
  assert.equal(Encounters.clampWaveLevel(Infinity), 1);
  assert.equal(Encounters.clampWaveLevel('5'), 1);
  assert.equal(Encounters.clampWaveLevel(4.9), 4);
  assert.equal(Encounters.clampWaveLevel(999), 50);
  assert.equal(Encounters.clampWaveLevel(50), 50);
});

test('computeWaveDifficulty scales deterministically across low, mid, high, and extreme tiers with caps', () => {
  const w1 = Encounters.computeWaveDifficulty(1);
  assert.equal(w1.wave, 1);
  assert.equal(w1.hpMult, 1);
  assert.equal(w1.damageMult, 1);
  assert.equal(w1.speedMult, 1);
  assert.equal(w1.riskTier, 'LOW');
  assert.equal(w1.threatIndex, 100);

  const w3 = Encounters.computeWaveDifficulty(3);
  assert.equal(w3.riskTier, 'MEDIUM');
  assert.ok(w3.hpMult > w1.hpMult);

  const w7 = Encounters.computeWaveDifficulty(7);
  assert.equal(w7.riskTier, 'HIGH');

  const w50 = Encounters.computeWaveDifficulty(50);
  assert.equal(w50.riskTier, 'EXTREME');
  assert.equal(w50.hpMult, 3.2);
  assert.equal(w50.damageMult, 2.4);
  assert.equal(w50.speedMult, 1.65);
  assert.equal(w50.aggroRatio, 0.95);
});

test('planEncounterWave produces consistent composition totals, boss every 5 waves, and bounded spawns', () => {
  const wave1 = Encounters.planEncounterWave(1);
  assert.equal(wave1.wave, 1);
  assert.equal(wave1.composition.boss, 0);
  assert.equal(wave1.composition.ranged, 0);
  assert.equal(wave1.composition.heavy, 0);
  assert.equal(wave1.composition.total, wave1.composition.rushers);
  assert.equal(wave1.spawns.length, wave1.composition.total);
  assert.equal(wave1.reward.bossBonus, 0);
  assert.equal(wave1.reward.scoreReward, 272);

  const wave5 = Encounters.planEncounterWave(5);
  assert.equal(wave5.composition.boss, 1);
  assert.equal(wave5.reward.bossBonus, 600);
  const sum5 = wave5.composition.rushers + wave5.composition.ranged + wave5.composition.heavy + wave5.composition.boss;
  assert.equal(wave5.composition.total, sum5);
  assert.equal(wave5.spawns.length, sum5);

  const wave50 = Encounters.planEncounterWave(50, { playerX: -500, playerY: 5000, margin: 64 });
  assert.equal(wave50.composition.total, 18);
  assert.equal(wave50.spawns.length, 18);
  for (const pt of wave50.spawns) {
    assert.ok(pt.x >= 64 && pt.x <= 3000 - 64, `spawn x out of bounds: ${pt.x}`);
    assert.ok(pt.y >= 64 && pt.y <= 2200 - 64, `spawn y out of bounds: ${pt.y}`);
  }
});

test('clampSpawnPoint handles out-of-bounds and non-finite coordinates accurately', () => {
  const inside = Encounters.clampSpawnPoint(500, 700);
  assert.deepEqual(inside, { x: 500, y: 700, clamped: false });

  const outside = Encounters.clampSpawnPoint(-20, 4000, { worldW: 1000, worldH: 800, margin: 50 });
  assert.deepEqual(outside, { x: 50, y: 750, clamped: true });

  const bad = Encounters.clampSpawnPoint(Number.NaN, Infinity, { worldW: 1000, worldH: 800, margin: 40 });
  assert.deepEqual(bad, { x: 40, y: 40, clamped: true });
});

test('summarizeCombatTelemetry aggregates multi-wave combat stats and guards bad records', () => {
  assert.deepEqual(Encounters.summarizeCombatTelemetry([]), {
    waveCount: 0,
    clearedWaves: 0,
    highestWave: 0,
    totalEnemiesSpawned: 0,
    totalEnemiesDefeated: 0,
    defeatRate: 0,
    totalScoreEarned: 0,
    totalDurationSec: 0,
    peakThreatIndex: 0
  });

  const summary = Encounters.summarizeCombatTelemetry([
    null,
    { wave: 1, enemiesSpawned: 3, enemiesDefeated: 3, scoreEarned: 300, durationSec: 18.4, cleared: true },
    { wave: 5, enemiesSpawned: 9, enemiesDefeated: 12, scoreEarned: -50, durationSec: 32.15 }
  ]);

  assert.equal(summary.waveCount, 2);
  assert.equal(summary.clearedWaves, 2);
  assert.equal(summary.highestWave, 5);
  assert.equal(summary.totalEnemiesSpawned, 12);
  assert.equal(summary.totalEnemiesDefeated, 12);
  assert.equal(summary.defeatRate, 1);
  assert.equal(summary.totalScoreEarned, 300);
  assert.equal(summary.totalDurationSec, 50.5);
  assert.equal(summary.peakThreatIndex, Encounters.computeWaveDifficulty(5).threatIndex);
});
