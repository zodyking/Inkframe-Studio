// The narrator's voice: Voicebox (github.com/jamiepine/voicebox) running hidden on this PC.
// Its official release is downloaded once, on request, checked and unpacked next to the app's own files. Nothing is
// installed in Windows and no text or audio leaves the PC. It starts for the first line and stops when idle.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, rmSync, renameSync, readdirSync, statSync, statfsSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { STATE, Assets, Usage } from '../db.mjs';
import { MODELS } from '../../shared/narrator.js';

export const RELEASE = {
  version: '0.7.3', size: 566636544, sha256: '4fff9ef1ce67c432088da2c2c6ace84a95955b6718cdb0202147322e0c9ae339',
  url: 'https://github.com/jamiepine/voicebox/releases/download/v0.7.3/Voicebox_0.7.3_x64_en-US.msi',
};
const DIR = join(STATE, 'voicebox'), RUN = join(DIR, 'run'), HOME = join(DIR, `engine-${RELEASE.version}`), GOT = join(DIR, 'models.json');
// INKFRAME_VOICEBOX: a voicebox-server program, or the address of one already running. For other systems and tests.
const own = () => process.env.INKFRAME_VOICEBOX || '';
const program = () => own() || join(HOME, 'voicebox-server.exe');
const fail = (message, code) => Object.assign(new Error(message), { code });
const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);

const got = () => { try { return JSON.parse(readFileSync(GOT, 'utf8')); } catch { return []; } };
const keep = (model) => { mkdirSync(DIR, { recursive: true }); writeFileSync(GOT, JSON.stringify([...new Set([...got(), model])])); };
const installed = () => (/^http/.test(own()) ? true : existsSync(program()));
export const status = () => ({ supported: process.platform === 'win32' || !!own(), ready: installed() && got().includes('kokoro'), models: got(), version: RELEASE.version, size: RELEASE.size + MODELS.kokoro * 1e6 });

// ---------- Running it ----------
let live = null, idle; // live: a promise of { base, child }
const port = () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Voicebox 0.7.3 ships two Japanese dictionaries, one of them empty, and looks in the empty one: every Japanese voice
// failed with "Failed initializing MeCab". This points the empty one at the other.
export function dictionary(run) {
  for (const d of readdirSync(run).filter((x) => x.startsWith('_MEI'))) {
    const full = join(run, d, 'unidic', 'dicdir'), lite = join(run, d, 'unidic_lite', 'dicdir');
    if (!existsSync(join(lite, 'mecabrc')) || existsSync(join(full, 'mecabrc'))) continue;
    try { rmSync(full, { recursive: true, force: true }); mkdirSync(join(full, '..'), { recursive: true }); symlinkSync(lite, full, 'junction'); } catch (e) { console.error('Japanese dictionary:', e.message); }
  }
}

async function boot() {
  if (/^http/.test(own())) return { base: own().replace(/\/$/, '') };
  if (!installed()) throw fail('Set up the narrator on the Voices page.', 'no_voicebox');
  const p = await port(), data = join(DIR, 'data'); mkdirSync(data, { recursive: true });
  // Its own temporary folder: what a crash leaves behind is cleared, and dictionary() can find what it unpacked.
  try { rmSync(RUN, { recursive: true, force: true }); } catch {} mkdirSync(RUN, { recursive: true });
  const log = openSync(join(DIR, 'voicebox.log'), 'w');
  const child = spawn(program(), ['--port', String(p), '--data-dir', data, '--parent-pid', String(process.pid)], { cwd: DIR, windowsHide: true, stdio: ['ignore', log, log], env: { ...process.env, VOICEBOX_MODELS_DIR: join(DIR, 'models'), TEMP: RUN, TMP: RUN } });
  closeSync(log);
  let over = ''; child.on('error', (e) => { over = e.message; }); child.on('exit', (c) => { over ||= `stopped (${c})`; live = null; });
  const base = `http://127.0.0.1:${p}`;
  // It unpacks itself on every start, which can take a minute on a slow disk.
  for (const end = Date.now() + 240e3; Date.now() < end; await pause(400)) {
    if (over) throw fail(`Voicebox could not start: ${over}`);
    if (await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) { dictionary(RUN); return { base, child }; }
  }
  child.kill(); throw fail('Voicebox took too long to start. Try again.');
}
const up = () => (live ||= boot().catch((e) => { live = null; throw e; }));
export async function stop() {
  clearTimeout(idle); const was = live; live = null;
  const s = await was?.catch(() => null); if (!s?.child) return;
  const gone = new Promise((r) => { s.child.once('exit', r); });
  await fetch(`${s.base}/shutdown`, { method: 'POST', signal: AbortSignal.timeout(5000) }).catch(() => s.child.kill());
  await Promise.race([gone, pause(8000)]);
}
const rest = () => { clearTimeout(idle); idle = setTimeout(stop, 10 * 60e3); idle.unref(); };

export async function call(path, { json, form, signal, raw } = {}) {
  const { base } = await up();
  const r = await fetch(base + path, { method: json || form ? 'POST' : 'GET', signal, ...(json ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(json) } : form ? { body: form } : {}) });
  if (r.ok) return raw ? Buffer.from(await r.arrayBuffer()) : r.json();
  const b = await r.json().catch(() => ({})), m = b.error?.message || b.detail;
  throw fail(plain(m, r.status), b.error?.code);
}
// Its own words when they are short. A crash report goes to the log, not to the screen.
export function plain(m, status) {
  if (typeof m !== 'string' || !m.trim()) return `Voicebox error ${status}`;
  const s = m.replace(/^Internal error:\s*/i, '').trim();
  if (/out of memory|not enough memory|paging file/i.test(s)) return 'This PC ran out of memory for that voice. Close other programs, or pick a lighter voice.';
  if (s.length <= 160 && !/\n|Traceback|[A-Z]:\\|\/(usr|home|tmp)\//.test(s)) return s;
  console.error('Voicebox:', m); return 'Voicebox could not read that line with this voice. Try again, or pick another voice.';
}

// ---------- Voices to download ----------
const folder = (d) => { try { return readdirSync(d, { recursive: true, withFileTypes: true }).reduce((a, x) => { try { return a + (x.isFile() ? statSync(join(x.parentPath, x.name)).size : 0); } catch { return a; } }, 0); } catch { return 0; } };
export async function fetchModel(model, { signal, note = () => {} } = {}) {
  const of = async () => (await call('/models/status', { signal })).models?.find((m) => m.model_name === model);
  if ((await of())?.downloaded) return keep(model);
  const had = folder(join(DIR, 'models')), drop = () => call('/models/download/cancel', { json: { model_name: model } }).catch(() => {});
  await call('/models/download', { json: { model_name: model }, signal });
  for (let tries = 1; ;) {
    await pause(800);
    if (signal?.aborted) { await drop(); throw fail('Cancelled'); }
    const bad = (await call('/tasks/active', { signal }).catch(() => ({}))).downloads?.find((d) => d.model_name === model && d.status === 'error');
    if (bad) {
      await drop(); console.error('Voicebox download:', bad.error);
      const net = /connect|proxy|retries|resolve host|timed? ?out|429|too many|50\d/i.test(bad.error || '');
      if (!net) throw fail(`The voice could not be downloaded: ${String(bad.error || 'unknown error').slice(0, 160)}`);
      // The download site turns people away for a moment now and then. What has arrived is kept.
      if (tries++ >= 5) throw fail('The voice could not be downloaded. Check the internet connection and try again.');
      for (let i = 0; i < tries * WAIT && !signal?.aborted; i += 250) await pause(250);
      await call('/models/download', { json: { model_name: model }, signal }); continue;
    }
    const m = await of(); if (m?.downloaded && !m.downloading) return keep(model);
    note(Math.max(0, folder(join(DIR, 'models')) - had));
  }
}
const WAIT = +(process.env.INKFRAME_RETRY_MS || 5000);

// ---------- Setting it up ----------
async function download(file, { signal, note }) {
  const r = await fetch(RELEASE.url, { signal }); if (!r.ok || !r.body) throw fail(`Voicebox could not be downloaded (${r.status}).`);
  const out = createWriteStream(file), hash = createHash('sha256'); let n = 0, bad; out.on('error', (e) => { bad = e; });
  for await (const part of r.body) {
    if (bad) throw bad;
    hash.update(part); n += part.length; note(n);
    if (!out.write(part)) await once(out, 'drain');
  }
  await new Promise((ok, no) => { out.once('error', no); out.end(ok); });
  if (hash.digest('hex') !== RELEASE.sha256) throw fail('The Voicebox download was damaged. Try again.');
}
// Windows' own installer service unpacks the package into a folder, without installing it.
const unpack = (file, dir, signal) => new Promise((ok, no) => {
  const p = spawn('msiexec.exe', [`/a "${file}" /qn TARGETDIR="${dir}"`], { windowsHide: true, windowsVerbatimArguments: true, signal });
  p.on('error', no); p.on('exit', (c) => (c === 0 ? ok() : no(fail(c === 1618 ? 'Windows is installing something else. Try again when it is done.' : `Voicebox could not be unpacked (${c}).`))));
});

let busy = false;
export async function setup(args = {}) {
  if (busy) throw fail('The narrator is already being set up.');
  busy = true; try { return await install(args); } finally { busy = false; }
}
async function install({ step = () => {}, signal }) {
  if (!status().supported) throw fail('The narrator needs Windows.');
  const all = Math.round(status().size / 1e6), at = (n, note) => step({ total: all, done: Math.min(all - 1, Math.round(n / 1e6)), note });
  if (!installed()) {
    mkdirSync(DIR, { recursive: true });
    const disk = statfsSync(DIR); if (disk.bavail * disk.bsize < 4e9) throw fail('Setting up the narrator needs 4 GB of free disk space.');
    const file = join(DIR, 'voicebox.msi'), tmp = join(DIR, 'unpack');
    try {
      rmSync(tmp, { recursive: true, force: true });
      await download(file, { signal, note: (n) => at(n, `Downloading ${mb(n)} of ${mb(RELEASE.size)}`) });
      at(RELEASE.size, 'Unpacking');
      await unpack(file, tmp, signal);
      const exe = readdirSync(tmp, { recursive: true }).map(String).find((x) => basename(x).toLowerCase() === 'voicebox-server.exe');
      if (!exe) throw fail('Voicebox could not be unpacked.');
      const from = dirname(join(tmp, exe));
      // Its licenses stay beside it. The rest of the package is Voicebox's own window, which isn't needed.
      rmSync(HOME, { recursive: true, force: true }); mkdirSync(HOME, { recursive: true });
      if (existsSync(join(from, 'legal'))) renameSync(join(from, 'legal'), join(HOME, 'legal'));
      renameSync(join(from, basename(exe)), program());
    } finally { rmSync(file, { force: true }); rmSync(tmp, { recursive: true, force: true }); }
  }
  at(RELEASE.size, 'Starting');
  await up(); rest();
  await fetchModel('kokoro', { signal, note: (n) => at(RELEASE.size + n, `Downloading voices, ${mb(n)}`) });
  step({ total: all, done: all, note: 'Ready' });
  return status();
}
export async function remove() { if (busy) throw fail('The narrator is being set up.'); await stop(); rmSync(DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); return status(); }

// ---------- Speaking ----------
// A recording belongs to the series. Voicebox gets its own copy, named after what is in it.
async function ownVoice({ asset, text }, signal) {
  const a = Assets.get(asset); if (!a) throw fail('The narrator recording is missing. Add it again on the Voices page.');
  const name = `Inkframe ${createHash('sha256').update(asset + text).digest('hex').slice(0, 16)}`;
  const have = (await call('/profiles', { signal })).find((p) => p.name === name); if (have?.sample_count) return have.id;
  const p = have || await call('/profiles', { json: { name, language: 'en', voice_type: 'cloned', default_engine: 'qwen' }, signal });
  const form = new FormData(); form.set('reference_text', text.trim().slice(0, 1000));
  form.set('file', new Blob([Assets.bytes(asset)], { type: a.mime }), `sample.${{ 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/webm': 'webm' }[a.mime] || 'wav'}`);
  await call(`/profiles/${p.id}/samples`, { form, signal });
  return p.id;
}

// One line at a time: a second one would only fight the first for the processor.
let turn = Promise.resolve();
export function speak(args) { const mine = turn.then(() => say(args)); turn = mine.catch(() => {}); return mine; }
async function say({ text, direction, narrator, signal, note }) {
  if (signal?.aborted) throw fail('Cancelled');
  await up(); clearTimeout(idle);
  try {
    const voice = narrator.own ? await ownVoice(narrator.own, signal) : narrator.voiceId;
    const ask = () => call('/v1/audio/speech', { raw: true, signal, json: { model: narrator.own ? narrator.model : 'tts-1', voice, input: text, response_format: 'wav', speed: narrator.pace, ...(direction && /^qwen/.test(narrator.model) ? { instructions: direction.slice(0, 500) } : {}) } });
    const buf = await ask().catch(async (e) => { if (e.code !== 'model_not_downloaded') throw e; await fetchModel(narrator.model, { signal, note }); return ask(); });
    Usage.log({ task: 'voice', provider: 'voicebox', model: narrator.model, tin: text.length });
    return { mime: 'audio/wav', buf, provider: 'voicebox', model: narrator.model, cost: 0 };
  } finally { rest(); }
}
