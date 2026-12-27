/**
 * Gives the phones a public https address through a Cloudflare quick tunnel.
 *
 * The laptop only opens an outgoing connection, so neither the Windows firewall
 * nor a router that keeps devices apart can get in the way. No account needed.
 * Used only with --internet; without it nothing here runs.
 */
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

// Version and checksum come from the official release page. The file is checked before every run.
const VERSION = '2026.12.2';
const WINDOWS_SHA256 = '6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264';
const DOWNLOAD_URL = `https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/cloudflared-windows-amd64.exe`;
const CACHE = path.join(__dirname, '.cache');
// A busy 8 GB laptop needed 34 s once and more than 60 s another time
const READY_MS = 180000;
const STALL_MS = 20000;
const POLL_MS = 1500;
const BLIND_POLLS = 6;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function findTunnelUrl(text) {
  const match = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/.exec(text);
  return match ? match[0] : null;
}

const checksum = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Gives up when nothing arrives for a while; a slow but moving download may take its time. */
async function download(url, log, stallMs = STALL_MS) {
  const abort = new AbortController();
  let timer;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(new Error('indirme durdu, internet yavas ya da kesik')), stallMs);
  };
  alive();
  try {
    const response = await fetch(url, { signal: abort.signal });
    if (!response.ok) throw new Error(`indirme hatasi ${response.status}`);
    const total = Number(response.headers.get('content-length'));
    const parts = [];
    let size = 0;
    let shown = 0;
    for await (const part of response.body) {
      alive();
      parts.push(part);
      size += part.length;
      const quarter = total ? Math.floor((size / total) * 4) : 0;
      if (quarter > shown) log(`  %${quarter * 25}`);
      shown = quarter;
    }
    return Buffer.concat(parts);
  } finally {
    clearTimeout(timer);
  }
}

async function getProgram(log) {
  // Elsewhere, use the one installed with the system's package manager
  if (process.platform !== 'win32') return 'cloudflared';
  const file = path.join(CACHE, `cloudflared-${VERSION}.exe`);
  if (fs.existsSync(file) && checksum(fs.readFileSync(file)) === WINDOWS_SHA256) return file;
  log('Cloudflare baglanti programi indiriliyor (yalniz ilk seferde)...');
  const bytes = await download(DOWNLOAD_URL, log);
  if (checksum(bytes) !== WINDOWS_SHA256) throw new Error('indirilen dosya beklenen dosya degil, silindi');
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(file, bytes);
  return file;
}

/** Asked over https, because a too early normal lookup makes routers remember "no such address". */
async function isPublished(url) {
  const query = `https://cloudflare-dns.com/dns-query?name=${new URL(url).hostname}&type=A`;
  try {
    const response = await fetch(query, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
    const answer = await response.json();
    return Array.isArray(answer.Answer) && answer.Answer.length > 0;
  } catch (_) {
    // The question itself failed, which says nothing about the address
    return null;
  }
}

/** Resolves to the public address once phones can open it. */
async function startTunnel(port, options = {}) {
  const log = options.log || (() => {});
  const published = options.isPublished || isPublished;
  const deadline = () => Date.now() + (options.readyMs || READY_MS);
  const program = options.program || await getProgram(log);
  // An own settings file: a config.yml from another project would break a quick tunnel
  fs.mkdirSync(CACHE, { recursive: true });
  const config = path.join(CACHE, 'tunnel.yml');
  fs.writeFileSync(config, 'no-autoupdate: true\n');
  const child = spawn(program, [...(options.args || []), 'tunnel', '--config', config, '--url', `http://127.0.0.1:${port}`],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const stop = () => child.kill();
  process.once('exit', stop);

  let output = '';
  let failure = null;
  const logFile = path.join(CACHE, 'tunnel.log');
  fs.writeFileSync(logFile, '');
  const read = (chunk) => {
    output = (output + chunk).slice(-20000);
    fs.appendFile(logFile, chunk, () => {});
  };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.on('error', (error) => { failure = error.message; });
  child.on('exit', (code) => {
    failure = failure || `program kapandi (${code})`;
    if (options.onExit) options.onExit();
  });

  let url = null;
  let unanswered = 0;
  const registered = () => /Registered tunnel connection/.test(output);
  for (const end = deadline(); Date.now() < end && !failure; await wait(options.pollMs || POLL_MS)) {
    url = url || findTunnelUrl(output);
    if (url && registered()) {
      const answer = await published(url);
      if (answer === null) unanswered += 1;
      if (answer || unanswered >= BLIND_POLLS) return { url, stop };
    }
  }
  stop();
  const stage = !url ? 'Cloudflare adres vermedi'
    : !registered() ? 'Cloudflare sunucusuna baglanilamadi (7844 portu)' : 'adres yayina girmedi';
  throw new Error(`${failure || `zaman asimi, ${stage}`}. Ayrinti: ${logFile}`);
}

module.exports = { startTunnel, findTunnelUrl, download };
