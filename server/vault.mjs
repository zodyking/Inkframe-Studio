// Where everything is kept, in Documents/InkFrame Studio:
//   Library.vault          settings, connections, spending
//   Series/<name>.vault    one series each, with its records, old versions, chat and media
// Every file is a SQLite database whose names, texts and media are sealed with AES-256-GCM. Its key is wrapped by a
// per-device key (Windows: DPAPI, passed in by the desktop shell), so it opens only for this Windows account on this computer.
import { DatabaseSync } from 'node:sqlite';
import { closeSync, mkdirSync, existsSync, openSync, readSync, readFileSync, writeFileSync, readdirSync, renameSync, rmSync, statSync, statfsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { randomBytes, createCipheriv, createDecipheriv, createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { idsIn } from '../shared/refs.js';

const win = process.platform === 'win32';
export const HOME = process.env.INKFRAME_HOME || join(win ? join(process.env.USERPROFILE || homedir(), 'Documents') : join(homedir(), 'Documents'), 'InkFrame Studio');
// Machine-local state (device key, ChatGPT session). Never synced with the Documents folder.
export const STATE = process.env.INKFRAME_STATE || (win ? join(process.env.LOCALAPPDATA || homedir(), 'InkFrame Studio') : join(homedir(), '.local', 'share', 'inkframe-studio'));
export const VAULT = join(HOME, 'Library.vault');
export const SERIES = join(HOME, 'Series');
export const OLD_VAULT = join(HOME, 'InkFrame Studio.vault'); // versions before 1.80 kept everything in this one file
export const EXPORTS = join(HOME, 'Exports');
mkdirSync(SERIES, { recursive: true });
mkdirSync(STATE, { recursive: true });

// --- Crypto
export const sealWith = (key, buf, aad) => {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
};
export const openWith = (key, u8, aad) => {
  const b = Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
};

const DEVICE = (() => {
  const env = process.env.INKFRAME_KEY; delete process.env.INKFRAME_KEY;
  if (env && /^[0-9a-f]{64}$/i.test(env)) return Buffer.from(env, 'hex');
  const f = join(STATE, 'device.key');
  if (!existsSync(f)) writeFileSync(f, randomBytes(32), { mode: 0o600 });
  return readFileSync(f);
})();

// --- One file. Series files, the library, the old single vault and backups all have the same tables.
const TABLES = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v BLOB);
CREATE TABLE IF NOT EXISTS series(id TEXT PRIMARY KEY, name BLOB, data BLOB, created INTEGER, updated INTEGER);
CREATE TABLE IF NOT EXISTS entities(id TEXT PRIMARY KEY, series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE, type TEXT NOT NULL, name BLOB, data BLOB, created INTEGER, updated INTEGER);
CREATE INDEX IF NOT EXISTS ent_series ON entities(series_id, type);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, entity_id TEXT NOT NULL, name BLOB, data BLOB, source TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS hist_ent ON history(entity_id, at);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, series_id TEXT, kind TEXT, mime TEXT, size INTEGER, name BLOB, meta BLOB, created INTEGER);
CREATE INDEX IF NOT EXISTS asset_series ON assets(series_id, kind);
CREATE TABLE IF NOT EXISTS asset_chunks(asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE, n INTEGER NOT NULL, data BLOB NOT NULL, PRIMARY KEY(asset_id, n));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value BLOB);
CREATE TABLE IF NOT EXISTS chats(series_id TEXT PRIMARY KEY, messages BLOB, updated INTEGER);
CREATE TABLE IF NOT EXISTS gone(id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, task TEXT, provider TEXT, model TEXT, tin INTEGER, tout INTEGER, cost REAL);
CREATE INDEX IF NOT EXISTS usage_at ON usage(at);
`;
// Never writes into something that only has the name of one.
export const isVault = (path) => { const b = Buffer.alloc(15), fd = openSync(path, 'r'); try { readSync(fd, b, 0, 15, 0); } finally { closeSync(fd); } return b.toString('latin1') === 'SQLite format 3'; };
let depth = 0;
const begun = new Set(), made = new Set(), renamed = new Set();

export class File {
  // make: a new file. key: the key it gets. open: the key is kept in the file itself, for backups. read: look, change nothing.
  constructor(path, { make, key, open, read } = {}) {
    this.path = path; this.read = !!read;
    const fresh = !read && !existsSync(path);
    if (fresh && !make) throw Object.assign(new Error('missing'), { why: 'damaged' });
    try {
      if (!fresh && !make && !isVault(path)) throw new Error('not a series file');
      this.connect();
      if (!read) {
        this.db.exec(`PRAGMA auto_vacuum=INCREMENTAL; PRAGMA journal_mode=DELETE; ${TABLES}`);
        // What each request was for. Older vaults have the table without it.
        const have = new Set(this.db.prepare('PRAGMA table_info(usage)').all().map((c) => c.name));
        for (const [name, type] of [['cached', 'INTEGER'], ['sid', 'TEXT'], ['work', 'TEXT'], ['ref', 'TEXT'], ['label', 'BLOB']]) if (!have.has(name)) this.db.exec(`ALTER TABLE usage ADD COLUMN ${name} ${type}`);
      }
      const plain = this.raw('key.open'), wrapped = this.raw('key.device');
      this.device = !plain;
      if (plain) this.key = Buffer.from(plain);
      else if (wrapped) { try { this.key = openWith(DEVICE, wrapped, 'key.device'); } catch { throw Object.assign(new Error(`${path} is locked to another computer or Windows account.`), { why: 'other' }); } }
      else {
        if (!make) throw new Error('no key');
        this.key = key || randomBytes(32); this.device = !open;
        // Versions of its own are numbered from a place no other file uses, so one number means one version everywhere.
        this.db.exec('BEGIN');
        this.db.prepare('INSERT INTO meta VALUES(?,?)').run('version', Buffer.from('2'));
        if (!this.db.prepare("SELECT 1 FROM sqlite_sequence WHERE name='history'").get()) this.db.prepare("INSERT INTO sqlite_sequence(name,seq) VALUES('history',?)").run(2 ** 32 + randomBytes(6).readUIntBE(0, 6) * 8);
        this.db.prepare('INSERT INTO meta VALUES(?,?)').run(open ? 'key.open' : 'key.device', open ? this.key : sealWith(DEVICE, this.key, 'key.device'));
        this.db.exec('COMMIT');
      }
    } catch (e) { this.close(); e.why ||= /busy|locked/i.test(e.message) ? 'busy' : 'damaged'; throw e; }
  }
  connect() {
    this.db = new DatabaseSync(this.path, { readOnly: this.read });
    this.db.exec('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; PRAGMA trusted_schema=OFF;'); // another copy of the app may be saving
  }
  close() { try { this.db?.close(); } catch {} this.db = null; }
  prepare(sql) {
    if (depth && !this.read && !begun.has(this)) { this.db.exec('BEGIN'); begun.add(this); }
    return this.db.prepare(sql);
  }
  raw(k) { return this.db.prepare('SELECT v FROM meta WHERE k=?').get(k)?.v; }
  meta(k, v) {
    if (v === undefined) { const r = this.raw(k); return r ? JSON.parse(Buffer.from(r).toString('utf8')) : undefined; }
    this.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(k, Buffer.from(JSON.stringify(v)));
  }
  E(v) { return sealWith(this.key, Buffer.from(typeof v === 'string' ? v : JSON.stringify(v ?? null), 'utf8')); }
  text(b) { return b == null ? '' : openWith(this.key, b).toString('utf8'); }
  S(b) { try { return this.text(b); } catch { return ''; } }
  J(b, d = {}) { try { return JSON.parse(this.S(b)); } catch { return d; } }
  // Whether this file is the one that answers for a series. The old vault may only answer for some of its own.
  holds(sid) { return !this.only || this.only.has(sid); }
  size(sid) { return this.prepare('SELECT SUM(size) n FROM assets WHERE series_id=?').get(sid).n || 0; }
}

// Writes to several files belong together: each joins when it is first used.
export function tx(fn) {
  if (depth++) { try { return fn(); } finally { depth--; } }
  let out;
  try { out = fn(); for (const f of begun) f.db.exec('COMMIT'); }
  catch (e) {
    for (const f of begun) if (f.db.isTransaction) f.db.exec('ROLLBACK');
    for (const f of made) { files.delete(f); f.close(); rmSync(f.path, { force: true }); }
    renamed.clear(); throw e;
  } finally { depth--; begun.clear(); made.clear(); }
  for (const f of renamed) named(f);
  renamed.clear();
  return out;
}

// --- Copying a series from one file to another
const OWN = ['setup', 'creator', 'audit', 'facts'];
export const ownerOf = (key) => { const m = /^(setup|creator|audit|facts|spend):(.+)$/.exec(key); return m && (m[1] === 'spend' ? { entity: m[2] } : { sid: m[2] }); };
export const CHUNK = 1 << 20;

// Everything that belongs to a series, opened, always in the same order. Anything that can't be read stops it.
function* contents(f, sid) {
  const all = (sql, ...a) => f.prepare(sql).all(...a), used = new Set();
  const s = f.prepare('SELECT * FROM series WHERE id=?').get(sid); if (!s) throw new Error('This series is gone.');
  const open = (r) => { const data = f.text(r.data); idsIn(JSON.parse(data || '{}'), used); return { ...r, name: f.text(r.name), data }; };
  yield ['series', open(s)];
  const ents = all('SELECT * FROM entities WHERE series_id=? ORDER BY rowid', sid), mine = new Set(ents.map((e) => e.id));
  for (const e of ents) yield ['entities', open(e)];
  for (const h of all('SELECT * FROM history ORDER BY id')) {
    // A record that was taken out and can still come back has no row of its own any more.
    if (mine.has(h.entity_id) || (h.source === 'delete' && f.J(h.data).__deleted?.seriesId === sid)) yield ['history', { ...h, name: f.S(h.name), data: f.S(h.data) }];
  }
  for (const c of all('SELECT * FROM chats WHERE series_id=?', sid)) yield ['chats', { ...c, messages: f.text(c.messages) }];
  for (const key of [...OWN.map((k) => `${k}:${sid}`), ...ents.map((e) => `spend:${e.id}`)]) for (const x of all('SELECT * FROM settings WHERE key=?', key)) yield ['settings', { ...x, value: f.text(x.value) }];
  for (const a of all('SELECT * FROM assets ORDER BY rowid')) {
    if (a.series_id !== sid && !(used.has(a.id) && !f.prepare('SELECT 1 FROM series WHERE id=?').get(a.series_id))) continue;
    yield ['assets', { ...a, series_id: sid, name: f.text(a.name), meta: f.text(a.meta) }];
    let size = 0;
    for (let n = 0; n === 0 || n * CHUNK < a.size; n++) {
      const c = f.prepare('SELECT data FROM asset_chunks WHERE asset_id=? AND n=?').get(a.id, n); if (!c) throw new Error('A picture or clip could not be read.');
      const data = openWith(f.key, c.data, `${a.id}:${n}`); size += data.length;
      yield ['asset_chunks', { asset_id: a.id, n, data }];
    }
    if (size !== a.size) throw new Error('A picture or clip could not be read.');
  }
}
const mark = (hash, [table, r]) => { for (const v of [table, ...Object.entries(r).flatMap(([k, x]) => (table === 'history' && k === 'id' ? [] : [k, x]))]) { const b = Buffer.isBuffer(v) ? v : Buffer.from(String(v)); hash.update(`${b.length}:`); hash.update(b); } };

// New ids for a copy that stands next to the original, everywhere they are written, inside texts too.
function renumber(ids) {
  const s = (v) => ids.get(v) || v.replace(/\b[0-9a-f]{16}\b/g, (x) => ids.get(x) || x);
  const walk = (v) => (typeof v === 'string' ? s(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [s(k), walk(x)])) : v);
  const json = (t) => { try { return JSON.stringify(walk(JSON.parse(t))); } catch { return t; } };
  return (table, r) => {
    const out = { ...r };
    for (const k of ['id', 'series_id', 'entity_id', 'asset_id', 'key']) if (typeof out[k] === 'string') out[k] = k === 'key' ? out[k].replace(/:(.+)$/, (_, id) => `:${s(id)}`) : s(out[k]);
    for (const k of ['data', 'messages', 'value', 'meta']) if (typeof out[k] === 'string') out[k] = json(out[k]);
    if (table === 'history') out.id = null;
    return out;
  };
}
export const uid = () => randomUUID().replace(/-/g, '').slice(0, 16);

// Copies, then reads the copy back and compares it with what was read from the original. Yields after each piece of media.
// fresh: gives everything new ids. name: what the copy is called.
export function* copying(from, to, sid, { fresh, name } = {}) {
  const ids = new Map([[sid, fresh ? uid() : sid]]);
  if (fresh) for (const t of ['entities', 'assets']) for (const { id } of from.prepare(`SELECT id FROM ${t}`).all()) ids.set(id, uid());
  const change = fresh ? renumber(ids) : (_, r) => r, was = createHash('sha256'), is = createHash('sha256');
  const SEALED = { series: ['name', 'data'], entities: ['name', 'data'], history: ['name', 'data'], chats: ['messages'], settings: ['value'], assets: ['name', 'meta'] };
  to.db.exec('BEGIN');
  try {
    for (const [table, row] of contents(from, sid)) {
      const r = change(table, row); if (table === 'series' && name) r.name = name;
      if (table === 'assets' && !/^(image|audio|video)\//.test(r.mime || '')) r.mime = 'application/octet-stream'; // never a page
      mark(was, [table, r]);
      const put = { ...r };
      if (table === 'asset_chunks') put.data = sealWith(to.key, r.data, `${r.asset_id}:${r.n}`); else for (const k of SEALED[table]) put[k] = to.E(r[k]);
      const keys = Object.keys(put);
      to.db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`).run(...Object.values(put));
      if (table === 'asset_chunks') yield;
    }
    to.db.exec('COMMIT');
  } catch (e) { if (to.db?.isTransaction) to.db.exec('ROLLBACK'); throw e; }
  const id = ids.get(sid);
  for (const x of contents(to, id)) { mark(is, x); if (x[0] === 'asset_chunks') yield; }
  if (was.digest('hex') !== is.digest('hex')) throw new Error('The copy did not match.');
  return id;
}
// Without holding up the app. Nothing stays locked in between.
export async function unhurried(steps) { for (;;) { const { done, value } = steps.next(); if (done) return value; await new Promise(setImmediate); } }
function atOnce(steps) { for (;;) { const { done, value } = steps.next(); if (done) return value; } }

// --- The files that are open
const files = new Set(), seen = new Map(), trouble = new Map(), spare = new Set();
export let LIB, OLD;
export const everyFile = () => [LIB, ...files];

const plain = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '').replace(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i, '_$1$2') || 'Untitled';
const free = (name) => { for (let i = 1; ; i++) { const p = join(SERIES, `${plain(name)}${i > 1 ? ` (${i})` : ''}.vault`); if (!existsSync(p)) return p; } };
const rowOf = (f) => f.db.prepare('SELECT id, name, updated FROM series').get();

// The file goes by the name of the series. One that is in use elsewhere keeps its name until next time.
function named(f) {
  const s = f.db && f.only?.size === 1 && f !== OLD && rowOf(f); if (!s) return;
  const want = plain(f.S(s.name)), now = basename(f.path, '.vault');
  if (now === want || (existsSync(join(SERIES, `${want}.vault`)) && now.startsWith(`${want} (`) && /^\(\d+\)$/.test(now.slice(want.length + 1)))) return;
  const to = now.toLowerCase() === want.toLowerCase() ? join(SERIES, `${want}.vault`) : free(want), from = f.path;
  f.close();
  try { renameSync(from, to); f.path = to; } catch {}
  f.connect();
}
export const rename = (f) => { if (depth) renamed.add(f); else named(f); };

const newer = (a, b) => { const x = [a.meta('placed') || 0, rowOf(a).updated], y = [b.meta('placed') || 0, rowOf(b).updated]; return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };
function add(path) {
  const f = new File(path), s = rowOf(f);
  if (!s) {
    // Emptied by a delete that could not take the file away, or left by one that never got going.
    const old = f.meta('gone') || Date.now() - statSync(path).mtimeMs > 864e5; f.close();
    if (old) rmSync(path, { force: true });
    return null;
  }
  try { f.text(s.name); } catch (e) { f.close(); throw Object.assign(e, { why: 'damaged' }); }
  f.only = new Set([s.id]);
  const twin = [...files].find((x) => x !== OLD && x.only.has(s.id));
  if (twin && !newer(f, twin)) { f.close(); spare.add(path); return null; }
  if (twin) { files.delete(twin); twin.close(); spare.add(twin.path); }
  files.add(f); seen.clear();
  return f;
}
export function scan() {
  const here = new Set(readdirSync(SERIES).filter((n) => n.endsWith('.vault')).map((n) => join(SERIES, n)));
  for (const f of files) if (f !== OLD && !made.has(f) && !here.has(f.path)) { files.delete(f); f.close(); spare.clear(); }
  for (const p of [...trouble.keys()]) if (p.startsWith(SERIES) && !here.has(p)) trouble.delete(p);
  const have = new Set([...files].map((f) => f.path));
  for (const p of here) if (!have.has(p) && !spare.has(p)) try { add(p); trouble.delete(p); } catch (e) { if (trouble.get(p)?.why !== e.why) console.error(`Could not open ${p}: ${e.message}`); trouble.set(p, { name: basename(p, '.vault'), why: e.why || 'damaged' }); }
}
export const troubles = () => [...trouble.values()];

export const seriesFiles = () => [...files];
const find1 = (sid) => { for (const f of files) if (f.holds(sid)) return f; };
// The file of a series. What belongs to none, or to one that is gone, is the library's.
export const known = (sid) => { if (!sid) return null; let f = find1(sid); if (!f && !depth) { scan(); f = find1(sid); } return f || null; };
export const fileOf = (sid) => known(sid) || LIB;
// A record, file or old version by its id alone: [the file it is in, the row].
export function find(table, id) {
  if (id == null) return [];
  const look = (f) => {
    const r = f?.db && f.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id); if (!r) return null;
    if (f === OLD && table !== 'history' && r.series_id && !f.holds(r.series_id) && f.prepare('SELECT 1 FROM series WHERE id=?').get(r.series_id)) return null;
    return r;
  };
  const k = `${table}:${id}`, was = seen.get(k);
  for (const f of was && files.has(was) ? [was, ...everyFile()] : everyFile()) { const r = look(f); if (r) { seen.set(k, f); return [f, r]; } }
  return [];
}

export function makeSeries(id, name, data, t) {
  tx(() => {
    const f = new File(free(name), { make: true });
    f.only = new Set([id]); files.add(f); made.add(f);
    f.prepare('INSERT INTO series VALUES(?,?,?,?,?)').run(id, f.E(name), f.E(data), t, t);
  });
}

// Puts a copy of a series on the shelf as a file of its own. It gets its real name only once it is complete and checked.
const partOf = () => join(SERIES, `${uid()}.part`);
function settle(part, f, sid, name) {
  f.meta('placed', Date.now()); f.close();
  const path = free(name); renameSync(part, path);
  const was = find1(sid);
  const now = add(path); if (!now) throw new Error('The copy could not be opened.');
  if (was === OLD && OLD) OLD.only.delete(sid);
  else if (was && was !== now) { spare.delete(was.path); discard(was.path); named(now); }
  // It has its files again, whatever was deleted before.
  const back = LIB.prepare('DELETE FROM gone WHERE id=?'); for (const { id } of now.prepare('SELECT id FROM assets').all()) if (back.run(id).changes) gone.delete(id);
  return sid;
}
const cleared = (part, f) => { f?.close(); rmSync(part, { force: true }); rmSync(`${part}-journal`, { force: true }); };
export async function bring(from, sid, opts = {}) {
  const part = partOf(); let f;
  try { f = new File(part, { make: true }); const id = await unhurried(copying(from, f, sid, opts)); return settle(part, f, id, f.text(rowOf(f).name)); } catch (e) { cleared(part, f); throw e; }
}
function bringNow(from, sid, opts = {}) {
  const part = partOf(); let f;
  try { f = new File(part, { make: true }); const id = atOnce(copying(from, f, sid, opts)); return settle(part, f, id, f.text(rowOf(f).name)); } catch (e) { cleared(part, f); throw e; }
}

const strip = (f, sid) => {
  for (const { id } of f.db.prepare('SELECT id FROM entities WHERE series_id=?').all(sid)) f.db.prepare('DELETE FROM settings WHERE key=?').run(`spend:${id}`);
  f.db.prepare('DELETE FROM history WHERE entity_id IN (SELECT id FROM entities WHERE series_id=?)').run(sid);
  for (const h of f.db.prepare("SELECT id, data FROM history WHERE source='delete'").all()) if (f.J(h.data).__deleted?.seriesId === sid) f.db.prepare('DELETE FROM history WHERE id=?').run(h.id);
  for (const t of ['assets', 'chats']) f.db.prepare(`DELETE FROM ${t} WHERE series_id=?`).run(sid);
  for (const k of OWN) f.db.prepare('DELETE FROM settings WHERE key=?').run(`${k}:${sid}`);
  f.db.prepare('DELETE FROM series WHERE id=?').run(sid);
};
// Overwrites what is in a file, then deletes it. A file held open elsewhere is left empty and goes next time.
function discard(path) {
  try {
    const f = new File(path);
    try { f.db.exec('BEGIN'); for (const { id } of f.db.prepare('SELECT id FROM series').all()) strip(f, id); f.db.exec('DELETE FROM assets; DELETE FROM history;'); f.meta('gone', true); f.db.exec('COMMIT'); } finally { f.close(); }
  } catch (e) { console.error(`Could not empty ${path}: ${e.message}`); }
  try { rmSync(path, { force: true, maxRetries: 5, retryDelay: 100 }); } catch (e) { console.error(`Could not delete ${path}: ${e.message}`); }
}
// A series for good, also from the old vault while that is still around.
export function dropSeries(sid) {
  const f = known(sid), m = LIB.meta('old');
  if (m && existsSync(OLD_VAULT)) {
    LIB.meta('old', { ...m, dropped: [...(m.dropped || []), sid] });
    let o = OLD;
    try { o ||= new File(OLD_VAULT); o.db.exec('BEGIN'); strip(o, sid); o.db.exec('COMMIT'); shrink(o, true); } catch (e) { if (o?.db?.isTransaction) o.db.exec('ROLLBACK'); console.error('Could not clear the old vault:', e.message); if (f === OLD) throw e; }
    if (o !== OLD) o?.close(); else o?.only.delete(sid);
  }
  if (f && f !== OLD) { files.delete(f); f.close(); discard(f.path); }
  seen.clear();
}
export function shrink(f, full) {
  try {
    if (f.db.prepare('PRAGMA auto_vacuum').get().auto_vacuum === 2) f.db.exec('PRAGMA incremental_vacuum');
    else if (full) f.db.exec('PRAGMA auto_vacuum=INCREMENTAL; VACUUM'); // vaults from before this could not give space back
  } catch (e) { console.error('Could not shrink the vault:', e.message); }
}

// Files that were wiped. Undo and old versions may still name them.
export const gone = new Set();

// --- Starting up
const DAY = 864e5, KEEP = 7 * DAY;
// Settings, connections and spending from the old vault, in one step.
function absorb() {
  LIB.db.exec('BEGIN');
  try {
    for (const r of OLD.db.prepare('SELECT * FROM settings').all()) {
      if (ownerOf(r.key)) continue;
      const v = OLD.text(r.value), had = LIB.db.prepare('SELECT value FROM settings WHERE key=?').get(r.key);
      if (r.key === 'secrets') {
        const all = had ? LIB.J(had.value) : {};
        for (const [name, x] of Object.entries(JSON.parse(v))) if (!all[name]) try { all[name] = LIB.E(openWith(OLD.key, Buffer.from(x, 'base64')).toString('utf8')).toString('base64'); } catch {}
        LIB.db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(r.key, LIB.E(all));
      } else if (!had) LIB.db.prepare('INSERT INTO settings VALUES(?,?)').run(r.key, LIB.E(v));
    }
    for (const { label, ...r } of OLD.db.prepare('SELECT * FROM usage ORDER BY id').all()) { const u = { ...r, label: label && LIB.E(OLD.text(label)) }, k = Object.keys(u); LIB.db.prepare(`INSERT OR IGNORE INTO usage(${k}) VALUES(${k.map(() => '?')})`).run(...Object.values(u)); }
    for (const { id } of OLD.db.prepare('SELECT id FROM gone').all()) LIB.db.prepare('INSERT OR IGNORE INTO gone VALUES(?)').run(id);
    LIB.meta('old', { moved: {}, dropped: [], ...LIB.meta('old'), at: Date.now(), absorbed: true });
    LIB.db.exec('COMMIT');
  } catch (e) { LIB.db.exec('ROLLBACK'); throw e; }
}

// The old vault held every series. Each is copied to a file of its own and checked; the old vault is only read. A series
// that can't be moved now, for want of space or time, goes on living in the old vault and is tried again at the next start.
function split(ms) {
  const m = LIB.meta('old'), end = Date.now() + ms; let rate = 50e6; // bytes a second, until it is known
  const all = OLD.db.prepare('SELECT id, name, updated FROM series').all().filter((s) => !m.dropped.includes(s.id)).map((s) => ({ ...s, size: OLD.size(s.id) + 1e6 })).sort((a, b) => a.size - b.size);
  OLD.only = new Set(); files.add(OLD);
  for (const s of all) {
    const f = [...files].find((x) => x !== OLD && x.only.has(s.id)), t = f && rowOf(f).updated, last = m.moved[s.id] ?? (f ? s.updated : 0);
    if (f && s.updated <= last) { m.moved[s.id] = last; continue; }
    try {
      const { bavail, bsize } = statfsSync(HOME);
      if (bavail * bsize < s.size * 1.1 + 100e6) throw Object.assign(new Error('Not enough free space'), { why: 'space' });
      if (Date.now() + (s.size / rate) * 1000 > end) throw Object.assign(new Error('Left for the next start'), { why: 'later' });
      const from = Date.now();
      // Worked on in an older version after the move. Edits made here as well are never written over.
      if (f && t !== last) bringNow(OLD, s.id, { fresh: true, name: `${OLD.text(s.name)} (older version)` }); else bringNow(OLD, s.id);
      if (s.size > 20e6) rate = (s.size / Math.max(1, Date.now() - from)) * 1000 * 0.7;
      m.moved[s.id] = s.updated; trouble.delete(`move:${s.id}`);
      LIB.meta('old', m);
    } catch (e) {
      console.error(`Could not move series ${s.id}: ${e.message}`);
      if (!f) OLD.only.add(s.id);
      if (e.why !== 'later') trouble.set(`move:${s.id}`, { name: OLD.S(s.name), why: e.why === 'space' ? 'space' : 'move' });
    }
  }
  LIB.meta('old', m);
  if (OLD.only.size) {
    if (!OLD.read) return;
    const { only } = OLD; files.delete(OLD); OLD.close(); OLD = new File(OLD_VAULT); OLD.only = only; files.add(OLD); seen.clear();
    return;
  }
  const safe = all.every((s) => m.moved[s.id] >= s.updated && [...files].some((f) => f !== OLD && f.only.has(s.id)));
  files.delete(OLD); OLD.close(); OLD = null;
  if (safe && Date.now() - m.at > KEEP) { rmSync(OLD_VAULT, { force: true }); LIB.meta('old', null); }
}

// The old vault is only read, unless it is too old to be read as it is or was left in the middle of a save.
function looking() { let f; try { f = new File(OLD_VAULT, { read: true }); f.db.prepare('SELECT g.id, c.series_id, u.label FROM gone g, chats c, usage u').get(); return f; } catch { f?.close(); return null; } }

// Two copies of the app starting together must not both move things.
function alone(fn) {
  const lock = new DatabaseSync(join(STATE, 'move.lock'));
  lock.exec('PRAGMA busy_timeout=150000; BEGIN IMMEDIATE');
  try { fn(); } finally { lock.exec('ROLLBACK'); lock.close(); }
}
// legacy: { key, run } for installs from before there was a vault. run puts them into the old vault, and the rest follows from there.
export function start({ legacy, ms = 100e3 } = {}) {
  alone(() => {
    if (existsSync(OLD_VAULT) || legacy) try { OLD = legacy ? new File(OLD_VAULT, { make: true, key: legacy.key }) : looking() || new File(OLD_VAULT); } catch (e) { if (!existsSync(VAULT)) throw e; console.error(e.message); trouble.set('old', { name: 'InkFrame Studio', why: e.why }); }
    LIB = new File(VAULT, { make: true, key: OLD?.key });
    for (const n of readdirSync(SERIES)) if (/\.part(-journal)?$/.test(n) && Date.now() - statSync(join(SERIES, n)).mtimeMs > DAY) rmSync(join(SERIES, n), { force: true });
    scan();
    if (OLD) {
      if (legacy) { LIB.meta('old', { ...LIB.meta('old'), absorbed: false }); legacy.run(); }
      if (!LIB.meta('old')?.absorbed) absorb();
      split(ms);
    }
    for (const f of [...files]) named(f);
  });
  for (const { id } of LIB.db.prepare('SELECT id FROM gone').all()) gone.add(id);
}
