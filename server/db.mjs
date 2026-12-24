// The whole studio lives in one encrypted file: Documents/InkFrame Studio/InkFrame Studio.vault.
// It is a SQLite database whose every record, setting, chat and media byte is sealed with
// AES-256-GCM. The data key is wrapped by a per-device key (Windows: DPAPI, passed in by
// the desktop shell), so the vault opens only for this Windows account on this computer.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { join, resolve, delimiter } from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID, randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { normalizeData, fieldsOf, kindFromName, isId } from '../shared/schema.js';
import { renamer, renameIn, renameOwn, renameUnit } from '../shared/rename.js';
import { idsIn, without } from '../shared/refs.js';
import { Jobs } from './jobs.mjs';
import { payer } from './meter.mjs';
import { mirrorRelations, partnerOf, roleOf, genderOf, worded } from '../shared/relations.js';

const win = process.platform === 'win32';
export const HOME = process.env.INKFRAME_HOME || join(win ? join(process.env.USERPROFILE || homedir(), 'Documents') : join(homedir(), 'Documents'), 'InkFrame Studio');
// Machine-local state (device key, ChatGPT session). Never synced with the Documents folder.
export const STATE = process.env.INKFRAME_STATE || (win ? join(process.env.LOCALAPPDATA || homedir(), 'InkFrame Studio') : join(homedir(), '.local', 'share', 'inkframe-studio'));
export const VAULT = join(HOME, 'InkFrame Studio.vault');
export const EXPORTS = join(HOME, 'Exports');
mkdirSync(HOME, { recursive: true });
mkdirSync(STATE, { recursive: true });

// --- Crypto
const sealWith = (key, buf, aad) => {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
};
const openWith = (key, u8, aad) => {
  const b = Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength), d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
};

function deviceKey() {
  const env = process.env.INKFRAME_KEY; delete process.env.INKFRAME_KEY;
  if (env && /^[0-9a-f]{64}$/i.test(env)) return Buffer.from(env, 'hex');
  const f = join(STATE, 'device.key');
  if (!existsSync(f)) writeFileSync(f, randomBytes(32), { mode: 0o600 });
  return readFileSync(f);
}

// Old installs kept a plain database + loose asset files (next to the exe, or in ~/Inkframe Studio).
const LEGACY = [...new Set([
  ...(process.env.INKFRAME_LEGACY || '').split(delimiter),
  ...(process.env.INKFRAME_HOME ? [] : [join(homedir(), 'Inkframe Studio')]),
].filter(Boolean).map((d) => resolve(d)))].filter((d) => d.toLowerCase() !== resolve(HOME).toLowerCase() && existsSync(join(d, 'studio.db')));

export const db = new DatabaseSync(VAULT);
db.exec('PRAGMA busy_timeout=10000'); // another copy of the app may be saving
db.exec(`
PRAGMA auto_vacuum=INCREMENTAL; PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;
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
`);
// What each request was for. Older vaults have the table without it.
{
  const have = new Set(db.prepare('PRAGMA table_info(usage)').all().map((c) => c.name));
  for (const [name, type] of [['cached', 'INTEGER'], ['sid', 'TEXT'], ['work', 'TEXT'], ['ref', 'TEXT'], ['label', 'BLOB']]) if (!have.has(name)) db.exec(`ALTER TABLE usage ADD COLUMN ${name} ${type}`);
}

const DEVICE = deviceKey();
let KEY, adoptedFrom;
{
  const wrapped = db.prepare("SELECT v FROM meta WHERE k='key.device'").get()?.v;
  if (wrapped) {
    try { KEY = openWith(DEVICE, wrapped, 'key.device'); }
    catch { throw new Error(`${VAULT} is locked to another computer or Windows account.`); }
  } else {
    // First run: keep the old install's key so its saved sign-ins still open.
    adoptedFrom = LEGACY.find((d) => existsSync(join(d, '.key')) && readFileSync(join(d, '.key')).length === 32);
    KEY = adoptedFrom ? readFileSync(join(adoptedFrom, '.key')) : randomBytes(32);
    db.prepare('INSERT INTO meta VALUES(?,?)').run('key.device', sealWith(DEVICE, KEY, 'key.device'));
    db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run('version', Buffer.from('1'));
  }
}

const E = (v) => sealWith(KEY, Buffer.from(typeof v === 'string' ? v : JSON.stringify(v ?? null), 'utf8'));
const S = (b) => { if (b == null) return ''; try { return openWith(KEY, b).toString('utf8'); } catch { return ''; } };
const J = (b, d = {}) => { try { return JSON.parse(S(b)); } catch { return d; } };
export const seal = (text) => new Uint8Array(sealWith(KEY, Buffer.from(text, 'utf8')));
export const unseal = (u8) => openWith(KEY, u8).toString('utf8');

let depth = 0;
export function tx(fn) {
  if (depth++) { try { return fn(); } finally { depth--; } }
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
  finally { depth--; }
}

const now = () => Date.now();
export const uid = () => randomUUID().replace(/-/g, '').slice(0, 16);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const rowS = (r) => r && { id: r.id, name: S(r.name), data: J(r.data), created: r.created, updated: r.updated };
const rowE = (r) => r && { id: r.id, seriesId: r.series_id, type: r.type, name: S(r.name), data: normalizeData(r.type, J(r.data)), created: r.created, updated: r.updated };
const byName = (list) => list.sort((a, b) => cmp(a.type, b.type) || cmp(a.name, b.name));
const snap = (id, name, data, source) => db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(id, E(name), E(data), source, now());

export const Series = {
  list() {
    const n = {};
    for (const r of db.prepare('SELECT series_id, type, COUNT(*) n FROM entities GROUP BY series_id, type').all()) (n[r.series_id] ||= {})[r.type] = r.n;
    return db.prepare('SELECT * FROM series ORDER BY updated DESC').all().map((r) => ({ ...rowS(r), counts: n[r.id] || {} }));
  },
  get: (id) => rowS(db.prepare('SELECT * FROM series WHERE id=?').get(id)),
  create(name, data = {}) {
    const id = uid(), t = now();
    db.prepare('INSERT INTO series VALUES(?,?,?,?,?)').run(id, E(name), E(data), t, t);
    return this.get(id);
  },
  update(id, { name, data }) {
    const cur = this.get(id); if (!cur) return null;
    db.prepare('UPDATE series SET name=?, data=?, updated=? WHERE id=?').run(E(name ?? cur.name), E(data ?? cur.data), now(), id);
    return this.get(id);
  },
  touch: (id) => db.prepare('UPDATE series SET updated=? WHERE id=?').run(now(), id),
  // Whether anything in it was added, changed or taken out since it was made in one go. The app's own upkeep doesn't count.
  changed(id) {
    const s = db.prepare('SELECT * FROM series WHERE id=?').get(id), t = s.created + 10000, own = ['link', 'repair'];
    if (s.updated > t || Settings.get(`setup:${id}`) || Settings.get(`creator:${id}`)) return true;
    if (J(db.prepare('SELECT messages FROM chats WHERE series_id=?').get(id)?.messages, []).length) return true;
    if (db.prepare('SELECT 1 FROM assets WHERE series_id=? AND created>?').get(id, t)) return true;
    for (const e of db.prepare('SELECT id, created, updated FROM entities WHERE series_id=?').all(id)) {
      const late = db.prepare('SELECT source FROM history WHERE entity_id=? AND at>?').all(e.id, t);
      if (e.created > t || late.some((h) => !own.includes(h.source)) || (e.updated > t && !late.length)) return true;
    }
    return db.prepare("SELECT data FROM history WHERE source='delete'").all().some((h) => J(h.data).__deleted?.seriesId === id);
  },
  remove: (id) => tx(() => {
    db.prepare('DELETE FROM assets WHERE series_id=?').run(id);
    db.prepare('DELETE FROM chats WHERE series_id=?').run(id);
    db.prepare('DELETE FROM settings WHERE key=?').run(`setup:${id}`);
    db.prepare('DELETE FROM settings WHERE key=?').run(`creator:${id}`);
    db.prepare('DELETE FROM series WHERE id=?').run(id);
  }),
};

export const Entities = {
  all: (sid) => byName(db.prepare('SELECT * FROM entities WHERE series_id=?').all(sid).map(rowE)),
  get: (id) => rowE(db.prepare('SELECT * FROM entities WHERE id=?').get(id)),
  byType: (sid, type) => byName(db.prepare('SELECT * FROM entities WHERE series_id=? AND type=?').all(sid, type).map(rowE)),
  findByName(sid, type, name) {
    const want = String(name).trim().toLowerCase();
    for (const r of db.prepare('SELECT id, name FROM entities WHERE series_id=? AND type=?').all(sid, type)) if (S(r.name).toLowerCase() === want) return r.id;
    return null;
  },
  create(sid, type, name, data = {}, source = 'user') {
    const id = uid(), t = now();
    db.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run(id, sid, type, E(name || 'Untitled'), E(data), t, t);
    Series.touch(sid);
    const out = this.get(id);
    if (type === 'character' && out.data.relations?.length) out.linked = this.link({ ...out, data: { ...out.data, relations: [] } }, out);
    return out;
  },
  // expect: last seen `updated`; rejects stale writes so two windows/agents never clobber each other
  update(id, patch, { source = 'user', expect } = {}) {
    const cur = this.get(id); if (!cur) return { error: 'not_found' };
    if (expect && cur.updated !== expect) return { error: 'conflict', current: cur };
    const last = db.prepare('SELECT at, source FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 1').get(id);
    // snapshot at most once per 2 minutes of user typing, always for AI edits
    if (source !== 'user' || !last || now() - last.at > 120000 || last.source !== 'user') snap(id, cur.name, cur.data, source);
    let data = patch.data ? unwiped(patch.data) : cur.data;
    const name = String(patch.name ?? cur.name).trim() || cur.name;
    const fn = cur.type === 'character' && name !== cur.name && this.renamer(cur, name);
    if (fn) data = renameOwn(data, fn);
    db.prepare('UPDATE entities SET name=?, data=?, updated=? WHERE id=?').run(E(cur.type === 'character' ? name : patch.name ?? cur.name), E(data), now(), id);
    Series.touch(cur.seriesId);
    const out = this.get(id);
    // Characters on the other end of a relationship get the matching entry.
    if (cur.type === 'character' && patch.data) out.linked = this.link(cur, out);
    if (fn) Object.assign(out, this.spread(out, fn, out.linked));
    return out;
  },
  renamer(e, to) {
    const all = this.all(e.seriesId).filter((x) => x.id !== e.id), named = (types) => all.filter((x) => types.includes(x.type)).map((x) => x.name);
    return renamer(e.name, to, { others: named(['character']), places: named(['world', 'location', 'faction', 'lore']), texts: JSON.stringify([Series.get(e.seriesId)?.data, all.map((x) => [x.name, x.data]), e.data]) });
  },
  // A character's new name, everywhere else it was written. Returns what changed.
  spread: ({ id, seriesId }, fn, linked = []) => tx(() => {
    const changed = new Map(linked.map((x) => [x.id, x])), out = {};
    for (const e of Entities.all(seriesId)) {
      if (e.id === id) continue;
      const name = e.type === 'character' ? e.name : fn(e.name);
      const data = ['chapter', 'episode'].includes(e.type) ? renameUnit(e, fn) : renameIn(e.data, fn);
      if (name === e.name && data === e.data) continue;
      snap(e.id, e.name, e.data, 'rename');
      db.prepare('UPDATE entities SET name=?, data=?, updated=? WHERE id=?').run(E(name), E(data), now(), e.id);
      changed.set(e.id, Entities.get(e.id));
    }
    const s = Series.get(seriesId), next = s && { name: fn(s.name), data: renameIn(s.data, fn) };
    if (s && (next.name !== s.name || next.data !== s.data)) out.series = Series.update(seriesId, next);
    for (const a of db.prepare('SELECT id, name FROM assets WHERE series_id=?').all(seriesId)) {
      const was = S(a.name), name = fn(was);
      if (name !== was) db.prepare('UPDATE assets SET name=? WHERE id=?').run(E(name), a.id);
    }
    Jobs.rename(seriesId, fn, (v) => renameIn(v, fn));
    if (Settings.get(`audit:${seriesId}`)) Audits.change(seriesId, (v) => renameIn(v, fn));
    if (Audits.facts(seriesId)) Audits.setFacts(seriesId, renameIn(Audits.facts(seriesId).of, fn));
    return { ...out, linked: [...changed.values()] };
  }),
  // Write mirrored relationships; returns the changed records.
  link(before, after) {
    return mirrorRelations(before, after, (x) => this.get(x)).map(({ id, relations }) => {
      const o = this.get(id);
      snap(id, o.name, o.data, 'link');
      db.prepare('UPDATE entities SET data=?, updated=? WHERE id=?').run(E({ ...o.data, relations }), now(), id);
      return this.get(id);
    });
  },
  // Put back a whole record (undo of a delete).
  put(e) {
    db.prepare('INSERT OR REPLACE INTO entities VALUES(?,?,?,?,?,?,?)').run(e.id, e.seriesId, e.type, E(e.name), E(unwiped(e.data)), e.created, now());
  },
  // Takes a record out but keeps a copy to bring back: undoing something that was just made. Wipe.record deletes for good.
  remove(id) {
    const cur = this.get(id); if (!cur) return;
    snap(id, cur.name, { __deleted: cur }, 'delete');
    db.prepare('DELETE FROM entities WHERE id=?').run(id);
  },
  history: (id) => db.prepare('SELECT id, name, source, at FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 50').all(id).map((h) => ({ ...h, name: S(h.name) })),
  restore(id, hid) {
    const h = History.get(hid);
    if (!h || h.entityId !== id) return { error: 'not_found' };
    return this.update(id, { name: h.name, data: h.data }, { source: 'restore' });
  },
};

export const History = {
  get: (hid) => { const h = db.prepare('SELECT * FROM history WHERE id=?').get(hid); return h && { id: h.id, entityId: h.entity_id, name: S(h.name), data: J(h.data), source: h.source, at: h.at }; },
  last: (id) => db.prepare('SELECT max(id) h FROM history WHERE entity_id=?').get(id)?.h,
};

// Typed names in ref fields marked `create` (affiliations) become real records.
export function materializeRefs(sid, type, data, source = 'user') {
  const out = { ...data };
  for (const f of fieldsOf(type)) {
    if (!f.create || f.t !== 'refs' || !Array.isArray(out[f.k])) continue;
    out[f.k] = [...new Set(out[f.k].map((v) => {
      if (typeof v !== 'string' || !v.trim()) return null;
      if (isId(v)) return v;
      const name = v.trim();
      const hit = Entities.findByName(sid, f.ref, name);
      if (hit) return hit;
      const kind = kindFromName(f.ref, name);
      return Entities.create(sid, f.ref, name, kind ? { kind } : {}, source).id;
    }).filter(Boolean))];
  }
  return out;
}

// Once per library: relationships written before they were two-sided get their other side.
export function linkAllRelations() {
  if (Settings.get('relations.linked')) return 0;
  let n = 0;
  for (const { id } of db.prepare("SELECT id FROM entities WHERE type='character'").all()) {
    const e = Entities.get(id);
    n += Entities.link({ ...e, data: { ...e.data, relations: [] } }, e).length;
  }
  Settings.set('relations.linked', true);
  return n;
}

// Once per library: "Mark is her father" also says how Mark's own side is worded while his gender is blank.
export function wordRelations() {
  if (Settings.get('relations.worded')) return;
  for (const { id } of db.prepare("SELECT id FROM entities WHERE type='character'").all()) {
    const e = Entities.get(id), list = e.data.relations || [];
    for (const r of list) {
      const o = roleOf(r.they) && Entities.get(r.target);
      if (!o || o.type !== 'character' || genderOf(o.data.gender)) continue;
      const theirs = o.data.relations || [], p = partnerOf(r, id, list, theirs);
      if (!p || roleOf(p.is) !== roleOf(r.they) || p.is === worded(r.they, o.data.gender)) continue;
      const relations = theirs.map((x) => (x === p ? { ...p, is: worded(r.they, o.data.gender) } : x));
      db.prepare('UPDATE entities SET data=?, updated=? WHERE id=?').run(E({ ...o.data, relations }), now(), o.id);
    }
  }
  Settings.set('relations.worded', true);
}

// Rewrite records saved in shapes the UI can't render (old AI drafts). The original
// is kept in history so nothing is lost.
export function repairEntities() {
  let n = 0;
  for (const r of db.prepare('SELECT id, series_id, type, name, data FROM entities').all()) {
    const rawText = S(r.data), rawName = S(r.name);
    let raw = null; try { raw = JSON.parse(rawText); } catch {}
    const fixed = materializeRefs(r.series_id, r.type, normalizeData(r.type, raw), 'repair');
    const name = rawName.trim() ? rawName : 'Untitled';
    const out = JSON.stringify(fixed);
    if (out === rawText && name === rawName) continue;
    db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(r.id, E(rawName), E(rawText || '{}'), 'repair', now());
    db.prepare('UPDATE entities SET name=?, data=? WHERE id=?').run(E(name), E(out), r.id);
    n++;
  }
  return n;
}

// Media is stored inside the vault in 1 MiB sealed chunks; each chunk is bound to its asset and index.
const CHUNK = 1 << 20;
const chunkAt = db.prepare('SELECT data FROM asset_chunks WHERE asset_id=? AND n=?');
const rowA = (r) => r && { id: r.id, series_id: r.series_id, kind: r.kind, mime: r.mime, size: r.size, name: S(r.name), meta: J(r.meta), created: r.created };
export const Assets = {
  add(sid, { kind, mime, buf, name, meta = {} }, id = uid()) {
    const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    name = name || `${kind || 'file'}-${id}`;
    tx(() => {
      db.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)').run(id, sid || null, kind, mime, b.length, E(name), E(meta), now());
      const put = db.prepare('INSERT INTO asset_chunks VALUES(?,?,?)');
      for (let n = 0, o = 0; o < b.length || n === 0; n++, o += CHUNK) put.run(id, n, sealWith(KEY, b.subarray(o, o + CHUNK), `${id}:${n}`));
    });
    return { id, kind, mime, name, meta };
  },
  get: (id) => rowA(db.prepare('SELECT * FROM assets WHERE id=?').get(id)),
  list: (sid, kind) => db.prepare(`SELECT * FROM assets WHERE series_id=? ${kind ? 'AND kind=?' : ''} ORDER BY created DESC`).all(...[sid, kind].filter(Boolean)).map((r) => { const { series_id, size, ...a } = rowA(r); return a; }),
  chunk: (id, n) => { const r = chunkAt.get(id, n); return r ? openWith(KEY, r.data, `${id}:${n}`) : null; },
  bytes(id) {
    const a = this.get(id); if (!a) return null;
    const parts = []; for (let n = 0; n * CHUNK < a.size; n++) parts.push(this.chunk(id, n));
    return Buffer.concat(parts);
  },
  b64: (id) => Assets.bytes(id)?.toString('base64'),
  remove(id) { tx(() => { db.prepare('DELETE FROM asset_chunks WHERE asset_id=?').run(id); db.prepare('DELETE FROM assets WHERE id=?').run(id); }); },
  // Inclusive byte range, decrypted lazily so large videos stream without loading whole.
  stream(id, start, end) {
    const self = this;
    return Readable.from((function* () {
      for (let n = Math.floor(start / CHUNK); n <= Math.floor(end / CHUNK); n++) {
        const c = self.chunk(id, n); if (!c) return;
        const o = n * CHUNK;
        yield c.subarray(Math.max(0, start - o), Math.min(c.length, end - o + 1));
      }
    })(), { objectMode: false });
  },
};

// --- Deleting for good. Freed space is overwritten with zeros (secure_delete), then given back to the disk.
const gone = new Set(db.prepare('SELECT id FROM gone').all().map((r) => r.id));
// Undo and old versions may still name a file that was wiped.
const unwiped = (data) => (gone.size ? without(data, gone) : data);
function shrink(full) {
  try {
    if (db.prepare('PRAGMA auto_vacuum').get().auto_vacuum === 2) db.exec('PRAGMA incremental_vacuum');
    else if (full) db.exec('PRAGMA auto_vacuum=INCREMENTAL; VACUUM'); // vaults from before this could not give space back
  } catch (e) { console.error('Could not shrink the vault:', e.message); }
}
// Every id in use by any record or series.
function inUse() {
  const out = new Set();
  for (const t of ['entities', 'series']) for (const r of db.prepare(`SELECT data FROM ${t}`).all()) idsIn(J(r.data), out);
  return out;
}
const ORPHANS = 'FROM history WHERE entity_id NOT IN (SELECT id FROM entities)';
const FRESH = 10 * 60e3; // a picture may be drawn before the page that asked for it saves it
export const Wipe = {
  onSound() {}, // the voice engine has copies of its own
  files(ids) {
    const mark = db.prepare('INSERT OR IGNORE INTO gone VALUES(?)');
    let n = 0, sound = false;
    tx(() => { for (const id of new Set(ids)) { const a = db.prepare('SELECT kind FROM assets WHERE id=?').get(id); if (a) { Assets.remove(id); mark.run(id); n++; sound ||= a.kind === 'audio'; } } });
    if (sound) this.onSound();
    for (const id of ids) gone.add(id);
    return n;
  },
  // Only those nothing uses any more.
  unused(ids) {
    const used = inUse(), n = this.files(ids.filter((id) => !used.has(id)));
    shrink(); return n;
  },
  // A record with its old versions, and every file only it used, now or before.
  record(id) {
    const cur = Entities.get(id); if (!cur) return 0;
    const ids = idsIn(cur.data);
    for (const h of db.prepare('SELECT data FROM history WHERE entity_id=?').all(id)) idsIn(J(h.data), ids);
    tx(() => { db.prepare('DELETE FROM history WHERE entity_id=?').run(id); db.prepare('DELETE FROM entities WHERE id=?').run(id); Usage.forget({ ref: id }); Audits.forget(cur.seriesId, id); Series.touch(cur.seriesId); });
    return this.unused(Assets.list(cur.seriesId).map((a) => a.id).filter((x) => ids.has(x)));
  },
  series(id) {
    for (const j of Jobs.list()) if (j.sid === id) { Jobs.cancel(j.id); Jobs.close(j.id); }
    tx(() => { db.prepare('DELETE FROM history WHERE entity_id IN (SELECT id FROM entities WHERE series_id=?)').run(id); Audits.remove(id); Usage.forget({ sid: id }); Series.remove(id); });
    shrink(true);
    this.onSound();
  },
  // Files picked on the Media page leave everything that shows them. Returns how many there were.
  everywhere(sid, ids) {
    const out = new Set(Assets.list(sid).map((a) => a.id).filter((x) => ids.includes(x)));
    const n = this.files([...out]);
    for (const e of Entities.all(sid)) if (without(e.data, out) !== e.data) Entities.update(e.id, { data: e.data }, { source: 'wipe' });
    const s = Series.get(sid), data = s && without(s.data, out);
    if (s && data !== s.data) Series.update(sid, { data });
    shrink(); return n;
  },
  // What earlier deletes and edits left behind in this series, or in one that is gone.
  leftovers(sid) {
    const used = inUse();
    // Work under way, and drafts waiting to be read.
    for (const j of Jobs.list()) if (j.keep || ['queued', 'running'].includes(j.state)) idsIn([j.key, j.result], used);
    const files = db.prepare('SELECT * FROM assets WHERE (series_id=? OR series_id IS NULL OR series_id NOT IN (SELECT id FROM series)) AND created < ? ORDER BY created DESC').all(sid, now() - FRESH).filter((r) => !used.has(r.id)).map((r) => { const { series_id, meta, ...a } = rowA(r); return { ...a, model: meta.model }; });
    return { files, records: db.prepare(`SELECT COUNT(DISTINCT entity_id) n ${ORPHANS}`).get().n };
  },
  clean(sid, ids, records) {
    const ok = this.leftovers(sid).files.map((a) => a.id).filter((x) => ids.includes(x)), n = this.files(ok);
    if (records) db.exec(`DELETE ${ORPHANS}`);
    shrink(true); return n;
  },
};

export const Settings = {
  get(key, d) { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key); return r ? J(r.value, d) : d; },
  set(key, v) { db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, E(v)); },
};

// What the checker remembers about a series: { seen: { recordId: sig }, flags: [from the AI], ignored: { flagId: { sig, text, about } }, at, cost }
export const Audits = {
  get: (sid) => ({ seen: {}, flags: [], ignored: {}, read: {}, ...Settings.get(`audit:${sid}`, {}) }),
  set: (sid, v) => Settings.set(`audit:${sid}`, v),
  // Written inside one step, so waving a flag through while a check runs is not lost.
  change(sid, fn) { return tx(() => { const v = this.get(sid), next = fn(v) || v; this.set(sid, next); return next; }); },
  // What every record said when the story was last held against it, see breaks.js: { v, of: { id: facts } }.
  facts: (sid) => Settings.get(`facts:${sid}`),
  setFacts: (sid, of) => Settings.set(`facts:${sid}`, { v: now(), of }),
  remove: (sid) => db.prepare('DELETE FROM settings WHERE key IN (?,?)').run(`audit:${sid}`, `facts:${sid}`),
  forget(sid, id) {
    const old = this.facts(sid)?.of; if (old?.[id]) { delete old[id]; this.setFacts(sid, old); }
    if (!Settings.get(`audit:${sid}`)) return;
    this.change(sid, (v) => { delete v.seen[id]; delete v.read[id]; v.flags = v.flags.filter((f) => f.about !== id && f.change !== id && !(f.keys || []).some((k) => k[0] === id)); for (const k in v.ignored) if (v.ignored[k].about === id) delete v.ignored[k]; });
  },
};

export const Chats = {
  get: (sid) => J(db.prepare('SELECT messages FROM chats WHERE series_id=?').get(sid)?.messages, []),
  set: (sid, m) => db.prepare('INSERT INTO chats VALUES(?,?,?) ON CONFLICT(series_id) DO UPDATE SET messages=excluded.messages, updated=excluded.updated').run(sid, E(m.slice(-80)), now()),
};

export const Usage = {
  onSpend() {}, // tells open pages, set in index.mjs
  // Written with the piece of work it belongs to. Returns the row, so a price that arrives later can be filled in.
  log(u) {
    const to = payer();
    const { lastInsertRowid: id } = db.prepare('INSERT INTO usage(at,task,provider,model,tin,tout,cost,cached,sid,work,ref,label) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(now(), u.task, u.provider, u.model, u.tin || 0, u.tout || 0, u.cost || 0, u.cached || 0, to.sid || null, to.work || null, to.ref || null, to.label ? E(to.label) : null);
    if (u.cost > 0) this.paid(u.cost, to);
    return id;
  },
  price(id, cost, to = payer()) { if (!(cost > 0)) return; db.prepare('UPDATE usage SET cost=? WHERE id=?').run(cost, id); this.paid(cost, to); },
  paid(cost, to) { to.paid?.(cost); this.onSpend(cost, to.sid); },
  rows: (from, to = Infinity, sid) => db.prepare(`SELECT * FROM usage WHERE at >= ? AND at < ?${sid ? ' AND sid = ?' : ''} ORDER BY at DESC, id DESC`).all(...[from, Math.min(to, Number.MAX_SAFE_INTEGER), ...(sid ? [sid] : [])]).map((r) => ({ ...r, label: r.label ? S(r.label) : '' })),
  total: (from, to, sid) => db.prepare(`SELECT SUM(cost) c FROM usage WHERE at >= ? AND at < ?${sid ? ' AND sid = ?' : ''}`).get(...[from, to, ...(sid ? [sid] : [])]).c || 0,
  first: () => db.prepare('SELECT MIN(at) t FROM usage WHERE cost > 0').get().t || 0,
  // The money stays counted. What it was for goes with the record or series that was deleted.
  forget: ({ ref, sid }) => (ref ? db.prepare('UPDATE usage SET label=NULL, ref=NULL WHERE ref=?').run(ref) : db.prepare('UPDATE usage SET label=NULL, ref=NULL WHERE sid=?').run(sid)),
};

// API keys: sealed again inside the (already sealed) settings row.
export const Secrets = {
  set(name, value) {
    const all = Settings.get('secrets', {});
    if (!value) delete all[name];
    else all[name] = Buffer.from(seal(value)).toString('base64');
    Settings.set('secrets', all);
  },
  get(name) {
    const v = Settings.get('secrets', {})[name]; if (!v) return '';
    try { return unseal(Buffer.from(v, 'base64')); } catch { return ''; }
  },
  has: () => Object.keys(Settings.get('secrets', {})),
};

// --- One-time move of an old plain-text install into the vault. Verified before the old copy is removed.
const sha = (b) => createHash('sha256').update(b).digest('hex');
export function migrateLegacy(dir) {
  const L = new DatabaseSync(join(dir, 'studio.db'));
  const LK = existsSync(join(dir, '.key')) ? readFileSync(join(dir, '.key')) : null;
  const lj = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
  const rows = (t) => L.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t) ? L.prepare(`SELECT * FROM ${t}`).all() : [];
  const str = (v) => String(v ?? '');
  const files = [];
  const series = rows('series'), entities = rows('entities');
  tx(() => {
    for (const r of series) db.prepare('INSERT OR IGNORE INTO series VALUES(?,?,?,?,?)').run(r.id, E(str(r.name)), E(str(r.data) || '{}'), r.created, r.updated);
    for (const r of entities) db.prepare('INSERT OR IGNORE INTO entities VALUES(?,?,?,?,?,?,?)').run(r.id, r.series_id, r.type, E(str(r.name)), E(str(r.data) || '{}'), r.created, r.updated);
    for (const r of rows('history')) {
      const ins = db.prepare('INSERT OR IGNORE INTO history VALUES(?,?,?,?,?,?)').run(r.id, r.entity_id, E(str(r.name)), E(str(r.data)), r.source, r.at);
      if (!ins.changes && !db.prepare('SELECT 1 FROM history WHERE id=? AND entity_id=? AND at=?').get(r.id, r.entity_id, r.at))
        db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(r.entity_id, E(str(r.name)), E(str(r.data)), r.source, r.at);
    }
    for (const r of rows('assets')) {
      const f = join(dir, 'assets', str(r.file));
      if (!r.file || !existsSync(f) || db.prepare('SELECT 1 FROM assets WHERE id=?').get(r.id)) continue;
      const buf = readFileSync(f);
      Assets.add(r.series_id, { kind: r.kind, mime: r.mime || 'application/octet-stream', buf, name: r.name, meta: lj(r.meta, {}) }, r.id);
      db.prepare('UPDATE assets SET created=? WHERE id=?').run(r.created, r.id);
      files.push([r.id, sha(buf)]);
    }
    for (const r of rows('settings')) {
      if (r.key !== 'secrets') { db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)').run(r.key, E(str(r.value))); continue; }
      const have = Settings.get('secrets', {});
      for (const [name, v] of Object.entries(lj(r.value, {}))) {
        if (have[name] || !LK) continue;
        try { have[name] = Buffer.from(seal(openWith(LK, Buffer.from(v, 'base64')).toString('utf8'))).toString('base64'); } catch {}
      }
      Settings.set('secrets', have);
    }
    for (const r of rows('chats')) db.prepare('INSERT OR IGNORE INTO chats VALUES(?,?,?)').run(r.series_id, E(str(r.messages) || '[]'), r.updated);
    for (const r of rows('usage')) db.prepare('INSERT OR IGNORE INTO usage(id,at,task,provider,model,tin,tout,cost) VALUES(?,?,?,?,?,?,?,?)').run(r.id, r.at, r.task, r.provider, r.model, r.tin, r.tout, r.cost);
  });
  L.close();
  for (const r of series) if (!db.prepare('SELECT 1 FROM series WHERE id=?').get(r.id)) throw new Error(`Series ${r.id} did not copy`);
  for (const r of entities) if (!db.prepare('SELECT 1 FROM entities WHERE id=?').get(r.id)) throw new Error(`Record ${r.id} did not copy`);
  for (const [id, h] of files) if (sha(Assets.bytes(id)) !== h) throw new Error(`File ${id} did not copy`);
  if (existsSync(join(dir, 'Exports'))) cpSync(join(dir, 'Exports'), EXPORTS, { recursive: true, force: false });
  if (dir === adoptedFrom && existsSync(join(dir, 'account')) && !existsSync(join(STATE, 'account'))) cpSync(join(dir, 'account'), join(STATE, 'account'), { recursive: true });
  rmSync(dir, { recursive: true, force: true });
  return { series: series.length, records: entities.length, files: files.length };
}

for (const d of LEGACY) {
  try { const r = migrateLegacy(d); console.log(`Moved ${r.series} series, ${r.records} records, ${r.files} files from ${d} into ${VAULT}`); }
  catch (e) { console.error(`Could not move ${d}: ${e.message}`); }
}
