// The single vault of older versions becomes a file per series: complete, checked, safe to interrupt, and picked from in a backup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

const KEY = '22'.repeat(32), id = (n) => n.toString(16).padStart(16, '0');
const place = () => { const root = mkdtempSync(join(tmpdir(), 'ink-split-')); return { root, home: join(root, 'home'), old: join(root, 'home', 'InkFrame Studio.vault'), env: { ...process.env, INKFRAME_HOME: join(root, 'home'), INKFRAME_STATE: join(root, 'state'), INKFRAME_KEY: KEY, INKFRAME_LEGACY: '' } }; };
const run = (p, code) => { const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const m = await import('./server/db.mjs'), v = await import('./server/vault.mjs'); const say = (x) => console.log('=' + JSON.stringify(x));\n${code}`], { env: p.env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); const l = r.stdout.split('\n').findLast((x) => x[0] === '='); return l && JSON.parse(l.slice(1)); };
// A vault as version 1.78 left it: three series, media, old versions, chats, spending, a key.
const MAKE = (path, mb) => `
  const F = new v.File(${JSON.stringify(path)}, { make: true }), { randomBytes } = await import('node:crypto'), id = (n) => n.toString(16).padStart(16, '0');
  const q = (t, ...a) => F.db.prepare('INSERT INTO ' + t + ' VALUES(' + a.map(() => '?') + ')').run(...a);
  F.db.exec('BEGIN');
  for (const n of [1, 2, 3]) {
    const s = id(n), e = id(n * 16 + 1), a = id(n * 16 + 2);
    q('series', s, F.E(n === 3 ? 'Tide: "Two"?' : 'Tide'), F.E({ cover: { asset: a } }), 1000, 2000 + n);
    q('entities', e, s, 'character', F.E('Kaede ' + n), F.E({ epithet: 'E' + n, backstory: 'see /api/assets/' + a, views: [{ slot: 'Front', asset: a }] }), 1000, 2000);
    q('history', n, e, F.E('Kaede'), F.E({ epithet: 'before' }), 'user', 1500);
    q('chats', s, F.E([{ role: 'user', content: 'Hi ' + n }]), 1); q('settings', 'setup:' + s, F.E({ n })); q('settings', 'spend:' + e, F.E(n / 2));
    const b = randomBytes(${mb} * (1 << 20) + n); q('assets', a, s, 'image', 'image/png', b.length, F.E('Pic'), F.E({}), 1);
    for (let i = 0; i * v.CHUNK < b.length; i++) q('asset_chunks', a, i, v.sealWith(F.key, b.subarray(i * v.CHUNK, (i + 1) * v.CHUNK), a + ':' + i));
  }
  q('settings', 'prefs', F.E({ lang: 'en' })); q('settings', 'secrets', F.E({ 'key:openrouter': F.E('sk-1').toString('base64') }));
  F.db.prepare('INSERT INTO usage(at,task,cost,sid,label) VALUES(5,?,1.5,?,?)').run('text', id(1), F.E('Kaede'));
  F.db.exec('COMMIT'); F.close();`;
function old(mb = 2) {
  const p = place(), t = place(); mkdirSync(p.home, { recursive: true });
  run(t, MAKE(p.old, mb)); return p;
}
const ALL = `say(m.Series.list().map((s) => ({ id: s.id, name: s.name, chat: m.Chats.get(s.id)[0]?.content, setup: m.Settings.get('setup:' + s.id)?.n, cast: m.Entities.all(s.id).map((e) => [e.id, e.name, e.data.epithet, m.Entities.history(e.id).length, m.Settings.get('spend:' + e.id)]), media: m.Assets.list(s.id).map((a) => a.id + sum(m.Assets.bytes(a.id))) })).sort((a, b) => a.id < b.id ? -1 : 1));`;
const read = (p) => run(p, `const { createHash } = await import('node:crypto'), sum = (b) => createHash('sha256').update(b).digest('hex'); ${ALL}`);
const names = (p) => readdirSync(join(p.home, 'Series')).sort();
const sum = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');

test('every series gets its own file, whole, and the old vault is not touched', () => {
  const p = old(), was = sum(p.old), got = read(p);
  assert.deepEqual(got.map((s) => [s.name, s.chat, s.setup, s.cast]), [1, 2, 3].map((n) => [n === 3 ? 'Tide: "Two"?' : 'Tide', `Hi ${n}`, n, [[id(n * 16 + 1), `Kaede ${n}`, `E${n}`, 1, n / 2]]]));
  assert.deepEqual(names(p), ['Tide (2).vault', 'Tide Two.vault', 'Tide.vault']);
  assert.equal(sum(p.old), was);
  assert.deepEqual(run(p, "say([m.Settings.get('prefs').lang, m.Secrets.get('key:openrouter'), m.Usage.rows(0).map((r) => [r.cost, r.label]), v.troubles()])"), ['en', 'sk-1', [[1.5, 'Kaede']], []]);
  assert.deepEqual(read(p), got, 'the same after another start'); assert.equal(names(p).length, 3);
});

test('stopped in the middle, it carries on and loses nothing', async () => {
  let p, want, cut = 0;
  // A fast disk can finish the whole move between two looks. Then there was nothing to stop, so it starts over on a new vault.
  for (let go = 0; go < 6 && !cut; go++) {
    p = old(24); want = read({ ...p, env: { ...p.env, INKFRAME_HOME: (() => { const q = place(); mkdirSync(q.home, { recursive: true }); copyFileSync(p.old, q.old); return q.home; })() } });
    for (const files of [0, 1, 2]) {
      const c = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/db.mjs'], { env: p.env, stdio: 'ignore' }), over = new Promise((ok) => c.on('exit', ok)); let on = true; over.then(() => { on = false; });
      const dir = join(p.home, 'Series'), at = () => (existsSync(dir) ? readdirSync(dir) : []);
      while (on && !(at().filter((n) => n.endsWith('.vault')).length === files && at().some((n) => n.endsWith('.part')))) await new Promise((r) => setImmediate(r));
      if (on) cut++; c.kill('SIGKILL'); await over;
    }
  }
  assert.ok(cut, 'it was stopped while moving'); assert.deepEqual(read(p), want); assert.equal(names(p).filter((n) => n.endsWith('.vault')).length, 3);
});

test('a series that can not be moved stays usable in the old vault, and moves later', () => {
  // As if there had been no time for any of them.
  const q = old();
  const env = { ...q.env, INKFRAME_MOVE_MS: '0' }, w = { ...q, env };
  assert.equal(read(w).length, 3); assert.equal(names(q).length, 0);
  run(w, `m.Entities.update('${id(17)}', { data: { epithet: 'New' } }); m.Wipe.series('${id(2)}'); const s = m.Series.create('Fresh'); m.Entities.create(s.id, 'character', 'Ren'); say(1)`);
  assert.deepEqual(names(q), ['Fresh.vault']);
  const after = read(q); assert.deepEqual(after.map((s) => s.name).sort(), ['Fresh', 'Tide', 'Tide: "Two"?']);
  assert.equal(after.find((s) => s.id === id(1)).cast[0][2], 'New'); assert.equal(names(q).length, 3);
});

test('a deleted series stays deleted, and the old vault goes after a week', () => {
  const p = old(); read(p); run(p, `m.Wipe.series('${id(1)}')`);
  assert.deepEqual(read(p).map((s) => s.id), [id(2), id(3)]); assert.ok(existsSync(p.old));
  run(p, "const o = v.LIB.meta('old'); v.LIB.meta('old', { ...o, at: o.at - 8 * 864e5 })"); run(p, '');
  assert.ok(!existsSync(p.old)); assert.equal(read(p).length, 2);
});

test('work done in an older version after the move is brought over, never over newer work', () => {
  const p = old(); read(p);
  run(p, `m.Entities.update('${id(33)}', { data: { epithet: 'Here' } })`);
  const t = place(); run(t, `const F = new v.File(${JSON.stringify(p.old)}); for (const n of ['${id(17)}', '${id(33)}']) F.db.prepare('UPDATE entities SET data=? WHERE id=?').run(F.E({ epithet: 'There' }), n); F.db.exec("UPDATE series SET updated=${Date.now() + 1000} WHERE id IN ('${id(1)}','${id(2)}')"); F.close()`);
  const got = read(p); assert.equal(got.length, 4);
  assert.equal(got.find((s) => s.id === id(1)).cast[0][2], 'There'); assert.equal(got.find((s) => s.id === id(2)).cast[0][2], 'Here');
  const copy = got.find((s) => s.name === 'Tide (older version)'); assert.equal(copy.cast[0][2], 'There'); assert.notEqual(copy.cast[0][0], id(33));
  assert.equal(read(p).length, 4, 'once');
});

test('a damaged file, one from another computer and an extra copy harm nothing else', () => {
  const p = old(); read(p); const dir = join(p.home, 'Series');
  writeFileSync(join(dir, 'Broken.vault'), 'x'); copyFileSync(join(dir, 'Tide.vault'), join(dir, 'Tide - Copy.vault'));
  const q = place(); q.env.INKFRAME_KEY = '33'.repeat(32); run(q, "m.Series.create('Theirs')"); copyFileSync(join(q.home, 'Series', 'Theirs.vault'), join(dir, 'Theirs.vault'));
  const r = run(p, 'say([m.Series.list().length, v.troubles()])'); assert.equal(r[0], 3);
  assert.deepEqual(r[1].sort((a, b) => (a.name < b.name ? -1 : 1)), [{ name: 'Broken', why: 'damaged' }, { name: 'Theirs', why: 'other' }]);
  assert.equal(names(p).length, 6, 'nothing is deleted'); assert.equal(readFileSync(join(dir, 'Broken.vault'), 'utf8'), 'x', 'or written to');
});

test('files follow the name of their series; a failed step leaves none behind', () => {
  const p = place();
  assert.deepEqual(run(p, `const s = m.Series.create('One'), { readdirSync } = await import('node:fs'), ls = () => readdirSync(v.SERIES).sort(), out = [ls()];
    m.Series.update(s.id, { name: 'CON' }); out.push(ls()); m.Series.create('con'); out.push(ls().length); m.Series.update(s.id, { name: 'Straße / 鐘' }); out.push(ls().includes('Straße 鐘.vault'));
    try { m.tx(() => { m.Series.create('Nope'); throw new Error('x'); }); } catch {} out.push(ls().length, m.Series.list().length, m.Series.get(s.id).name); say(out)`), [['One.vault'], ['_CON.vault'], 2, true, 2, 2, 'Straße / 鐘']);
});

// --- Backups, in one library
const h = old(); Object.assign(process.env, h.env);
const m = await import('../server/db.mjs'), b = await import('../server/backup.mjs');
const looked = (path) => b.look(Readable.from([readFileSync(path)]));

test('a backup of several series: pick one, add a copy, or replace', async () => {
  const path = await b.makeBackup([id(1), id(2)]), raw = readFileSync(path); assert.ok(!raw.includes('sk-1'));
  m.Entities.update(id(17), { data: { epithet: 'Later' } }); m.Wipe.series(id(2));
  let r = await looked(path); assert.deepEqual(r.series.map((s) => [s.id, s.name, s.counts, !!s.here]).sort(), [[id(1), 'Tide', { character: 1 }, true], [id(2), 'Tide', { character: 1 }, false]]);
  assert.equal(m.Entities.get(id(17)).data.epithet, 'Later', 'looking changes nothing'); assert.equal(m.Series.list().length, 2);
  assert.deepEqual(await b.take(r.id, [{ id: id(2) }]), { ids: [id(2)], failed: [] });
  assert.equal(m.Series.get(id(2)).name, 'Tide (imported)', 'a name that is taken'); assert.equal(m.Entities.get(id(33)).data.epithet, 'E2'); assert.equal(m.Chats.get(id(2))[0].content, 'Hi 2');
  r = await looked(path); const { ids: [copy] } = await b.take(r.id, [{ id: id(1) }]);
  assert.notEqual(copy, id(1)); const e = m.Entities.all(copy)[0], pic = m.Series.get(copy).data.cover.asset;
  assert.equal(e.data.epithet, 'E1'); assert.equal(e.data.views[0].asset, pic); assert.equal(e.data.backstory, `see /api/assets/${pic}`); assert.notEqual(pic, id(18));
  assert.deepEqual(m.Assets.bytes(pic), m.Assets.bytes(id(18))); assert.equal(m.Settings.get(`setup:${copy}`).n, 1); assert.equal(m.Entities.history(e.id).length, 1);
  assert.equal(m.Entities.get(id(17)).data.epithet, 'Later');
  r = await looked(path); await b.take(r.id, [{ id: id(1), replace: true }]);
  assert.equal(m.Entities.get(id(17)).data.epithet, 'E1'); assert.equal(m.Series.list().filter((s) => s.id === id(1)).length, 1);
  assert.equal(names(h).length, m.Series.list().length); assert.ok(names(h).includes('Tide.vault')); await assert.rejects(b.take(r.id, [{ id: id(1) }]), /again/);
});

test('backups from before, old vaults and broken files', async () => {
  const f = join(h.root, 'old.inkframe');
  writeFileSync(f, JSON.stringify({ format: 'inkframe', version: 1, series: { id: 'aaaaaaaaaaaaaaaa', name: 'Bells', data: { cover: { asset: 'cccccccccccccccc' } }, created: 1, updated: 2 }, entities: [{ id: 'bbbbbbbbbbbbbbbb', type: 'character', name: 'Suzu', data: { views: [{ slot: 'Front', asset: 'cccccccccccccccc' }] } }], assets: [{ id: 'cccccccccccccccc', kind: 'image', mime: 'image/png', name: 'x', meta: {}, b64: Buffer.from('pic').toString('base64') }] }));
  let r = await looked(f); assert.equal(r.series[0].name, 'Bells'); await b.take(r.id, [{ id: r.series[0].id }]);
  assert.equal(String(m.Assets.bytes(m.Entities.get('bbbbbbbbbbbbbbbb').data.views[0].asset)), 'pic');
  r = await looked(h.old); assert.equal(r.series.length, 3 - 1, 'a series deleted for good is not in the old vault either'); b.drop(r.id);
  for (const bad of ['{"format":"x"}', 'hello', `SQLite format 3\0${'x'.repeat(5000)}`]) { writeFileSync(f, bad); await assert.rejects(looked(f), /Not an Inkframe|damaged/); }
  assert.deepEqual(readdirSync(join(h.root, 'state', 'temp')).filter((n) => !n.endsWith('.inkframe')), []);
});
