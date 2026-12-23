import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'ink-up-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_UPDATER = '1';
const exe = randomBytes(300000), sha = createHash('sha256').update(exe).digest('hex');
let releases = [], send = exe, cut = false, api = 200, spare = null, looks = 0;
const web = createServer((q, r) => {
  if (q.url === '/feed') { looks++; r.statusCode = api; return r.end(JSON.stringify(api === 200 ? releases : { message: 'rate limited' })); }
  if (q.url === '/update.json') { r.statusCode = spare ? 200 : 404; return r.end(JSON.stringify(spare)); }
  if (cut) { r.writeHead(200, { 'content-length': exe.length }); r.write(exe.subarray(0, 1000)); return setTimeout(() => r.destroy(), 20); }
  r.end(send);
});
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const at = `http://127.0.0.1:${web.address().port}`;
process.env.INKFRAME_UPDATE_FEED = `${at}/feed`;
const up = await import('../server/update.mjs');
const { number } = await import('../desktop/number.mjs');
const { Jobs } = await import('../server/jobs.mjs');
after(() => { web.close(); rmSync(root, { recursive: true, force: true }); });

const release = (v, x = {}) => ({ tag_name: `v${v}`, assets: [{ name: 'InkframeStudio.exe', state: 'uploaded', size: exe.length, digest: `sha256:${sha}`, browser_download_url: `${at}/x.exe`, ...x }] });
const until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(f()); };

test('versions compare as numbers', () => {
  assert.ok(up.newer('1.10.0', '1.9.9')); assert.ok(up.newer('v2.0.0', '1.99.99'));
  assert.ok(!up.newer('1.9.0', '1.9.0')); assert.ok(!up.newer('1.9.0', '1.10.0')); assert.ok(!up.newer('nightly', '1.0.0'));
});

test('every release gets a higher number than the last, whatever order changes are merged in', () => {
  assert.equal(number('1.49.0', ['v1.48.0', 'v1.9.0', '']), '1.49.0');
  assert.equal(number('1.47.0', ['v1.42.0', 'v1.49.0']), '1.49.1');
  assert.equal(number('1.49.0', ['v1.49.0', 'v1.49.9']), '1.49.10');
  assert.equal(number('1.0.0', ['nightly']), '1.0.0');
});

test('only a finished release from this project counts, whatever order GitHub lists them in', () => {
  const pick = (l) => up.pick(l, at)?.version;
  assert.equal(pick([release('1.9.0'), release('1.10.0'), release('1.2.0')]), '1.10.0');
  assert.equal(pick([{ tag_name: 'v3.0.0', assets: [] }, release('1.2.0')]), '1.2.0');
  assert.equal(pick([release('3.0.0', { digest: null }), release('3.0.1', { state: 'starter' }), release('3.0.2', { browser_download_url: 'https://elsewhere.example/x.exe' }), { ...release('4.0.0'), draft: true }, { ...release('4.0.0'), prerelease: true }]), undefined);
  const real = release('1.2.0', { browser_download_url: 'https://github.com/zodyking/Inkframe-Studio/releases/download/v1.2.0/InkframeStudio.exe' });
  assert.equal(up.pick([real], up.OFFICIAL)?.version, '1.2.0');
  assert.equal(up.pick([release('1.2.0', { browser_download_url: 'https://github.com/zodyking/inkframe-studio-fake/releases/download/v1/InkframeStudio.exe' })], up.OFFICIAL), null);
  assert.equal(pick({ message: 'rate limited' }), undefined);
});

test('a wrong, short or cut-off download is refused and leaves nothing behind', async () => {
  const from = { version: '9.0.0', url: `${at}/x.exe`, size: exe.length, sha }, dir = join(root, 'dl');
  send = Buffer.from(exe); send[5] ^= 1; await assert.rejects(up.download(from, dir), /did not match/);
  send = exe.subarray(0, 100); await assert.rejects(up.download(from, dir), /did not match/);
  send = Buffer.concat([exe, exe]); await assert.rejects(up.download(from, dir), /did not match/);
  cut = true; await assert.rejects(up.download(from, dir), /interrupted/); cut = false;
  assert.deepEqual(readdirSync(dir), []);
  send = exe; assert.deepEqual(readFileSync(await up.download(from, dir)), exe);
});

test('nothing to do on the newest version', async () => {
  releases = [release(up.VERSION)]; await up.check();
  assert.equal(up.status().latest, null);
  assert.equal((await up.install()).state, 'idle');
});

test('a refused check uses the release file, and a failed one says so and keeps what was known', async () => {
  api = 403; spare = [release('98.0.0')]; await up.check();
  assert.equal(up.status().latest.version, '98.0.0'); assert.equal(up.status().problem, '');
  const { checked } = up.status();
  const err = console.error; console.error = () => {};
  spare = null; await assert.rejects(up.check(), /403/); console.error = err;
  assert.match(up.status().problem, /403/); assert.equal(up.status().checked, checked); assert.equal(up.status().latest.version, '98.0.0');
  api = 200; await up.check(); assert.equal(up.status().problem, '');
});

test('coming back to the window looks again, but not twice in a minute', async () => {
  const n = looks; await up.look(); assert.equal(looks, n);
  const now = Date.now; Date.now = () => now() + 61e3;
  try { await up.look(); } finally { Date.now = now; }
  assert.equal(looks, n + 1);
});

test('running work holds the restart back, and the shell is asked only once it is clear', async () => {
  releases = [release('99.0.0')]; await up.check();
  assert.equal(up.status().latest.version, '99.0.0');
  await up.install(); await until(() => up.status().state === 'ready');
  let done; const j = Jobs.submit({ sid: 's', kind: 'x', lane: 'text', keep: true }, () => new Promise((ok) => { done = ok; }));
  assert.equal((await up.restart(false)).holding.tasks, 1);
  done('text'); await until(() => Jobs.get(j.id).state === 'done');
  assert.equal((await up.restart(false)).holding.drafts, 1);
  Jobs.close(j.id);
  up.watch.begin(); assert.equal((await up.restart(false)).holding.saving, 1); up.watch.end();

  const said = [], log = console.log; console.log = (l) => said.push(l);
  try {
    const bad = up.restart(false); up.answer(`${said[0].split(' ')[1]} folder`);
    await assert.rejects(bad, /Move it to another folder/); assert.equal(up.status().state, 'ready');
    const good = up.restart(false); const [, id, sum, v, path] = said[1].split(' ');
    assert.equal(sum, sha); assert.equal(v, '99.0.0'); assert.deepEqual(readFileSync(Buffer.from(path, 'base64').toString()), exe);
    up.answer(`${id} ok`); assert.deepEqual(await good, { restarting: true });
    await until(() => said.includes('INKFRAME_RESTART'));
  } finally { console.log = log; }
});
