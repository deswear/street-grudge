import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('language catalogs cover the visible switcher labels in both locales', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(read('src/config.js'), sandbox);
  const { en, tr } = sandbox.window.StreetGrudge.I18N;
  for (const key of ['languageToggle', 'radarLabel', 'mapLabel']) {
    assert.equal(typeof en[key], 'string');
    assert.equal(typeof tr[key], 'string');
    assert.notEqual(en[key], '');
    assert.notEqual(tr[key], '');
  }
  assert.equal(en.languageToggle, 'EN | TR');
  assert.equal(tr.languageToggle, 'EN | TR');
});

test('language switcher is visible, accessible, and updates document language without inline handlers', () => {
  const html = read('index.html');
  assert.match(html, /id="btnLang"[^>]*aria-label="Language: English or Turkish"[^>]*>EN \| TR</);
  assert.match(html, /id="startLangBtn"[^>]*aria-label="Language: English or Turkish"[^>]*>EN \| TR</);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.match(read('src/game.js'), /document\.documentElement\.lang = SG\.currentLang/);
  assert.match(read('src/game.js'), /persistSettings\(\);/);
});
