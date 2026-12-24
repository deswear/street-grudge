'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const Security = require(path.join(ROOT, 'src', 'security.js'));

const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('all JS files in src/ pass Node syntax check', () => {
  const srcDir = path.join(ROOT, 'src');
  const files = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
  assert.ok(files.length >= 7, 'expected modular game scripts in src/');
  for (const file of files) {
    execFileSync(process.execPath, ['--check', path.join(srcDir, file)], { stdio: 'pipe' });
  }
});

test('inline script in street-grudge-tek-dosya.html is syntactically valid JS', () => {
  const html = read('street-grudge-tek-dosya.html');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'expected inline <script> block in street-grudge-tek-dosya.html');
  assert.doesNotThrow(() => new vm.Script(match[1], { filename: 'street-grudge-tek-dosya.html' }));
});

test('index.html enforces Referrer-Policy, strict CSP, and loads src/security.js first', () => {
  const html = read('index.html');
  assert.match(html, /<meta\s+name="referrer"\s+content="no-referrer"\s*\/?>/i);
  const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i);
  assert.ok(cspMatch, 'index.html must define a Content-Security-Policy meta tag');
  const csp = cspMatch[1];
  assert.match(csp, /default-src\s+'self'/);
  assert.match(csp, /script-src\s+'self';/);
  assert.match(csp, /style-src\s+'self';/);
  assert.doesNotMatch(csp, /unsafe-inline/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-eval'/);
  assert.match(csp, /object-src\s+'none'/);
  assert.match(csp, /base-uri\s+'self'/);
  assert.match(csp, /form-action\s+'none'/);
  assert.match(csp, /frame-src\s+'none'/);
  assert.doesNotMatch(html, /\sstyle\s*=/i);
  assert.doesNotMatch(html, /\son(?:click|load|error|change|input|submit|keydown|keyup|mouseover)=/i);

  const secPos = html.search(/src="src\/security\.js(?:\?[^"]*)?"/);
  const gamePos = html.search(/src="src\/game\.js(?:\?[^"]*)?"/);
  assert.ok(secPos > -1 && gamePos > secPos, 'src/security.js must be loaded before src/game.js');
});

test('street-grudge-tek-dosya.html enforces Referrer-Policy and strict hash-based CSP', () => {
  const html = read('street-grudge-tek-dosya.html');
  assert.match(html, /<meta\s+name="referrer"\s+content="no-referrer"\s*\/?>/i);
  const cspMatch = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"\s*\/?>/i);
  assert.ok(cspMatch, 'street-grudge-tek-dosya.html must define a CSP meta tag');
  assert.doesNotMatch(cspMatch[1], /unsafe-inline/);
  assert.match(cspMatch[1], /script-src[^;]*'sha256-[A-Za-z0-9+/]+=*'/);
  assert.match(cspMatch[1], /style-src[^;]*'sha256-[A-Za-z0-9+/]+=*'/);
  assert.match(cspMatch[1], /object-src\s+'none'/);
  assert.match(cspMatch[1], /frame-src\s+'none'/);
  assert.match(cspMatch[1], /base-uri\s+'self'/);
  assert.match(cspMatch[1], /form-action\s+'none'/);
  assert.doesNotMatch(cspMatch[1], /'unsafe-eval'/);
});

test('no unsafe DOM HTML sinks or dynamic code execution in src/ or single-file bundle', () => {
  const srcDir = path.join(ROOT, 'src');
  const targets = fs.readdirSync(srcDir)
    .filter((f) => f.endsWith('.js'))
    .map((f) => ({ name: `src/${f}`, content: read('src', f) }));
  targets.push({ name: 'street-grudge-tek-dosya.html', content: read('street-grudge-tek-dosya.html') });

  const forbidden = /\.(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(|\bdocument\.write\s*\(|\beval\s*\(|\bnew\s+Function\s*\(/;
  for (const { name, content } of targets) {
    assert.doesNotMatch(content, forbidden, `Unsafe sink detected in ${name}`);
  }
});

test('Security.escapeHtml and sanitizeHexColor neutralize injections', () => {
  assert.equal(
    Security.escapeHtml('<img src=x onerror="alert(\'xss\')">&'),
    '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;'
  );
  assert.equal(Security.escapeHtml(null), '');
  assert.equal(Security.sanitizeHexColor('#f97316'), '#f97316');
  assert.equal(Security.sanitizeHexColor('#abc'), '#abc');
  assert.equal(Security.sanitizeHexColor('red; background:url(javascript:alert(1))', '#111111'), '#111111');
  assert.equal(Security.sanitizeHexColor('#12345g', '#000000'), '#000000');
});

test('Security.safeJsonParse strips prototype-pollution keys and enforces size limits', () => {
  const malicious = '{"score":42,"__proto__":{"polluted":true},"constructor":{"prototype":{"pwn":1}},"nested":{"prototype":{"bad":true},"ok":"yes"}}';
  const parsed = Security.safeJsonParse(malicious, null);
  assert.equal(parsed.score, 42);
  assert.equal(parsed.nested.ok, 'yes');
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.prototype.pwn, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.nested, 'prototype'), false);

  assert.equal(Security.safeJsonParse('{not-json', 'fallback'), 'fallback');
  assert.equal(Security.safeJsonParse('{"a":"' + 'x'.repeat(200) + '"}', null, 64), null);
});

test('Security.readBoundedInt and writeBoundedInt handle corrupt/throwing storage safely', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };

  assert.equal(Security.readBoundedInt(mockStorage, 'missing', 7, 0, 100), 7);
  store.set('hi', '12345');
  assert.equal(Security.readBoundedInt(mockStorage, 'hi', 0, 0, 999999), 12345);
  store.set('neg', '-500');
  assert.equal(Security.readBoundedInt(mockStorage, 'neg', 0, 0, 1000), 0);
  store.set('huge', '99999999999999999999');
  assert.equal(Security.readBoundedInt(mockStorage, 'huge', 0, 0, 999999), 999999);
  store.set('nan', 'NaN');
  assert.equal(Security.readBoundedInt(mockStorage, 'nan', 10, 0, 1000), 10);
  store.set('xss', '<script>alert(1)</script>');
  assert.equal(Security.readBoundedInt(mockStorage, 'xss', 0, 0, 1000), 0);

  assert.equal(Security.writeBoundedInt(mockStorage, 'hi', 999999999999, 0, 5000), true);
  assert.equal(store.get('hi'), '5000');

  const throwingStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  assert.equal(Security.readBoundedInt(throwingStorage, 'hi', 42, 0, 100), 42);
  assert.equal(Security.writeBoundedInt(throwingStorage, 'hi', 50, 0, 100), false);
});

test('Security.setSafeFormattedText renders only <b> tags and neutralizes arbitrary HTML', () => {
  const makeNode = (tag) => {
    const node = {
      tag,
      children: [],
      textContent: '',
      get firstChild() { return this.children[0] || null; },
      removeChild(ch) {
        const idx = this.children.indexOf(ch);
        if (idx >= 0) this.children.splice(idx, 1);
      },
      appendChild(ch) {
        this.children.push(ch);
        return ch;
      }
    };
    return node;
  };
  const fakeDoc = {
    createTextNode: (text) => ({ type: 'text', textContent: text }),
    createElement: (tag) => makeNode(tag)
  };
  const host = makeNode('div');

  Security.setSafeFormattedText(
    host,
    'Hello <b>Downtown &amp; Uptown</b> <img src=x onerror=alert(1)> <b>[E]</b>',
    fakeDoc
  );

  assert.equal(host.children.length, 4);
  assert.deepEqual(host.children[0], { type: 'text', textContent: 'Hello ' });
  assert.equal(host.children[1].tag, 'b');
  assert.equal(host.children[1].textContent, 'Downtown & Uptown');
  assert.deepEqual(host.children[2], { type: 'text', textContent: ' <img src=x onerror=alert(1)> ' });
  assert.equal(host.children[3].tag, 'b');
  assert.equal(host.children[3].textContent, '[E]');
});

test('launcher scripts use safe quoting and HTTPS shortcut', () => {
  const cmdScript = read('OYUNU_BASLAT.command');
  assert.match(cmdScript, /^#!\/usr\/bin\/env bash/m);
  assert.match(cmdScript, /set -euo pipefail/);
  assert.match(cmdScript, /cd -- "\$\(dirname -- "\$0"\)"/);
  assert.match(cmdScript, /open -- "\$\{TARGET_FILE\}"/);
  const bashExe = process.platform === 'win32' && fs.existsSync('C:\\Program Files\\Git\\bin\\bash.exe')
    ? 'C:\\Program Files\\Git\\bin\\bash.exe'
    : 'bash';
  const normalizedScript = cmdScript.replace(/\r\n/g, '\n');
  execFileSync(bashExe, ['-n'], { input: normalizedScript, stdio: 'pipe' });

  const batScript = read('OYUNU_BASLAT.bat');
  assert.match(batScript, /DisableDelayedExpansion/);
  assert.match(batScript, /start "" "%TARGET_FILE%"/);
  assert.match(batScript, /exit \/b 0/);

  const urlFile = read('Street_Grudge_Oyna.url');
  assert.match(urlFile, /^URL=https:\/\/deswear\.github\.io\/street-grudge\/\s*$/m);
  assert.doesNotMatch(urlFile, /URL=(?:file|javascript):/i);
  assert.doesNotMatch(urlFile, /[A-Za-z]:\\/);
});

test('Security.readLaunchQuery parses Booth mode, language, debug, and a bounded replay seed', () => {
  const empty = { mode: null, lang: null, debug: false, seed: null };
  assert.deepEqual(Security.readLaunchQuery(''), empty);
  assert.deepEqual(Security.readLaunchQuery('?lang=en'), { ...empty, lang: 'en' });
  assert.deepEqual(Security.readLaunchQuery('lang=tr&mode=sf2p'), { ...empty, lang: 'tr' });
  assert.deepEqual(Security.readLaunchQuery('?mode=booth&lang=en&debug=1&seed=finals-42'), {
    mode: 'booth', lang: 'en', debug: true, seed: 'finals-42'
  });
  assert.deepEqual(Security.readLaunchQuery('?mode=booth&seed=%3Cscript%3E'), {
    mode: 'booth', lang: null, debug: false, seed: null
  });
  assert.deepEqual(Security.readLaunchQuery('?lang=<script>alert(1)</script>'), empty);
  assert.deepEqual(Security.readLaunchQuery('?lang=EN&mode=BOOTH&debug=true'), empty);
  assert.deepEqual(Security.readLaunchQuery('?lang=en&lang=tr&mode=booth&debug=0'), {
    mode: 'booth', lang: 'en', debug: false, seed: null
  });
  assert.deepEqual(Security.readLaunchQuery('?lang=en' + '&x='.repeat(200)), empty);
  assert.deepEqual(Security.readLaunchQuery(null), empty);
});

test('Security.readSettings rejects corrupt, oversized, and polluted saves', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v))
  };

  assert.deepEqual(Security.readSettings(mockStorage), {
    v: 1, lang: 'tr', muted: false, music: true, mode: 'sf1p', fighter: 0
  });

  assert.equal(Security.writeSettings(mockStorage, {
    lang: 'en', muted: true, music: false, mode: 'topdown', fighter: 3, __proto__: { pwn: true }, extra: '<img>'
  }), true);
  const saved = Security.readSettings(mockStorage);
  assert.deepEqual(saved, { v: 1, lang: 'en', muted: true, music: false, mode: 'topdown', fighter: 3 });
  assert.equal(Object.prototype.pwn, undefined);

  store.set(Security.SETTINGS_KEY, '{"lang":"javascript:alert(1)","muted":"true","mode":"sf1p;alert(1)","fighter":99,"__proto__":{"x":1}}');
  assert.deepEqual(Security.readSettings(mockStorage), {
    v: 1, lang: 'tr', muted: false, music: true, mode: 'sf1p', fighter: 0
  });

  store.set(Security.SETTINGS_KEY, '<script>alert(1)</script>');
  assert.equal(Security.readSettings(mockStorage).lang, 'tr');
  store.set(Security.SETTINGS_KEY, '{"lang":"en","fighter":"2"}' + ' '.repeat(5000));
  assert.equal(Security.readSettings(mockStorage).lang, 'tr');

  const throwingStorage = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('QuotaExceededError'); }
  };
  assert.equal(Security.readSettings(throwingStorage).mode, 'sf1p');
  assert.equal(Security.writeSettings(throwingStorage, { lang: 'en' }), false);
});
