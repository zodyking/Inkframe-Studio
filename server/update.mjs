// Updates from the project's GitHub releases. This program finds and downloads the new exe and checks it against the
// checksum GitHub publishes for it. The desktop shell checks it again, puts it in place of the running copy and restarts.
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, openSync, writeSync, closeSync, fsyncSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Settings, STATE } from './db.mjs';
import { Jobs } from './jobs.mjs';

const REPO = 'zodyking/inkframe-studio', EXE = 'InkframeStudio.exe', EVERY = 3 * 3600e3, STALL = 60e3;
const FEED = process.env.INKFRAME_UPDATE_FEED || `https://api.github.com/repos/${REPO}/releases?per_page=20`; // the setting is for tests
export const OFFICIAL = `https://github.com/${REPO}/releases/download/`;
const FROM = process.env.INKFRAME_UPDATE_FEED ? new URL(FEED).origin : OFFICIAL;
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const DIR = join(STATE, 'update');
const can = !!process.env.INKFRAME_UPDATER;

const parts = (v) => String(v).match(/^v?(\d+)\.(\d+)\.(\d+)$/)?.slice(1).map(Number);
export function newer(a, b) {
  const x = parts(a), y = parts(b); if (!x || !y) return false;
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

// The highest version whose exe is fully uploaded. A release that is still being published has no exe or no checksum yet.
export function pick(releases, from = FROM) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    const a = !r.draft && !r.prerelease && parts(r.tag_name) && r.assets?.find((x) => x.name === EXE && x.state === 'uploaded');
    const sha = a && /^sha256:([0-9a-f]{64})$/i.exec(a.digest || '')?.[1].toLowerCase();
    if (!sha || !(a.size > 0) || !String(a.browser_download_url).toLowerCase().startsWith(from.toLowerCase())) continue;
    if (!best || newer(r.tag_name, best.version)) best = { version: parts(r.tag_name).join('.'), url: a.browser_download_url, size: a.size, sha };
  }
  return best;
}

const s = { state: 'idle', latest: null, done: 0, error: '', checked: 0 };
let staged = null, checking = null;
let updated = process.env.INKFRAME_UPDATED ? VERSION : '', failed = process.env.INKFRAME_UPDATE_FAILED || '';
if (failed) Settings.set('update', { bad: failed });
// Downloads that were used, or never finished.
if (can) rmSync(DIR, { recursive: true, force: true });

const offline = (e) => Object.assign(new Error(e.why || 'GitHub could not be reached.'), { status: 502 });

export function check() {
  return (checking ||= (async () => {
    try {
      const r = await fetch(FEED, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'InkframeStudio' }, signal: AbortSignal.timeout(20e3) });
      if (!r.ok) throw { why: [403, 429].includes(r.status) ? 'GitHub is busy. Try again in an hour.' : `GitHub answered ${r.status}.` };
      const best = pick(await r.json());
      s.latest = best && newer(best.version, VERSION) ? best : null;
      s.checked = Date.now();
    } catch (e) { throw offline(e); } finally { checking = null; }
  })());
}

// What a restart now would cut short.
let requests = 0;
export const watch = { begin: () => { requests++; }, end: () => { requests--; }, exports: new Map() };
export function holding() {
  const all = Jobs.list();
  return { tasks: all.filter((j) => ['queued', 'running'].includes(j.state)).length, drafts: all.filter((j) => j.keep && j.state === 'done').length, exports: watch.exports.size, saving: requests };
}

export const status = () => ({ can, version: VERSION, state: s.state, latest: s.latest && { version: s.latest.version, size: s.latest.size }, done: s.done, error: s.error, checked: s.checked, updated, failed, bad: Settings.get('update', {}).bad || '', holding: holding() });
export function seen() { updated = failed = ''; }

const sum = (file) => new Promise((ok, no) => { const h = createHash('sha256'); createReadStream(file).on('data', (d) => h.update(d)).on('error', no).on('end', () => ok(h.digest('hex'))); });

// Streams the exe to disk. Only a file of the right size and checksum gets its final name.
export async function download(from, dir, progress = () => {}) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `InkframeStudio-${from.version}.exe`), part = `${file}.part`;
  if (existsSync(file) && await sum(file) === from.sha) return file;
  for (const f of readdirSync(dir)) rmSync(join(dir, f), { force: true });
  const ac = new AbortController(); let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL); };
  const fd = openSync(part, 'w'), h = createHash('sha256'); let n = 0;
  try {
    alive();
    const r = await fetch(from.url, { headers: { 'user-agent': 'InkframeStudio' }, signal: ac.signal });
    if (!r.ok) throw new Error(`The download failed (${r.status}).`);
    for await (const c of r.body) {
      alive();
      if (n + c.length > from.size) throw new Error('The download did not match the release.');
      for (let at = 0; at < c.length;) at += writeSync(fd, c, at, c.length - at);
      h.update(c); n += c.length; progress(n);
    }
    if (n !== from.size || h.digest('hex') !== from.sha) throw new Error('The download did not match the release.');
    fsyncSync(fd);
  } catch (e) {
    closeSync(fd); rmSync(part, { force: true });
    throw e.code === 'ENOSPC' ? new Error('There is not enough free disk space.') : /^The /.test(e.message) ? e : new Error('The download was interrupted.');
  } finally { clearTimeout(timer); }
  closeSync(fd); renameSync(part, file);
  return file;
}

export async function install() {
  if (!can) throw Object.assign(new Error('Available in the Windows app.'), { status: 400 });
  if (s.state !== 'idle' && s.state !== 'ready') return status();
  const was = s.state; s.state = 'downloading'; s.error = ''; s.done = 0;
  // Look again first: a newer version may be out since the last check.
  try { await check(); } catch (e) { s.state = was; throw e; }
  if (!s.latest) { s.state = 'idle'; return status(); }
  const get = s.latest;
  download(get, DIR, (n) => { s.done = n; }).then((file) => { staged = { ...get, file }; s.state = 'ready'; }, (e) => { s.state = 'idle'; s.error = e.message; });
  return status();
}

const waiting = new Map();
// "<id> <result>" from the shell.
export function answer(line) {
  const [id, r] = line.trim().split(' '), ok = waiting.get(id);
  if (ok) { waiting.delete(id); ok(r); }
}
const WHY = {
  folder: 'Windows does not let Inkframe Studio change the folder it is in. Move it to another folder and try again.',
  space: 'There is not enough free disk space.',
  changed: 'The downloaded file was changed or removed. Update again.',
  busy: 'Another program is using the Inkframe Studio file. Try again in a moment.',
};

// Returns what is still going on instead of restarting, unless told to go ahead anyway.
export async function restart(force) {
  if (s.state !== 'ready') throw Object.assign(new Error('No update is ready.'), { status: 409 });
  const h = holding();
  if (!force && Object.values(h).some(Boolean)) return { holding: h };
  s.state = 'restarting';
  const id = randomUUID();
  const r = await new Promise((ok) => { waiting.set(id, ok); console.log(`INKFRAME_UPDATE ${id} ${staged.sha} ${staged.version} ${Buffer.from(staged.file).toString('base64')}`); });
  if (r !== 'ok') {
    s.state = r === 'changed' ? 'idle' : 'ready';
    throw Object.assign(new Error(WHY[r] || WHY.busy), { status: 409 });
  }
  setTimeout(() => console.log('INKFRAME_RESTART'), 600); // the page hears about it first
  return { restarting: true };
}

export function start() {
  if (!can) return;
  const look = () => check().catch(() => {});
  setTimeout(look, 3000).unref(); setInterval(look, EVERY).unref();
}
