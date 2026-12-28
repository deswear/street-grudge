'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const normalize = (value) => value.replace(/\r\n?/g, '\n');
const read = (file) => normalize(fs.readFileSync(path.join(root, file), 'utf8'));
const index = read('index.html');
const css = read('styles.css').trim();
const scriptPaths = [...index.matchAll(/<script\b[^>]*\bsrc="(src\/[^"?]+\.js)(?:\?[^"]*)?"[^>]*><\/script>/g)]
  .map((match) => match[1]);
const sourceFiles = fs.readdirSync(path.join(root, 'src'))
  .filter((file) => file.endsWith('.js'))
  .map((file) => `src/${file}`)
  .sort();

if (JSON.stringify(scriptPaths.slice().sort()) !== JSON.stringify(sourceFiles)) {
  throw new Error('index.html must load every src/*.js module exactly once');
}

const styleBody = `\n${css}\n`;
const scriptBody = `\n${scriptPaths.map((file) => `/* === ${file} === */\n${read(file).trim()}`).join('\n\n')}\n`;
const hash = (body) => `'sha256-${crypto.createHash('sha256').update(body, 'utf8').digest('base64')}'`;
let bundled = index.replace(/<link rel="stylesheet" href="styles\.css\?v=[^"]+"\s*\/>/, `<style>${styleBody}</style>`);
// Phones need a web address, so the portable file leaves them out
bundled = bundled.replace(/[ \t]*<(?:!-- Optional: phones[^>]*|meta name="phone-server"[^>]*|link [^>]*href="phone\/[^>]*|script [^>]*src="phone\/[^>]*><\/script)>\n/g, '')
  .replace(/ (?:wss|https):\/\/street-grudge-phones[^ ;]*/g, '');
let scriptsInserted = false;
bundled = bundled.replace(/[ \t]*<script defer src="src\/[^"?]+\.js(?:\?[^"]*)?"><\/script>\r?\n?/g, () => {
  if (scriptsInserted) return '';
  scriptsInserted = true;
  return `<script>${scriptBody}</script>\n`;
});

bundled = bundled.replace(/(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]+)("\s*\/>)/i, (match, before, content, after) => {
  const withScripts = content.replace(/script-src\s+[^;]+;/i, `script-src 'self' ${hash(scriptBody)};`);
  const withStyles = withScripts.replace(/style-src\s+[^;]+;/i, `style-src 'self' ${hash(styleBody)};`);
  return `${before}${withStyles}${after}`;
});

if (!scriptsInserted || !/style-src[^;]*'sha256-/.test(bundled) || !/script-src[^;]*'sha256-/.test(bundled)) {
  throw new Error('Unable to build single-file HTML with hash-based CSP');
}

fs.writeFileSync(path.join(root, 'street-grudge-tek-dosya.html'), bundled, 'utf8');