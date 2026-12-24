/**
 * Street Grudge v3 — Frontend Security & Safe Storage Helpers
 * Zero external dependencies; safe for both browser and Node.js testing.
 */
(function (root) {
  'use strict';

  const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?$/;
  const MAX_DEPTH = 12;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeHexColor(color, fallback = '#111111') {
    if (typeof color === 'string' && HEX_COLOR_RE.test(color.trim())) {
      return color.trim();
    }
    return fallback;
  }

  function stripDangerousKeys(value, depth = 0) {
    if (depth > MAX_DEPTH || value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => stripDangerousKeys(item, depth + 1));
    }
    const clean = Object.create(null);
    for (const key of Object.keys(value)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      clean[key] = stripDangerousKeys(value[key], depth + 1);
    }
    return clean;
  }

  function safeJsonParse(raw, fallback = null, maxBytes = 65536) {
    if (typeof raw !== 'string' || raw.length === 0 || raw.length > maxBytes) {
      return fallback;
    }
    try {
      const parsed = JSON.parse(raw);
      return stripDangerousKeys(parsed, 0);
    } catch (_) {
      return fallback;
    }
  }

  function clampInt(value, fallback = 0, min = 0, max = 999999999) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') {
      return fallback;
    }
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n)) return fallback;
    const i = Math.trunc(n);
    if (i < min) return min;
    if (i > max) return max;
    return i;
  }

  function getSafeStorage() {
    try {
      if (typeof window !== 'undefined') {
        const storage = window.localStorage;
        if (storage) return storage;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function safeGetItem(storage, key, fallback = null) {
    try {
      if (!storage || typeof storage.getItem !== 'function') return fallback;
      const val = storage.getItem(key);
      return val == null ? fallback : val;
    } catch (_) {
      return fallback;
    }
  }

  function safeSetItem(storage, key, value) {
    try {
      if (!storage || typeof storage.setItem !== 'function') return false;
      storage.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  function safeRemoveItem(storage, key) {
    try {
      if (!storage || typeof storage.removeItem !== 'function') return false;
      storage.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  }

  function readBoundedInt(storage, key, fallback = 0, min = 0, max = 999999999) {
    try {
      const raw = safeGetItem(storage, key, null);
      if (raw == null || raw === '') return fallback;
      const trimmed = String(raw).trim();
      if (trimmed.length > 64) return fallback;
      if (trimmed.startsWith('{')) {
        const parsed = safeJsonParse(trimmed, null, 256);
        if (!parsed || typeof parsed !== 'object') return fallback;
        return clampInt(parsed.value, fallback, min, max);
      }
      if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) return fallback;
      return clampInt(trimmed, fallback, min, max);
    } catch (_) {
      return fallback;
    }
  }

  function writeBoundedInt(storage, key, value, min = 0, max = 999999999) {
    try {
      const safe = clampInt(value, min, min, max);
      return safeSetItem(storage, key, String(safe));
    } catch (_) {
      return false;
    }
  }

  /**
   * Safely renders localized text containing only literal `<b>...</b>` emphasis
   * tags (and `&amp;` entities) using DOM nodes + textContent (zero innerHTML).
   */
  function setSafeFormattedText(el, rawText, doc) {
    if (!el) return;
    const ownerDoc = doc || el.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!ownerDoc) return;

    while (el.firstChild) el.removeChild(el.firstChild);

    const text = String(rawText == null ? '' : rawText).replace(/&amp;/g, '&');
    const tokenRe = /<b>([\s\S]*?)<\/b>/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenRe.exec(text)) !== null) {
      if (match.index > lastIndex) {
        el.appendChild(ownerDoc.createTextNode(text.slice(lastIndex, match.index)));
      }
      const b = ownerDoc.createElement('b');
      b.textContent = match[1];
      el.appendChild(b);
      lastIndex = tokenRe.lastIndex;
    }

    if (lastIndex < text.length) {
      el.appendChild(ownerDoc.createTextNode(text.slice(lastIndex)));
    }
  }

  const SETTINGS_KEY = 'street_grudge_settings';
  const ALLOWED_LANGS = new Set(['tr', 'en']);
  const ALLOWED_MODES = new Set(['sf1p', 'sf2p', 'topdown', 'arcade', 'booth']);
  const MAX_QUERY_LENGTH = 512;
  const MAX_SETTINGS_BYTES = 2048;

  function defaultSettings() {
    return { v: 1, lang: 'tr', muted: false, music: true, mode: 'sf1p', fighter: 0 };
  }

  function readLaunchQuery(search) {
    const result = { mode: null, lang: null, debug: false, seed: null };
    if (typeof search !== 'string' || search.length > MAX_QUERY_LENGTH) return result;
    const raw = search.charAt(0) === '?' ? search.slice(1) : search;
    let params;
    try {
      params = new URLSearchParams(raw);
    } catch (_) {
      return result;
    }
    const mode = params.get('mode');
    if (mode === 'booth') result.mode = mode;
    const lang = params.get('lang');
    if (lang === 'tr' || lang === 'en') result.lang = lang;
    result.debug = result.mode === 'booth' && params.get('debug') === '1';
    const seed = params.get('seed');
    if (typeof seed === 'string' && /^[A-Za-z0-9._~-]{1,64}$/.test(seed)) result.seed = seed;
    return result;
  }

  function normalizeSettings(value) {
    const clean = defaultSettings();
    if (!value || typeof value !== 'object' || Array.isArray(value)) return clean;
    if (ALLOWED_LANGS.has(value.lang)) clean.lang = value.lang;
    if (value.muted === true || value.muted === false) clean.muted = value.muted;
    if (value.music === true || value.music === false) clean.music = value.music;
    if (ALLOWED_MODES.has(value.mode)) clean.mode = value.mode;
    if (typeof value.fighter === 'number' && Number.isInteger(value.fighter) && value.fighter >= 0 && value.fighter <= 4) {
      clean.fighter = value.fighter;
    } else if (typeof value.fighter === 'string' && /^[0-4]$/.test(value.fighter)) {
      clean.fighter = Number(value.fighter);
    }
    return clean;
  }

  function readSettings(storage) {
    try {
      const raw = safeGetItem(storage, SETTINGS_KEY, null);
      if (raw == null || raw === '') return defaultSettings();
      const parsed = safeJsonParse(String(raw), null, MAX_SETTINGS_BYTES);
      return normalizeSettings(parsed);
    } catch (_) {
      return defaultSettings();
    }
  }

  function writeSettings(storage, settings) {
    try {
      const clean = normalizeSettings(settings);
      return safeSetItem(storage, SETTINGS_KEY, JSON.stringify(clean));
    } catch (_) {
      return false;
    }
  }

  const Security = Object.freeze({
    DANGEROUS_KEYS,
    SETTINGS_KEY,
    escapeHtml,
    sanitizeHexColor,
    stripDangerousKeys,
    safeJsonParse,
    clampInt,
    getSafeStorage,
    safeGetItem,
    safeSetItem,
    safeRemoveItem,
    readBoundedInt,
    writeBoundedInt,
    setSafeFormattedText,
    readLaunchQuery,
    normalizeSettings,
    readSettings,
    writeSettings
  });

  if (typeof root !== 'undefined' && root) {
    root.StreetGrudge = root.StreetGrudge || {};
    root.StreetGrudge.Security = Security;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Security;
  }
})(typeof window !== 'undefined' ? window : globalThis);
