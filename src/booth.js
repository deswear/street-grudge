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

  const BOOTH_MATCH_DURATION_SEC = 75; // Upper bound for stored knockout times
  const BOOTH_ROUND_SEC = 35;
  const BOOTH_ROUNDS_TO_WIN = 2;
  const BAN_META_MIN_MATCHES = 10;
  const ATTRACT_IDLE_SEC = 15;
  const DRAFT_DEFAULT_DURATION_SEC = 10;
  const LEADERBOARD_KEY_PREFIX = 'street_grudge_booth_lb_';
  const LEADERBOARD_MAX_ENTRIES = 10;
  const LEADERBOARD_MAX_BYTES = 16384;
  const BOOTH_SETTINGS_KEY = 'street_grudge_booth_settings_v1';
  const BAN_META_STORAGE_KEY = 'street_grudge_booth_ban_meta_v1';
  const BAN_META_MAX_COUNT = 1000000;
  const QR_VERSION = 6;
  const QR_SIZE = 17 + QR_VERSION * 4;
  const QR_DATA_CODEWORDS = 136;
  const QR_ECC_CODEWORDS_PER_BLOCK = 18;
  const QR_MAX_BYTES = 134;

  const BAN_POOL = Object.freeze([
    Object.freeze({ id: 'special', labelTr: 'Özel Hareket', labelEn: 'Special Move', hintTr: 'Özel hareketi kilitler', hintEn: 'Blocks signature move' }),
    Object.freeze({ id: 'super', labelTr: 'Ultra Süper', labelEn: 'Ultra Super', hintTr: '%100 Ultra bitiriciyi kilitler', hintEn: 'Locks 100% Ultra finisher' }),
    Object.freeze({ id: 'parry', labelTr: 'Kusursuz Parry', labelEn: 'Perfect Parry', hintTr: '0.22sn karşı sersemletme yok', hintEn: 'No 0.22s counter-stun' }),
    Object.freeze({ id: 'dash', labelTr: 'Atılım (Dash)', labelEn: 'Quick Dash', hintTr: 'Ani atılımı kaldırır', hintEn: 'Removes burst gap-close' }),
    Object.freeze({ id: 'hydrant', labelTr: 'Arena Tehlikesi', labelEn: 'Stage Hazard', hintTr: 'Gayzer / Ekspres / Tribün dalgasını kilitler', hintEn: 'Locks Geyser / Express / Wave' })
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

  function getBoothSpawnPositions(seed, stageWidth = 1440) {
    const width = clampNumber(stageWidth, 1440, 1000, 50000);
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
      // Set while phones are in use: picks stay off the shared screen until both are in
      secret: false,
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
    // Refusing the same move would tell a secret, so then both may lose it
    if (!session.secret && session.bansByActor[otherActor] === cleanId) {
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

  function sanitizeBoothSettings(raw) {
    const settings = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const clean = (value, limit) => typeof value === 'string'
      ? value.replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim().slice(0, limit).trim()
      : '';
    return { eventName: clean(settings.eventName, 28), prizeLine: clean(settings.prizeLine, 40) };
  }

  function readBoothSettings(storage) {
    if (!Security) return sanitizeBoothSettings(null);
    const raw = Security.safeGetItem(storage, BOOTH_SETTINGS_KEY, null);
    return sanitizeBoothSettings(Security.safeJsonParse(raw, null, 4096));
  }

  function writeBoothSettings(storage, settings) {
    return !!Security && Security.safeSetItem(storage, BOOTH_SETTINGS_KEY, JSON.stringify(sanitizeBoothSettings(settings)));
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

  function stepPlayableFighter(roster, currentFighterId, direction, opposingFighterId) {
    const seen = new Set();
    const fighters = Array.isArray(roster)
      ? roster.filter((fighter) => {
        if (!fighter || typeof fighter.id !== 'string' || !fighter.id.trim() || fighter.id === 'boss_tarik' || seen.has(fighter.id)) return false;
        seen.add(fighter.id);
        return true;
      })
      : [];
    if (fighters.length === 0) return null;

    const step = Number(direction) < 0 ? -1 : 1;
    const currentIndex = fighters.findIndex((fighter) => fighter.id === currentFighterId);
    let index = currentIndex >= 0 ? currentIndex : (step > 0 ? -1 : 0);
    for (let count = 0; count < fighters.length; count += 1) {
      index = (index + step + fighters.length) % fighters.length;
      if (fighters[index].id !== opposingFighterId) return fighters[index].id;
    }
    return fighters[currentIndex >= 0 ? currentIndex : 0].id;
  }

  function resolveBoothPair(roster, selectedFighterId, boothState = {}, selectedOpponentFighterId) {
    const fighters = Array.isArray(roster)
      ? roster.filter((fighter) => fighter && typeof fighter.id === 'string' && fighter.id.trim())
      : [];
    if (fighters.length === 0) return [];

    const findFighter = (fighterId) => typeof fighterId === 'string'
      ? fighters.find((fighter) => fighter.id === fighterId) || null
      : null;
    const defaultP1 = findFighter('zeynep') || fighters[0];
    const defaultP2 = findFighter('selin') || fighters.find((fighter) => fighter.id !== defaultP1.id) || defaultP1;
    const selected = findFighter(selectedFighterId);
    const selectedOpponent = findFighter(selectedOpponentFighterId);
    const kingPlayer = boothState && boothState.kingPlayer;

    if (kingPlayer === 1 || kingPlayer === 2) {
      const defaultChampion = kingPlayer === 1 ? defaultP1 : defaultP2;
      const champion = findFighter(boothState.kingFighterId) || defaultChampion;
      const defaultChallenger = kingPlayer === 1 ? defaultP2 : defaultP1;
      const selectedChallenger = kingPlayer === 1 && selectedOpponentFighterId !== undefined
        ? selectedOpponent
        : selected;
      let challenger = selectedChallenger && selectedChallenger.id !== champion.id ? selectedChallenger : defaultChallenger;
      if (!challenger || challenger.id === champion.id) {
        challenger = fighters.find((fighter) => fighter.id !== champion.id) || champion;
      }
      return kingPlayer === 1 ? [champion, challenger] : [challenger, champion];
    }

    const p1 = selected || defaultP1;
    let p2 = selectedOpponent || (p1.id !== defaultP2.id ? defaultP2 : defaultP1);
    if (p2.id === p1.id) p2 = p1.id !== defaultP2.id ? defaultP2 : defaultP1;
    if (p2.id === p1.id) {
      p2 = fighters.find((fighter) => fighter.id !== p1.id) || p1;
    }
    return [p1, p2];
  }

  function createBoothState() {
    return {
      kingPlayer: null,
      kingFighterId: null,
      kingInitials: null,
      kingStreak: 0,
      matchesPlayed: 0,
      dailyLeaderboards: Object.create(null)
    };
  }

  function recordBoothMatch(state, {
    winnerPlayerNum,
    winnerFighterId,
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
        kingFighterId: state.kingFighterId,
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
    state.kingFighterId = typeof winnerFighterId === 'string' && winnerFighterId.trim()
      ? winnerFighterId.trim()
      : null;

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
      kingFighterId: state.kingFighterId,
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

  function clearDailyLeaderboard(storage, dateKey) {
    return !!Security && Security.safeRemoveItem(storage, leaderboardStorageKey(dateKey));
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

  function createEmptyBanMeta() {
    return Object.fromEntries(BAN_POOL.map((ban) => [ban.id, { wins: 0, matches: 0 }]));
  }

  function normalizeBanMeta(raw) {
    const meta = createEmptyBanMeta();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return meta;
    for (const ban of BAN_POOL) {
      const entry = raw[ban.id];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const matches = Math.trunc(clampNumber(entry.matches, 0, 0, BAN_META_MAX_COUNT));
      const wins = Math.min(matches, Math.trunc(clampNumber(entry.wins, 0, 0, BAN_META_MAX_COUNT)));
      meta[ban.id] = { wins, matches };
    }
    return meta;
  }

  function readBanMeta(storage) {
    if (!Security) return createEmptyBanMeta();
    try {
      const raw = Security.safeGetItem(storage, BAN_META_STORAGE_KEY, null);
      if (raw == null || raw === '') return createEmptyBanMeta();
      const parsed = Security.safeJsonParse(String(raw), null, 4096);
      return normalizeBanMeta(parsed);
    } catch (_) {
      return createEmptyBanMeta();
    }
  }

  function writeBanMeta(storage, value) {
    if (!Security) return false;
    try {
      return Security.safeSetItem(storage, BAN_META_STORAGE_KEY, JSON.stringify(normalizeBanMeta(value)));
    } catch (_) {
      return false;
    }
  }

  function recordBanMetaResult(storage, bansByActor, winnerPlayerNum) {
    const meta = readBanMeta(storage);
    const winner = winnerPlayerNum === 1 || winnerPlayerNum === 2 ? winnerPlayerNum : 0;
    if (bansByActor && typeof bansByActor === 'object') {
      for (const actor of [1, 2]) {
        const banId = typeof bansByActor[actor] === 'string' ? bansByActor[actor].toLowerCase() : '';
        if (!VALID_BAN_IDS.has(banId)) continue;
        const entry = meta[banId];
        entry.matches = Math.min(BAN_META_MAX_COUNT, entry.matches + 1);
        if (winner === actor) entry.wins = Math.min(entry.matches, entry.wins + 1);
      }
    }
    writeBanMeta(storage, meta);
    return meta;
  }

  function getBanMetaPercent(meta, banId) {
    const cleanId = typeof banId === 'string' ? banId.toLowerCase() : '';
    if (!VALID_BAN_IDS.has(cleanId) || !meta || typeof meta !== 'object') return null;
    const entry = normalizeBanMeta(meta)[cleanId];
    return entry.matches > 0 ? Math.round((entry.wins / entry.matches) * 100) : null;
  }

  function formatVictoryClock(seconds) {
    const clean = clampNumber(seconds, 0, 0, 3600);
    const whole = Math.floor(clean);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  // Impact is already as heavy as it gets. Asking for 900 makes Windows smear it into a blob,
  // while a device without Impact needs the bold weight of its fallback.
  let bigFontWeight = 0;
  function bigFont(ctx, size) {
    if (!bigFontWeight) {
      ctx.font = '400 40px monospace';
      const plain = ctx.measureText('GRUDGE').width;
      ctx.font = '400 40px Impact, monospace';
      bigFontWeight = Math.abs(ctx.measureText('GRUDGE').width - plain) > 1 ? 400 : 900;
    }
    return `${bigFontWeight} ${size}px Impact, "Arial Black", sans-serif`;
  }

  function formatBanTag(banId) {
    const clean = String(banId || '').trim().toLowerCase();
    if (clean === 'hydrant') return 'STAGE HAZARD';
    return clean.toUpperCase();
  }

  function createBoothVictorySummary({
    winnerPlayerNum = 0,
    durationSec = 0,
    reason = 'ko',
    bans = []
  } = {}) {
    const seconds = Math.round(clampNumber(durationSec, 0, 0, BOOTH_MATCH_DURATION_SEC) * 10) / 10;
    if (winnerPlayerNum !== 1 && winnerPlayerNum !== 2) {
      return `Both forgot why they were mad at ${formatVictoryClock(seconds)}`;
    }
    if (reason === 'timeup') return `P${winnerPlayerNum} held on until the ${formatVictoryClock(seconds)} bell`;
    const firstBan = Array.isArray(bans)
      ? bans.find((ban) => VALID_BAN_IDS.has(String(ban).toLowerCase()))
      : null;
    if (firstBan) return `K.O. with NO ${formatBanTag(firstBan)} in ${seconds.toFixed(1)}s`;
    return `P${winnerPlayerNum} settled the grudge in ${seconds.toFixed(1)}s`;
  }

  function utf8Bytes(value) {
    const text = String(value == null ? '' : value);
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(text));
    const encoded = unescape(encodeURIComponent(text));
    const bytes = [];
    for (let i = 0; i < encoded.length; i += 1) bytes.push(encoded.charCodeAt(i));
    return bytes;
  }

  function createBoothReplayUrl(seed, baseUrl = '') {
    const rawSeed = String(seed == null ? '' : seed);
    const safeSeed = /^[A-Za-z0-9._~-]{1,64}$/.test(rawSeed)
      ? rawSeed
      : `booth-${hashSeed(rawSeed).toString(36)}`;
    const query = `?mode=booth&lang=en&seed=${safeSeed}`;
    const candidate = String(baseUrl == null ? '' : baseUrl).split(/[?#]/, 1)[0];
    const safeBase = /^https?:\/\/[A-Za-z0-9._~:%/-]+$/.test(candidate) ? candidate : '';
    const absolute = `${safeBase}${query}`;
    return utf8Bytes(absolute).length <= QR_MAX_BYTES ? absolute : query;
  }

  function qrGaloisTables() {
    const exp = new Uint8Array(512);
    const log = new Int16Array(256);
    log.fill(-1);
    let value = 1;
    for (let i = 0; i < 255; i += 1) {
      exp[i] = value;
      log[value] = i;
      value <<= 1;
      if (value & 0x100) value ^= 0x11d;
    }
    for (let i = 255; i < exp.length; i += 1) exp[i] = exp[i - 255];
    return { exp, log };
  }

  const QR_GF = qrGaloisTables();

  function qrGfMultiply(left, right) {
    if (left === 0 || right === 0) return 0;
    return QR_GF.exp[QR_GF.log[left] + QR_GF.log[right]];
  }

  function qrReedSolomonGenerator(degree) {
    let polynomial = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(polynomial.length + 1).fill(0);
      for (let j = 0; j < polynomial.length; j += 1) {
        next[j] ^= polynomial[j];
        next[j + 1] ^= qrGfMultiply(polynomial[j], QR_GF.exp[i]);
      }
      polynomial = next;
    }
    return polynomial;
  }

  function qrReedSolomonRemainder(data, degree) {
    const generator = qrReedSolomonGenerator(degree);
    const remainder = data.concat(new Array(degree).fill(0));
    for (let i = 0; i < data.length; i += 1) {
      const factor = remainder[i];
      if (factor === 0) continue;
      for (let j = 0; j < generator.length; j += 1) {
        remainder[i + j] ^= qrGfMultiply(generator[j], factor);
      }
    }
    return remainder.slice(data.length);
  }

  function appendQrBits(bits, value, count) {
    for (let i = count - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  }

  function encodeQrDataCodewords(bytes) {
    const bits = [];
    appendQrBits(bits, 0x4, 4);
    appendQrBits(bits, bytes.length, 8);
    for (const byte of bytes) appendQrBits(bits, byte, 8);
    const capacityBits = QR_DATA_CODEWORDS * 8;
    for (let i = 0; i < Math.min(4, capacityBits - bits.length); i += 1) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let value = 0;
      for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j];
      data.push(value);
    }
    let pad = 0;
    while (data.length < QR_DATA_CODEWORDS) {
      data.push(pad % 2 === 0 ? 0xec : 0x11);
      pad += 1;
    }
    return data;
  }

  function createQrCodewords(bytes) {
    const data = encodeQrDataCodewords(bytes);
    const blockSize = QR_DATA_CODEWORDS / 2;
    const blocks = [data.slice(0, blockSize), data.slice(blockSize)];
    const ecc = blocks.map((block) => qrReedSolomonRemainder(block, QR_ECC_CODEWORDS_PER_BLOCK));
    const codewords = [];
    for (let i = 0; i < blockSize; i += 1) {
      codewords.push(blocks[0][i], blocks[1][i]);
    }
    for (let i = 0; i < QR_ECC_CODEWORDS_PER_BLOCK; i += 1) {
      codewords.push(ecc[0][i], ecc[1][i]);
    }
    return codewords;
  }

  function drawQrFinder(matrix, centerX, centerY) {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const x = centerX + dx;
        const y = centerY + dy;
        if (x < 0 || y < 0 || x >= QR_SIZE || y >= QR_SIZE) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        matrix[y][x] = distance !== 2 && distance !== 4 ? 1 : 0;
      }
    }
  }

  function drawQrAlignment(matrix, centerX, centerY) {
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        matrix[centerY + dy][centerX + dx] = distance !== 1 ? 1 : 0;
      }
    }
  }

  function drawQrFormat(matrix, mask) {
    const data = (1 << 3) | mask;
    let remainder = data;
    for (let i = 0; i < 10; i += 1) {
      remainder = (remainder << 1) ^ (((remainder >>> 9) & 1) * 0x537);
    }
    const format = ((data << 10) | remainder) ^ 0x5412;
    const bit = (index) => (format >>> index) & 1;
    for (let i = 0; i <= 5; i += 1) matrix[i][8] = bit(i);
    matrix[7][8] = bit(6);
    matrix[8][8] = bit(7);
    matrix[8][7] = bit(8);
    for (let i = 9; i < 15; i += 1) matrix[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i += 1) matrix[8][QR_SIZE - 1 - i] = bit(i);
    for (let i = 8; i < 15; i += 1) matrix[QR_SIZE - 15 + i][8] = bit(i);
    matrix[QR_SIZE - 8][8] = 1;
  }

  function qrMaskApplies(mask, row, col) {
    switch (mask) {
      case 0: return (row + col) % 2 === 0;
      case 1: return row % 2 === 0;
      case 2: return col % 3 === 0;
      case 3: return (row + col) % 3 === 0;
      case 4: return (Math.floor(row / 2) + Math.floor(col / 3)) % 2 === 0;
      case 5: return ((row * col) % 2) + ((row * col) % 3) === 0;
      case 6: return (((row * col) % 2) + ((row * col) % 3)) % 2 === 0;
      default: return (((row + col) % 2) + ((row * col) % 3)) % 2 === 0;
    }
  }

  function placeQrData(matrix, bits, mask) {
    let bitIndex = 0;
    for (let right = QR_SIZE - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = ((right + 1) & 2) === 0;
      for (let vert = 0; vert < QR_SIZE; vert += 1) {
        const row = upward ? QR_SIZE - 1 - vert : vert;
        for (let offset = 0; offset < 2; offset += 1) {
          const col = right - offset;
          if (matrix[row][col] !== null) continue;
          let value = bitIndex < bits.length ? bits[bitIndex] : 0;
          bitIndex += 1;
          if (qrMaskApplies(mask, row, col)) value ^= 1;
          matrix[row][col] = value;
        }
      }
    }
  }

  function qrMatrixPenalty(matrix) {
    let penalty = 0;
    const lines = matrix.map((row) => row.slice());
    for (let col = 0; col < QR_SIZE; col += 1) lines.push(matrix.map((row) => row[col]));
    for (const line of lines) {
      let runColor = line[0];
      let runLength = 1;
      for (let i = 1; i <= line.length; i += 1) {
        if (i < line.length && line[i] === runColor) {
          runLength += 1;
        } else {
          if (runLength >= 5) penalty += 3 + runLength - 5;
          runColor = line[i];
          runLength = 1;
        }
      }
      for (let i = 0; i <= line.length - 7; i += 1) {
        if (line[i] === 1 && line[i + 1] === 0 && line[i + 2] === 1 && line[i + 3] === 1 && line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1) {
          const before = i >= 4 && line.slice(i - 4, i).every((cell) => cell === 0);
          const after = i + 11 <= line.length && line.slice(i + 7, i + 11).every((cell) => cell === 0);
          if (before || after) penalty += 40;
        }
      }
    }
    for (let row = 0; row < QR_SIZE - 1; row += 1) {
      for (let col = 0; col < QR_SIZE - 1; col += 1) {
        const cell = matrix[row][col];
        if (cell === matrix[row][col + 1] && cell === matrix[row + 1][col] && cell === matrix[row + 1][col + 1]) penalty += 3;
      }
    }
    let dark = 0;
    for (const row of matrix) for (const cell of row) dark += cell;
    penalty += Math.floor(Math.abs((dark * 100 / (QR_SIZE * QR_SIZE)) - 50) / 5) * 10;
    return penalty;
  }

  function generateQrMatrix(text) {
    const bytes = utf8Bytes(text);
    if (bytes.length > QR_MAX_BYTES) {
      throw new RangeError(`QR version 6-L capacity is ${QR_MAX_BYTES} UTF-8 bytes`);
    }
    const codewords = createQrCodewords(bytes);
    const bits = [];
    for (const byte of codewords) appendQrBits(bits, byte, 8);
    const base = Array.from({ length: QR_SIZE }, () => new Array(QR_SIZE).fill(null));
    drawQrFinder(base, 3, 3);
    drawQrFinder(base, QR_SIZE - 4, 3);
    drawQrFinder(base, 3, QR_SIZE - 4);
    for (let i = 8; i < QR_SIZE - 8; i += 1) {
      if (base[6][i] === null) base[6][i] = i % 2 === 0 ? 1 : 0;
      if (base[i][6] === null) base[i][6] = i % 2 === 0 ? 1 : 0;
    }
    drawQrAlignment(base, QR_SIZE - 7, QR_SIZE - 7);
    drawQrFormat(base, 0);

    let bestMatrix = null;
    let bestPenalty = Infinity;
    for (let mask = 0; mask < 8; mask += 1) {
      const candidate = base.map((row) => row.slice());
      placeQrData(candidate, bits, mask);
      drawQrFormat(candidate, mask);
      const penalty = qrMatrixPenalty(candidate);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestMatrix = candidate;
      }
    }
    return bestMatrix;
  }

  function renderBoothVictoryCard(canvas, card = {}) {
    if (!canvas || typeof canvas.getContext !== 'function') throw new TypeError('A Canvas element is required');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable');
    const width = 760;
    const height = 460;
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.fillRect(0, 0, width, 64);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 22px "Courier New", monospace';
    ctx.fillText('STREET GRUDGE • BOOTH K.O.', 34, 42, 680);

    const eventName = sanitizeBoothSettings({ eventName: card.eventName }).eventName;
    if (eventName) {
      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 14px "Courier New", monospace';
      ctx.fillText(eventName, 34, 61, 420);
    }

    const initials = sanitizeInitials(card.winnerInitials, 'DRW');
    ctx.fillStyle = '#f8fafc';
    ctx.font = bigFont(ctx, 92);
    ctx.fillText(initials, 34, 160, 420);
    ctx.fillStyle = '#fde047';
    ctx.font = '900 22px "Courier New", monospace';
    ctx.fillText(`WINNER-STAYS x${Math.trunc(clampNumber(card.streak, 0, 0, 9999))}`, 36, 200, 420);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px "Courier New", monospace';
    ctx.fillText(`SCORE  ${Math.trunc(clampNumber(card.score, 0, 0, 999999999)).toLocaleString('en-US')}`, 36, 238, 420);

    const bans = Array.isArray(card.bans) ? card.bans.slice(0, 4) : [];
    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 16px "Courier New", monospace';
    ctx.fillText('BANNED MOVES', 36, 286, 420);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 17px "Courier New", monospace';
    bans.forEach((ban, index) => {
      const id = typeof ban === 'string' ? ban : (ban && ban.id);
      if (!VALID_BAN_IDS.has(String(id || '').toLowerCase())) return;
      const percent = ban && typeof ban === 'object' && Number.isFinite(ban.metaPercent)
        ? `${Math.round(clampNumber(ban.metaPercent, 0, 0, 100))}% META`
        : '';
      const sampleSuffix = percent && ban && typeof ban === 'object' && Number.isFinite(ban.matches) && ban.matches > 0
        ? ` (n=${Math.trunc(ban.matches)})`
        : '';
      ctx.fillText(`NO ${formatBanTag(id)}${percent ? `  •  ${percent}` : ''}${sampleSuffix}`, 36, 314 + index * 24, 420);
    });
    const rawGrudge = typeof card.grudgeLine === 'string' ? card.grudgeLine.trim() : '';
    const cleanGrudge = rawGrudge ? rawGrudge.slice(0, 56) : '';
    if (cleanGrudge) {
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 15px "Courier New", monospace';
      ctx.fillText(`RECEIPT: "${cleanGrudge}"`, 36, 386, 430);
    }
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 16px "Courier New", monospace';
    const summary = String(card.summary || 'The grudge is settled.').slice(0, 120);
    ctx.fillText(summary, 36, 414, 430);

    const approved = typeof card.approved === 'boolean' ? card.approved : initials !== 'DRW';
    if (approved) {
      const canTransform = typeof ctx.save === 'function'
        && typeof ctx.translate === 'function'
        && typeof ctx.rotate === 'function';
      if (canTransform) {
        ctx.save();
        ctx.translate(width - 146, 102);
        ctx.rotate(-0.22);
      }
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 4;
      ctx.strokeRect(canTransform ? -76 : (width - 222), canTransform ? -24 : 78, 152, 46);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(canTransform ? -70 : (width - 216), canTransform ? -18 : 84, 140, 34);
      ctx.fillStyle = '#ef4444';
      ctx.font = bigFont(ctx, 24);
      ctx.textAlign = 'center';
      ctx.fillText('APPROVED', canTransform ? 0 : (width - 146), canTransform ? 9 : 111, 134);
      ctx.textAlign = 'left';
      if (canTransform && typeof ctx.restore === 'function') ctx.restore();
    }

    const replayUrl = String(card.replayUrl || '?mode=booth&lang=en&seed=booth');
    const matrix = generateQrMatrix(replayUrl);
    const moduleSize = 5;
    const quiet = 4;
    const qrPixels = (QR_SIZE + quiet * 2) * moduleSize;
    const qrX = width - qrPixels - 32;
    const qrY = 148;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(qrX, qrY, qrPixels, qrPixels);
    ctx.fillStyle = '#0f172a';
    for (let row = 0; row < QR_SIZE; row += 1) {
      for (let col = 0; col < QR_SIZE; col += 1) {
        if (matrix[row][col] === 1) {
          ctx.fillRect(qrX + (col + quiet) * moduleSize, qrY + (row + quiet) * moduleSize, moduleSize, moduleSize);
        }
      }
    }
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '900 15px "Courier New", monospace';
    // Below the code: the APPROVED stamp owns the space above it
    ctx.fillText('SCAN TO REPLAY', qrX + 59, qrY + qrPixels + 22, qrPixels);
    return { width, height, initials, qrMatrix: matrix, replayUrl };
  }

  const Booth = Object.freeze({
    BOOTH_MATCH_DURATION_SEC,
    BOOTH_ROUND_SEC,
    BOOTH_ROUNDS_TO_WIN,
    BAN_META_MIN_MATCHES,
    ATTRACT_IDLE_SEC,
    DRAFT_DEFAULT_DURATION_SEC,
    BAN_META_STORAGE_KEY,
    BOOTH_SETTINGS_KEY,
    QR_MAX_BYTES,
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
    sanitizeBoothSettings,
    readBoothSettings,
    writeBoothSettings,
    normalizeDateKey,
    leaderboardStorageKey,
    stepPlayableFighter,
    resolveBoothPair,
    createBoothState,
    recordBoothMatch,
    readDailyLeaderboard,
    writeDailyLeaderboard,
    clearDailyLeaderboard,
    shouldStartAttractMode,
    createMatchTelemetry,
    recordTelemetryEvent,
    finalizeTelemetry,
    createEmptyBanMeta,
    normalizeBanMeta,
    readBanMeta,
    writeBanMeta,
    recordBanMetaResult,
    getBanMetaPercent,
    formatBanTag,
    bigFont,
    createBoothVictorySummary,
    createBoothReplayUrl,
    generateQrMatrix,
    renderBoothVictoryCard
  });

  if (typeof root !== 'undefined' && root) {
    root.StreetGrudge = root.StreetGrudge || {};
    root.StreetGrudge.Booth = Booth;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Booth;
  }
})(typeof window !== 'undefined' ? window : globalThis);
