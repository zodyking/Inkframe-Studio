import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { homedir } from 'node:os';
import { normalizeData, fieldsOf, kindFromName, isId } from '../shared/schema.js';

export const HOME = process.env.INKFRAME_HOME || join(homedir(), 'Inkframe Studio');
export const ASSETS = join(HOME, 'assets');
mkdirSync(ASSETS, { recursive: true });

export const db = new DatabaseSync(join(HOME, 'studio.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS series(id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', created INTEGER, updated INTEGER);
CREATE TABLE IF NOT EXISTS entities(id TEXT PRIMARY KEY, series_id TEXT NOT NULL REFERENCES series(id) ON DELETE CASCADE, type TEXT NOT NULL, name TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', created INTEGER, updated INTEGER);
CREATE INDEX IF NOT EXISTS ent_series ON entities(series_id, type);
CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, entity_id TEXT NOT NULL, name TEXT, data TEXT NOT NULL, source TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS hist_ent ON history(entity_id, at);
CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY, series_id TEXT, kind TEXT, mime TEXT, file TEXT, name TEXT, meta TEXT DEFAULT '{}', created INTEGER);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS chats(series_id TEXT PRIMARY KEY, messages TEXT NOT NULL DEFAULT '[]', updated INTEGER);
CREATE TABLE IF NOT EXISTS usage(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, task TEXT, provider TEXT, model TEXT, tin INTEGER, tout INTEGER, cost REAL);
`);

const j = (s, d = {}) => { try { return JSON.parse(s); } catch { return d; } };
const now = () => Date.now();
export const uid = () => randomUUID().replace(/-/g, '').slice(0, 16);

const rowS = (r) => r && { id: r.id, name: r.name, data: j(r.data), created: r.created, updated: r.updated };
const rowE = (r) => r && { id: r.id, seriesId: r.series_id, type: r.type, name: String(r.name ?? ''), data: normalizeData(r.type, j(r.data)), created: r.created, updated: r.updated };

export const Series = {
  list: () => db.prepare('SELECT s.*, (SELECT COUNT(*) FROM entities e WHERE e.series_id=s.id AND e.type=\'character\') chars FROM series s ORDER BY updated DESC').all().map((r) => ({ ...rowS(r), chars: r.chars })),
  get: (id) => rowS(db.prepare('SELECT * FROM series WHERE id=?').get(id)),
  create(name, data = {}) {
    const id = uid(), t = now();
    db.prepare('INSERT INTO series VALUES(?,?,?,?,?)').run(id, name, JSON.stringify(data), t, t);
    return this.get(id);
  },
  update(id, { name, data }) {
    const cur = this.get(id); if (!cur) return null;
    db.prepare('UPDATE series SET name=?, data=?, updated=? WHERE id=?').run(name ?? cur.name, JSON.stringify(data ?? cur.data), now(), id);
    return this.get(id);
  },
  touch: (id) => db.prepare('UPDATE series SET updated=? WHERE id=?').run(now(), id),
  remove: (id) => db.prepare('DELETE FROM series WHERE id=?').run(id),
};

export const Entities = {
  all: (sid) => db.prepare('SELECT * FROM entities WHERE series_id=? ORDER BY type, name').all(sid).map(rowE),
  get: (id) => rowE(db.prepare('SELECT * FROM entities WHERE id=?').get(id)),
  byType: (sid, type) => db.prepare('SELECT * FROM entities WHERE series_id=? AND type=? ORDER BY name').all(sid, type).map(rowE),
  create(sid, type, name, data = {}, source = 'user') {
    const id = uid(), t = now();
    db.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run(id, sid, type, name || 'Untitled', JSON.stringify(data), t, t);
    Series.touch(sid);
    return this.get(id);
  },
  // expect: last seen `updated`; rejects stale writes so two windows/agents never clobber each other
  update(id, patch, { source = 'user', expect } = {}) {
    const cur = this.get(id); if (!cur) return { error: 'not_found' };
    if (expect && cur.updated !== expect) return { error: 'conflict', current: cur };
    const last = db.prepare('SELECT at, source FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 1').get(id);
    // snapshot at most once per 2 minutes of user typing, always for AI edits
    if (source !== 'user' || !last || now() - last.at > 120000 || last.source !== 'user')
      db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(id, cur.name, JSON.stringify(cur.data), source, now());
    const data = patch.data ? patch.data : cur.data;
    db.prepare('UPDATE entities SET name=?, data=?, updated=? WHERE id=?').run(patch.name ?? cur.name, JSON.stringify(data), now(), id);
    Series.touch(cur.seriesId);
    return this.get(id);
  },
  remove(id) {
    const cur = this.get(id); if (!cur) return;
    db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(id, cur.name, JSON.stringify({ __deleted: cur }), 'delete', now());
    db.prepare('DELETE FROM entities WHERE id=?').run(id);
  },
  history: (id) => db.prepare('SELECT id, name, source, at FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 50').all(id),
  restore(id, hid) {
    const h = db.prepare('SELECT * FROM history WHERE id=? AND entity_id=?').get(hid, id);
    if (!h) return { error: 'not_found' };
    return this.update(id, { name: h.name, data: j(h.data) }, { source: 'restore' });
  },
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
      const hit = db.prepare('SELECT id FROM entities WHERE series_id=? AND type=? AND lower(name)=lower(?)').get(sid, f.ref, name);
      if (hit) return hit.id;
      const kind = kindFromName(f.ref, name);
      return Entities.create(sid, f.ref, name, kind ? { kind } : {}, source).id;
    }).filter(Boolean))];
  }
  return out;
}

// Rewrite records saved in shapes the UI can't render (old AI drafts). The original
// is kept in history so nothing is lost.
export function repairEntities() {
  let n = 0;
  for (const r of db.prepare('SELECT id, series_id, type, name, data FROM entities').all()) {
    const raw = j(r.data, null);
    const fixed = materializeRefs(r.series_id, r.type, normalizeData(r.type, raw), 'repair');
    const name = typeof r.name === 'string' && r.name.trim() ? r.name : 'Untitled';
    const out = JSON.stringify(fixed);
    if (out === r.data && name === r.name) continue;
    db.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(r.id, r.name, typeof r.data === 'string' ? r.data : '{}', 'repair', now());
    db.prepare('UPDATE entities SET name=?, data=? WHERE id=?').run(name, out, r.id);
    n++;
  }
  return n;
}

export const Assets = {
  add(sid, { kind, mime, buf, name, meta = {} }) {
    const id = uid();
    const ext = (mime.split('/')[1] || 'bin').replace('jpeg', 'jpg').replace('mpeg', 'mp3').replace(/[^a-z0-9]/g, '');
    const file = `${id}.${ext}`;
    writeFileSync(join(ASSETS, file), buf);
    db.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)').run(id, sid || null, kind, mime, file, name || file, JSON.stringify(meta), now());
    return { id, kind, mime, name: name || file, meta };
  },
  get: (id) => { const r = db.prepare('SELECT * FROM assets WHERE id=?').get(id); return r && { ...r, meta: j(r.meta), path: join(ASSETS, r.file) }; },
  list: (sid, kind) => db.prepare(`SELECT id, kind, mime, name, meta, created FROM assets WHERE series_id=? ${kind ? 'AND kind=?' : ''} ORDER BY created DESC`).all(...[sid, kind].filter(Boolean)).map((r) => ({ ...r, meta: j(r.meta) })),
};

export const Settings = {
  get(key, d) { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(key); return r ? j(r.value, d) : d; },
  set(key, v) { db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, JSON.stringify(v)); },
};

export const Chats = {
  get: (sid) => j(db.prepare('SELECT messages FROM chats WHERE series_id=?').get(sid)?.messages, []),
  set: (sid, m) => db.prepare('INSERT INTO chats VALUES(?,?,?) ON CONFLICT(series_id) DO UPDATE SET messages=excluded.messages, updated=excluded.updated').run(sid, JSON.stringify(m.slice(-80)), now()),
};

export const Usage = {
  log: (u) => db.prepare('INSERT INTO usage(at,task,provider,model,tin,tout,cost) VALUES(?,?,?,?,?,?,?)').run(now(), u.task, u.provider, u.model, u.tin || 0, u.tout || 0, u.cost || 0),
  summary: () => db.prepare('SELECT provider, model, COUNT(*) calls, SUM(tin) tin, SUM(tout) tout, SUM(cost) cost FROM usage WHERE at > ? GROUP BY provider, model ORDER BY calls DESC').all(now() - 30 * 864e5),
};

// Secrets: AES-256-GCM with a per-install key kept outside the database.
const KEYFILE = join(HOME, '.key');
if (!existsSync(KEYFILE)) { writeFileSync(KEYFILE, randomBytes(32)); try { chmodSync(KEYFILE, 0o600); } catch {} }
const KEY = readFileSync(KEYFILE);
export const seal = (text) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', KEY, iv); const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]); return new Uint8Array(Buffer.concat([iv, c.getAuthTag(), enc])); };
export const unseal = (u8) => { const b = Buffer.from(u8), d = createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); };
export const Secrets = {
  set(name, value) {
    const all = Settings.get('secrets', {});
    if (!value) delete all[name];
    else {
      const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', KEY, iv);
      const enc = Buffer.concat([c.update(value, 'utf8'), c.final()]);
      all[name] = Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
    }
    Settings.set('secrets', all);
  },
  get(name) {
    const v = Settings.get('secrets', {})[name]; if (!v) return '';
    try {
      const b = Buffer.from(v, 'base64'), d = createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch { return ''; }
  },
  has: () => Object.keys(Settings.get('secrets', {})),
};
