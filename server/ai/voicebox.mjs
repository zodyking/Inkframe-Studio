// Every recorded voice: Voicebox (github.com/jamiepine/voicebox) running hidden on this PC.
// Its official release is downloaded once, on request, checked and unpacked next to the app's own files. Nothing is
// installed in Windows and no text or audio leaves the PC. It starts for the first line and stops when idle.
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream, existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync, rmSync, renameSync, readdirSync, statSync, statfsSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname, join } from 'node:path';
import { STATE, Assets, Usage } from '../db.mjs';
import { MODELS, SAMPLES } from '../../shared/narrator.js';
import { CARRIER, DESIGNER, ENGINES, LANGS, cleanVoice, codeOf, designPrompt, homeOf, hzOf, nativePrompt } from '../../shared/voices.js';
import { pitchOf, readWav, semitones, writeWav } from '../../shared/wave.js';
import { dress, tune } from '../../shared/sfx.js';
import { inAccent } from './sounds.mjs';

export const RELEASE = {
  version: '0.7.3', size: 566636544, sha256: '4fff9ef1ce67c432088da2c2c6ace84a95955b6718cdb0202147322e0c9ae339',
  url: 'https://github.com/jamiepine/voicebox/releases/download/v0.7.3/Voicebox_0.7.3_x64_en-US.msi',
};
const DIR = join(STATE, 'voicebox'), RUN = join(DIR, 'run'), HOME = join(DIR, `engine-${RELEASE.version}`), GOT = join(DIR, 'models.json');
// INKFRAME_VOICEBOX: a voicebox-server program, or the address of one already running. For other systems and tests.
const own = () => process.env.INKFRAME_VOICEBOX || '';
const program = () => own() || join(HOME, 'voicebox-server.exe');
// The same program built for a graphics card. Voicebox downloads it into its own data folder.
const CARDS = { cuda: 'voicebox-server-cuda.exe', rocm: 'voicebox-server-rocm.exe' }, cardDir = (k) => join(DIR, 'data', 'backends', k);
const cardKind = () => (own() ? '' : Object.keys(CARDS).find((k) => existsSync(join(cardDir(k), 'ready')) && existsSync(join(cardDir(k), CARDS[k]))) || '');
const fail = (message, code) => Object.assign(new Error(message), { code });
const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);

const got = () => { try { return JSON.parse(readFileSync(GOT, 'utf8')); } catch { return []; } };
const keep = (model, gone) => { mkdirSync(DIR, { recursive: true }); writeFileSync(GOT, JSON.stringify([...new Set([...got(), model])].filter((m) => m !== gone))); };
const installed = () => (/^http/.test(own()) ? true : existsSync(program()));
export const status = () => ({ supported: process.platform === 'win32' || !!own(), ready: installed() && got().includes('kokoro'), models: got(), version: RELEASE.version, size: RELEASE.size + MODELS.kokoro * 1e6, card: cardKind() });

// ---------- Running it ----------
let live = null, idle; // live: a promise of { base, child }
const port = () => new Promise((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Voicebox 0.7.3 ships two Japanese dictionaries, one of them empty, and looks in the empty one: every Japanese voice
// failed with "Failed initializing MeCab". This points the empty one at the other.
export function dictionary(run) {
  for (const d of ['', ...readdirSync(run).filter((x) => x.startsWith('_MEI') || x === '_internal')]) {
    const full = join(run, d, 'unidic', 'dicdir'), lite = join(run, d, 'unidic_lite', 'dicdir');
    if (!existsSync(join(lite, 'mecabrc')) || existsSync(join(full, 'mecabrc'))) continue;
    try { rmSync(full, { recursive: true, force: true }); mkdirSync(join(full, '..'), { recursive: true }); symlinkSync(lite, full, 'junction'); } catch (e) { console.error('Japanese dictionary:', e.message); }
  }
}

async function boot() {
  if (/^http/.test(own())) return { base: own().replace(/\/$/, '') };
  if (!installed()) throw fail('Set up voices on the Voices page.', 'no_voicebox');
  tidy(); const p = await port(), data = join(DIR, 'data'); mkdirSync(data, { recursive: true });
  // Its own temporary folder: what a crash leaves behind is cleared, and dictionary() can find what it unpacked.
  try { rmSync(RUN, { recursive: true, force: true }); } catch {} mkdirSync(RUN, { recursive: true });
  const log = openSync(join(DIR, 'voicebox.log'), 'w');
  const card = cardKind(), exe = card ? join(cardDir(card), CARDS[card]) : program();
  // Voice downloads give up after 10 seconds of silence unless told to wait longer.
  const child = spawn(exe, ['--port', String(p), '--data-dir', data, '--parent-pid', String(process.pid)], { cwd: DIR, windowsHide: true, stdio: ['ignore', log, log], env: { ...process.env, VOICEBOX_MODELS_DIR: join(DIR, 'models'), TEMP: RUN, TMP: RUN, HF_HUB_DOWNLOAD_TIMEOUT: '20', HF_HUB_ETAG_TIMEOUT: '20' } });
  closeSync(log);
  let over = ''; child.on('error', (e) => { over = e.message; }); child.on('exit', (c) => { over ||= `stopped (${c})`; live = null; });
  const base = `http://127.0.0.1:${p}`;
  // It unpacks itself on every start, which can take a minute on a slow disk.
  for (const end = Date.now() + 240e3; Date.now() < end; await pause(400)) {
    if (over) throw fail(`Voicebox could not start: ${over}`);
    if (await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok, () => false)) { dictionary(card ? cardDir(card) : RUN); return { base, child, card }; }
  }
  child.kill(); throw fail('Voicebox took too long to start. Try again.');
}
const up = () => (live ||= boot().catch((e) => { live = null; throw e; }));
export const start = async () => { await up(); rest(); };
export async function stop() {
  clearTimeout(idle); const was = live; live = null;
  const s = await was?.catch(() => null); if (!s?.child) return tidy();
  const gone = new Promise((r) => { s.child.once('exit', r); });
  await fetch(`${s.base}/shutdown`, { method: 'POST', signal: AbortSignal.timeout(5000) }).catch(() => s.child.kill());
  if (await Promise.race([gone, pause(8000).then(() => true)]) !== true) return tidy();
  // It hangs on to its files while it closes slowly. It runs as two programs, one inside the other.
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(s.child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {}); else s.child.kill('SIGKILL');
  await Promise.race([gone, pause(5000)]); tidy();
}
// Voicebox keeps its own copies of recordings and takes. Once one is deleted here they all go, as soon as it is not
// running, and it gets the voices still in use again when it next speaks. The graphics card version stays.
const STALE = join(DIR, 'forget');
export function forget() { if (!existsSync(DIR)) return; writeFileSync(STALE, ''); if (!live) tidy(); }
export function tidy() {
  if (!existsSync(STALE)) return;
  const data = join(DIR, 'data');
  try {
    rmSync(RUN, { recursive: true, force: true });
    for (const f of existsSync(data) ? readdirSync(data) : []) if (f !== 'backends') rmSync(join(data, f), { recursive: true, force: true });
    rmSync(STALE, { force: true });
  } catch (e) { console.error('Voice copies are cleared on the next start:', e.message); }
}
// Windows lets go of a closed program's files a little later, virus scanners later still.
async function clear(dir) {
  for (const end = Date.now() + 40e3; ;) {
    try { return rmSync(dir, { recursive: true, force: true }); } catch (e) { if (Date.now() > end) throw fail(`Some voice files are still in use. Try again in a minute. (${e.code})`); }
    await pause(1000);
  }
}
const rest = () => { clearTimeout(idle); idle = setTimeout(stop, 10 * 60e3); idle.unref(); };

export async function call(path, { json, form, signal, raw, method } = {}) {
  const { base } = await up();
  // A new connection each time: Voicebox drops idle ones after 5 s, and while it is busy a call can land on one just as it goes.
  const r = await fetch(base + path, { method: method || (json || form ? 'POST' : 'GET'), signal, headers: { connection: 'close', ...(json ? { 'content-type': 'application/json' } : {}) }, ...(json ? { body: JSON.stringify(json) } : form ? { body: form } : {}) });
  if (r.ok) return raw ? Buffer.from(await r.arrayBuffer()) : r.json();
  const b = await r.json().catch(() => ({})), m = b.error?.message || b.detail?.message || b.detail;
  throw Object.assign(fail(plain(m, r.status), b.error?.code), { status: r.status });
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
  if (busy) throw fail('Voices are already being set up.');
  busy = true; try { return await install(args); } finally { busy = false; }
}
async function install({ step = () => {}, signal }) {
  if (!status().supported) throw fail('Voices need Windows.');
  const all = Math.round(status().size / 1e6), at = (n, note) => step({ total: all, done: Math.min(all - 1, Math.round(n / 1e6)), note });
  if (!installed()) {
    mkdirSync(DIR, { recursive: true });
    const disk = statfsSync(DIR); if (disk.bavail * disk.bsize < 4e9) throw fail('Setting up voices needs 4 GB of free disk space.');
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
export async function remove() { if (busy) throw fail('Voices are being set up.'); await stop(); await clear(DIR); return status(); }

// ---------- Engines ----------
const sized = (m) => folder(join(DIR, 'models', `models--${ENGINES[m]?.repo.replace('/', '--') || (m === 'whisper-base' ? 'openai--whisper-base' : 'openai--whisper-large-v3-turbo')}`));
export const engines = async () => ({ ...status(), disk: Object.fromEntries(got().map((m) => [m, sized(m)])), pc: await cardIn() });
export async function removeModel(model) {
  if (!got().includes(model)) return engines();
  try { await up(); await call(`/models/${model}`, { method: 'DELETE' }).catch((e) => { if (!/not found/i.test(e.message)) throw e; }); keep(model, model); } finally { rest(); }
  return engines();
}
const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 8000 }, (e, out) => ok(e ? '' : String(out).trim())));
let card; // { kind, name, gb } or null
async function cardIn() {
  if (card !== undefined || process.platform !== 'win32') return card || null;
  const nv = (await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'])).split('\n')[0];
  if (nv.includes(',')) { const [name, m] = nv.split(','); return (card = { kind: 'cuda', name: name.trim(), gb: Math.round(+m / 1024) }); }
  // Voicebox knows which AMD cards it can use, so it is asked once it runs. Until then the name is enough.
  const amd = (await run('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_VideoController).Name'])).split('\n').map((x) => x.trim()).find((x) => /Radeon (RX|PRO W)[ -]?(7|9)\d{3}/i.test(x));
  return (card = amd ? { kind: 'rocm', name: amd, gb: 0 } : null);
}
// Speed: the program built for the graphics card, about 3 GB, downloaded and checked by Voicebox itself.
export async function useCard({ kind, signal, step = () => {} }) {
  if (!CARDS[kind]) throw fail('No supported graphics card was found.');
  if (!installed()) throw fail('Set up voices first.');
  const dir = cardDir(kind), disk = statfsSync(DIR); if (disk.bavail * disk.bsize < 12e9) throw fail('This needs 12 GB of free disk space.');
  clearTimeout(idle);
  try {
    await up(); await call(`/backend/download-${kind}`, { method: 'POST', signal });
    for (let quiet = 0; ;) {
      await pause(800);
      if (signal?.aborted) { await stop(); rmSync(dir, { recursive: true, force: true }); throw fail('Cancelled'); }
      const s = await call(`/backend/${kind}-status`).catch(() => null), p = s?.download_progress;
      if (p?.status === 'error') throw fail(plain(p.error, 500));
      if (p?.status === 'complete' || (s?.available && !s.downloading && ++quiet > 5)) break;
      if (p?.total) step({ total: Math.round(p.total / 1e6), done: Math.min(Math.round(p.total / 1e6) - 1, Math.round(p.current / 1e6)), note: /extract/i.test(p.filename) ? 'Unpacking' : /verif/i.test(p.filename) ? 'Checking' : `${mb(p.current)} of ${mb(p.total)}` });
    }
    await stop(); writeFileSync(join(dir, 'ready'), '');
    step({ note: 'Starting' });
    // A card or driver it can't work with: back to the processor, rather than no voices at all.
    await up().catch((e) => { rmSync(join(dir, 'ready'), { force: true }); throw fail(`The graphics card version did not start. ${e.message}`); });
  } finally { rest(); }
  return engines();
}
export async function dropCard() { await stop(); for (const k in CARDS) await clear(cardDir(k)); return engines(); }

// ---------- Speaking ----------
const EXT = { 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/ogg': 'ogg', 'audio/flac': 'flac', 'audio/webm': 'webm' };
const upload = (form, a, buf, name) => form.set('file', new Blob([buf], { type: a.mime }), `${name}.${EXT[a.mime] || 'wav'}`);
const named = (x) => `Inkframe ${createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24)}`;
// What Voicebox speaks from. Ready-made voices and recordings are kept; a description changes with every nudge, so it isn't.
async function profile(v, signal) {
  const { engine } = ENGINES[v.model], samples = v.samples?.slice(0, 5), name = named(v.preset ? ['preset', v.preset] : v.prompt ? ['design', v.prompt, Date.now()] : ['own', samples]);
  const have = (await call('/profiles', { signal })).find((p) => p.name === name);
  if (have && (!samples || have.sample_count >= samples.length)) return { id: have.id };
  if (have) await call(`/profiles/${have.id}`, { method: 'DELETE' }).catch(() => {});
  const base = v.preset ? { voice_type: 'preset', preset_engine: engine, preset_voice_id: v.preset.split(':')[1], default_engine: engine } : v.prompt ? { voice_type: 'designed', design_prompt: v.prompt.slice(0, 2000), default_engine: engine } : { voice_type: 'cloned' };
  const p = await call('/profiles', { json: { name, language: v.lang, ...base }, signal });
  try {
    for (const s of samples || []) {
      const a = Assets.get(s.asset); if (!a) throw fail('The recording of this voice is missing. Add it again on the Voices page.');
      const form = new FormData(); form.set('reference_text', s.text.trim().slice(0, 1000)); upload(form, a, Assets.bytes(s.asset), 'sample');
      await call(`/profiles/${p.id}/samples`, { form, signal });
    }
  } catch (e) { await call(`/profiles/${p.id}`, { method: 'DELETE' }).catch(() => {}); throw e; }
  return { id: p.id, once: !!v.prompt };
}
async function generate(v, text, direction, { signal, note = () => {} }) {
  const e = ENGINES[v.model]; if (!e) throw fail('That voice engine is not available.');
  if (v.samples && !v.samples.length) throw fail('Write down the words of the recording first.');
  const load = () => fetchModel(v.model, { signal, note: (n) => note(`Downloading ${e.name}, ${mb(n)}`) });
  if (!got().includes(v.model)) await load();
  const p = await profile(v, signal);
  try {
    const instruct = e.act ? [direction, v.style].filter(Boolean).join('. ').slice(0, 500) : '';
    const ask = () => call('/generate', { signal, json: { profile_id: p.id, text: text.slice(0, 20000), max_chunk_chars: v.accent ? 5000 : 800, language: v.lang, engine: e.engine, ...(e.size ? { model_size: e.size } : {}), seed: v.seed ?? 7, ...(instruct ? { instruct } : {}), effects_chain: [], normalize: true, require_downloaded: true } });
    const job = await ask().catch(async (err) => { if (err.status !== 409) throw err; await load(); return ask(); });
    if (!job?.id) throw fail('Voicebox did not take the line. Try again.');
    try {
      for (let wait = 150; ; wait = Math.min(1000, wait * 1.3)) {
        await pause(wait);
        if (signal?.aborted) { await call(`/generate/${job.id}/cancel`, { method: 'POST' }).catch(() => {}); throw fail('Cancelled'); }
        const h = await call(`/history/${job.id}`);
        if (h.status === 'failed') throw fail(plain(h.error, 500));
        if (h.status === 'completed') break;
        note(h.status === 'loading_model' ? `Starting ${e.name}` : 'Speaking');
      }
      return await call(`/audio/${job.id}`, { raw: true, signal });
    } finally { await call(`/history/${job.id}`, { method: 'DELETE' }).catch(() => {}); }
  } finally { if (p.once) await call(`/profiles/${p.id}`, { method: 'DELETE' }).catch(() => {}); }
}

// One thing at a time: a second line would only fight the first for the processor.
let turn = Promise.resolve();
const next = (fn) => { const mine = turn.then(async () => { await up(); clearTimeout(idle); try { return await fn(); } finally { rest(); } }); turn = mine.catch(() => {}); return mine; };
// voice: request() or quickRequest() from shared/voices.js.
export const speak = ({ text, direction = '', voice, signal, note }) => {
  if (signal?.aborted) throw fail('Cancelled');
  return next(async () => {
    if (signal?.aborted) throw fail('Cancelled');
    const line = voice.accent && voice.lang === 'en' && voice.model === 'kokoro' ? inAccent(text, voice.accent, voice.strength) : text;
    let sound = readWav(await generate(voice, line, direction, { signal, note }));
    if (voice.hz) { // tuned to the pitch that was asked for, as far as it still sounds like a person
      const mid = pitchOf(sound).mid, by = mid ? Math.max(-6, Math.min(7, semitones(mid, voice.hz))) : 0;
      if (Math.abs(by) > 0.3) sound = tune(sound, by);
    }
    const buf = Buffer.from(writeWav(dress(sound, voice)));
    Usage.log({ task: 'voice', provider: 'voicebox', model: voice.model, tin: text.length });
    return { mime: 'audio/wav', buf, provider: 'voicebox', model: voice.model, cost: 0 };
  });
};
// One try at a voice made from its description: { take, ref, text }. ref is the recording its lines will be copied from,
// text the words in it. With an accent from another language the voice first speaks that language, and take is that same
// voice in English. save(sound, text) keeps a sound and returns its id.
export async function audition({ traits, text, seed, save, signal, note = () => {} }) {
  const t = cleanVoice({ src: 'design', traits }).traits, home = homeOf(t), lang = home ? home.lang : codeOf(t.lang), said = home ? SAMPLES[LANGS[lang]] : text;
  const ask = (seed) => speak({ text: said, signal, note, voice: { model: DESIGNER, lang, prompt: home ? nativePrompt(t) : designPrompt(t), seed, pace: 1, fx: [], style: '' } });
  const off = (r) => { const mid = pitchOf(readWav(r.buf)).mid; return mid ? Math.abs(semitones(mid, hzOf(t))) : 99; };
  // The Designer sometimes misses the pitch by a mile. One more try, and the closer one counts.
  let r = await ask(seed); if (off(r) > 4) { const two = await ask(seed + 1); if (off(two) < off(r)) r = two; }
  const ref = save(r, said); if (!home) return { take: ref, ref, text: said };
  const line = await speak({ text, signal, note, voice: { model: CARRIER, lang: 'en', samples: [{ asset: ref, text: said }], seed, pace: 1, fx: [], style: '' } });
  return { take: save(line, text), ref, text: said };
}
// Writes down what is said in a recording.
export const hear = ({ asset, lang, signal, note = () => {} }) => next(async () => {
  const a = Assets.get(asset); if (!a) throw fail('That recording is gone.');
  if (!got().includes('whisper-base')) await fetchModel('whisper-base', { signal, note: (n) => note(`Downloading the listener, ${mb(n)}`) });
  const form = new FormData(); upload(form, a, Assets.bytes(asset), 'clip'); form.set('model', 'base'); if (lang) form.set('language', lang);
  return { text: String((await call('/transcribe', { form, signal })).text || '').trim() };
});
// A recorded voice to and from Voicebox's own app.
export const exportVoice = (v) => next(async () => { const p = await profile(v); return call(`/profiles/${p.id}/export`, { raw: true }); });
export const importVoice = (sid, buf) => next(async () => {
  const form = new FormData(); form.set('file', new Blob([buf], { type: 'application/zip' }), 'voice.zip');
  const p = await call('/profiles/import', { form });
  try {
    const samples = [];
    for (const s of (await call(`/profiles/${p.id}/samples`)).slice(0, 5)) samples.push({ asset: Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf: await call(`/samples/${s.id}`, { raw: true }), name: `${p.name} recording` }).id, text: s.reference_text });
    return { name: p.name, lang: p.language, samples };
  } finally { await call(`/profiles/${p.id}`, { method: 'DELETE' }).catch(() => {}); }
});
