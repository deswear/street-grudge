import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const Booth = require(path.join(ROOT, 'src', 'booth.js'));
const { runBoothTelemetrySimulation } = require(path.join(ROOT, 'scripts', 'booth-telemetry-sim.js'));
const BOOTH_TEST_ROSTER = [
  { id: 'kerem' },
  { id: 'demir' },
  { id: 'zeynep' },
  { id: 'kadir' },
  { id: 'selin' }
];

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
  // Picks made on phones are secret, so taking the same move must not be refused
  const secret = Object.assign(Booth.createDraftSession(), { secret: true });
  Booth.applyBan(secret, 1, 'parry');
  assert.equal(Booth.applyBan(secret, 2, 'parry').locked, true);
  assert.deepEqual({ ...secret.resolved.bannedForPlayer }, { 1: 'parry', 2: 'parry' });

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

test('booth settings have empty defaults and sanitize untrusted text on read and write', () => {
  const storage = createMemoryStorage();
  assert.deepEqual(Booth.readBoothSettings(storage), { eventName: '', prizeLine: '' });
  assert.deepEqual(Booth.sanitizeBoothSettings({ eventName: `  <b>Hi</b>\u0000\u0085  `, prizeLine: 'x'.repeat(50) }), {
    eventName: '<b>Hi</b>', prizeLine: 'x'.repeat(40)
  });
  assert.equal(Booth.writeBoothSettings(storage, { eventName: ` ${'a'.repeat(40)} `, prizeLine: '  Prize\nline  ' }), true);
  assert.deepEqual(Booth.readBoothSettings(storage), { eventName: 'a'.repeat(28), prizeLine: 'Prizeline' });
  storage.setItem(Booth.BOOTH_SETTINGS_KEY, '{broken');
  assert.deepEqual(Booth.readBoothSettings(storage), { eventName: '', prizeLine: '' });
  storage.setItem(Booth.BOOTH_SETTINGS_KEY, JSON.stringify({ eventName: 123, prizeLine: '<img>' }));
  assert.deepEqual(Booth.readBoothSettings(storage), { eventName: '', prizeLine: '<img>' });
  assert.deepEqual(Booth.readBoothSettings({ getItem() { throw new Error('blocked'); } }), { eventName: '', prizeLine: '' });
  assert.equal(Booth.writeBoothSettings(null, {}), false);
});

test('Ban Meta persists safe per-ability win rates through Security storage', () => {
  const storage = createMemoryStorage();
  const empty = Booth.readBanMeta(storage);
  assert.equal(Booth.getBanMetaPercent(empty, 'dash'), null);

  const after = Booth.recordBanMetaResult(storage, { 1: 'dash', 2: 'parry' }, 2);
  assert.deepEqual(after.dash, { wins: 0, matches: 1 });
  assert.deepEqual(after.parry, { wins: 1, matches: 1 });
  assert.equal(Booth.getBanMetaPercent(after, 'parry'), 100);
  assert.deepEqual(Booth.readBanMeta(storage), after);

  storage.setItem(Booth.BAN_META_STORAGE_KEY, '{"__proto__":{"polluted":true},"dash":{"wins":9,"matches":1}}');
  const sanitized = Booth.readBanMeta(storage);
  assert.equal(Object.hasOwn(sanitized, '__proto__'), false);
  assert.deepEqual(sanitized.dash, { wins: 1, matches: 1 });
});

test('zero-dependency QR matrix encodes replay URLs deterministically within QR version 6-L capacity', () => {
  const replayUrl = Booth.createBoothReplayUrl('finals-42', 'https://deswear.github.io/street-grudge/');
  assert.equal(replayUrl, 'https://deswear.github.io/street-grudge/?mode=booth&lang=en&seed=finals-42');
  const matrix = Booth.generateQrMatrix(replayUrl);
  assert.equal(matrix.length, 41);
  assert.ok(matrix.every((row) => row.length === 41 && row.every((cell) => cell === 0 || cell === 1)));
  assert.deepEqual(matrix[0].slice(0, 7), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(matrix, Booth.generateQrMatrix(replayUrl));
  assert.notDeepEqual(matrix, Booth.generateQrMatrix(`${replayUrl}-other`));
  let firstFormat = 0;
  let secondFormat = 0;
  for (let i = 0; i < 6; i += 1) firstFormat |= matrix[i][8] << i;
  firstFormat |= matrix[7][8] << 6;
  firstFormat |= matrix[8][8] << 7;
  firstFormat |= matrix[8][7] << 8;
  for (let i = 9; i < 15; i += 1) firstFormat |= matrix[8][14 - i] << i;
  for (let i = 0; i < 8; i += 1) secondFormat |= matrix[8][matrix.length - 1 - i] << i;
  for (let i = 8; i < 15; i += 1) secondFormat |= matrix[matrix.length - 15 + i][8] << i;
  assert.equal(firstFormat, secondFormat);
  const rawFormat = firstFormat ^ 0x5412;
  const formatData = rawFormat >>> 10;
  let formatRemainder = formatData;
  for (let i = 0; i < 10; i += 1) {
    formatRemainder = (formatRemainder << 1) ^ (((formatRemainder >>> 9) & 1) * 0x537);
  }
  assert.equal(formatData >>> 3, 1);
  assert.equal(rawFormat & 0x3ff, formatRemainder);
  assert.throws(() => Booth.generateQrMatrix('x'.repeat(135)), /QR version 6-L capacity/);
});

test('Victory Card draws winner, streak, score, Ban Meta and QR onto a local canvas', () => {
  const texts = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return {
        fillRect() {},
        strokeRect() {},
        fillText(text) { texts.push(String(text)); },
        measureText(text) { return { width: String(text).length * 9 }; }
      };
    }
  };
  const result = Booth.renderBoothVictoryCard(canvas, {
    winnerInitials: 'zeynep',
    winnerName: 'ZEYNEP',
    streak: 3,
    score: 12500,
    bans: [{ id: 'dash', metaPercent: 67 }, { id: 'parry', metaPercent: 42 }],
    summary: 'K.O. with NO DASH in 28.4s',
    replayUrl: '?mode=booth&lang=en&seed=card-01'
  });

  assert.equal(canvas.width, 760);
  assert.equal(canvas.height, 460);
  assert.equal(result.qrMatrix.length, 41);
  assert.ok(texts.some((text) => text.includes('ZEY')));
  assert.ok(texts.some((text) => text.includes('x3')));
  assert.ok(texts.some((text) => text.includes('12,500')));
  assert.ok(texts.some((text) => text.includes('NO DASH') && text.includes('67%')));
  assert.ok(texts.some((text) => text.includes('K.O. with NO DASH')));
  assert.ok(texts.some((text) => text.includes('SCAN')));
});

test('Victory Card draws sanitized event text only when supplied and keeps it out of the replay URL', () => {
  const texts = [];
  const ctx = { fillRect() {}, strokeRect() {}, fillText(text) { texts.push(String(text)); }, measureText(text) { return { width: String(text).length * 9 }; } };
  const canvas = { getContext() { return ctx; } };
  const replayUrl = Booth.createBoothReplayUrl('test-seed', 'https://example.test/');
  Booth.renderBoothVictoryCard(canvas, { eventName: '', replayUrl });
  const withoutEvent = texts.slice();
  texts.length = 0;
  const result = Booth.renderBoothVictoryCard(canvas, { eventName: '  <b>Event</b>\u0000  ', replayUrl });
  assert.deepEqual(texts.filter((text) => !withoutEvent.includes(text)), ['<b>Event</b>']);
  assert.equal(result.replayUrl, replayUrl);
  assert.ok(!result.replayUrl.includes('Event'));
});

test('Victory summary chooses deterministic KO and time-up lines', () => {
  assert.equal(
    Booth.createBoothVictorySummary({ winnerPlayerNum: 1, durationSec: 28.4, reason: 'ko', bans: ['dash'] }),
    'K.O. with NO DASH in 28.4s'
  );
  assert.equal(
    Booth.createBoothVictorySummary({ winnerPlayerNum: 2, durationSec: 41, reason: 'timeup' }),
    'P2 held on until the 0:41 bell'
  );
  assert.equal(
    Booth.createBoothVictorySummary({ winnerPlayerNum: 0, durationSec: 35, reason: 'timeup' }),
    'Both forgot why they were mad at 0:35'
  );
});

test('30 deterministic AI-vs-AI Booth matches report duration, KO and ability ban telemetry', (t) => {
  const first = runBoothTelemetrySimulation(30);
  const second = runBoothTelemetrySimulation(30);
  assert.deepEqual(first, second);
  assert.equal(first.matches.length, 30);
  assert.equal(first.summary.matchCount, 30);
  assert.ok(first.summary.avgDurationSec > 0 && first.summary.avgDurationSec <= Booth.BOOTH_MATCH_DURATION_SEC);
  assert.ok(first.summary.avgDurationSec > 5.67, 'Booth balance must improve on the measured 5.67s baseline duration');
  assert.ok(first.summary.koRate >= 0 && first.summary.koRate <= 1);
  assert.equal(Object.keys(first.summary.banWinRates).length, Booth.BAN_POOL.length);
  assert.ok(first.matches.every((match) => match.hits >= 0 && match.durationSec > 0));
  t.diagnostic(JSON.stringify(first.summary));
});

test('Booth pair resolver uses selected fighter with distinct defaults and preserves champions in either slot', () => {
  const [kerem, demir, zeynep, , selin] = BOOTH_TEST_ROSTER;
  const emptyState = Booth.createBoothState();

  assert.deepEqual(Booth.resolveBoothPair(BOOTH_TEST_ROSTER, null, emptyState), [zeynep, selin]);
  assert.deepEqual(Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'kerem', emptyState), [kerem, selin]);
  assert.deepEqual(Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'selin', emptyState), [selin, zeynep]);
  assert.deepEqual(Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'unknown', emptyState), [zeynep, selin]);
  assert.deepEqual(Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'demir', emptyState, 'kerem'), [demir, kerem]);

  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'demir', { kingPlayer: 1, kingFighterId: 'zeynep' }),
    [zeynep, demir]
  );
  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'kerem', { kingPlayer: 1, kingFighterId: 'zeynep' }, 'kadir'),
    [zeynep, BOOTH_TEST_ROSTER[3]]
  );
  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'kerem', { kingPlayer: 2, kingFighterId: 'selin' }),
    [kerem, selin]
  );
  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'demir', { kingPlayer: 2, kingFighterId: 'selin' }, 'kerem'),
    [demir, selin]
  );
  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'zeynep', { kingPlayer: 1, kingFighterId: 'zeynep' }),
    [zeynep, selin]
  );
  assert.deepEqual(
    Booth.resolveBoothPair(BOOTH_TEST_ROSTER, 'selin', { kingPlayer: 2, kingFighterId: 'selin' }),
    [zeynep, selin]
  );
});

test('Title fighter selection wraps in both directions and skips the fighter held by the opponent', () => {
  assert.equal(Booth.stepPlayableFighter(BOOTH_TEST_ROSTER, 'kerem', -1, 'demir'), 'selin');
  assert.equal(Booth.stepPlayableFighter(BOOTH_TEST_ROSTER, 'selin', 1, 'demir'), 'kerem');
  assert.equal(Booth.stepPlayableFighter(BOOTH_TEST_ROSTER, 'kerem', 1, 'demir'), 'zeynep');
  assert.equal(Booth.stepPlayableFighter(BOOTH_TEST_ROSTER, 'zeynep', -1, 'demir'), 'kerem');
});

test('Title fighter selection stays within the playable roster and never offers the boss', () => {
  const rosterWithBoss = [...BOOTH_TEST_ROSTER, { id: 'boss_tarik' }];

  for (const fighter of BOOTH_TEST_ROSTER) {
    const nextFighterId = Booth.stepPlayableFighter(rosterWithBoss, fighter.id, 1, null);
    assert.ok(BOOTH_TEST_ROSTER.some((candidate) => candidate.id === nextFighterId));
    assert.notEqual(nextFighterId, 'boss_tarik');
  }
});

test('Booth winner transitions retain the champion fighter on draws and replace it on an upset', () => {
  const state = Booth.createBoothState();

  const firstWin = Booth.recordBoothMatch(state, {
    winnerPlayerNum: 1,
    winnerInitials: 'ZNP',
    winnerFighterId: 'zeynep',
    dateKey: '2026-12-24'
  });
  assert.equal(firstWin.kingFighterId, 'zeynep');

  const draw = Booth.recordBoothMatch(state, { winnerPlayerNum: 0, dateKey: '2026-12-24' });
  assert.equal(draw.draw, true);
  assert.equal(draw.kingFighterId, 'zeynep');
  assert.equal(state.kingFighterId, 'zeynep');

  const upset = Booth.recordBoothMatch(state, {
    winnerPlayerNum: 2,
    winnerInitials: 'KER',
    winnerFighterId: 'kerem',
    dateKey: '2026-12-24'
  });
  assert.equal(upset.kingPlayer, 2);
  assert.equal(upset.kingFighterId, 'kerem');
  assert.equal(state.kingFighterId, 'kerem');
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

test('clearing a daily leaderboard leaves other dates, settings, and other data intact', () => {
  const storage = createMemoryStorage();
  const today = '2026-12-28';
  const yesterday = '2026-12-27';
  const entries = [{ initials: 'ABC', streak: 2, score: 100, fastestKoSec: 20 }];
  Booth.writeDailyLeaderboard(storage, today, entries);
  Booth.writeDailyLeaderboard(storage, yesterday, entries);
  Booth.writeBoothSettings(storage, { eventName: 'Local event', prizeLine: 'A prize' });
  storage.setItem('unrelated', 'keep');
  assert.equal(Booth.clearDailyLeaderboard(storage, today), true);
  assert.deepEqual(Booth.readDailyLeaderboard(storage, today), []);
  assert.equal(Booth.readDailyLeaderboard(storage, yesterday).length, 1);
  assert.deepEqual(Booth.readBoothSettings(storage), { eventName: 'Local event', prizeLine: 'A prize' });
  assert.equal(storage.getItem('unrelated'), 'keep');
  assert.equal(Booth.clearDailyLeaderboard(null, today), false);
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

function createSideEngineHarness(random = Math.random) {
  const noop = () => {};
  const math = Object.create(Math);
  math.random = random;
  const sandbox = {
    window: {},
    Math: math,
    Date,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    console
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.window.StreetGrudge = {
    AI_STATES: { WANDER: 'WANDER', SEARCH: 'SEARCH', COMBAT: 'COMBAT', CALMED: 'CALMED' },
    currentLang: 'en',
    t: (k) => (k === 'superBanner' ? 'ULTRA!' : k === 'mergedBanner' ? 'FIGHT!' : k === 'mergedSub' ? 'MERGED!' : (k === 'playerShoutLines' || k === 'playerLowGrudgeLines' ? [] : undefined))
  };

  for (const rel of ['src/security.js', 'src/booth.js', 'src/sidefighter.js']) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInNewContext(code, sandbox, { filename: rel });
  }

  const events = { outcomes: [], banners: [], popups: [], popupPositions: [] };
  const game = {
    mode: 'booth',
    viewW: 1280,
    viewH: 720,
    keys: Object.create(null),
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    hitstop: 0,
    screenFlash: 0,
    flashColor: null,
    speedlineTimer: 0,
    pendingOutcome: null,
    gameOver: false,
    sfx: {
      dash: noop,
      punchSwing: noop,
      special: noop,
      ultraSuper: noop,
      shockwave: noop,
      parry: noop,
      block: noop,
      hitHeavy: noop,
      hitLight: noop,
      koFanfare: noop,
      challenger: noop,
      updateMusic: noop,
      hydrant: noop,
      pickup: noop,
      subway: noop,
      shout: noop
    },
    showBanner(title, sub) { events.banners.push({ title, sub }); },
    showSoundCue: noop,
    scheduleEndDay(outcome) {
      events.outcomes.push(outcome);
      this.pendingOutcome = outcome;
    },
    restartAttractDemo() { events.outcomes.push('attract_restart'); }
  };

  const engine = new sandbox.window.StreetGrudge.SideFighterEngine(game);
  const origSpawnPopup = engine.spawnPopup.bind(engine);
  engine.spawnPopup = (x, y, text, color, scale, floor) => {
    events.popups.push(text);
    events.popupPositions.push({ x, y, text });
    return origSpawnPopup(x, y, text, color, scale, floor);
  };

  return { engine, game, events, Booth: sandbox.window.StreetGrudge.Booth };
}

test('SideFighterEngine enforces dash, special, super, and parry bans and records telemetry', () => {
  const { engine, events, Booth: SandboxBooth } = createSideEngineHarness();
  const tpl1 = { id: 'kerem', name: 'KEREM', short: 'KER', maxHp: 120, speed: 260, specialKind: 'fireball' };
  const tpl2 = { id: 'demir', name: 'DEMIR', short: 'DEM', maxHp: 140, speed: 230, specialKind: 'shockwave' };

  const draftDash = SandboxBooth.createDraftSession({ seed: 't1' });
  SandboxBooth.applyBan(draftDash, 1, 'parry');   // bans parry for P2
  SandboxBooth.applyBan(draftDash, 2, 'dash');    // bans dash for P1

  const tel = SandboxBooth.createMatchTelemetry({ mode: 'booth', p1Fighter: 'kerem', p2Fighter: 'demir', bans: draftDash.resolved.allBanned });
  engine.start(true, tpl1, tpl2, { draft: draftDash.resolved, matchTimeLimit: 75, telemetry: tel });

  engine.startDash(engine.p1);
  assert.equal(engine.p1.dashTimer, 0);
  assert.ok(events.popups.includes('DASH BANNED!'));
  assert.equal(events.popupPositions.find((popup) => popup.text === 'DASH BANNED!').y, engine.p1.y - 196);
  assert.equal(tel.bannedAttempts, 1);

  // Parry banned for P2 -> falls through to regular block/hit instead of parry
  engine.p1.floor = 1;
  engine.p2.floor = 1;
  engine.p2.blocking = true;
  engine.p2.parryWindow = 0.2;
  engine.applyHit(engine.p1, engine.p2, 'punch', 12);
  assert.ok(events.popups.includes('PARRY BANNED!'));
  assert.equal(events.popupPositions.find((popup) => popup.text === 'PARRY BANNED!').y, engine.p2.y - 196);
  assert.equal(tel.parries, 0);
  assert.equal(tel.hits, 1);
  assert.equal(tel.bannedAttempts, 2);

  // Test special and super bans on a second draft
  const draftSpec = SandboxBooth.createDraftSession({ seed: 't2' });
  SandboxBooth.applyBan(draftSpec, 2, 'special'); // bans special for P1
  SandboxBooth.applyBan(draftSpec, 1, 'super');   // bans super for P2
  const tel2 = SandboxBooth.createMatchTelemetry({ mode: 'booth', p1Fighter: 'kerem', p2Fighter: 'demir', bans: draftSpec.resolved.allBanned });
  engine.start(true, tpl1, tpl2, { draft: draftSpec.resolved, matchTimeLimit: 75, telemetry: tel2 });

  engine.startSpecial(engine.p1);
  assert.equal(engine.p1.attackType, null);
  assert.ok(events.popups.includes('SPECIAL BANNED!'));
  assert.equal(events.popupPositions.find((popup) => popup.text === 'SPECIAL BANNED!').y, engine.p1.y - 196);

  engine.p2.superMeter = 100;
  engine.startSpecial(engine.p2);
  assert.equal(engine.p2.superMeter, 100);
  assert.ok(events.popups.includes('SUPER BANNED!'));
  assert.equal(events.popupPositions.find((popup) => popup.text === 'SUPER BANNED!').y, engine.p2.y - 196);
  assert.equal(tel2.bannedAttempts, 2);
});

test('Booth spawns ZEYNEP and SELIN together on the merged Main Street floor', () => {
  const { engine } = createSideEngineHarness();
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };

  engine.start(true, zeynep, selin, { mode: 'booth', seed: 'showcase-01' });
  assert.equal(engine.p1.id, 'zeynep');
  assert.equal(engine.p2.id, 'selin');
  assert.equal(engine.p1.floor, 1);
  assert.equal(engine.p2.floor, 1);
  assert.ok(Math.abs(engine.p1.x - engine.p2.x) <= 340);
  assert.equal(engine.merged, true);
  assert.equal(engine.mergedEver, true);
  assert.equal(engine.p1.speechTimer, 0);
  assert.equal(engine.p2.speechTimer, 0);
});

test('Booth shout inputs do not create speech bubbles or sound cues', () => {
  const { engine, game, events } = createSideEngineHarness();
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };

  engine.start(true, zeynep, selin, { mode: 'booth', seed: 'shout-test' });
  const before = engine.p1.grudge;
  engine.shout(engine.p1, engine.p2);
  assert.equal(engine.p1.speechTimer, 0);
  assert.equal(engine.p1.grudge, before);
  assert.deepEqual(events.outcomes, []);
  assert.equal(game.mode, 'booth');
});

test('Booth balance scales incoming damage without changing non-Booth damage', () => {
  const damageForMode = (mode) => {
    const { engine, game } = createSideEngineHarness();
    game.mode = mode;
    const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
    const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };
    engine.start(true, zeynep, selin, { mode, seed: `damage-${mode}` });
    engine.p1.floor = 1;
    engine.p2.floor = 1;
    const before = engine.p2.hp;
    engine.applyHit(engine.p1, engine.p2, 'punch', 20);
    return before - engine.p2.hp;
  };

  assert.equal(damageForMode('booth'), 10);
  assert.equal(damageForMode('sf2p'), 20);
});

test('SideFighterEngine resolves 75s booth time-up by HP percentage (p1_win, p2_win, draw)', () => {
  const tpl1 = { id: 'kerem', name: 'KEREM', short: 'KER', maxHp: 100, speed: 260 };
  const tpl2 = { id: 'demir', name: 'DEMIR', short: 'DEM', maxHp: 200, speed: 230 };

  for (const [hp1, hp2, expected] of [
    [80, 120, 'p1_win'], // 80% > 60%
    [40, 150, 'p2_win'], // 40% < 75%
    [50, 100, 'draw']    // 50% == 50%
  ]) {
    const { engine, events } = createSideEngineHarness();
    engine.start(true, tpl1, tpl2, { matchTimeLimit: 75 });
    engine.p1.hp = hp1;
    engine.p2.hp = hp2;
    engine.roundIntroTimer = 0;
    engine.roundTime = 75.01;
    engine.update(0.016);
    assert.deepEqual(events.outcomes, [expected]);
  }
});

test('SideFighterEngine.computeRigPose drives alternating walk stride, planted idle, and high kick', () => {
  const { engine } = createSideEngineHarness();
  const computeRigPose = engine.constructor.computeRigPose;

  const walkPose = computeRigPose({ y: 0, moveVelX: 240, facing: 1, walkCycle: 1.2, playerNum: 1 }, 0);
  assert.equal(walkPose.isMoving, true);
  assert.ok(walkPose.backAngle < walkPose.frontAngle, 'walking should swing back and front legs into opposite angles');
  assert.ok(walkPose.backLiftY < 0 || walkPose.frontLiftY < 0, 'walking should lift at least one foot');

  const idlePose = computeRigPose({ y: 0, moveVelX: 0, facing: 1, walkCycle: 1.2, playerNum: 1 }, 0.4);
  assert.equal(idlePose.isMoving, false);
  assert.equal(idlePose.backLiftY, 0);
  assert.equal(idlePose.frontLiftY, 0);

  const kickPose = computeRigPose({ y: 0, moveVelX: 0, facing: 1, attackType: 'kick', attackTimer: 0.14, attackDuration: 0.28 }, 0);
  assert.ok(kickPose.frontAngle < -0.5, `expected raised front leg on kick, got ${kickPose.frontAngle}`);
});

test('Booth P2 runs drop-in AI until a P2 key is pressed and jumps instead of switching floors', () => {
  const { engine } = createSideEngineHarness();
  const tpl1 = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 112, speed: 260, specialKind: 'cyclone' };
  const tpl2 = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 118, speed: 250, specialKind: 'lightning_blitz' };
  engine.start(true, tpl1, tpl2, { mode: 'booth', matchTimeLimit: 75, seed: 'C9PRO' });

  assert.equal(engine.p2HumanJoined, false);
  const startP2X = engine.p2.x;
  // First 0.65s is the READY... FIGHT! combat lock (no hits/movement)
  for (let i = 0; i < 10; i++) engine.update(0.05);
  assert.equal(engine.p2.x, startP2X, 'expected fighters frozen during roundIntroTimer');

  // After round intro ends, AI P2 actively advances toward P1
  for (let i = 0; i < 20; i++) engine.update(0.05);
  assert.ok(engine.p2.x < startP2X, `expected AI P2 to move left toward P1 (${engine.p2.x} < ${startP2X})`);

  // Pressing a single accidental KeyJ must NOT freeze P2 AI; ArrowLeft explicitly joins P2
  engine.handleKeyDown('KeyJ');
  assert.equal(engine.p2HumanJoined, false);
  engine.handleKeyDown('ArrowLeft');
  assert.equal(engine.p2HumanJoined, true);

  // Idle P2 for 3.6s automatically hands control back to AI
  for (let i = 0; i < 72; i++) engine.update(0.05);
  assert.equal(engine.p2HumanJoined, false, 'expected idle P2 to return to AI autopilot');

  // Single-arena model: zero mid-street connectors; tryUseConnectorOrJump always jumps cleanly
  assert.equal(engine.connectors.length, 0, 'expected zero connectors in dedicated 1440px arena');
  engine.p1.y = 0;
  engine.p1.vy = 0;
  engine.tryUseConnectorOrJump(engine.p1);
  assert.ok(engine.p1.vy < 0, `expected jump impulse vy < 0, got ${engine.p1.vy}`);
});

test('Zero Capcom IP terms leak into rosters, localization, or index.html', () => {
  const readLocal = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(readLocal('src/config.js'), sandbox);
  const SG = sandbox.window.StreetGrudge;
  const banned = /\b(?:chun[- ]?liquid|chun[- ]?li|bison|shoryu\w*|hadou\w*|capcom|street fighter)\b/i;

  const rosterCopy = (list) => list.map(({ name, short, specialName, taunts }) => ({ name, short, specialName, taunts }));
  const corpus = [
    readLocal('index.html'),
    JSON.stringify(rosterCopy(SG.PLAYABLE_ROSTER)),
    JSON.stringify(rosterCopy(SG.RIVAL_ROSTER)),
    JSON.stringify(SG.I18N)
  ];
  for (const chunk of corpus) {
    assert.doesNotMatch(chunk, banned);
  }
});

test('English localization catalog contains no Turkish-only diacritics', () => {
  const readLocal = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(readLocal('src/config.js'), sandbox);
  const enJson = JSON.stringify(sandbox.window.StreetGrudge.I18N.en);
  assert.doesNotMatch(enJson, /[şğıİçöüŞĞÇÖÜ]/);
});

test('Side-view menu/draft/end screens use painted sunset backdrop instead of top-down renderer', () => {
  const { engine } = createSideEngineHarness();
  assert.equal(typeof engine.renderMenuBackdrop, 'function');
  const calls = [];
  const ctxStub = {
    fillStyle: '',
    fillRect: (...args) => calls.push(['fillRect', ...args]),
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    translate() {},
    scale() {},
    drawImage() {},
    createLinearGradient: () => ({ addColorStop() {} })
  };
  assert.doesNotThrow(() => engine.renderMenuBackdrop(ctxStub, 1280, 720));
  assert.ok(calls.length >= 1, 'expected fallback slate fillRect call');

  const gameSrc = fs.readFileSync(path.join(ROOT, 'src', 'game.js'), 'utf8');
  assert.match(gameSrc, /renderMenuBackdrop\(this\.renderer\.ctx, this\.viewW, this\.viewH\)/);
  assert.match(gameSrc, /if \(this\.mode === 'topdown'\)\s*\{\s*this\.updateTrafficAndPedestrians\(dt\)/);
  assert.match(gameSrc, /ARROWS \/ RSHIFT/);
});

test('Default sf1p spawns both fighters face-to-face on Floor 1 with active footsies AI', () => {
  const { engine } = createSideEngineHarness();
  const tpl1 = { id: 'kerem', name: 'KEREM', short: 'KER', maxHp: 125, speed: 260, specialKind: 'fireball' };
  const tpl2 = { id: 'demir', name: 'DEMIR', short: 'DEM', maxHp: 140, speed: 240, specialKind: 'shockwave' };
  engine.start(false, tpl1, tpl2);

  assert.equal(engine.p1.floor, 1);
  assert.equal(engine.p2.floor, 1);
  assert.equal(engine.merged, true);

  const startX = engine.p2.x;
  for (let i = 0; i < 30; i++) engine.update(0.05);
  assert.notEqual(engine.p2.x, startX, 'expected sf1p AI opponent to actively move/footsie');
  assert.ok(engine.p2.walkCycle > 0, `expected positive walkCycle, got ${engine.p2.walkCycle}`);
});

test('EN fighter display names contain zero Turkish diacritics and getFighterDisplayName switches languages', () => {
  const readLocal = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const sandbox = { window: {} };
  vm.runInNewContext(readLocal('src/config.js'), sandbox);
  const SG = sandbox.window.StreetGrudge;
  const trDiacritics = /[şğıİçöüŞĞÇÖÜ]/;

  const allFighters = [...SG.PLAYABLE_ROSTER, SG.BOSS_RIVAL];
  for (const f of allFighters) {
    assert.ok(f.nameEn && f.shortEn, `missing EN display fields for ${f.id}`);
    assert.doesNotMatch(f.nameEn, trDiacritics, `Turkish diacritic in nameEn for ${f.id}: ${f.nameEn}`);
    assert.doesNotMatch(f.shortEn, trDiacritics, `Turkish diacritic in shortEn for ${f.id}: ${f.shortEn}`);
  }

  SG.currentLang = 'en';
  const zeynep = SG.PLAYABLE_ROSTER.find((f) => f.id === 'zeynep');
  const selin = SG.PLAYABLE_ROSTER.find((f) => f.id === 'selin');
  assert.equal(SG.getFighterDisplayName(zeynep, false), 'ZEYNEP "METRO WIND"');
  assert.equal(SG.getFighterDisplayName(selin, true), 'SELIN');

  SG.currentLang = 'tr';
  assert.equal(SG.getFighterDisplayName(zeynep, false), 'ZEYNEP "METRO RÜZGARI"');
  assert.equal(SG.getFighterDisplayName(selin, true), 'SELİN');

  // SideFighterEngine.createSideFighter must preserve EN display names (no Turkish leak in Booth/2P HUD)
  const { engine } = createSideEngineHarness();
  const f1 = engine.createSideFighter(zeynep, 1, 100, 1, 1);
  const f2 = engine.createSideFighter(selin, 2, 300, 1, -1);
  assert.equal(f1.nameEn, 'ZEYNEP "METRO WIND"');
  assert.equal(f2.nameEn, 'P2 SELIN');
  assert.doesNotMatch(f1.nameEn, trDiacritics);
  assert.doesNotMatch(f2.nameEn, trDiacritics);
});

test('BAN_POOL provides concise EN and TR effect hints for every bannable mechanic', () => {
  assert.ok(Booth.BAN_POOL.length >= 5);
  for (const item of Booth.BAN_POOL) {
    assert.ok(typeof item.hintEn === 'string' && item.hintEn.trim().length > 0, `missing hintEn for ${item.id}`);
    assert.ok(typeof item.hintTr === 'string' && item.hintTr.trim().length > 0, `missing hintTr for ${item.id}`);
  }
});

test('Victory Card appends Ban Meta sample size (n=X) when matches > 0 and preserves backward compatibility', () => {
  const texts = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return {
        fillRect() {},
        strokeRect() {},
        fillText(text) { texts.push(String(text)); },
        measureText(text) { return { width: String(text).length * 9 }; }
      };
    }
  };
  Booth.renderBoothVictoryCard(canvas, {
    winnerInitials: 'ZEY',
    streak: 1,
    score: 4200,
    bans: [
      { id: 'dash', metaPercent: 100, matches: 3 },
      { id: 'parry', metaPercent: 50 }
    ],
    summary: 'K.O. with NO DASH in 12.0s',
    replayUrl: '?mode=booth&lang=en&seed=sample-n'
  });
  assert.ok(texts.some((t) => t.includes('NO DASH') && t.includes('100% META (n=3)')));
  assert.ok(texts.some((t) => t.includes('NO PARRY') && t.includes('50% META') && !t.includes('(n=')));
});

test('index.html focuses bare / on Booth hero mode and collapses 3 extra modes without Open-World', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /class="mode-hero-row"[\s\S]*id="btnModeBooth"/);
  assert.match(html, /id="btnMoreModes"[^>]*aria-expanded="false"/);
  assert.match(html, /id="extraModesDrawer" class="hidden mode-row mode-3"[\s\S]*id="btnModeSF1P"[\s\S]*id="btnModeArcade"[\s\S]*id="btnModeSF2P"/);
  assert.doesNotMatch(html, /id="btnModeTopDown"/);
  assert.doesNotMatch(html, /kine geri dön/i);
});

test('SideFighterEngine.computeRigPose drives 3-phase punch windup, active snap reach, and uppercut angle', () => {
  const { engine } = createSideEngineHarness();
  const computeRigPose = engine.constructor.computeRigPose;

  // u = 0.11 -> windup pullback
  const windup = computeRigPose({ y: 0, attackType: 'punch', attackTimer: 0.25, attackDuration: 0.28 }, 0);
  assert.equal(windup.punchPhase, 'windup');
  assert.ok(windup.punchReach < 0, `expected negative windup pullback, got ${windup.punchReach}`);
  assert.ok(windup.torsoShiftX < 0, `expected torso lean-back during windup, got ${windup.torsoShiftX}`);

  // u = 0.46 -> active snap full extension
  const active = computeRigPose({ y: 0, attackType: 'punch', attackTimer: 0.15, attackDuration: 0.28 }, 0);
  assert.equal(active.punchPhase, 'active');
  assert.ok(active.punchReach >= 35, `expected strong forward punch reach >= 35, got ${active.punchReach}`);
  assert.ok(active.torsoShiftX >= 14, `expected forward torso lunge >= 14, got ${active.torsoShiftX}`);

  // uppercut angles sharply upward
  const upper = computeRigPose({ y: 0, attackType: 'uppercut', attackTimer: 0.15, attackDuration: 0.28 }, 0);
  assert.equal(upper.punchPhase, 'active');
  assert.ok(upper.punchAngle < -0.5, `expected upward uppercut angle < -0.5, got ${upper.punchAngle}`);
});

test('Dedicated 1440px unmirrored arenas eliminate stairs, clamp walls, and trigger corner Wall-Bounce', () => {
  const { engine, events } = createSideEngineHarness();
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 112, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 118, speed: 250 };
  engine.start(false, zeynep, selin, { stageFloor: 0 });

  assert.equal(engine.connectors.length, 0);
  assert.equal(engine.props.length, 0, 'Subway arena should have zero street props');
  assert.equal(engine.p1.floor, 0);
  assert.equal(engine.p2.floor, 0);

  // Wall clamp + Corner Wall-Bounce on heavy hitstun knockback
  engine.p1.x = 70;
  engine.p1.vx = -420;
  engine.p1.hitstun = 0.25;
  engine.applyPhysics(engine.p1, 0.016);
  assert.equal(engine.p1.x, 72);
  assert.ok(engine.p1.vx > 0, `expected wall bounce to reverse vx > 0, got ${engine.p1.vx}`);
  assert.ok(engine.p1.vy < 0, `expected wall bounce vertical pop vy < 0, got ${engine.p1.vy}`);
  assert.ok(events.popups.includes('WALL BOUNCE!'));

  // Zero odd-tile mirroring, uses drawArenaStage
  const src = fs.readFileSync(path.join(ROOT, 'src', 'sidefighter.js'), 'utf8');
  assert.match(src, /drawArenaStage\(/);
  assert.doesNotMatch(src, /ctx\.scale\(-1,\s*1\)/);

  // SG.ARENAS exposes all 3 clean arenas with diacritic-free EN labels
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8'), sandbox);
  const arenas = sandbox.window.StreetGrudge.ARENAS;
  assert.deepEqual([...arenas].map((a) => a.id), ['street', 'subway', 'rooftop']);
  for (const a of arenas) {
    assert.doesNotMatch(a.labelEn, /[şğıİçöüŞĞÇÖÜ]/);
  }
});

test('AI_SHOWCASE.md documents JetBrains WebStorm/Junie workflow without live-playtest contradiction', () => {
  const showcase = fs.readFileSync(path.join(ROOT, 'AI_SHOWCASE.md'), 'utf8');
  assert.match(showcase, /WebStorm/i);
  assert.match(showcase, /Junie/i);
  assert.doesNotMatch(showcase, /No live browser kiosk session/i);
});

test('PR #44 action sprite manifest covers all 5 poses for all 6 fighters (30 PNGs) and aliases', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8'), sandbox);
  const SG = sandbox.window.StreetGrudge;
  const actions = ['punch', 'kick', 'block', 'hit', 'ko'];
  const fighters = ['kerem', 'demir', 'kadir', 'boss_tarik', 'zeynep', 'selin'];
  for (const id of fighters) {
    const map = SG.FIGHTER_ACTION_SPRITE_MAP[id];
    assert.ok(map, `missing action sprite map for ${id}`);
    for (const action of actions) {
      const rel = map[action];
      assert.ok(rel, `missing ${id}:${action} sprite path`);
      const cleanRel = rel.split('?')[0];
      assert.ok(fs.existsSync(path.join(ROOT, cleanRel)), `missing asset on disk: ${cleanRel}`);
    }
  }
  // Verify alias lookup maps cleanly onto Image instances when Image exists
  const aliasSrcs = [];
  sandbox.Image = function MockImage() {
    this._ready = false;
    this.naturalWidth = 256;
    Object.defineProperty(this, 'src', {
      set(v) { aliasSrcs.push(v); this._src = v; if (typeof this.onload === 'function') this.onload(); },
      get() { return this._src; }
    });
  };
  for (const [alias, expectedStem] of [
    ['ryo', 'fighter_kerem_punch.png'],
    ['brutus', 'fighter_demir_punch.png'],
    ['kenji', 'fighter_kadir_punch.png'],
    ['dorado', 'fighter_kadir_punch.png'],
    ['chun', 'fighter_zeynep_punch.png'],
    ['bison', 'fighter_selin_punch.png'],
    ['tarik', 'fighter_tarik_punch.png']
  ]) {
    const img = SG.getFighterActionSprite(alias, 'punch');
    assert.ok(img && img.src.includes(expectedStem), `alias ${alias} should resolve to ${expectedStem}`);
  }

  const sideSrc = fs.readFileSync(path.join(ROOT, 'src', 'sidefighter.js'), 'utf8');
  assert.doesNotMatch(sideSrc, /SHORYU/i);
  assert.match(sideSrc, /isPunchLikeAttack[\s\S]*uppercut[\s\S]*receipts/);
});

test('PR #42 Rage Break starts at 25% grudge, triggers 6s burst at 100%, boosts damage, and resets to 25%', () => {
  const { engine, game } = createSideEngineHarness();
  game.mode = 'sf2p';
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };
  engine.start(true, zeynep, selin, { mode: 'sf2p', seed: 'rage-test' });
  assert.equal(engine.p1.grudge, 25);

  // Trigger Rage Break at 100%
  engine.p1.grudge = 100;
  engine.checkRageBreak(engine.p1);
  assert.equal(engine.p1.rageBreakTimer, 6.0);

  // Damage boost (1.30x on base punch = 10 -> 13 in sf2p)
  const before = engine.p2.hp;
  engine.applyHit(engine.p1, engine.p2, 'punch');
  assert.equal(before - engine.p2.hp, 13);

  // Expire 6s timer -> resets grudge to 25
  engine.roundIntroTimer = 0;
  engine.updateFighter(engine.p1, engine.p2, 6.05);
  assert.equal(engine.p1.rageBreakTimer, 0);
  assert.equal(engine.p1.grudge, 25);
});

test('PR #42 Best-of-3 transitions Round 1 KO to Round 2 on Subway Station and carries loser grudge over', () => {
  const { engine, events } = createSideEngineHarness();
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };
  engine.start(true, zeynep, selin, { mode: 'booth', roundsToWin: 2, matchTimeLimit: 35, seed: 'bo3-test' });

  assert.equal(engine.roundNumber, 1);
  assert.equal(engine.arenaFloor, 1); // Main Street
  engine.roundIntroTimer = 0;

  // KO P2 in Round 1 with grudge built up (78 + 12 hit gain = 90 carried over)
  engine.p2.hp = 1;
  engine.p2.grudge = 78;
  engine.applyHit(engine.p1, engine.p2, 'punch', 20);
  assert.equal(engine.p1RoundWins, 1);
  assert.equal(engine.p2RoundWins, 0);
  assert.equal(events.outcomes.length, 0, 'must not end match after only 1 round win in Bo3');
  assert.ok(engine.roundTransitionTimer > 0);

  // Advance past 1.35s KO transition
  engine.update(1.4);
  assert.equal(engine.roundNumber, 2);
  assert.equal(engine.arenaFloor, 0); // Subway Station
  assert.equal(engine.p2.grudge, 90, 'loser grudge (including final hit gain) must carry over into Round 2');
  assert.equal(engine.p1.grudge, 25, 'winner grudge resets to 25%');

  // KO P2 in Round 2 -> match ends
  engine.roundIntroTimer = 0;
  engine.p2.hp = 1;
  engine.applyHit(engine.p1, engine.p2, 'punch', 20);
  assert.equal(engine.p1RoundWins, 2);
  assert.deepEqual(events.outcomes, ['p1_win']);
});

test('PR #43 BAN_POOL slot 5 displays Stage Hazard while preserving canonical hydrant ID', () => {
  const slot5 = Booth.BAN_POOL.find((b) => b.id === 'hydrant');
  assert.ok(slot5, 'canonical hydrant ID must remain for telemetry & storage compatibility');
  assert.equal(slot5.labelEn, 'Stage Hazard');
  assert.equal(slot5.labelTr, 'Arena Tehlikesi');
  assert.equal(slot5.hintEn, 'Locks Geyser / Express / Wave');
  assert.equal(slot5.hintTr, 'Gayzer / Ekspres / Tribün dalgasını kilitler');
  assert.equal(Booth.formatBanTag('hydrant'), 'STAGE HAZARD');
  assert.equal(Booth.formatBanTag('dash'), 'DASH');
  assert.equal(
    Booth.createBoothVictorySummary({ winnerPlayerNum: 1, durationSec: 18.2, reason: 'ko', bans: ['hydrant'] }),
    'K.O. with NO STAGE HAZARD in 18.2s'
  );
});

test('PR #43 RECEIPTS triggers freeze-frame guard-break and per-arena hazards across all 3 arenas', () => {
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };

  // Main Street (floor 1): GEYSER launch via hydrants
  {
    const { engine, events } = createSideEngineHarness();
    engine.start(true, zeynep, selin, { mode: 'booth', stageFloor: 1, seed: 'rcpt-street' });
    engine.p1.x = 500;
    engine.p2.x = 640;
    engine.p2.blocking = true;
    engine.p1.grudge = 100;
    engine.startSpecial(engine.p1);
    assert.equal(engine.receiptFreezeTimer, 0.35);
    assert.equal(engine.p1.grudge, 33, 'resets grudge to 25 then gains +8 from landing the guard-break hit');
    assert.ok(events.popups.includes('GUARD BREAK!'.replace('!', '!!')) || events.popups.some((p) => p.includes('GUARD BREAK')));
    assert.ok(engine.p2.vy < -400, 'Main Street RECEIPTS should launch opponent with hydrant geyser');
    assert.equal(engine.receiptsLanded, 1);
  }

  // Subway Station (floor 0): EXPRESS BLAST wind hazard
  {
    const { engine } = createSideEngineHarness();
    engine.start(true, zeynep, selin, { mode: 'booth', stageFloor: 0, seed: 'rcpt-sub' });
    engine.p1.x = 500;
    engine.p2.x = 640;
    engine.p1.grudge = 100;
    engine.startSpecial(engine.p1);
    assert.equal(engine.stageHazard && engine.stageHazard.kind, 'express');
    assert.equal(engine.stageHazard.floor, 0);
    assert.equal(engine.stageHazard.maxTimer, 1.55);
  }

  // Rooftop watch party (floor 2): directional crowd wave and six slips
  {
    const { engine } = createSideEngineHarness();
    engine.start(true, zeynep, selin, { mode: 'booth', stageFloor: 2, seed: 'rcpt-sky' });
    engine.p1.x = 500;
    engine.p2.x = 640;
    engine.p1.grudge = 100;
    engine.startSpecial(engine.p1);
    assert.equal(engine.stageHazard && engine.stageHazard.kind, 'draft');
    assert.equal(engine.stageHazard.maxTimer, 1.75);
    assert.equal(engine.stageHazard.slips.length, 6);
    assert.ok(engine.stageHazard.slips.every((sl) => sl.y >= 446 && sl.y <= 480));

    engine.receiptFreezeTimer = 0;
    engine.roundIntroTimer = 0;
    engine.p2.hp = 120;
    engine.p2.vx = 0;
    engine.p2.vy = 0;
    engine.update(0.249);
    assert.equal(engine.stageHazard.hitDone, false, 'the draft must not hit before 0.25s');
    assert.equal(engine.p2.hp, 120);
    engine.update(0.002);
    assert.equal(engine.stageHazard.hitDone, true, 'the draft hit remains at 0.25s');
    assert.ok(engine.p2.hp < 120, 'the existing rooftop hit still applies damage');
  }
});

test('rooftop draft preserves origin/main random stream, hit timing, damage and push', () => {
  const fighter = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const randomAt = (index) => ((index * 37 + 11) % 257) / 257;

  for (const [dir, mode] of [[1, 'booth'], [-1, 'booth'], [1, 'sf2p'], [-1, 'sf2p']]) {
    let recording = false;
    let calls = 0;
    const { engine, game } = createSideEngineHarness(() => recording ? randomAt(calls++) : 0.5);
    game.mode = mode;
    engine.start(true, fighter, fighter, { mode, stageFloor: 2, seed: 'draft-regression' });
    engine.p1.x = dir === 1 ? 500 : 800;
    engine.p1.facing = dir;
    engine.p2.x = engine.p1.x + dir * 300;
    engine.p1.grudge = 100;
    recording = true;
    engine.startSpecial(engine.p1);

    const hazard = engine.stageHazard;
    assert.equal(hazard.kind, 'draft');
    assert.equal(hazard.floor, 2);
    assert.equal(hazard.dir, dir);
    assert.equal(hazard.owner, engine.p1);
    assert.equal(hazard.timer, 1.75);
    assert.equal(hazard.maxTimer, 1.75);
    assert.equal(calls, 18 * 8, 'all 18 original slips must consume eight random draws each');
    assert.equal(hazard.slips.length, 6);

    // origin/main creates 18 slips in this order; the wave retains indices 1, 4, 7, 10, 13, 16.
    for (let i = 0; i < 6; i++) {
      const offset = (i * 3 + 1) * 8;
      const r = (field) => randomAt(offset + field);
      const slip = hazard.slips[i];
      const scale = Math.max((game.viewW + 4) / 1440, (game.viewH + 4) / 810, 1);
      const originalY = 120 + r(1) * 440;
      const crowdY = game.viewH - 810 * scale + (536 + ((originalY - 120) / 440) * 34) * scale;
      assert.deepEqual(
        [slip.x, slip.y, slip.vx, slip.vy, slip.rot, slip.vrot, slip.w, slip.h],
        [(dir > 0 ? 40 : game.viewW - 40) + (r(0) - 0.5) * 320,
          crowdY, dir * (460 + r(2) * 340), -40 + r(3) * 80,
          r(4) * Math.PI * 2, (r(5) - 0.5) * 11, 14 + r(6) * 12, 18 + r(7) * 16],
        `original random draw order for retained slip ${i * 3 + 1}`
      );
    }

    const hits = [];
    const applyHit = engine.applyHit.bind(engine);
    engine.applyHit = (attacker, defender, type, damage) => {
      const before = { vx: defender.vx, vy: defender.vy, hp: defender.hp };
      applyHit(attacker, defender, type, damage);
      hits.push({ attacker, defender, type, damage, before, after: { vx: defender.vx, vy: defender.vy, hp: defender.hp } });
    };
    engine.p2.vx = 17;
    engine.p2.vy = 0;
    engine.roundIntroTimer = 10;
    engine.update(0.35);
    assert.equal(hazard.timer, 1.75, 'receipt freeze pauses the hazard clock');
    engine.update(0.25 - 1 / 1024);
    assert.equal(hazard.hitDone, false);
    assert.equal(engine.p2.hp, 120);
    assert.equal(hits.length, 0);
    engine.update(1 / 1024);
    assert.equal(hazard.hitDone, true, 'the hit occurs at exactly 0.25 seconds');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].attacker, engine.p1);
    assert.equal(hits[0].defender, engine.p2);
    assert.equal(hits[0].type, 'shockwave');
    assert.equal(hits[0].damage, 10);
    assert.deepEqual(hits[0].before, { vx: 17 + dir * 430, vy: -150, hp: 120 });
    assert.deepEqual(hits[0].after, { vx: dir * 360, vy: -240, hp: mode === 'booth' ? 115 : 110 });
    engine.update(1.5 - 1 / 1024);
    assert.equal(engine.stageHazard, hazard, 'the hazard remains just before 1.75 seconds');
    assert.equal(hits.length, 1, 'the hazard hits only once');
    engine.update(1 / 1024);
    assert.equal(engine.stageHazard, null, 'the hazard ends at exactly 1.75 seconds');
    assert.equal(hits.length, 1);
  }
});

test('PR #43 banning STAGE HAZARD disables arena hazard with HAZARD OUT OF ORDER popup while keeping guard-break', () => {
  const { engine, events, Booth: SandboxBooth } = createSideEngineHarness();
  const draft = SandboxBooth.createDraftSession({ seed: 'ban-hz' });
  SandboxBooth.applyBan(draft, 1, 'dash');    // locks draft
  SandboxBooth.applyBan(draft, 2, 'hydrant'); // bans stage hazard for P1
  const tel = SandboxBooth.createMatchTelemetry({ mode: 'booth', p1Fighter: 'zeynep', p2Fighter: 'selin', bans: draft.resolved.allBanned });
  const zeynep = { id: 'zeynep', name: 'ZEYNEP', short: 'ZEY', maxHp: 120, speed: 260 };
  const selin = { id: 'selin', name: 'SELIN', short: 'SEL', maxHp: 120, speed: 260 };
  engine.start(true, zeynep, selin, { mode: 'booth', stageFloor: 0, draft: draft.resolved, telemetry: tel });
  engine.p1.x = 500;
  engine.p2.x = 640;
  engine.p1.grudge = 100;
  engine.startSpecial(engine.p1);

  assert.equal(engine.stageHazard, null, 'banned stage hazard must not spawn');
  assert.equal(engine.receiptsLanded, 1, 'guard-break must still land');
  assert.ok(events.popups.some((p) => p.includes('OUT OF ORDER')));
  assert.ok(tel.bannedAttempts >= 1);
});

test('PR #43 STORY_ACTS defines ONE PASS 2019 3-act arc with zero Turkish diacritics in EN strings', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8'), sandbox);
  const SG = sandbox.window.StreetGrudge;
  const trDiacritics = /[şğıİçöüŞĞÇÖÜ]/;

  assert.equal(SG.STORY_ACTS.length, 3);
  assert.deepEqual([...SG.STORY_ACTS].map((a) => a.floor), [1, 0, 2]);
  assert.match(SG.getStoryAct(1).headlineEn, /ONE PASS/);
  assert.match(SG.getStoryAct(0).headlineEn, /EXPRESS/);
  assert.match(SG.getStoryAct(2).headlineEn, /ONE FRONT-ROW SEAT/);
  assert.match(SG.getStoryAct(2, 1, true).headlineEn, /47 WARNINGS/);
  for (const act of [...SG.STORY_ACTS, ...SG.ROOFTOP_ACTS, SG.BOSS_ACT]) {
    assert.doesNotMatch(act.actEn, trDiacritics);
    assert.doesNotMatch(act.headlineEn, trDiacritics);
    for (const line of act.banterEn) assert.doesNotMatch(line, trDiacritics);
  }
});

test('PR #43 Victory Card stamps crimson APPROVED seal and receipt grudgeLine on minimal stub context', () => {
  const texts = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext() {
      return {
        fillRect() {},
        strokeRect() {},
        fillText(text) { texts.push(String(text)); },
        measureText(text) { return { width: String(text).length * 9 }; }
      };
    }
  };
  Booth.renderBoothVictoryCard(canvas, {
    winnerInitials: 'ZEY',
    streak: 2,
    score: 9400,
    bans: [{ id: 'hydrant', metaPercent: 60 }],
    grudgeLine: 'Kept my 2019 transit pass',
    summary: 'K.O. with NO STAGE HAZARD in 19.3s',
    replayUrl: '?mode=booth&lang=en&seed=pr43'
  });
  assert.ok(texts.some((t) => t.includes('NO STAGE HAZARD')));
  assert.ok(texts.some((t) => t.includes('RECEIPT:') && t.includes('2019 transit pass')));
  assert.ok(texts.some((t) => t === 'APPROVED'));
});
