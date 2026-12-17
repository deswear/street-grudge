/**
 * Street Grudge — Community Layer: Accessibility Prefs, Portable Replay Share Codes & Release Readiness
 */
(function (root) {
  'use strict';

  const SG = (root.StreetGrudge = root.StreetGrudge || {});

  const REPLAY_PREFIX = 'SG1:';
  const MAX_SHARE_CODE_LEN = 2048;
  const MIN_FONT_SCALE = 0.85;
  const MAX_FONT_SCALE = 1.5;
  const MAX_SCORE = 9999999;
  const MAX_KO_COUNT = 999;
  const MAX_DURATION_SEC = 86400;
  const MAX_HIGHLIGHTS = 8;
  const ID_PATTERN = /^[a-z0-9_-]{1,32}$/i;
  const POLLUTION_KEYS = ['__proto__', 'constructor', 'prototype'];
  const READINESS_KEYS = [
    'cspStrict',
    'bilingualSynced',
    'accessibilityReady',
    'replayVerified',
    'testsPassing'
  ];

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function hasPollutionKeys(obj) {
    if (!obj || typeof obj !== 'object') return false;
    for (let i = 0; i < POLLUTION_KEYS.length; i += 1) {
      if (hasOwn(obj, POLLUTION_KEYS[i])) return true;
    }
    return false;
  }

  function fnv1aHex(str) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < str.length; i += 1) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  }

  function toBase64Url(str) {
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(str, 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    }
    const bytes = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, h) =>
      String.fromCharCode(parseInt(h, 16))
    );
    return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(b64u) {
    const norm = String(b64u).replace(/-/g, '+').replace(/_/g, '/');
    const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
    const b64 = norm + pad;
    if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    const raw = atob(b64);
    let pct = '';
    for (let i = 0; i < raw.length; i += 1) {
      pct += '%' + raw.charCodeAt(i).toString(16).padStart(2, '0');
    }
    return decodeURIComponent(pct);
  }

  function normalizeAccessibilityPrefs(raw) {
    const defaults = {
      reducedMotion: false,
      highContrast: false,
      fontScale: 1,
      screenReaderAnnouncements: false,
      keyRepeatGuard: true
    };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { valid: false, polluted: false, prefs: defaults };
    }
    if (hasPollutionKeys(raw)) {
      return { valid: false, polluted: true, prefs: defaults };
    }

    const rawScale = raw.fontScale;
    const scale =
      typeof rawScale === 'number' && Number.isFinite(rawScale)
        ? Number(Math.max(MIN_FONT_SCALE, Math.min(MAX_FONT_SCALE, rawScale)).toFixed(2))
        : 1;

    return {
      valid: true,
      polluted: false,
      prefs: {
        reducedMotion: raw.reducedMotion === true,
        highContrast: raw.highContrast === true,
        fontScale: scale,
        screenReaderAnnouncements: raw.screenReaderAnnouncements === true,
        keyRepeatGuard: raw.keyRepeatGuard !== false
      }
    };
  }

  function clampBoundedInt(val, fallback, minVal, maxVal) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    const t = Math.trunc(val);
    return Math.max(minVal, Math.min(maxVal, t));
  }

  function sanitizeSafeId(val, fallback) {
    if (typeof val !== 'string') return fallback;
    const trimmed = val.trim().toLowerCase();
    return ID_PATTERN.test(trimmed) ? trimmed : fallback;
  }

  function sanitizeHighlights(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length && out.length < MAX_HIGHLIGHTS; i += 1) {
      if (typeof list[i] !== 'string') continue;
      const cleaned = list[i].replace(/[\r\n\x00-\x1f\x7f<>]/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleaned) out.push(cleaned.slice(0, 64));
    }
    return out;
  }

  function normalizeReplayPayload(replay) {
    if (!replay || typeof replay !== 'object' || Array.isArray(replay) || hasPollutionKeys(replay)) {
      return null;
    }
    return {
      fighterId: sanitizeSafeId(replay.fighterId, 'kerem'),
      rivalId: sanitizeSafeId(replay.rivalId, 'demir'),
      mode: sanitizeSafeId(replay.mode, 'sf1p'),
      score: clampBoundedInt(replay.score, 0, 0, MAX_SCORE),
      koCount: clampBoundedInt(replay.koCount, 0, 0, MAX_KO_COUNT),
      durationSec: clampBoundedInt(replay.durationSec, 0, 0, MAX_DURATION_SEC),
      highlights: sanitizeHighlights(replay.highlights)
    };
  }

  function encodeReplayShareCode(replay) {
    const clean = normalizeReplayPayload(replay);
    if (!clean) {
      throw new TypeError('Invalid replay payload for share encoding');
    }
    const json = JSON.stringify(clean);
    const body = toBase64Url(json);
    const checksum = fnv1aHex(body);
    const code = `${REPLAY_PREFIX}${body}.${checksum}`;
    if (code.length > MAX_SHARE_CODE_LEN) {
      throw new RangeError('Encoded replay share code exceeds size limit');
    }
    return code;
  }

  function decodeReplayShareCode(code) {
    if (typeof code !== 'string') {
      return { valid: false, error: 'non_string', replay: null };
    }
    const trimmed = code.trim();
    if (!trimmed || trimmed.length > MAX_SHARE_CODE_LEN) {
      return { valid: false, error: 'invalid_length', replay: null };
    }
    if (!trimmed.startsWith(REPLAY_PREFIX)) {
      return { valid: false, error: 'bad_prefix', replay: null };
    }

    const rest = trimmed.slice(REPLAY_PREFIX.length);
    const dotIdx = rest.indexOf('.');
    if (dotIdx <= 0 || dotIdx !== rest.lastIndexOf('.')) {
      return { valid: false, error: 'malformed_envelope', replay: null };
    }
    const body = rest.slice(0, dotIdx);
    const sig = rest.slice(dotIdx + 1).toLowerCase();
    if (!/^[a-f0-9]{8}$/.test(sig) || fnv1aHex(body) !== sig) {
      return { valid: false, error: 'checksum_mismatch', replay: null };
    }

    let parsed;
    try {
      parsed = JSON.parse(fromBase64Url(body));
    } catch {
      return { valid: false, error: 'corrupt_json', replay: null };
    }
    const clean = normalizeReplayPayload(parsed);
    if (!clean) {
      return { valid: false, error: 'unsafe_payload', replay: null };
    }
    return { valid: true, error: null, replay: clean };
  }

  function evaluateReleaseReadiness(checks) {
    const src = checks && typeof checks === 'object' && !Array.isArray(checks) && !hasPollutionKeys(checks) ? checks : {};
    const missing = [];
    let passedCount = 0;

    for (let i = 0; i < READINESS_KEYS.length; i += 1) {
      const key = READINESS_KEYS[i];
      if (src[key] === true) {
        passedCount += 1;
      } else {
        missing.push(key);
      }
    }

    const totalCount = READINESS_KEYS.length;
    const scorePct = Math.round((passedCount / totalCount) * 100);
    const ready = missing.length === 0;
    let badge = 'BLOCKED';
    if (ready) {
      badge = 'RELEASE_READY';
    } else if (passedCount >= 3) {
      badge = 'PARTIAL';
    }

    return {
      ready,
      passedCount,
      totalCount,
      scorePct,
      missing,
      badge
    };
  }

  const api = {
    REPLAY_PREFIX,
    MAX_SHARE_CODE_LEN,
    MIN_FONT_SCALE,
    MAX_FONT_SCALE,
    READINESS_KEYS,
    normalizeAccessibilityPrefs,
    encodeReplayShareCode,
    decodeReplayShareCode,
    evaluateReleaseReadiness
  };

  SG.Community = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : {}));
