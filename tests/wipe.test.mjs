// Deleting for good, the PIN, a forgotten PIN, and cleaning up what earlier deletes left behind. The studio runs as the desktop shell runs it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { idsIn, without, filesIn } from '../shared/refs.js';

const id = (c) => c.repeat(16);
test('files leave lists, takes and fields, and nothing else changes', () => {
  const gone = new Set([id('a')]), v = { views: [{ slot: 'Front', asset: id('a') }, { slot: 'Back', asset: id('b') }], scenes: [{ shots: [{ image: id('a'), takes: [id('a'), id('b')], reels: [{ video: id('a') }, { video: id('b') }], text: 'Hi' }] }] };
  assert.deepEqual(without(v, gone), { views: [{ slot: 'Back', asset: id('b') }], scenes: [{ shots: [{ takes: [id('b')], reels: [{ video: id('b') }], text: 'Hi' }] }] });
  assert.equal(without(v, new Set([id('c')])), v);
  assert.ok(idsIn({ text: `see /api/assets/${id('c')} there` }).has(id('c')));
  assert.deepEqual(filesIn(v).sort(), [id('a'), id('b')]);
});

const PIN = 'pin:2580';
const root = mkdtempSync(join(tmpdir(), 'ink-wipe-')), vault = join(root, 'home', 'InkFrame Studio.vault');
const asked = []; let reply = 'ok', base, cookie, child, sayUrl;
async function boot() {
  const url = new Promise((ok) => { sayUrl = ok; });
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.mjs'], { env: { ...process.env, INKFRAME_DESKTOP: '1', INKFRAME_GUARD: '1', INKFRAME_HOME: join(root, 'home'), INKFRAME_STATE: join(root, 'state'), INKFRAME_KEY: '11'.repeat(32), INKFRAME_LEGACY: '' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buf = '';
  child.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) {
    const [w, a, way, m] = buf.slice(0, i).split(' '); buf = buf.slice(i + 1);
    if (w === 'INKFRAME_URL') sayUrl(a);
    if (w === 'INKFRAME_GUARD') { asked.push(`${way}: ${Buffer.from(m, 'base64')}`); child.stdin.write(`${a} ${reply}\n`); }
  } });
  const u = new URL(await url); base = u.origin; cookie = `ink=${u.searchParams.get('t')}`;
}
const quit = () => new Promise((ok) => { child.once('exit', ok); child.stdin.end(); });
after(() => child.kill());
const call = async (method, path, body, way) => {
  const r = await fetch(`${base}/api${path}`, { method, headers: { cookie, ...(body instanceof Buffer ? { 'content-type': 'image/png', 'x-name': 'a.png' } : { 'content-type': 'application/json' }), ...(way ? { 'x-guard-way': way } : {}) }, body: body instanceof Buffer ? body : body && JSON.stringify(body) });
  return { status: r.status, ...(r.headers.get('content-type') === 'application/json' ? { data: await r.json() } : {}), cache: r.headers.get('cache-control') };
};
const put = async (sid, n = 40000) => (await call('POST', `/series/${sid}/assets`, randomBytes(n))).data.id;
const media = async (sid) => (await call('GET', `/series/${sid}/assets`)).data.map((a) => a.id);

test('deleting, end to end', async () => {
  await boot();
  const sid = (await call('POST', '/series', { name: 'Tide' })).data.id;
  assert.equal((await call('GET', `/series/${sid}`)).status, 200, 'a series made here does not ask');
  const likeness = await put(sid), front = await put(sid), shared = await put(sid);
  const e = (await call('POST', `/series/${sid}/entities`, { type: 'character', name: 'Kaede', data: { likeness: [{ asset: likeness }], views: [{ slot: 'Front', asset: front }], images: [{ asset: shared }] } })).data;
  const f = (await call('POST', `/series/${sid}/entities`, { type: 'location', name: 'Harbor', data: { images: [{ asset: shared }] } })).data;
  assert.equal((await call('GET', `/assets/${front}`)).cache, 'no-store', 'the browser keeps no copy');

  // Without a yes nothing goes.
  assert.equal((await call('POST', `/series/${sid}/assets/pass`, { ids: [likeness] })).data.why, 'new', 'the first time, a PIN is made');
  assert.equal((await call('PUT', '/guard/pin', { pin: '12' })).status, 400);
  assert.equal((await call('PUT', '/guard/pin', { pin: '2580' })).data.pin, true);
  const no = await call('POST', `/series/${sid}/assets/pass`, { ids: [likeness], name: 'likeness photo' });
  assert.deepEqual([no.status, no.data.code, no.data.why], [403, 'guard', 'pin']);
  assert.deepEqual(no.data.guard, { len: 4, hello: false, wait: 0 });
  assert.equal((await call('POST', `/series/${sid}/assets/wipe`, { pass: 'made up' })).data.gone, 0);
  assert.equal((await call('DELETE', `/entities/${e.id}`, undefined, 'sure')).status, 403);
  assert.equal((await media(sid)).length, 3);

  // The likeness photo goes, and an old version can't bring it back.
  const { pass } = (await call('POST', `/series/${sid}/assets/pass`, { ids: [likeness], name: 'likeness photo' }, PIN)).data;
  await call('PUT', `/entities/${e.id}`, { data: { ...e.data, likeness: [] } });
  assert.equal((await call('POST', `/series/${sid}/assets/wipe`, { pass })).data.gone, 1);
  assert.equal((await call('POST', `/series/${sid}/assets/wipe`, { pass })).data.gone, 0, 'a yes counts once');
  assert.equal((await call('GET', `/assets/${likeness}`)).status, 404);
  const old = (await call('GET', `/entities/${e.id}/history`)).data[0];
  const back = (await call('POST', `/entities/${e.id}/restore/${old.id}`, {}, PIN)).data;
  assert.deepEqual([back.data.likeness, back.data.views.length], [[], 1]);

  // A record takes the files only it used, today or in an old version, and leaves shared ones.
  const redraw = await put(sid);
  await call('PUT', `/entities/${e.id}`, { data: { ...back.data, views: [{ slot: 'Front', asset: redraw }] } });
  await call('DELETE', `/entities/${e.id}`, undefined, PIN);
  assert.deepEqual(await media(sid), [shared]);
  assert.equal((await call('GET', `/entities/${e.id}/history`)).data.length, 0);

  // From the Media page it leaves the records that show it.
  await call('POST', `/series/${sid}/assets/remove`, { ids: [shared] }, PIN);
  assert.deepEqual((await call('GET', `/entities/${f.id}`)).data.data.images, []);

  // With deletes not protected, the app still has to ask "Delete?" itself.
  assert.equal((await call('PUT', '/guard', { remove: false })).data.why, 'pin');
  await call('PUT', '/guard', { remove: false }, PIN);
  assert.equal((await call('DELETE', `/entities/${f.id}`)).data.why, 'none');
  assert.equal((await call('DELETE', `/entities/${f.id}`, undefined, 'sure')).status, 200);
  await call('PUT', '/guard', { remove: true });
  assert.equal(asked.length, 0, 'Windows was never asked');
  await put(sid);
  await quit();
});

test('a series asks once per run, and a locked one shows nothing', async () => {
  await boot();
  const sid = (await call('GET', '/series')).data.find((s) => s.name === 'Tide').id, open = (way) => call('POST', `/series/${sid}/open`, {}, way);
  assert.equal((await call('GET', `/series/${sid}`)).status, 423);
  assert.equal((await call('GET', `/series/${sid}/export`)).status, 423);
  assert.equal((await call('POST', `/series/${sid}/export`, {}, PIN)).status, 423);
  assert.equal((await open()).data.why, 'pin');
  assert.equal((await open('pin:1111')).data.why, 'wrong');
  assert.equal((await open('windows')).data.why, 'pin', 'Windows is not asked unless that is switched on');
  assert.equal((await call('GET', `/series/${sid}`)).status, 423);
  assert.equal((await open(PIN)).status, 200);
  assert.equal((await call('GET', `/series/${sid}`)).status, 200);
  assert.equal((await open()).status, 200);
});

test('editing, old versions, backups and connections ask too', async () => {
  const sid = (await call('GET', '/series')).data[0].id;
  assert.equal((await call('POST', '/guard/edit', { name: 'Kaede' })).data.why, 'pin');
  assert.equal((await call('POST', '/guard/edit', { name: 'Kaede' }, PIN)).status, 200);
  const e = (await call('POST', `/series/${sid}/entities`, { type: 'character', name: 'Goro' })).data;
  await call('PUT', `/entities/${e.id}`, { data: { ...e.data, epithet: 'The Tide' } });
  const old = (await call('GET', `/entities/${e.id}/history`)).data[0];
  assert.equal((await call('POST', `/entities/${e.id}/restore/${old.id}`)).data.why, 'pin');
  await call('DELETE', `/entities/${e.id}`, undefined, PIN);
  assert.equal((await call('GET', `/series/${sid}/export`)).status, 403, 'no backup without a yes');
  assert.equal((await call('POST', `/series/${sid}/export`)).data.why, 'pin');
  const { pass } = (await call('POST', `/series/${sid}/export`, {}, PIN)).data;
  assert.equal((await call('GET', `/series/${sid}/export?pass=${pass}`)).status, 200);
  assert.equal((await call('GET', `/series/${sid}/export?pass=${pass}`)).status, 403);
  assert.equal((await call('POST', '/chatgpt/signout')).data.why, 'pin');
  assert.equal((await call('DELETE', `/series/${sid}/chat`)).data.why, 'pin');
  // The first key needs nothing and can be taken back at once if it doesn't work.
  assert.equal((await call('PUT', '/providers/openrouter', { key: 'a' })).status, 200);
  assert.equal((await call('PUT', '/providers/openrouter', { key: '' })).status, 200);
  await call('PUT', '/providers/openrouter', { key: 'b' });
  await quit(); await boot();
  assert.equal((await call('PUT', '/providers/openrouter', { key: '' })).data.why, 'pin');
  assert.equal((await call('PUT', '/providers/openrouter', { key: '' }, PIN)).status, 200);
});

test('face or fingerprint, guessing, and a forgotten PIN', async () => {
  const sid = (await call('GET', '/series')).data[0].id, open = (way) => call('POST', `/series/${sid}/open`, {}, way);
  assert.equal((await call('PUT', '/guard', { hello: true })).data.why, 'pin');
  assert.equal((await call('PUT', '/guard', { hello: true }, PIN)).data.hello, true);
  reply = 'cancel'; assert.equal((await open('windows')).data.why, 'pin');
  reply = 'none'; assert.equal((await open('windows')).data.why, 'unable');
  reply = 'ok'; assert.equal((await open('windows')).status, 200);
  assert.equal(asked.at(-1), 'hello: Open Tide');
  // Five wrong tries make everyone wait, the right PIN and a restart included.
  for (let i = 0; i < 4; i++) assert.equal((await call('POST', '/guard/edit', {}, 'pin:0000')).data.why, 'wrong');
  assert.equal((await call('POST', '/guard/edit', {}, 'pin:0000')).data.why, 'wait');
  await quit(); await boot();
  const held = (await call('POST', '/guard/edit', {}, PIN)).data;
  assert.equal(held.why, 'wait'); assert.ok(held.guard.wait > 20 && held.guard.wait <= 30);
  // A new PIN needs the old one, or Windows.
  assert.equal((await call('PUT', '/guard/pin', { pin: '1111' })).status, 403);
  reply = 'wrong'; assert.equal((await call('POST', '/guard/forgot', {}, 'password')).data.why, 'wrong');
  reply = 'unable'; assert.equal((await call('POST', '/guard/forgot')).data.why, 'unable');
  assert.equal((await call('GET', '/guard')).data.pin, true);
  assert.equal((await call('POST', '/guard/forgot', {}, 'signin')).status, 200, 'nobody is shut out of their own work');
  assert.equal((await call('POST', '/guard/edit')).data.why, 'new');
  await call('PUT', '/guard/pin', { pin: '135790' });
  assert.equal((await call('POST', '/guard/change', {}, PIN)).data.guard.len, 6);
  const { pass } = (await call('POST', '/guard/change', {}, 'pin:135790')).data;
  assert.equal((await call('PUT', '/guard/pin', { pin: '2580', pass })).status, 200);
  assert.equal((await open(PIN)).status, 200);
  assert.ok(!JSON.stringify((await call('GET', '/guard')).data).includes('hash'));
  // "Not now" lasts until the app closes.
  reply = 'ok'; await call('POST', '/guard/forgot'); await call('POST', '/guard/later');
  assert.equal((await call('POST', '/guard/edit')).status, 200);
  assert.equal((await call('POST', `/series/${sid}/assets/pass`, { ids: ['aaaaaaaaaaaaaaaa'] })).data.why, 'none');
  await quit(); await boot();
  assert.equal((await call('POST', '/guard/edit')).data.why, 'new');
  await call('PUT', '/guard/pin', { pin: '2580' });
  await quit();
});

test('leftovers are listed first, and the vault gets smaller', async () => {
  // Files from an hour ago, left by an older version of the app.
  { const db = new DatabaseSync(vault); db.exec("UPDATE assets SET created=created-3600000; PRAGMA auto_vacuum=NONE; VACUUM;"); db.close(); }
  reply = 'ok'; await boot();
  const sid = (await call('GET', '/series')).data.find((s) => s.name === 'Tide').id;
  await call('POST', `/series/${sid}/open`, {}, PIN);
  const old = [await put(sid, 3e6), await put(sid, 3e6), await put(sid)];
  const held = await call('POST', `/series/${sid}/entities`, { type: 'location', name: 'Reef', data: { images: [{ asset: old[2] }] } });
  assert.equal(held.status, 200);
  assert.equal((await call('GET', `/series/${sid}/leftovers`)).data.files.length, 1, 'new files are left alone');
  await quit();
  { const db = new DatabaseSync(vault); db.exec('UPDATE assets SET created=created-3600000'); db.close(); }
  await boot(); await call('POST', `/series/${sid}/open`, {}, PIN);
  const { files } = (await call('GET', `/series/${sid}/leftovers`)).data, big = statSync(vault).size;
  assert.equal(files.length, 3);
  assert.ok(!files.some((x) => x.id === old[2]), 'a file in use is not listed');
  assert.equal((await call('POST', `/series/${sid}/leftovers`, { ids: [old[0], old[2]], records: true }, PIN)).data.gone, 1);
  assert.ok(big - statSync(vault).size > 2.5e6, 'the space went back to the disk');
  assert.equal((await media(sid)).length, 3);
  // From here on every delete gives its space back.
  const now = statSync(vault).size;
  await call('POST', `/series/${sid}/assets/remove`, { ids: [old[1]] }, PIN);
  assert.ok(now - statSync(vault).size > 2.5e6);
  await call('DELETE', `/series/${sid}`, undefined, PIN);
  const db = new DatabaseSync(vault, { readOnly: true });
  for (const t of ['series', 'entities', 'history', 'assets', 'asset_chunks']) assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
  db.close();
});
