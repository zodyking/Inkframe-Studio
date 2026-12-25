import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createCipheriv } from 'node:crypto';

// An install from before the vault: plain studio.db, loose asset files, .key next to them.
const root = mkdtempSync(join(tmpdir(), 'ink-vault-'));
const legacy = join(root, 'InkframeData', 'Studio');
mkdirSync(join(legacy, 'assets'), { recursive: true });
mkdirSync(join(legacy, 'Exports', 'Tide'), { recursive: true });
writeFileSync(join(legacy, 'Exports', 'Tide', 'ep1.mp4'), 'video');
const oldKey = randomBytes(32);
writeFileSync(join(legacy, '.key'), oldKey);
const oldSeal = (t) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', oldKey, iv); const e = Buffer.concat([c.update(t, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), e]).toString('base64'); };
const big = randomBytes((1 << 20) * 2 + 1234);
writeFileSync(join(legacy, 'assets', 'a1.png'), big);
{
  const L = new DatabaseSync(join(legacy, 'studio.db'));
  L.exec(`CREATE TABLE series(id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', created INTEGER, updated INTEGER);
CREATE TABLE entities(id TEXT PRIMARY KEY, series_id TEXT NOT NULL, type TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', created INTEGER, updated INTEGER);
CREATE TABLE history(id INTEGER PRIMARY KEY AUTOINCREMENT, entity_id TEXT NOT NULL, name TEXT, data TEXT NOT NULL, source TEXT, at INTEGER);
CREATE TABLE assets(id TEXT PRIMARY KEY, series_id TEXT, kind TEXT, mime TEXT, file TEXT, name TEXT, meta TEXT DEFAULT '{}', created INTEGER);
CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE chats(series_id TEXT PRIMARY KEY, messages TEXT NOT NULL DEFAULT '[]', updated INTEGER);
CREATE TABLE usage(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, task TEXT, provider TEXT, model TEXT, tin INTEGER, tout INTEGER, cost REAL);`);
  L.prepare('INSERT INTO series VALUES(?,?,?,?,?)').run('s1', 'Tidebound', '{"logline":"Salt and storms"}', 1, 2);
  L.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run('e1', 's1', 'character', 'Kaede Akabane', JSON.stringify({ views: { Front: 'a1' } }), 1, 2);
  L.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run('f1', 's1', 'faction', 'Spiral Crew', '{}', 1, 2);
  L.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run('e1', 'Kaede', '{}', 'user', 1);
  L.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)').run('a1', 's1', 'image', 'image/png', 'a1.png', 'Kaede front', '{"prompt":"p"}', 5);
  L.prepare('INSERT INTO settings VALUES(?,?)').run('prefs', '{"lang":"en"}');
  L.prepare('INSERT INTO settings VALUES(?,?)').run('secrets', JSON.stringify({ 'key:openai': oldSeal('sk-test-123') }));
  L.prepare('INSERT INTO chats VALUES(?,?,?)').run('s1', '[{"role":"user","content":"hi"}]', 3);
  L.close();
}

process.env.INKFRAME_HOME = join(root, 'Documents', 'InkFrame Studio');
process.env.INKFRAME_STATE = join(root, 'state');
process.env.INKFRAME_LEGACY = legacy;
process.env.INKFRAME_KEY = randomBytes(32).toString('hex');
const m = await import('../server/db.mjs');

test('old install moves into the vault and is removed', () => {
  assert.equal(m.Series.get('s1').name, 'Tidebound');
  assert.equal(m.Series.get('s1').data.logline, 'Salt and storms');
  assert.equal(m.Entities.get('e1').name, 'Kaede Akabane');
  assert.equal(m.Entities.findByName('s1', 'faction', ' spiral crew'), 'f1');
  assert.deepEqual(m.Assets.bytes('a1'), big);
  assert.equal(m.Assets.get('a1').meta.prompt, 'p');
  assert.equal(m.Settings.get('prefs').lang, 'en');
  assert.equal(m.Secrets.get('key:openai'), 'sk-test-123');
  assert.equal(m.Chats.get('s1')[0].content, 'hi');
  assert.equal(m.Entities.history('e1')[0].name, 'Kaede');
  assert.equal(readFileSync(join(m.EXPORTS, 'Tide', 'ep1.mp4'), 'utf8'), 'video');
  assert.ok(!existsSync(legacy), 'plain copy removed');
  assert.deepEqual(readdirSync(process.env.INKFRAME_HOME).sort(), ['Exports', 'InkFrame Studio.vault', 'Library.vault', 'Series']);
  assert.deepEqual(readdirSync(join(process.env.INKFRAME_HOME, 'Series')), ['Tidebound.vault']);
  assert.ok(!('INKFRAME_KEY' in process.env), 'key not passed on to child processes');
});

test('vault file holds no readable text or media', () => {
  const raw = Buffer.concat([m.VAULT, join(m.HOME, 'Series', 'Tidebound.vault')].map((f) => readFileSync(f)));
  for (const s of ['Tidebound', 'Kaede', 'Salt and storms', 'sk-test-123', 'Spiral']) assert.ok(!raw.includes(s), s);
  assert.ok(!raw.includes(big.subarray(5000, 5064)));
});

test('ranges stream across chunk borders', async () => {
  const read = async (s, e) => { const parts = []; for await (const c of m.Assets.stream('a1', s, e)) parts.push(c); return Buffer.concat(parts); };
  assert.deepEqual(await read(0, big.length - 1), big);
  const s = (1 << 20) - 10, e = (1 << 20) * 2 + 5;
  assert.deepEqual(await read(s, e), big.subarray(s, e + 1));
});

test('new records, edits, undo of a delete', () => {
  const s = m.Series.create('New', { a: 1 });
  const e = m.Entities.create(s.id, 'character', 'Goro');
  m.Entities.update(e.id, { name: 'Goro Akabane', data: { age: '17' } }, { source: 'ai' });
  assert.equal(m.Entities.get(e.id).name, 'Goro Akabane');
  const cur = m.Entities.get(e.id);
  m.Entities.remove(e.id);
  assert.equal(m.Entities.get(e.id), undefined);
  const del = m.History.get(m.History.last(e.id));
  assert.equal(del.data.__deleted.name, 'Goro Akabane');
  m.Entities.put(del.data.__deleted);
  assert.equal(m.Entities.get(e.id).name, cur.name);
  const a = m.Assets.add(s.id, { kind: 'audio', mime: 'audio/mpeg', buf: Buffer.alloc(0), name: 'empty' });
  assert.equal(m.Assets.bytes(a.id).length, 0);
  m.Series.remove(s.id);
  assert.equal(m.Assets.get(a.id), undefined);
});
