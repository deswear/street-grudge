'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const Community = require(path.join(ROOT, 'src', 'community.js'));

test('normalizeAccessibilityPrefs clamps bounds and blocks polluted or invalid inputs', () => {
  const valid = Community.normalizeAccessibilityPrefs({
    reducedMotion: true,
    highContrast: true,
    fontScale: 2.2,
    screenReaderAnnouncements: true,
    keyRepeatGuard: false
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.polluted, false);
  assert.deepEqual(valid.prefs, {
    reducedMotion: true,
    highContrast: true,
    fontScale: 1.5,
    screenReaderAnnouncements: true,
    keyRepeatGuard: false
  });

  const lowScale = Community.normalizeAccessibilityPrefs({ fontScale: 0.2 });
  assert.equal(lowScale.prefs.fontScale, 0.85);
  assert.equal(lowScale.prefs.keyRepeatGuard, true);

  const polluted = JSON.parse('{"reducedMotion":true,"__proto__":{"pwn":1}}');
  const blocked = Community.normalizeAccessibilityPrefs(polluted);
  assert.equal(blocked.valid, false);
  assert.equal(blocked.polluted, true);
  assert.equal(blocked.prefs.reducedMotion, false);
  assert.equal(Community.normalizeAccessibilityPrefs(null).valid, false);
});

test('encodeReplayShareCode and decodeReplayShareCode round-trip safely and reject tampering', () => {
  const code = Community.encodeReplayShareCode({
    fighterId: 'Zeynep',
    rivalId: 'boss_tarik',
    mode: 'arcade',
    score: 12450,
    koCount: 6,
    durationSec: 185,
    highlights: ['Perfect Parry <KO>', 'Ultra Super Finish']
  });
  assert.ok(code.startsWith('SG1:'));

  const decoded = Community.decodeReplayShareCode(code);
  assert.equal(decoded.valid, true);
  assert.equal(decoded.error, null);
  assert.deepEqual(decoded.replay, {
    fighterId: 'zeynep',
    rivalId: 'boss_tarik',
    mode: 'arcade',
    score: 12450,
    koCount: 6,
    durationSec: 185,
    highlights: ['Perfect Parry KO', 'Ultra Super Finish']
  });

  // Tamper last checksum hex char
  const last = code.slice(-1) === '0' ? '1' : '0';
  const tampered = code.slice(0, -1) + last;
  const rejected = Community.decodeReplayShareCode(tampered);
  assert.equal(rejected.valid, false);
  assert.equal(rejected.error, 'checksum_mismatch');
  assert.equal(rejected.replay, null);

  assert.equal(Community.decodeReplayShareCode('BAD:abc.12345678').error, 'bad_prefix');
  assert.equal(Community.decodeReplayShareCode('SG1:' + 'A'.repeat(2050)).error, 'invalid_length');
  assert.throws(() => Community.encodeReplayShareCode(null), TypeError);
});

test('evaluateReleaseReadiness scores release gates and reports missing checks', () => {
  const full = Community.evaluateReleaseReadiness({
    cspStrict: true,
    bilingualSynced: true,
    accessibilityReady: true,
    replayVerified: true,
    testsPassing: true
  });
  assert.deepEqual(full, {
    ready: true,
    passedCount: 5,
    totalCount: 5,
    scorePct: 100,
    missing: [],
    badge: 'RELEASE_READY'
  });

  const partial = Community.evaluateReleaseReadiness({
    cspStrict: true,
    bilingualSynced: true,
    accessibilityReady: true,
    replayVerified: false
  });
  assert.equal(partial.ready, false);
  assert.equal(partial.passedCount, 3);
  assert.equal(partial.scorePct, 60);
  assert.equal(partial.badge, 'PARTIAL');
  assert.deepEqual(partial.missing, ['replayVerified', 'testsPassing']);

  const blocked = Community.evaluateReleaseReadiness(null);
  assert.equal(blocked.ready, false);
  assert.equal(blocked.passedCount, 0);
  assert.equal(blocked.badge, 'BLOCKED');
});
