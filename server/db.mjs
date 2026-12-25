// Records, media, settings and spending, wherever they are kept. The files themselves are in vault.mjs.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { join, resolve, delimiter } from 'node:path';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { normalizeData, fieldsOf, kindFromName, isId } from '../shared/schema.js';
import { renamer, renameIn, renameOwn, renameUnit } from '../shared/rename.js';
import { idsIn, without } from '../shared/refs.js';
import { Jobs } from './jobs.mjs';
import { payer } from './meter.mjs';
import { mirrorRelations, partnerOf, roleOf, genderOf, worded } from '../shared/relations.js';
import { CHUNK, EXPORTS, HOME, LIB, OLD, STATE, VAULT, dropSeries, everyFile, fileOf, find, gone, known, makeSeries, openWith, ownerOf, rename, scan, sealWith, seriesFiles, shrink, start, tx, uid } from './vault.mjs';

export { EXPORTS, HOME, STATE, VAULT, tx, uid };

export const seal = (text) => new Uint8Array(LIB.E(text));
export const unseal = (u8) => openWith(LIB.key, u8).toString('utf8');

const now = () => Date.now();
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const rowS = (f, r) => r && { id: r.id, name: f.S(r.name), data: f.J(r.data), created: r.created, updated: r.updated };
const rowE = (f, r) => r && { id: r.id, seriesId: r.series_id, type: r.type, name: f.S(r.name), data: normalizeData(r.type, f.J(r.data)), created: r.created, updated: r.updated };
const entity = (id) => { const [f, r] = find('entities', id); return [f, f && rowE(f, r)]; };
const byName = (list) => list.sort((a, b) => cmp(a.type, b.type) || cmp(a.name, b.name));
const snap = (f, id, name, data, source) => f.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(id, f.E(name), f.E(data), source, now());

export const Series = {
  list() {
    scan();
    return seriesFiles().flatMap((f) => {
      const n = {};
      for (const r of f.prepare('SELECT series_id, type, COUNT(*) n FROM entities GROUP BY series_id, type').all()) (n[r.series_id] ||= {})[r.type] = r.n;
      return f.prepare('SELECT * FROM series').all().filter((r) => f.holds(r.id)).map((r) => ({ ...rowS(f, r), counts: n[r.id] || {} }));
    }).sort((a, b) => b.updated - a.updated);
  },
  get: (id) => { const f = known(id); return f ? rowS(f, f.prepare('SELECT * FROM series WHERE id=?').get(id)) : undefined; },
  create(name, data = {}) {
    const id = uid(); makeSeries(id, name, data, now());
    return this.get(id);
  },
  update(id, { name, data }) {
    const cur = this.get(id); if (!cur) return null;
    const f = known(id);
    f.prepare('UPDATE series SET name=?, data=?, updated=? WHERE id=?').run(f.E(name ?? cur.name), f.E(data ?? cur.data), now(), id);
    if (name != null && name !== cur.name) rename(f);
    return this.get(id);
  },
  touch: (id) => fileOf(id).prepare('UPDATE series SET updated=? WHERE id=?').run(now(), id),
  // Whether anything in it was added, changed or taken out since it was made in one go. The app's own upkeep doesn't count.
  changed(id) {
    const f = known(id), s = f.prepare('SELECT * FROM series WHERE id=?').get(id), t = s.created + 10000, own = ['link', 'repair'];
    if (s.updated > t || Settings.get(`setup:${id}`) || Settings.get(`creator:${id}`)) return true;
    if (Chats.get(id).length) return true;
    if (f.prepare('SELECT 1 FROM assets WHERE series_id=? AND created>?').get(id, t)) return true;
    for (const e of f.prepare('SELECT id, created, updated FROM entities WHERE series_id=?').all(id)) {
      const late = f.prepare('SELECT source FROM history WHERE entity_id=? AND at>?').all(e.id, t);
      if (e.created > t || late.some((h) => !own.includes(h.source)) || (e.updated > t && !late.length)) return true;
    }
    return f.prepare("SELECT data FROM history WHERE source='delete'").all().some((h) => f.J(h.data).__deleted?.seriesId === id);
  },
  remove: (id) => dropSeries(id),
};

export const Entities = {
  all: (sid) => { const f = fileOf(sid); return byName(f.prepare('SELECT * FROM entities WHERE series_id=?').all(sid).map((r) => rowE(f, r))); },
  get: (id) => entity(id)[1],
  byType: (sid, type) => { const f = fileOf(sid); return byName(f.prepare('SELECT * FROM entities WHERE series_id=? AND type=?').all(sid, type).map((r) => rowE(f, r))); },
  findByName(sid, type, name) {
    const want = String(name).trim().toLowerCase(), f = fileOf(sid);
    for (const r of f.prepare('SELECT id, name FROM entities WHERE series_id=? AND type=?').all(sid, type)) if (f.S(r.name).toLowerCase() === want) return r.id;
    return null;
  },
  create(sid, type, name, data = {}, source = 'user') {
    const id = uid(), t = now(), f = fileOf(sid);
    f.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run(id, sid, type, f.E(name || 'Untitled'), f.E(data), t, t);
    Series.touch(sid);
    const out = this.get(id);
    if (type === 'character' && out.data.relations?.length) out.linked = this.link({ ...out, data: { ...out.data, relations: [] } }, out);
    return out;
  },
  // expect: last seen `updated`; rejects stale writes so two windows/agents never clobber each other
  update(id, patch, { source = 'user', expect } = {}) {
    const [f, cur] = entity(id); if (!cur) return { error: 'not_found' };
    if (expect && cur.updated !== expect) return { error: 'conflict', current: cur };
    const last = f.prepare('SELECT at, source FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 1').get(id);
    // snapshot at most once per 2 minutes of user typing, always for AI edits
    if (source !== 'user' || !last || now() - last.at > 120000 || last.source !== 'user') snap(f, id, cur.name, cur.data, source);
    let data = patch.data ? unwiped(patch.data) : cur.data;
    const name = String(patch.name ?? cur.name).trim() || cur.name;
    const fix = cur.type === 'character' && name !== cur.name && this.renamer(cur, name);
    if (fix) data = renameOwn(data, fix);
    f.prepare('UPDATE entities SET name=?, data=?, updated=? WHERE id=?').run(f.E(cur.type === 'character' ? name : patch.name ?? cur.name), f.E(data), now(), id);
    Series.touch(cur.seriesId);
    const out = this.get(id);
    // Characters on the other end of a relationship get the matching entry.
    if (cur.type === 'character' && patch.data) out.linked = this.link(cur, out);
    if (fix) Object.assign(out, this.spread(out, fix, out.linked));
    return out;
  },
  renamer(e, to) {
    const all = this.all(e.seriesId).filter((x) => x.id !== e.id), named = (types) => all.filter((x) => types.includes(x.type)).map((x) => x.name);
    return renamer(e.name, to, { others: named(['character']), places: named(['world', 'location', 'faction', 'lore']), texts: JSON.stringify([Series.get(e.seriesId)?.data, all.map((x) => [x.name, x.data]), e.data]) });
  },
  // A character's new name, everywhere else it was written. Returns what changed.
  spread: ({ id, seriesId }, fn, linked = []) => tx(() => {
    const changed = new Map(linked.map((x) => [x.id, x])), out = {}, f = fileOf(seriesId);
    for (const e of Entities.all(seriesId)) {
      if (e.id === id) continue;
      const name = e.type === 'character' ? e.name : fn(e.name);
      const data = ['chapter', 'episode'].includes(e.type) ? renameUnit(e, fn) : renameIn(e.data, fn);
      if (name === e.name && data === e.data) continue;
      snap(f, e.id, e.name, e.data, 'rename');
      f.prepare('UPDATE entities SET name=?, data=?, updated=? WHERE id=?').run(f.E(name), f.E(data), now(), e.id);
      changed.set(e.id, Entities.get(e.id));
    }
    const s = Series.get(seriesId), next = s && { name: fn(s.name), data: renameIn(s.data, fn) };
    if (s && (next.name !== s.name || next.data !== s.data)) out.series = Series.update(seriesId, next);
    for (const a of f.prepare('SELECT id, name FROM assets WHERE series_id=?').all(seriesId)) {
      const was = f.S(a.name), name = fn(was);
      if (name !== was) f.prepare('UPDATE assets SET name=? WHERE id=?').run(f.E(name), a.id);
    }
    Jobs.rename(seriesId, fn, (v) => renameIn(v, fn));
    if (Settings.get(`audit:${seriesId}`)) Audits.change(seriesId, (v) => renameIn(v, fn));
    if (Audits.facts(seriesId)) Audits.setFacts(seriesId, renameIn(Audits.facts(seriesId).of, fn));
    return { ...out, linked: [...changed.values()] };
  }),
  // Write mirrored relationships; returns the changed records.
  link(before, after) {
    return mirrorRelations(before, after, (x) => this.get(x)).map(({ id, relations }) => {
      const [f, o] = entity(id);
      snap(f, id, o.name, o.data, 'link');
      f.prepare('UPDATE entities SET data=?, updated=? WHERE id=?').run(f.E({ ...o.data, relations }), now(), id);
      return this.get(id);
    });
  },
  // Put back a whole record (undo of a delete).
  put(e) {
    const f = fileOf(e.seriesId);
    f.prepare('INSERT OR REPLACE INTO entities VALUES(?,?,?,?,?,?,?)').run(e.id, e.seriesId, e.type, f.E(e.name), f.E(unwiped(e.data)), e.created, now());
  },
  // Takes a record out but keeps a copy to bring back: undoing something that was just made. Wipe.record deletes for good.
  remove(id) {
    const [f, cur] = entity(id); if (!cur) return;
    snap(f, id, cur.name, { __deleted: cur }, 'delete');
    f.prepare('DELETE FROM entities WHERE id=?').run(id);
  },
  history: (id) => { const f = find('entities', id)[0]; return f ? f.prepare('SELECT id, name, source, at FROM history WHERE entity_id=? ORDER BY at DESC LIMIT 50').all(id).map((h) => ({ ...h, name: f.S(h.name) })) : []; },
  restore(id, hid) {
    const h = History.get(hid);
    if (!h || h.entityId !== id) return { error: 'not_found' };
    return this.update(id, { name: h.name, data: h.data }, { source: 'restore' });
  },
};

export const History = {
  get: (hid) => { const [f, h] = find('history', hid); return h && { id: h.id, entityId: h.entity_id, name: f.S(h.name), data: f.J(h.data), source: h.source, at: h.at }; },
  // Of a record that may have just been taken out, so every file is asked.
  last: (id) => { for (const f of everyFile()) { const { h } = f.prepare('SELECT max(id) h FROM history WHERE entity_id=?').get(id); if (h) return h; } return null; },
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

const records = (type) => seriesFiles().flatMap((f) => f.prepare(`SELECT id, series_id FROM entities${type ? ' WHERE type=?' : ''}`).all(...(type ? [type] : [])).filter((r) => f.holds(r.series_id)));

// Once per library: relationships written before they were two-sided get their other side.
export function linkAllRelations() {
  if (Settings.get('relations.linked')) return 0;
  let n = 0;
  for (const { id } of records('character')) {
    const e = Entities.get(id);
    n += Entities.link({ ...e, data: { ...e.data, relations: [] } }, e).length;
  }
  Settings.set('relations.linked', true);
  return n;
}

// Once per library: "Mark is her father" also says how Mark's own side is worded while his gender is blank.
export function wordRelations() {
  if (Settings.get('relations.worded')) return;
  for (const { id } of records('character')) {
    const e = Entities.get(id), list = e.data.relations || [];
    for (const r of list) {
      const o = roleOf(r.they) && Entities.get(r.target);
      if (!o || o.type !== 'character' || genderOf(o.data.gender)) continue;
      const theirs = o.data.relations || [], p = partnerOf(r, id, list, theirs);
      if (!p || roleOf(p.is) !== roleOf(r.they) || p.is === worded(r.they, o.data.gender)) continue;
      const relations = theirs.map((x) => (x === p ? { ...p, is: worded(r.they, o.data.gender) } : x));
      const f = fileOf(o.seriesId); f.prepare('UPDATE entities SET data=?, updated=? WHERE id=?').run(f.E({ ...o.data, relations }), now(), o.id);
    }
  }
  Settings.set('relations.worded', true);
}

// Rewrite records saved in shapes the UI can't render (old AI drafts). The original
// is kept in history so nothing is lost.
export function repairEntities() {
  let n = 0;
  for (const { id } of records()) {
    const [f, r] = find('entities', id), rawText = f.S(r.data), rawName = f.S(r.name);
    let raw = null; try { raw = JSON.parse(rawText); } catch {}
    const fixed = materializeRefs(r.series_id, r.type, normalizeData(r.type, raw), 'repair');
    const name = rawName.trim() ? rawName : 'Untitled';
    const out = JSON.stringify(fixed);
    if (out === rawText && name === rawName) continue;
    f.prepare('INSERT INTO history(entity_id,name,data,source,at) VALUES(?,?,?,?,?)').run(r.id, f.E(rawName), f.E(rawText || '{}'), 'repair', now());
    f.prepare('UPDATE entities SET name=?, data=? WHERE id=?').run(f.E(name), f.E(out), r.id);
    n++;
  }
  return n;
}

// Media is stored with its series in 1 MiB sealed chunks; each chunk is bound to its asset and index.
const rowA = (f, r) => r && { id: r.id, series_id: r.series_id, kind: r.kind, mime: r.mime, size: r.size, name: f.S(r.name), meta: f.J(r.meta), created: r.created };
export const Assets = {
  add(sid, { kind, mime, buf, name, meta = {} }, id = uid(), f = fileOf(sid)) {
    const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    name = name || `${kind || 'file'}-${id}`;
    tx(() => {
      f.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)').run(id, sid || null, kind, mime, b.length, f.E(name), f.E(meta), now());
      const put = f.prepare('INSERT INTO asset_chunks VALUES(?,?,?)');
      for (let n = 0, o = 0; o < b.length || n === 0; n++, o += CHUNK) put.run(id, n, sealWith(f.key, b.subarray(o, o + CHUNK), `${id}:${n}`));
    });
    return { id, kind, mime, name, meta };
  },
  get: (id) => { const [f, r] = find('assets', id); return f && rowA(f, r); },
  list: (sid, kind, f = fileOf(sid)) => f.prepare(`SELECT * FROM assets WHERE series_id=? ${kind ? 'AND kind=?' : ''} ORDER BY created DESC`).all(...[sid, kind].filter(Boolean)).map((r) => { const { series_id, size, ...a } = rowA(f, r); return a; }),
  chunk: (id, n) => { const [f] = find('assets', id), r = f?.prepare('SELECT data FROM asset_chunks WHERE asset_id=? AND n=?').get(id, n); return r ? openWith(f.key, r.data, `${id}:${n}`) : null; },
  bytes(id) {
    const a = this.get(id); if (!a) return null;
    const parts = []; for (let n = 0; n * CHUNK < a.size; n++) parts.push(this.chunk(id, n));
    return Buffer.concat(parts);
  },
  b64: (id) => Assets.bytes(id)?.toString('base64'),
  remove(id) { const [f] = find('assets', id); if (f) tx(() => { f.prepare('DELETE FROM asset_chunks WHERE asset_id=?').run(id); f.prepare('DELETE FROM assets WHERE id=?').run(id); }); },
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
// Undo and old versions may still name a file that was wiped.
const unwiped = (data) => (gone.size ? without(data, gone) : data);
// Every id in use by any record or series in these files.
function inUse(files) {
  const out = new Set();
  for (const f of files) for (const t of ['entities', 'series']) for (const r of f.prepare(`SELECT data FROM ${t}`).all()) idsIn(f.J(r.data), out);
  return out;
}
const ORPHANS = 'FROM history WHERE entity_id NOT IN (SELECT id FROM entities)';
const FRESH = 10 * 60e3; // a picture may be drawn before the page that asked for it saves it
export const Wipe = {
  onSound() {}, // the voice engine has copies of its own
  files(ids) {
    let n = 0, sound = false;
    tx(() => { for (const id of new Set(ids)) { const [, a] = find('assets', id); if (a) { Assets.remove(id); LIB.prepare('INSERT OR IGNORE INTO gone VALUES(?)').run(id); n++; sound ||= a.kind === 'audio'; } } });
    if (sound) this.onSound();
    for (const id of ids) gone.add(id);
    return n;
  },
  // Only those nothing uses any more.
  unused(ids) {
    const from = [...new Set(ids.map((id) => find('assets', id)[0]).filter(Boolean))], used = inUse(from), n = this.files(ids.filter((id) => !used.has(id)));
    from.forEach((f) => shrink(f)); return n;
  },
  // A record with its old versions, and every file only it used, now or before.
  record(id) {
    const [f, cur] = entity(id); if (!cur) return 0;
    const ids = idsIn(cur.data);
    for (const h of f.prepare('SELECT data FROM history WHERE entity_id=?').all(id)) idsIn(f.J(h.data), ids);
    tx(() => { f.prepare('DELETE FROM history WHERE entity_id=?').run(id); f.prepare('DELETE FROM entities WHERE id=?').run(id); Usage.forget({ ref: id }); Audits.forget(cur.seriesId, id); Series.touch(cur.seriesId); });
    return this.unused(Assets.list(cur.seriesId).map((a) => a.id).filter((x) => ids.has(x)));
  },
  series(id) {
    for (const j of Jobs.list()) if (j.sid === id) { Jobs.cancel(j.id); Jobs.close(j.id); }
    Series.remove(id); Usage.forget({ sid: id });
    this.onSound();
  },
  // Files picked on the Media page leave everything that shows them. Returns how many there were.
  everywhere(sid, ids) {
    const out = new Set(Assets.list(sid).map((a) => a.id).filter((x) => ids.includes(x)));
    const n = this.files([...out]);
    for (const e of Entities.all(sid)) if (without(e.data, out) !== e.data) Entities.update(e.id, { data: e.data }, { source: 'wipe' });
    const s = Series.get(sid), data = s && without(s.data, out);
    if (s && data !== s.data) Series.update(sid, { data });
    shrink(fileOf(sid)); return n;
  },
  // What earlier deletes and edits left behind in this series, or in one that is gone.
  leftovers(sid) {
    const from = [...new Set([fileOf(sid), LIB])], used = inUse(LIB.prepare('SELECT 1 FROM assets').get() ? everyFile() : from);
    // Work under way, and drafts waiting to be read.
    for (const j of Jobs.list()) if (j.keep || ['queued', 'running'].includes(j.state)) idsIn([j.key, j.result], used);
    const files = from.flatMap((f) => f.prepare('SELECT * FROM assets WHERE (series_id=? OR series_id IS NULL OR series_id NOT IN (SELECT id FROM series)) AND created < ? ORDER BY created DESC').all(sid, now() - FRESH).filter((r) => !used.has(r.id)).map((r) => { const { series_id, meta, ...a } = rowA(f, r); return { ...a, model: meta.model }; }));
    return { files, records: from[0].prepare(`SELECT COUNT(DISTINCT entity_id) n ${ORPHANS}`).get().n };
  },
  clean(sid, ids, records) {
    const ok = this.leftovers(sid).files.map((a) => a.id).filter((x) => ids.includes(x)), n = this.files(ok);
    if (records) fileOf(sid).prepare(`DELETE ${ORPHANS}`).run();
    shrink(fileOf(sid), true); return n;
  },
};

export const Settings = {
  // What is remembered about a series, or one of its records, is kept with it.
  at(key) { const o = ownerOf(key); return (o && (o.entity ? find('entities', o.entity)[0] : known(o.sid))) || LIB; },
  get(key, d) { const f = this.at(key), r = f.prepare('SELECT value FROM settings WHERE key=?').get(key); return r ? f.J(r.value, d) : d; },
  set(key, v) { const f = this.at(key); f.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, f.E(v)); },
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
  forget(sid, id) {
    const old = this.facts(sid)?.of; if (old?.[id]) { delete old[id]; this.setFacts(sid, old); }
    if (!Settings.get(`audit:${sid}`)) return;
    this.change(sid, (v) => { delete v.seen[id]; delete v.read[id]; v.flags = v.flags.filter((f) => f.about !== id && f.change !== id && !(f.keys || []).some((k) => k[0] === id)); for (const k in v.ignored) if (v.ignored[k].about === id) delete v.ignored[k]; });
  },
};

export const Chats = {
  get: (sid) => { const f = fileOf(sid); return f.J(f.prepare('SELECT messages FROM chats WHERE series_id=?').get(sid)?.messages, []); },
  set: (sid, m, f = fileOf(sid)) => f.prepare('INSERT INTO chats VALUES(?,?,?) ON CONFLICT(series_id) DO UPDATE SET messages=excluded.messages, updated=excluded.updated').run(sid, f.E(m.slice(-80)), now()),
};

export const Usage = {
  onSpend() {}, // tells open pages, set in index.mjs
  // Written with the piece of work it belongs to. Returns the row, so a price that arrives later can be filled in.
  log(u) {
    const to = payer();
    const { lastInsertRowid: id } = LIB.prepare('INSERT INTO usage(at,task,provider,model,tin,tout,cost,cached,sid,work,ref,label) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(now(), u.task, u.provider, u.model, u.tin || 0, u.tout || 0, u.cost || 0, u.cached || 0, to.sid || null, to.work || null, to.ref || null, to.label ? LIB.E(to.label) : null);
    if (u.cost > 0) this.paid(u.cost, to);
    return id;
  },
  price(id, cost, to = payer()) { if (!(cost > 0)) return; LIB.prepare('UPDATE usage SET cost=? WHERE id=?').run(cost, id); this.paid(cost, to); },
  paid(cost, to) { to.paid?.(cost); this.onSpend(cost, to.sid); },
  rows: (from, to = Infinity, sid) => LIB.prepare(`SELECT * FROM usage WHERE at >= ? AND at < ?${sid ? ' AND sid = ?' : ''} ORDER BY at DESC, id DESC`).all(...[from, Math.min(to, Number.MAX_SAFE_INTEGER), ...(sid ? [sid] : [])]).map((r) => ({ ...r, label: r.label ? LIB.S(r.label) : '' })),
  total: (from, to, sid) => LIB.prepare(`SELECT SUM(cost) c FROM usage WHERE at >= ? AND at < ?${sid ? ' AND sid = ?' : ''}`).get(...[from, to, ...(sid ? [sid] : [])]).c || 0,
  first: () => LIB.prepare('SELECT MIN(at) t FROM usage WHERE cost > 0').get().t || 0,
  // The money stays counted. What it was for goes with the record or series that was deleted.
  forget: ({ ref, sid }) => (ref ? LIB.prepare('UPDATE usage SET label=NULL, ref=NULL WHERE ref=?').run(ref) : LIB.prepare('UPDATE usage SET label=NULL, ref=NULL WHERE sid=?').run(sid)),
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

// --- One-time move of an old plain-text install into the old vault, which is then split up like any other. Verified before the old copy is removed.
function migrateLegacy(dir, adopted) {
  const db = OLD, E = (v) => OLD.E(v), sha = (b) => createHash('sha256').update(b).digest('hex');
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
      Assets.add(r.series_id, { kind: r.kind, mime: r.mime || 'application/octet-stream', buf, name: r.name, meta: lj(r.meta, {}) }, r.id, OLD);
      db.prepare('UPDATE assets SET created=? WHERE id=?').run(r.created, r.id);
      files.push([r.id, sha(buf)]);
    }
    for (const r of rows('settings')) {
      if (r.key !== 'secrets') { db.prepare('INSERT OR IGNORE INTO settings VALUES(?,?)').run(r.key, E(str(r.value))); continue; }
      const held = db.prepare("SELECT value FROM settings WHERE key='secrets'").get(), have = held ? OLD.J(held.value) : {};
      for (const [name, v] of Object.entries(lj(r.value, {}))) {
        if (have[name] || !LK) continue;
        try { have[name] = E(openWith(LK, Buffer.from(v, 'base64')).toString('utf8')).toString('base64'); } catch {}
      }
      db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run('secrets', E(have));
    }
    for (const r of rows('chats')) db.prepare('INSERT OR IGNORE INTO chats VALUES(?,?,?)').run(r.series_id, E(str(r.messages) || '[]'), r.updated);
    for (const r of rows('usage')) db.prepare('INSERT OR IGNORE INTO usage(id,at,task,provider,model,tin,tout,cost) VALUES(?,?,?,?,?,?,?,?)').run(r.id, r.at, r.task, r.provider, r.model, r.tin, r.tout, r.cost);
  });
  L.close();
  for (const r of series) if (!db.prepare('SELECT 1 FROM series WHERE id=?').get(r.id)) throw new Error(`Series ${r.id} did not copy`);
  for (const r of entities) if (!db.prepare('SELECT 1 FROM entities WHERE id=?').get(r.id)) throw new Error(`Record ${r.id} did not copy`);
  for (const [id, h] of files) if (sha(Buffer.concat(db.prepare('SELECT n, data FROM asset_chunks WHERE asset_id=? ORDER BY n').all(id).map((c) => openWith(db.key, c.data, `${id}:${c.n}`)))) !== h) throw new Error(`File ${id} did not copy`);
  if (existsSync(join(dir, 'Exports'))) cpSync(join(dir, 'Exports'), EXPORTS, { recursive: true, force: false });
  if (adopted && existsSync(join(dir, 'account')) && !existsSync(join(STATE, 'account'))) cpSync(join(dir, 'account'), join(STATE, 'account'), { recursive: true });
  rmSync(dir, { recursive: true, force: true });
  return { series: series.length, records: entities.length, files: files.length };
}

// Old installs kept a plain database + loose asset files (next to the exe, or in ~/Inkframe Studio).
const LEGACY = [...new Set([
  ...(process.env.INKFRAME_LEGACY || '').split(delimiter),
  ...(process.env.INKFRAME_HOME ? [] : [join(homedir(), 'Inkframe Studio')]),
].filter(Boolean).map((d) => resolve(d)))].filter((d) => d.toLowerCase() !== resolve(HOME).toLowerCase() && existsSync(join(d, 'studio.db')));
{
  // First run: keep the old install's key so its saved sign-ins still open.
  const from = LEGACY.find((d) => existsSync(join(d, '.key')) && readFileSync(join(d, '.key')).length === 32), key = from && readFileSync(join(from, '.key'));
  start({ ...(process.env.INKFRAME_MOVE_MS ? { ms: +process.env.INKFRAME_MOVE_MS } : {}), legacy: LEGACY.length ? { key, run: () => { for (const d of LEGACY) try { const r = migrateLegacy(d, d === from && OLD.key.equals(key)); console.log(`Moved ${r.series} series, ${r.records} records, ${r.files} files from ${d}`); } catch (e) { console.error(`Could not move ${d}: ${e.message}`); } } } : undefined });
}
export const db = LIB.db;
