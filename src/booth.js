/**
 * Street Grudge v3 — Booth Kiosk Loop, 10s Pick/Ban Draft & Match Telemetry
 * Zero external dependencies; works identically in browser and Node.js.
 * Routes all persistence through StreetGrudge.Security (no direct storage calls).
 */
(function (root) {
  'use strict';

  const Security = (typeof module !== 'undefined' && module.exports)
    ? require('./security.js')
    : (root && root.StreetGrudge ? root.StreetGrudge.Security : null);

  const BOOTH_MATCH_DURATION_SEC = 75;
  const ATTRACT_IDLE_SEC = 15;
  const DRAFT_DEFAULT_DURATION_SEC = 10;
  const LEADERBOARD_KEY_PREFIX = 'street_grudge_booth_lb_';
  const LEADERBOARD_MAX_ENTRIES = 10;
  const LEADERBOARD_MAX_BYTES = 16384;

  const BAN_POOL = Object.freeze([
    Object.freeze({ id: 'special', labelTr: 'Özel Hareket', labelEn: 'Special Move' }),
    Object.freeze({ id: 'super', labelTr: 'Ultra Süper', labelEn: 'Ultra Super' }),
    Object.freeze({ id: 'parry', labelTr: 'Kusursuz Parry', labelEn: 'Perfect Parry' }),
    Object.freeze({ id: 'dash', labelTr: 'Atılım (Dash)', labelEn: 'Quick Dash' }),
    Object.freeze({ id: 'hydrant', labelTr: 'Yangın Musluğu', labelEn: 'Hydrant Geyser' })
  ]);

  const VALID_BAN_IDS = new Set(BAN_POOL.map((item) => item.id));
  const DEFAULT_BAN_ORDER = BAN_POOL.map((item) => item.id);

  function hashSeed(seed) {
    const str = String(seed == null ? '' : seed);
    if (!str) return 0;
    let h = 2166136261;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function createSeededRandom(seed) {
    let state = hashSeed(seed) || 0x6d2b79f5;
    return function seededRandom() {
      state = (state + 0x6d2b79f5) | 0;
      let value = state;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getBoothSpawnPositions(seed, stageWidth = 5000) {
    const width = clampNumber(stageWidth, 5000, 1000, 50000);
    const spread = 160 + Math.floor(createSeededRandom(seed)() * 10);
    const center = width / 2;
    return { p1X: center - spread, p2X: center + spread, floor: 1 };
  }

  function pickFallbackBan(seed, offset, excludedId) {
    const base = hashSeed(seed) + offset;
    for (let i = 0; i < DEFAULT_BAN_ORDER.length; i += 1) {
      const candidate = DEFAULT_BAN_ORDER[(base + i) % DEFAULT_BAN_ORDER.length];
      if (candidate !== excludedId) return candidate;
    }
    return DEFAULT_BAN_ORDER[0];
  }

  function createDraftSession({
    durationSec = DRAFT_DEFAULT_DURATION_SEC,
    mode = 'sf2p',
    seed = 'booth'
  } = {}) {
    const cleanDuration = (typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0)
      ? Math.min(durationSec, 60)
      : DRAFT_DEFAULT_DURATION_SEC;
    return {
      mode: mode === 'sf1p' || mode === 'arcade' ? mode : 'sf2p',
      seed: String(seed == null ? 'booth' : seed),
      durationSec: cleanDuration,
      remainingSec: cleanDuration,
      bansByActor: { 1: null, 2: null },
      autoAssigned: { 1: false, 2: false },
      locked: false,
      resolved: null
    };
  }

  function applyBan(session, actorPlayerNum, abilityId) {
    if (!session || session.locked) {
      return { ok: false, reason: 'locked' };
    }
    const actor = actorPlayerNum === 1 ? 1 : actorPlayerNum === 2 ? 2 : 0;
    if (actor === 0) {
      return { ok: false, reason: 'invalid_actor' };
    }
    const cleanId = typeof abilityId === 'string' ? abilityId.trim().toLowerCase() : '';
    if (!VALID_BAN_IDS.has(cleanId)) {
      return { ok: false, reason: 'unknown_ability' };
    }
    if (session.bansByActor[actor] === cleanId) {
      return { ok: false, reason: 'duplicate_ban' };
    }
    const otherActor = actor === 1 ? 2 : 1;
    if (session.bansByActor[otherActor] === cleanId) {
      return { ok: false, reason: 'duplicate_ban' };
    }
    session.bansByActor[actor] = cleanId;
    session.autoAssigned[actor] = false;
    if (session.bansByActor[1] && session.bansByActor[2]) {
      resolveDraft(session);
    }
    return { ok: true, actor, abilityId: cleanId, locked: session.locked };
  }

  function tickDraft(session, dtSec) {
    if (!session || session.locked) return session;
    const step = (typeof dtSec === 'number' && Number.isFinite(dtSec) && dtSec > 0) ? dtSec : 0;
    session.remainingSec = Math.max(0, Math.round((session.remainingSec - step) * 1000) / 1000);
    if (session.remainingSec <= 0) {
      resolveDraft(session);
    }
    return session;
  }

  function resolveDraft(session) {
    if (!session) return null;
    if (session.locked && session.resolved) return session.resolved;

    if (!session.bansByActor[1]) {
      session.bansByActor[1] = pickFallbackBan(session.seed, 0, session.bansByActor[2]);
      session.autoAssigned[1] = true;
    }
    if (!session.bansByActor[2]) {
      session.bansByActor[2] = pickFallbackBan(session.seed, 1, session.bansByActor[1]);
      session.autoAssigned[2] = true;
    }

    session.locked = true;
    session.remainingSec = 0;
    session.resolved = Object.freeze({
      // Actor 1 bans an ability from Player 2; Actor 2 bans an ability from Player 1.
      bannedForPlayer: Object.freeze({
        1: session.bansByActor[2],
        2: session.bansByActor[1]
      }),
      bansByActor: Object.freeze({
        1: session.bansByActor[1],
        2: session.bansByActor[2]
      }),
      autoAssigned: Object.freeze({
        1: session.autoAssigned[1],
        2: session.autoAssigned[2]
      }),
      allBanned: Object.freeze([session.bansByActor[1], session.bansByActor[2]])
    });
    return session.resolved;
  }

  function isAbilityBanned(draftResult, targetPlayerNum, abilityId) {
    if (!draftResult || !draftResult.bannedForPlayer) return false;
    const cleanId = typeof abilityId === 'string' ? abilityId.trim().toLowerCase() : '';
    if (!VALID_BAN_IDS.has(cleanId)) return false;
    const target = targetPlayerNum === 1 ? 1 : targetPlayerNum === 2 ? 2 : 0;
    if (target === 0) return false;
    return draftResult.bannedForPlayer[target] === cleanId;
  }

  function sanitizeInitials(raw, fallback = 'AAA') {
    const cleanFallback = String(fallback || 'AAA')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3) || 'AAA';
    const cleaned = String(raw == null ? '' : raw)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3);
    return cleaned.length > 0 ? cleaned : cleanFallback;
  }

  function normalizeDateKey(dateKey) {
    const raw = String(dateKey == null ? '' : dateKey).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    const d = String(now.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function leaderboardStorageKey(dateKey) {
    return `${LEADERBOARD_KEY_PREFIX}${normalizeDateKey(dateKey)}`;
  }

  function clampNumber(val, fallback, min, max) {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function normalizeLeaderboardEntry(raw, defaultDateKey) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const initials = sanitizeInitials(raw.initials, 'AAA');
    const streak = Math.trunc(clampNumber(raw.streak, 1, 1, 9999));
    const score = Math.trunc(clampNumber(raw.score, 0, 0, 999999999));
    const fastestKoSec = Math.round(clampNumber(raw.fastestKoSec, BOOTH_MATCH_DURATION_SEC, 0.1, BOOTH_MATCH_DURATION_SEC) * 100) / 100;
    const dateKey = normalizeDateKey(raw.dateKey || defaultDateKey);
    return { initials, streak, score, fastestKoSec, dateKey };
  }

  function sortAndTrimLeaderboard(entries) {
    return entries
      .slice()
      .sort((a, b) => {
        if (b.streak !== a.streak) return b.streak - a.streak;
        if (b.score !== a.score) return b.score - a.score;
        return a.fastestKoSec - b.fastestKoSec;
      })
      .slice(0, LEADERBOARD_MAX_ENTRIES);
  }

  function createBoothState() {
    return {
      kingPlayer: null,
      kingInitials: null,
      kingStreak: 0,
      matchesPlayed: 0,
      dailyLeaderboards: Object.create(null)
    };
  }

  function recordBoothMatch(state, {
    winnerPlayerNum,
    winnerInitials,
    score = 0,
    koSec = BOOTH_MATCH_DURATION_SEC,
    dateKey
  } = {}) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('Booth state object is required');
    }
    const day = normalizeDateKey(dateKey);
    const winner = winnerPlayerNum === 1 ? 1 : winnerPlayerNum === 2 ? 2 : 0;
    const initials = sanitizeInitials(winnerInitials, winner === 2 ? 'P2' : 'P1');
    const cleanScore = Math.trunc(clampNumber(score, 0, 0, 999999999));
    const cleanKoSec = Math.round(clampNumber(koSec, BOOTH_MATCH_DURATION_SEC, 0.1, BOOTH_MATCH_DURATION_SEC) * 100) / 100;

    state.matchesPlayed = (state.matchesPlayed || 0) + 1;

    if (winner === 0) {
      return {
        draw: true,
        kingPlayer: state.kingPlayer,
        kingStreak: state.kingStreak,
        leaderboard: state.dailyLeaderboards[day] || []
      };
    }

    if (state.kingPlayer === winner) {
      state.kingStreak += 1;
      state.kingInitials = initials;
    } else {
      state.kingPlayer = winner;
      state.kingInitials = initials;
      state.kingStreak = 1;
    }

    if (!state.dailyLeaderboards[day]) {
      state.dailyLeaderboards[day] = [];
    }

    state.dailyLeaderboards[day].push({
      initials,
      streak: state.kingStreak,
      score: cleanScore,
      fastestKoSec: cleanKoSec,
      dateKey: day
    });

    state.dailyLeaderboards[day] = sortAndTrimLeaderboard(state.dailyLeaderboards[day]);

    return {
      draw: false,
      kingPlayer: state.kingPlayer,
      kingInitials: state.kingInitials,
      kingStreak: state.kingStreak,
      dateKey: day,
      leaderboard: state.dailyLeaderboards[day]
    };
  }

  function readDailyLeaderboard(storage, dateKey) {
    if (!Security) return [];
    const day = normalizeDateKey(dateKey);
    try {
      const raw = Security.safeGetItem(storage, leaderboardStorageKey(day), null);
      if (raw == null || raw === '') return [];
      const parsed = Security.safeJsonParse(String(raw), null, LEADERBOARD_MAX_BYTES);
      if (!Array.isArray(parsed)) return [];
      const clean = [];
      for (let i = 0; i < parsed.length; i += 1) {
        const entry = normalizeLeaderboardEntry(parsed[i], day);
        if (entry && entry.dateKey === day) {
          clean.push(entry);
        }
      }
      return sortAndTrimLeaderboard(clean);
    } catch (_) {
      return [];
    }
  }

  function writeDailyLeaderboard(storage, dateKey, entries) {
    if (!Security) return false;
    const day = normalizeDateKey(dateKey);
    if (!Array.isArray(entries)) return false;
    try {
      const clean = [];
      for (let i = 0; i < entries.length; i += 1) {
        const entry = normalizeLeaderboardEntry(entries[i], day);
        if (entry && entry.dateKey === day) {
          clean.push(entry);
        }
      }
      const trimmed = sortAndTrimLeaderboard(clean);
      return Security.safeSetItem(storage, leaderboardStorageKey(day), JSON.stringify(trimmed));
    } catch (_) {
      return false;
    }
  }

  function shouldStartAttractMode(idleSec, isRunning, isModalOpen) {
    if (isRunning) return false;
    if (isModalOpen) return false;
    const idle = (typeof idleSec === 'number' && Number.isFinite(idleSec)) ? idleSec : 0;
    return idle >= ATTRACT_IDLE_SEC;
  }

  function createMatchTelemetry({
    mode = 'sf2p',
    p1Fighter = 'kerem',
    p2Fighter = 'demir',
    bans = []
  } = {}) {
    return {
      mode: String(mode || 'sf2p'),
      p1Fighter: String(p1Fighter || 'unknown'),
      p2Fighter: String(p2Fighter || 'unknown'),
      bans: Array.isArray(bans) ? bans.map((b) => String(b)).slice(0, 4) : [],
      hits: 0,
      parries: 0,
      bannedAttempts: 0,
      specials: 0,
      durationSec: 0,
      winner: null,
      reason: null,
      finalized: false
    };
  }

  function recordTelemetryEvent(tel, type, payload = {}) {
    if (!tel || tel.finalized) return false;
    const amount = (payload && typeof payload.count === 'number' && Number.isInteger(payload.count) && payload.count > 0)
      ? Math.min(payload.count, 100)
      : 1;
    switch (type) {
      case 'hit':
        tel.hits += amount;
        return true;
      case 'parry':
        tel.parries += amount;
        return true;
      case 'banned_attempt':
        tel.bannedAttempts += amount;
        return true;
      case 'special':
        tel.specials += amount;
        return true;
      default:
        return false;
    }
  }

  function finalizeTelemetry(tel, { winner = null, reason = 'ko', durationSec = 0 } = {}) {
    if (!tel) return null;
    const cleanDuration = Math.round(clampNumber(durationSec, 0, 0, 3600) * 100) / 100;
    tel.winner = winner === 1 || winner === 2 || winner === 0 ? winner : null;
    tel.reason = String(reason || 'ko').slice(0, 32);
    tel.durationSec = cleanDuration;
    tel.finalized = true;
    return {
      mode: tel.mode,
      p1Fighter: tel.p1Fighter,
      p2Fighter: tel.p2Fighter,
      bans: tel.bans.slice(),
      durationSec: tel.durationSec,
      hits: tel.hits,
      parries: tel.parries,
      bannedAttempts: tel.bannedAttempts,
      specials: tel.specials,
      winner: tel.winner,
      reason: tel.reason
    };
  }

  const Booth = Object.freeze({
    BOOTH_MATCH_DURATION_SEC,
    ATTRACT_IDLE_SEC,
    DRAFT_DEFAULT_DURATION_SEC,
    createSeededRandom,
    getBoothSpawnPositions,
    LEADERBOARD_MAX_ENTRIES,
    BAN_POOL,
    createDraftSession,
    applyBan,
    tickDraft,
    resolveDraft,
    isAbilityBanned,
    sanitizeInitials,
    normalizeDateKey,
    leaderboardStorageKey,
    createBoothState,
    recordBoothMatch,
    readDailyLeaderboard,
    writeDailyLeaderboard,
    shouldStartAttractMode,
    createMatchTelemetry,
    recordTelemetryEvent,
    finalizeTelemetry
  });

  if (typeof root !== 'undefined' && root) {
    root.StreetGrudge = root.StreetGrudge || {};
    root.StreetGrudge.Booth = Booth;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Booth;
  }
})(typeof window !== 'undefined' ? window : globalThis);
