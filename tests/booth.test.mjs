import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const Booth = require(path.join(ROOT, 'src', 'booth.js'));

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); }
  };
}

test('Pick/Ban draft accepts valid bans, rejects unknown/duplicate IDs, and maps target player', () => {
  const session = Booth.createDraftSession({ durationSec: 10, mode: 'sf2p', seed: 'match-1' });

  assert.equal(Booth.applyBan(session, 1, 'hadouken').ok, false);
  assert.equal(Booth.applyBan(session, 1, 'hadouken').reason, 'unknown_ability');
  assert.equal(Booth.applyBan(session, 3, 'parry').ok, false);
  assert.equal(Booth.applyBan(session, 3, 'parry').reason, 'invalid_actor');

  const r1 = Booth.applyBan(session, 1, 'PARRY');
  assert.equal(r1.ok, true);
  assert.equal(r1.locked, false);

  assert.equal(Booth.applyBan(session, 1, 'parry').reason, 'duplicate_ban');
  assert.equal(Booth.applyBan(session, 2, 'parry').reason, 'duplicate_ban');

  const r2 = Booth.applyBan(session, 2, 'dash');
  assert.equal(r2.ok, true);
  assert.equal(r2.locked, true);

  // After lock, further bans are rejected
  assert.equal(Booth.applyBan(session, 1, 'super').reason, 'locked');

  // Actor 1 banned parry -> Player 2 cannot parry; Actor 2 banned dash -> Player 1 cannot dash
  assert.equal(Booth.isAbilityBanned(session.resolved, 2, 'parry'), true);
  assert.equal(Booth.isAbilityBanned(session.resolved, 1, 'parry'), false);
  assert.equal(Booth.isAbilityBanned(session.resolved, 1, 'dash'), true);
  assert.equal(Booth.isAbilityBanned(session.resolved, 2, 'dash'), false);
});

test('Pick/Ban draft auto-assigns deterministic distinct fallback bans on 10s timeout', () => {
  const s1 = Booth.createDraftSession({ durationSec: 10, seed: 'queue-42' });
  const s2 = Booth.createDraftSession({ durationSec: 10, seed: 'queue-42' });

  Booth.tickDraft(s1, 4.5);
  assert.equal(s1.locked, false);
  assert.equal(s1.remainingSec, 5.5);

  Booth.tickDraft(s1, 5.5);
  assert.equal(s1.locked, true);
  assert.equal(s1.remainingSec, 0);
  assert.equal(s1.resolved.autoAssigned[1], true);
  assert.equal(s1.resolved.autoAssigned[2], true);
  assert.notEqual(s1.resolved.bansByActor[1], s1.resolved.bansByActor[2]);

  const resolved2 = Booth.tickDraft(s2, 12).resolved;
  assert.deepEqual(s1.resolved.allBanned, resolved2.allBanned);
});

test('sanitizeInitials strips XSS/special characters and clamps to 3 uppercase ASCII chars', () => {
  assert.equal(Booth.sanitizeInitials('berke'), 'BER');
  assert.equal(Booth.sanitizeInitials('<script>x'), 'SCR');
  assert.equal(Booth.sanitizeInitials('!@#'), 'AAA');
  assert.equal(Booth.sanitizeInitials('a-9 z'), 'A9Z');
  assert.equal(Booth.sanitizeInitials('', 'P2'), 'P2');
});

test('Winner-stays streak increments on consecutive wins and resets on challenger upset', () => {
  const state = Booth.createBoothState();
  const day = '2026-12-24';

  const m1 = Booth.recordBoothMatch(state, { winnerPlayerNum: 1, winnerInitials: 'brk', score: 1200, koSec: 42.3, dateKey: day });
  assert.equal(m1.kingPlayer, 1);
  assert.equal(m1.kingStreak, 1);

  const m2 = Booth.recordBoothMatch(state, { winnerPlayerNum: 1, winnerInitials: 'brk', score: 2100, koSec: 31.8, dateKey: day });
  assert.equal(m2.kingPlayer, 1);
  assert.equal(m2.kingStreak, 2);

  // Draw preserves current king & streak
  const draw = Booth.recordBoothMatch(state, { winnerPlayerNum: 0, dateKey: day });
  assert.equal(draw.draw, true);
  assert.equal(draw.kingPlayer, 1);
  assert.equal(draw.kingStreak, 2);

  // Challenger upset resets streak to 1
  const m3 = Booth.recordBoothMatch(state, { winnerPlayerNum: 2, winnerInitials: 'c9x', score: 1850, koSec: 25.0, dateKey: day });
  assert.equal(m3.kingPlayer, 2);
  assert.equal(m3.kingStreak, 1);
});

test('Daily leaderboard sorts by streak desc, score desc, fastestKoSec asc, caps at 10, and scopes by date', () => {
  const state = Booth.createBoothState();
  const dayA = '2026-12-24';
  const dayB = '2026-12-25';

  for (let i = 0; i < 12; i += 1) {
    Booth.recordBoothMatch(state, {
      winnerPlayerNum: 1,
      winnerInitials: `A${i}`,
      score: 1000 + i * 100,
      koSec: 60 - i,
      dateKey: dayA
    });
  }
  Booth.recordBoothMatch(state, { winnerPlayerNum: 2, winnerInitials: 'DAY', score: 9999, koSec: 12, dateKey: dayB });

  const lbA = state.dailyLeaderboards[dayA];
  assert.equal(lbA.length, 10);
  assert.equal(lbA[0].streak, 12);
  assert.equal(lbA[0].score, 2100);
  assert.equal(lbA.some((e) => e.initials === 'DAY'), false);

  const storage = createMemoryStorage();
  assert.equal(Booth.writeDailyLeaderboard(storage, dayA, lbA), true);
  const loaded = Booth.readDailyLeaderboard(storage, dayA);
  assert.equal(loaded.length, 10);
  assert.equal(loaded[0].initials, 'A11');
  assert.deepEqual(Booth.readDailyLeaderboard(storage, dayB), []);
});

test('Daily leaderboard storage rejects corrupt, oversized, prototype-polluted, or throwing storage', () => {
  const day = '2026-12-24';
  const key = Booth.leaderboardStorageKey(day);

  const corrupt = createMemoryStorage();
  corrupt.setItem(key, '{not-json');
  assert.deepEqual(Booth.readDailyLeaderboard(corrupt, day), []);

  const polluted = createMemoryStorage();
  polluted.setItem(key, JSON.stringify([
    JSON.parse('{"initials":"<b>x</b>","streak":3,"score":500,"fastestKoSec":20,"dateKey":"2026-12-24","__proto__":{"polluted":true}}')
  ]));
  const parsed = Booth.readDailyLeaderboard(polluted, day);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].initials, 'BXB');
  assert.equal(({}).polluted, undefined);

  const throwing = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('QuotaExceededError'); }
  };
  assert.deepEqual(Booth.readDailyLeaderboard(throwing, day), []);
  assert.equal(Booth.writeDailyLeaderboard(throwing, day, []), false);
  assert.deepEqual(Booth.readDailyLeaderboard(null, day), []);
});

test('shouldStartAttractMode enforces 15s idle threshold and pauses during matches or modals', () => {
  assert.equal(Booth.shouldStartAttractMode(14.9, false, false), false);
  assert.equal(Booth.shouldStartAttractMode(15.0, false, false), true);
  assert.equal(Booth.shouldStartAttractMode(30, true, false), false);
  assert.equal(Booth.shouldStartAttractMode(30, false, true), false);
});

test('Match telemetry tracks events accurately and locks after finalize', () => {
  const tel = Booth.createMatchTelemetry({
    mode: 'sf2p',
    p1Fighter: 'kerem',
    p2Fighter: 'zeynep',
    bans: ['parry', 'dash']
  });

  assert.equal(Booth.recordTelemetryEvent(tel, 'hit', { count: 4 }), true);
  assert.equal(Booth.recordTelemetryEvent(tel, 'parry'), true);
  assert.equal(Booth.recordTelemetryEvent(tel, 'banned_attempt', { count: 2 }), true);
  assert.equal(Booth.recordTelemetryEvent(tel, 'special'), true);
  assert.equal(Booth.recordTelemetryEvent(tel, 'unknown'), false);

  const summary = Booth.finalizeTelemetry(tel, { winner: 1, reason: 'ko', durationSec: 38.456 });
  assert.equal(summary.durationSec, 38.46);
  assert.equal(summary.hits, 4);
  assert.equal(summary.parries, 1);
  assert.equal(summary.bannedAttempts, 2);
  assert.equal(summary.specials, 1);
  assert.equal(summary.winner, 1);
  assert.equal(summary.reason, 'ko');
  assert.deepEqual(summary.bans, ['parry', 'dash']);

  assert.equal(Booth.recordTelemetryEvent(tel, 'hit', { count: 5 }), false);
  assert.equal(tel.hits, 4);
});
