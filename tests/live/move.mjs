// Runs two finished exes on Windows: the last one that kept everything in one file, then this one, which gives every series its own.
//   node tests/live/move.mjs <version 1.78.2.exe> <this version.exe>
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'ink [move] ')), PORT = 8961, TOKEN = 'live-move-test', at = `http://127.0.0.1:${PORT}/api`;
const old = join(dir, 'before.exe'), now = join(dir, 'after.exe'); copyFileSync(process.argv[2], old); copyFileSync(process.argv[3], now);
const docs = join(process.env.USERPROFILE, 'Documents', 'InkFrame Studio'), vault = join(docs, 'InkFrame Studio.vault'), shelf = join(docs, 'Series');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), sha = (b) => createHash('sha256').update(b).digest('hex');
const files = () => (existsSync(shelf) ? readdirSync(shelf).sort() : []);
const raw = (method, path, body) => fetch(at + path, { method, headers: { 'x-inkframe': TOKEN, 'x-guard-way': 'sure', ...(body && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}) }, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body });
const call = async (...a) => { const r = await raw(...a), d = await r.json(); if (!r.ok) throw new Error(`${a[0]} ${a[1]}: ${d.error}`); return d; };
const launch = (exe) => spawn(exe, [], { env: { ...process.env, PORT: String(PORT), INKFRAME_TOKEN: TOKEN, INKFRAME_UPDATE_FEED: 'http://127.0.0.1:9/none' }, detached: true, stdio: 'ignore' }).unref();
async function open(exe) {
  launch(exe);
  for (const end = Date.now() + 120e3; Date.now() < end; await wait(300)) { const s = await call('GET', '/update').catch(() => null); if (s) { await call('POST', '/guard/later'); return s.version; } }
  const log = join(process.env.LOCALAPPDATA, 'InkFrame Studio', 'startup.log'); if (existsSync(log)) console.log(readFileSync(log, 'utf8'));
  throw new Error('It did not open');
}
const kill = async (exe) => { spawnSync('taskkill', ['/F', '/T', '/IM', exe.split('\\').at(-1)]); await wait(2500); };
// Everything there is, down to the bytes of every picture and clip.
async function all() {
  const out = {};
  for (const s of (await call('GET', '/series')).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    await call('POST', `/series/${s.id}/open`);
    const media = []; for (const a of await call('GET', `/series/${s.id}/assets`)) media.push([a.id, a.name, sha(Buffer.from(await (await raw('GET', `/assets/${a.id}`)).arrayBuffer()))]);
    out[s.id] = sha(JSON.stringify([await call('GET', `/series/${s.id}`), media.sort((a, b) => (a[0] < b[0] ? -1 : 1))]));
  }
  return out;
}

for (const d of [docs]) rmSync(d, { recursive: true, force: true });
console.log(`Before: ${await open(old)}`);
await call('POST', '/series', { sample: true });
const mine = await call('POST', '/series', { name: 'Glass: 鐘?' }), ren = await call('POST', `/series/${mine.id}/entities`, { type: 'character', name: 'Ren', data: {} });
const { pass } = await call('POST', `/series/${mine.id}/export`, {}), backup = Buffer.from(await (await raw('GET', `/series/${mine.id}/export?pass=${pass}`)).arrayBuffer());
const want = await all(), size = sha(readFileSync(vault)); assert.equal(Object.keys(want).length, 2);
await kill(old);

// Cut off in the middle of the move.
launch(now); let cut = false;
for (const end = Date.now() + 120e3; Date.now() < end; await wait(2)) { const f = files(); if (f.some((n) => n.endsWith('.part'))) { cut = true; break; } if (f.length > 1) break; }
await kill(now); console.log(cut ? `Stopped while moving: ${files().join(', ')}` : 'The move was over too soon to stop it');

console.log(`After: ${await open(now)}`);
assert.deepEqual(await all(), want, 'something changed on the way');
assert.equal(sha(readFileSync(vault)), size, 'the old vault was written to');
assert.deepEqual(files().filter((n) => n.endsWith('.vault')), ['Glass 鐘.vault', 'Thirteenth Bell.vault']); console.log('Every record, picture and clip is the same');

await call('PUT', `/series/${mine.id}`, { name: 'Renamed', data: {}, keys: [] }); assert.ok(files().includes('Renamed.vault')); assert.ok(!files().includes('Glass 鐘.vault'));
await call('PUT', `/entities/${ren.id}`, { data: { epithet: 'Changed' } });
const look = async () => call('POST', '/import', backup), found = await look();
assert.deepEqual(found.series.map((s) => [s.name, s.here.name]), [['Glass: 鐘?', 'Renamed']]);
const { ids: [copy] } = await call('POST', `/import/${found.id}`, { picks: [{ id: mine.id }] }); assert.notEqual(copy, mine.id);
assert.equal((await call('GET', `/entities/${ren.id}`)).data.epithet, 'Changed');
await call('POST', `/import/${(await look()).id}`, { picks: [{ id: mine.id, replace: true }] });
assert.ok(!(await call('GET', `/entities/${ren.id}`)).data.epithet); assert.equal((await call('GET', '/series')).length, 3); assert.equal(files().filter((n) => n.endsWith('.vault')).length, 3);
console.log('An older backup came in as a copy, and then in place of the original');
for (const id of [copy, mine.id]) await call('DELETE', `/series/${id}`);
assert.deepEqual(files().filter((n) => n.endsWith('.vault')), ['Thirteenth Bell.vault']);
const b = await call('POST', '/backup', { ids: Object.keys(want).filter((x) => x !== mine.id) }), whole = Buffer.from(await (await raw('GET', `/backup?pass=${b.pass}`)).arrayBuffer());
assert.equal((await call('POST', '/import', whole)).series[0].name, 'Thirteenth Bell'); console.log(`Backed up ${Math.round(whole.length / 1e6)} MB`);
await kill(now);

await open(now); assert.deepEqual((await call('GET', '/series')).map((s) => s.name), ['Thirteenth Bell']); await kill(now);
await open(old); assert.deepEqual((await call('GET', '/series')).map((s) => s.name), ['Thirteenth Bell']); await kill(old);
console.log('Deleted series stay deleted, and the version before still opens');
process.exit(0);
