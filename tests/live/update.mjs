// Runs the finished exe on Windows and lets it update itself, the way it does from GitHub:
//   node tests/live/update.mjs <this version.exe> <version 99.0.0.exe>
// Then offers it a version that does not open, and one whose file is not what GitHub promised.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [one, two] = process.argv.slice(2), PORT = 8955, TOKEN = 'live-update-test';
const hash = (b) => createHash('sha256').update(b).digest('hex');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// A real program that ends at once with an error.
const broken = readFileSync(join(process.env.SystemRoot, 'System32', 'where.exe'));

let offer = null; // { version, file, sha }
const feed = createServer((q, r) => {
  if (q.url === '/feed') return r.end(JSON.stringify(offer ? [{ tag_name: `v${offer.version}`, assets: [{ name: 'InkframeStudio.exe', state: 'uploaded', size: offer.file.length, digest: `sha256:${offer.sha || hash(offer.file)}`, browser_download_url: `${at}/InkframeStudio.exe` }] }] : []));
  r.end(offer.file);
});
await new Promise((ok) => feed.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${feed.address().port}`;

const call = async (method, path, body) => {
  const r = await fetch(`http://127.0.0.1:${PORT}/api${path}`, { method, headers: { 'x-inkframe': TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const d = await r.json(); if (!r.ok) throw new Error(d.error); return d;
};
const until = async (what, f, sec = 120) => {
  for (const end = Date.now() + sec * 1000; Date.now() < end; await wait(300)) { const x = await Promise.resolve().then(f).catch(() => null); if (x) return x; }
  shot('stuck');
  const log = join(process.env.LOCALAPPDATA, 'InkFrame Studio', 'startup.log'); if (existsSync(log)) console.log(readFileSync(log, 'utf8'));
  throw new Error(`Timed out: ${what}`);
};
mkdirSync('shots', { recursive: true });
function shot(name) { spawnSync('powershell', ['-c', `Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${join(process.cwd(), 'shots', `${name}.png`)}')`]); }

// Where Windows puts a tenth download, marked as coming from the internet.
const dir = mkdtempSync(join(tmpdir(), 'ink [dl] ')), exe = join(dir, 'InkframeStudio (9).exe');
copyFileSync(one, exe);
writeFileSync(`${exe}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
spawn(exe, [], { env: { ...process.env, PORT: String(PORT), INKFRAME_TOKEN: TOKEN, INKFRAME_UPDATE_FEED: `${at}/feed` }, detached: true, stdio: 'ignore' }).unref();
const running = (v) => async () => { const s = await call('GET', '/update'); return s.version === v && s; };
const fetchUpdate = async () => { await call('POST', '/update/install'); return until('the download', async () => { const s = await call('GET', '/update'); return s.state === 'ready' || s.error ? s : null; }); };
const alone = () => until('the old exe to be deleted', () => readdirSync(dir).length === 1, 60);

let s = await until('the app to open', () => call('GET', '/update')); const now = s.version;
assert.ok(s.can && !s.updated); console.log(`Open: ${now}`);
const series = await call('POST', '/series', { name: 'Made before the update' });

offer = { version: '98.0.0', file: readFileSync(two), sha: '0'.repeat(64) };
assert.match((await fetchUpdate()).error, /did not match/); console.log('Refused a file that is not the release');

offer = { version: '98.0.0', file: broken };
assert.equal((await fetchUpdate()).state, 'ready');
assert.deepEqual(await call('POST', '/update/restart', {}), { restarting: true });
s = await until('the old version to come back', async () => { const x = await call('GET', '/update'); return x.failed && x; });
assert.equal(s.version, now); assert.equal(s.failed, '98.0.0'); assert.equal(s.bad, '98.0.0');
assert.equal(hash(readFileSync(exe)), hash(readFileSync(one)));
await alone(); await wait(4000); shot('came-back'); console.log('Came back from a version that does not open');

offer = { version: '99.0.0', file: readFileSync(two) };
assert.equal((await fetchUpdate()).state, 'ready');
const t = Date.now();
assert.deepEqual(await call('POST', '/update/restart', {}), { restarting: true });
s = await until('the new version', running('99.0.0')); console.log(`Updated to 99.0.0, ${((Date.now() - t) / 1000).toFixed(1)}s from click to open`);
assert.equal(s.updated, '99.0.0'); assert.equal(s.latest, null);
assert.equal(hash(readFileSync(exe)), hash(offer.file));
await alone();
assert.ok(!existsSync(`${exe}:Zone.Identifier`), 'Windows would warn about the new file');
assert.ok((await call('GET', '/series')).some((x) => x.id === series.id), 'the library did not survive');
await wait(4000); shot('updated'); console.log('Same name, nothing left behind, library intact');

// Two versions open at once. The older one used to be left with half its files, and never opened again.
const kill = (name) => spawnSync('taskkill', ['/F', '/T', '/IM', name]);
const open = (file, port) => spawn(file, [], { env: { ...process.env, PORT: String(port), INKFRAME_TOKEN: TOKEN, INKFRAME_UPDATE_FEED: `${at}/feed` }, detached: true, stdio: 'ignore' }).unref();
const on = (port) => async () => (await fetch(`http://127.0.0.1:${port}/api/update`, { headers: { 'x-inkframe': TOKEN } })).json();
kill('InkframeStudio (9).exe'); await wait(3000);
const older = join(dir, 'older.exe'), newer = join(dir, 'newer.exe'); copyFileSync(one, older); copyFileSync(two, newer);
offer = null;
open(older, PORT); assert.equal((await until('the older version', on(PORT))).version, now);
open(newer, PORT + 1); assert.equal((await until('the newer version next to it', on(PORT + 1))).version, '99.0.0');
kill('older.exe'); kill('newer.exe'); await wait(3000);
open(older, PORT); assert.equal((await until('the older version again', on(PORT))).version, now);
console.log('Opens again after another version ran next to it');
// A folder that lost files is put right without help, and a deleted library folder is made anew.
const state = join(process.env.LOCALAPPDATA, 'InkFrame Studio'), docs = join(process.env.USERPROFILE, 'Documents', 'InkFrame Studio');
kill('older.exe'); await wait(3000);
for (const d of readdirSync(state).filter((f) => f.startsWith('app-'))) rmSync(join(state, d, 'server'), { recursive: true });
assert.ok(existsSync(join(docs, 'InkFrame Studio.vault'))); rmSync(docs, { recursive: true });
open(older, PORT); assert.equal((await until('the repaired version', on(PORT))).version, now);
assert.deepEqual(await call('GET', '/series'), []); assert.ok(existsSync(join(docs, 'InkFrame Studio.vault')));
console.log('Repaired itself, and started without its Documents folder');
kill('older.exe');
process.exit(0);
