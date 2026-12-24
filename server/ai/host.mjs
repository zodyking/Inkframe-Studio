// A web address for a file on this PC, for models that only fetch reference films from a link. Cloudflare's free quick
// tunnel is used, so there is no account, key or bucket to set up: its small program is downloaded once, checked, and
// started when a clip needs it. The address is random, serves only the films in use, and stops with the clip.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { STATE, Settings } from '../db.mjs';

const FEED = process.env.INKFRAME_TUNNEL_FEED || 'https://api.github.com/repos/cloudflare/cloudflared/releases/latest'; // the setting is for tests
const FROM = process.env.INKFRAME_TUNNEL_FEED ? new URL(FEED).origin : 'https://github.com/cloudflare/cloudflared/releases/download/';
const DNS = process.env.INKFRAME_TUNNEL_DNS || 'https://cloudflare-dns.com/dns-query';
const NAME = process.platform === 'win32' ? 'cloudflared-windows-amd64.exe' : process.platform === 'linux' ? `cloudflared-linux-${process.arch === 'arm64' ? 'arm64' : 'amd64'}` : '';
const DIR = join(STATE, 'tunnel'), EXE = join(DIR, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
// INKFRAME_TUNNEL: a cloudflared program already on this PC. For other systems and tests.
const own = () => process.env.INKFRAME_TUNNEL || '';
const REST = 5 * 60e3, FRESH = 90 * 864e5;
const fail = (message) => Object.assign(new Error(message), { code: 'no_link' });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export const allowed = () => Settings.get('prefs', {}).filmLinks !== false && (!!own() || !!NAME);

// ---------- The program ----------
// Only a file with the size and checksum GitHub publishes for it is ever run.
export const pickBuild = (r, name = NAME, from = FROM) => {
  const a = r?.assets?.find((x) => x.name === name), sha = /^sha256:([0-9a-f]{64})$/i.exec(a?.digest || '')?.[1].toLowerCase();
  return sha && a.size > 0 && String(a.browser_download_url).startsWith(from) ? { url: a.browser_download_url, size: a.size, sha } : null;
};
async function fetchProgram() {
  const r = await fetch(FEED, { headers: { 'user-agent': 'InkframeStudio' }, signal: AbortSignal.timeout(20e3) });
  const b = r.ok && pickBuild(await r.json()); if (!b) throw new Error(`No build to download (${r.status})`);
  const d = await fetch(b.url, { headers: { 'user-agent': 'InkframeStudio' }, signal: AbortSignal.timeout(10 * 60e3) }); if (!d.ok) throw new Error(`Download failed (${d.status})`);
  const buf = Buffer.from(await d.arrayBuffer());
  if (buf.length !== b.size || createHash('sha256').update(buf).digest('hex') !== b.sha) throw new Error('The download did not match the release');
  mkdirSync(DIR, { recursive: true }); const part = `${EXE}.part`;
  writeFileSync(part, buf); if (process.platform !== 'win32') chmodSync(part, 0o755);
  rmSync(EXE, { force: true }); renameSync(part, EXE);
}
async function program() {
  if (own()) return own();
  const have = existsSync(EXE);
  if (!have || Date.now() - statSync(EXE).mtimeMs > FRESH) {
    try { await fetchProgram(); } catch (e) { console.error('Film links:', e.message); if (!existsSync(EXE)) throw fail('The scene film could not be shared with this clip model. Check the internet connection and try again.'); }
  }
  return EXE;
}

// ---------- The films ----------
const files = new Map(); // name: { buf, mime }
export function answer(q, a) {
  const send = (code, head = {}, body) => { a.writeHead(code, { 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...head }); a.end(q.method === 'HEAD' ? undefined : body); };
  if (!['GET', 'HEAD'].includes(q.method)) return send(405);
  const path = q.url.split('?')[0];
  // Some models check that they may download before they do.
  if (path === '/robots.txt') return send(200, { 'content-type': 'text/plain' }, 'User-agent: *\nAllow: /\n');
  const f = files.get(path.slice(1)); if (!f) return send(404);
  const n = f.buf.length, m = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || ''), head = { 'content-type': f.mime, 'accept-ranges': 'bytes' };
  if (!m || (!m[1] && !m[2])) return send(200, { ...head, 'content-length': n }, f.buf);
  const from = m[1] ? +m[1] : Math.max(0, n - +m[2]), to = m[1] && m[2] ? Math.min(n - 1, +m[2]) : n - 1;
  if (from > to) return send(416, { 'content-range': `bytes */${n}` });
  return send(206, { ...head, 'content-length': to - from + 1, 'content-range': `bytes ${from}-${to}/${n}` }, f.buf.subarray(from, to + 1));
}

// ---------- The link ----------
let live = null, idle; // live: a promise of { base, child, server }
async function open() {
  const exe = await program(), server = createServer(answer);
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  mkdirSync(DIR, { recursive: true });
  // An empty settings file of its own: one the user keeps for another tunnel would stop this one.
  const conf = join(DIR, 'empty.yml'); writeFileSync(conf, '');
  const child = spawn(exe, ['tunnel', '--no-autoupdate', '--config', conf, '--url', `http://127.0.0.1:${server.address().port}`], { cwd: DIR, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const me = { child, server }; let said = '', over = '';
  const hear = (d) => { if (said.length < 2e4) said += d; }; child.stdout.on('data', hear); child.stderr.on('data', hear);
  child.on('error', (e) => { over = e.message; }); child.on('exit', (c) => { over ||= `stopped (${c})`; server.close(); if (now === me) { live = null; now = null; } });
  try {
    for (const end = Date.now() + 40e3; !me.base; await pause(150)) {
      me.base = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(said)?.[0] || (own() && /http:\/\/127\.0\.0\.1:\d+(?=\/?\s*\|)/.exec(said)?.[0]);
      if (!me.base && (over || Date.now() > end)) throw new Error(over || 'No address in time');
    }
    // The name takes a moment to exist. Cloudflare is asked directly, because asking too early here is remembered as "no".
    const host = new URL(me.base).hostname;
    for (const end = Date.now() + 60e3; ; await pause(1500)) {
      const d = await fetch(`${DNS}?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) }).then((r) => r.json(), () => null);
      if (d?.Answer?.length) break;
      if (over || Date.now() > end) throw new Error(over || 'The address did not come up in time');
    }
  } catch (e) { child.kill(); server.close(); console.error('Film links:', e.message, said.slice(-600)); throw fail('No link could be made for the scene film. Try again in a minute.'); }
  now = me; return me;
}
let now = null;

// Puts a film online and gives back its address. done() takes it down again.
export async function share(buf, mime = 'video/mp4') {
  if (!allowed()) throw fail('Film links are turned off in Settings.');
  clearTimeout(idle);
  const name = `${randomBytes(18).toString('hex')}.mp4`; files.set(name, { buf, mime });
  const done = () => { files.delete(name); if (!files.size) { clearTimeout(idle); idle = setTimeout(stop, REST); idle.unref(); } };
  try { const { base } = await (live ||= open().catch((e) => { live = null; throw e; })); return { url: `${base}/${name}`, done }; } catch (e) { done(); throw e; }
}
export async function stop() { clearTimeout(idle); const was = live; live = null; const s = await was?.catch(() => null); if (!s) return; now = null; s.server.close(); s.child.kill(); }
