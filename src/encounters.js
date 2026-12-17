/**
 * Street Grudge — Deterministic Arena Encounter Scaling & Combat Wave Telemetry
 */
(function (root) {
  'use strict';

  const SG = (root.StreetGrudge = root.StreetGrudge || {});

  const DEFAULT_WORLD_W = Number.isFinite(SG.WORLD_W) && SG.WORLD_W > 0 ? SG.WORLD_W : 3000;
  const DEFAULT_WORLD_H = Number.isFinite(SG.WORLD_H) && SG.WORLD_H > 0 ? SG.WORLD_H : 2200;
  const MIN_WAVE = 1;
  const MAX_WAVE = 50;
  const MAX_ENEMIES_PER_WAVE = 18;
  const MAX_HP_MULT = 3.2;
  const MAX_DAMAGE_MULT = 2.4;
  const MAX_SPEED_MULT = 1.65;
  const SPAWN_MARGIN = 64;

  function clampWaveLevel(wave) {
    if (typeof wave !== 'number' || !Number.isFinite(wave)) {
      return MIN_WAVE;
    }
    const floored = Math.floor(wave);
    if (floored < MIN_WAVE) return MIN_WAVE;
    if (floored > MAX_WAVE) return MAX_WAVE;
    return floored;
  }

  function clampSpawnPoint(x, y, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const worldW = Number.isFinite(opts.worldW) && opts.worldW > 0 ? opts.worldW : DEFAULT_WORLD_W;
    const worldH = Number.isFinite(opts.worldH) && opts.worldH > 0 ? opts.worldH : DEFAULT_WORLD_H;
    const rawMargin = Number.isFinite(opts.margin) && opts.margin >= 0 ? opts.margin : SPAWN_MARGIN;
    const marginX = Math.min(rawMargin, Math.floor(worldW / 4));
    const marginY = Math.min(rawMargin, Math.floor(worldH / 4));
    const minX = marginX;
    const maxX = Math.max(minX, worldW - marginX);
    const minY = marginY;
    const maxY = Math.max(minY, worldH - marginY);

    const safeX = Number.isFinite(x) ? Math.max(minX, Math.min(maxX, Math.round(x))) : minX;
    const safeY = Number.isFinite(y) ? Math.max(minY, Math.min(maxY, Math.round(y))) : minY;
    return {
      x: safeX,
      y: safeY,
      clamped: safeX !== x || safeY !== y
    };
  }

  function computeWaveDifficulty(rawWave) {
    const wave = clampWaveLevel(rawWave);
    const tierIndex = wave - 1;
    const hpMult = Number(Math.min(MAX_HP_MULT, 1 + tierIndex * 0.14).toFixed(2));
    const damageMult = Number(Math.min(MAX_DAMAGE_MULT, 1 + tierIndex * 0.09).toFixed(2));
    const speedMult = Number(Math.min(MAX_SPEED_MULT, 1 + tierIndex * 0.04).toFixed(2));
    const aggroRatio = Number(Math.min(0.95, 0.45 + tierIndex * 0.03).toFixed(2));

    let riskTier = 'LOW';
    if (wave >= 12) {
      riskTier = 'EXTREME';
    } else if (wave >= 7) {
      riskTier = 'HIGH';
    } else if (wave >= 3) {
      riskTier = 'MEDIUM';
    }

    const threatIndex = Math.round((hpMult * 35 + damageMult * 40 + speedMult * 25) * (1 + tierIndex * 0.04));
    return {
      wave,
      hpMult,
      damageMult,
      speedMult,
      aggroRatio,
      riskTier,
      threatIndex
    };
  }

  function buildWaveComposition(wave) {
    const level = clampWaveLevel(wave);
    const hasBoss = level % 5 === 0;
    const rawTotal = Math.min(MAX_ENEMIES_PER_WAVE, 2 + Math.floor((level * 3) / 2));
    const heavy = level >= 3 ? Math.min(4, Math.floor((level - 1) / 3)) : 0;
    const ranged = level >= 2 ? Math.min(5, Math.floor(level / 2)) : 0;
    const boss = hasBoss ? 1 : 0;
    const rushers = Math.max(1, rawTotal - heavy - ranged - boss);
    const total = rushers + ranged + heavy + boss;
    return {
      rushers,
      ranged,
      heavy,
      boss,
      total
    };
  }

  function generateWaveSpawns(totalCount, wave, options) {
    const count = clampSpawnCount(totalCount);
    const opts = options && typeof options === 'object' ? options : {};
    const worldW = Number.isFinite(opts.worldW) && opts.worldW > 0 ? opts.worldW : DEFAULT_WORLD_W;
    const worldH = Number.isFinite(opts.worldH) && opts.worldH > 0 ? opts.worldH : DEFAULT_WORLD_H;
    const anchorX = Number.isFinite(opts.playerX) ? opts.playerX : Math.round(worldW * 0.25);
    const anchorY = Number.isFinite(opts.playerY) ? opts.playerY : Math.round(worldH * 0.5);
    const level = clampWaveLevel(wave);
    const spawns = [];

    for (let i = 0; i < count; i += 1) {
      const slot = (i + level) % 6;
      const sideSign = i % 2 === 0 ? 1 : -1;
      const ringDist = 280 + ((i * 137 + level * 73) % 760);
      const rawX = anchorX + sideSign * ringDist;
      const laneOffset = ((slot - 2.5) / 3) * (worldH * 0.34);
      const rawY = anchorY + laneOffset;
      const pt = clampSpawnPoint(rawX, rawY, { worldW, worldH, margin: opts.margin });
      spawns.push({ index: i, x: pt.x, y: pt.y, clamped: pt.clamped });
    }
    return spawns;
  }

  function clampSpawnCount(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(MAX_ENEMIES_PER_WAVE, Math.floor(value)));
  }

  function planEncounterWave(rawWave, options) {
    const difficulty = computeWaveDifficulty(rawWave);
    const composition = buildWaveComposition(difficulty.wave);
    const spawns = generateWaveSpawns(composition.total, difficulty.wave, options);
    const baseReward = 250;
    const bossBonus = composition.boss > 0 ? 600 : 0;
    const scoreReward = Math.round(
      baseReward * difficulty.wave * (0.85 + composition.total * 0.08) + bossBonus
    );
    const grudgeBonus = Math.min(35, 8 + Math.floor(difficulty.wave * 1.5));

    return {
      wave: difficulty.wave,
      difficulty,
      composition,
      spawns,
      reward: {
        scoreReward,
        grudgeBonus,
        bossBonus
      }
    };
  }

  function summarizeCombatTelemetry(records) {
    const list = Array.isArray(records) ? records : [];
    let waveCount = 0;
    let clearedWaves = 0;
    let totalEnemiesSpawned = 0;
    let totalEnemiesDefeated = 0;
    let totalScoreEarned = 0;
    let totalDurationSec = 0;
    let peakThreatIndex = 0;
    let highestWave = 0;

    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const wave = clampWaveLevel(entry.wave);
      const plan = computeWaveDifficulty(wave);
      const spawned = clampSpawnCount(Number.isFinite(entry.enemiesSpawned) ? entry.enemiesSpawned : 0);
      const defeatedRaw = clampSpawnCount(Number.isFinite(entry.enemiesDefeated) ? entry.enemiesDefeated : 0);
      const defeated = Math.min(spawned, defeatedRaw);
      const score = Number.isFinite(entry.scoreEarned) && entry.scoreEarned > 0 ? Math.round(entry.scoreEarned) : 0;
      const duration = Number.isFinite(entry.durationSec) && entry.durationSec > 0 ? entry.durationSec : 0;

      waveCount += 1;
      if (entry.cleared === true || (spawned > 0 && defeated === spawned)) {
        clearedWaves += 1;
      }
      totalEnemiesSpawned += spawned;
      totalEnemiesDefeated += defeated;
      totalScoreEarned += score;
      totalDurationSec += duration;
      if (plan.threatIndex > peakThreatIndex) peakThreatIndex = plan.threatIndex;
      if (wave > highestWave) highestWave = wave;
    }

    const defeatRate = totalEnemiesSpawned > 0
      ? Number((totalEnemiesDefeated / totalEnemiesSpawned).toFixed(3))
      : 0;

    return {
      waveCount,
      clearedWaves,
      highestWave,
      totalEnemiesSpawned,
      totalEnemiesDefeated,
      defeatRate,
      totalScoreEarned,
      totalDurationSec: Number(totalDurationSec.toFixed(1)),
      peakThreatIndex
    };
  }

  const api = {
    MIN_WAVE,
    MAX_WAVE,
    MAX_ENEMIES_PER_WAVE,
    SPAWN_MARGIN,
    clampWaveLevel,
    clampSpawnPoint,
    computeWaveDifficulty,
    buildWaveComposition,
    generateWaveSpawns,
    planEncounterWave,
    summarizeCombatTelemetry
  };

  SG.Encounters = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {}));
