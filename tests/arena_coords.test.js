'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function loadConfig() {
  const sandbox = { window: {}, Math, Number, Object, Array };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'config.js'), 'utf8'), sandbox);
  return sandbox.StreetGrudge;
}

test('clampArenaCoords clamps each axis to arena bounds and reports changes', () => {
  const SG = loadConfig();

  const inside = SG.clampArenaCoords(120, 240);
  assert.equal(inside.x, 120);
  assert.equal(inside.y, 240);
  assert.equal(inside.clamped, false);
  const outside = SG.clampArenaCoords(-10, SG.WORLD_H + 1);
  assert.equal(outside.x, 0);
  assert.equal(outside.y, SG.WORLD_H);
  assert.equal(outside.clamped, true);
  const edge = SG.clampArenaCoords(SG.WORLD_W, 0);
  assert.equal(edge.x, SG.WORLD_W);
  assert.equal(edge.y, 0);
  assert.equal(edge.clamped, false);
});

test('clampArenaCoords converts non-finite coordinates to the safe origin', () => {
  const SG = loadConfig();

  for (const result of [SG.clampArenaCoords(Number.NaN, Infinity), SG.clampArenaCoords(-Infinity, undefined)]) {
    assert.equal(result.x, 0);
    assert.equal(result.y, 0);
    assert.equal(result.clamped, true);
  }
});
