// Backups: one file with one series or many. They open on any computer, so they carry their own key and never the library's,
// and hold no settings, connections or spending. Bringing one in is always the person's pick, series by series.
import { createWriteStream, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { CHUNK, File, STATE, bring, copying, find, isVault, known, sealWith, uid, unhurried } from './vault.mjs';
import { Jobs } from './jobs.mjs';
import { Series } from './db.mjs';

const TEMP = join(STATE, 'temp'), HOUR = 3600e3;
mkdirSync(TEMP, { recursive: true });
const sweep = (age) => { for (const n of readdirSync(TEMP)) try { if (Date.now() - statSync(join(TEMP, n)).mtimeMs > age) rmSync(join(TEMP, n), { force: true }); } catch {} };
sweep(24 * HOUR);
const bad = (text, status = 400) => Object.assign(new Error(text), { status });

export async function makeBackup(ids) {
  const path = join(TEMP, `${uid()}.inkframe`), f = new File(path, { make: true, open: true });
  try { for (const id of ids) { const from = known(id); if (!from) throw bad('This series is gone.', 404); await unhurried(copying(from, f, id)); } f.close(); return path; } catch (e) { f.close(); rmSync(path, { force: true }); throw e; }
}

// Backups made before 1.79: one series, written out as text.
function older(path) {
  let b; try { b = JSON.parse(readFileSync(path, 'utf8')); } catch { throw bad('Not an Inkframe Studio backup'); }
  if (b?.format !== 'inkframe' || !b.series || !Array.isArray(b.entities)) throw bad('Not an Inkframe Studio backup');
  const to = `${path}.new`, f = new File(to, { make: true, open: true }), t = Date.now(), sid = String(b.series.id || uid());
  try {
    f.db.exec('BEGIN');
    f.db.prepare('INSERT INTO series VALUES(?,?,?,?,?)').run(sid, f.E(String(b.series.name || 'Untitled series')), f.E(b.series.data || {}), b.series.created || t, b.series.updated || t);
    for (const e of b.entities) f.db.prepare('INSERT INTO entities VALUES(?,?,?,?,?,?,?)').run(String(e.id), sid, String(e.type), f.E(String(e.name || 'Untitled')), f.E(e.data || {}), e.created || t, e.updated || t);
    for (const a of b.assets || []) {
      const buf = Buffer.from(a.b64 || '', 'base64');
      f.db.prepare('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)').run(String(a.id), sid, a.kind, a.mime, buf.length, f.E(String(a.name || 'file')), f.E(a.meta || {}), a.created || t);
      for (let n = 0, o = 0; o < buf.length || n === 0; n++, o += CHUNK) f.db.prepare('INSERT INTO asset_chunks VALUES(?,?,?)').run(String(a.id), n, sealWith(f.key, buf.subarray(o, o + CHUNK), `${a.id}:${n}`));
    }
    f.db.exec('COMMIT');
  } catch (e) { f.close(); rmSync(to, { force: true }); throw bad('This backup is damaged.'); }
  f.close(); rmSync(path, { force: true });
  return to;
}

const waiting = new Map(); // backups looked into and not yet brought in
export const drop = (id) => { const w = waiting.get(id); if (!w || w.busy) return; waiting.delete(id); clearTimeout(w.timer); w.file.close(); rmSync(w.path, { force: true }); };

// Takes in a backup, a series file or an old vault, and says which series are in it. Nothing in the app changes.
export async function look(stream) {
  let path = join(TEMP, `${uid()}.in`), file;
  try {
    await pipeline(stream, createWriteStream(path));
    if (!isVault(path)) path = older(path);
    try { file = new File(path, { read: true }); } catch (e) { throw bad(e.why === 'other' ? 'This file only opens on the computer it was made on. Back the series up there, then import the backup.' : 'This backup is damaged.'); }
    let series;
    try {
      series = file.prepare('SELECT * FROM series').all().map((r) => {
        const n = Object.fromEntries(file.prepare('SELECT type, COUNT(*) n FROM entities WHERE series_id=? GROUP BY type').all(r.id).map((x) => [x.type, x.n])), here = Series.get(r.id);
        return { id: r.id, name: file.text(r.name), updated: r.updated, size: file.size(r.id), counts: n, here: here ? { name: here.name, updated: here.updated } : null };
      }).sort((a, b) => b.updated - a.updated);
    } catch { throw bad('This backup is damaged.'); }
    if (!series.length) throw bad('There is no series in this file.');
    const id = uid(); waiting.set(id, { path, file, series, timer: setTimeout(() => drop(id), 2 * HOUR).unref() });
    return { id, series };
  } catch (e) { file?.close(); rmSync(path, { force: true }); throw e; }
}

const taken = (name) => Series.list().some((s) => s.name === name);
const another = (name) => { if (!taken(name)) return name; for (let i = 1; ; i++) { const n = `${name} (imported${i > 1 ? ` ${i}` : ''})`; if (!taken(n)) return n; } };
export const waitingFor = (id) => { const w = waiting.get(id); if (!w) throw bad('Choose the backup again.', 410); return { ...w, device: w.file.device }; };

// picks: [{ id, replace }]. Without replace, one that is already here comes in next to it. Each is complete before anything is replaced.
export async function take(id, picks) {
  const w = waiting.get(id); if (!w) throw bad('Choose the backup again.', 410);
  if (w.busy) throw bad('This backup is already being imported.', 409);
  w.busy = true; const done = [], failed = [];
  for (const p of picks) {
    const s = w.series.find((x) => x.id === p.id); if (!s) continue;
    try {
      const here = !!Series.get(s.id), over = here && p.replace === true;
      const clash = here || ['entities', 'assets'].some((t) => w.file.prepare(`SELECT id FROM ${t} WHERE series_id=?`).all(s.id).some((r) => find(t, r.id).length));
      if (over) for (const j of Jobs.list()) if (j.sid === s.id) { Jobs.cancel(j.id); Jobs.close(j.id); }
      done.push(await bring(w.file, s.id, over ? {} : { fresh: clash, name: another(s.name) }));
    } catch (e) { console.error(`Could not import ${s.id}: ${e.message}`); failed.push(s.name); }
  }
  w.busy = false; drop(id);
  if (!done.length) throw bad(failed.length ? `Could not import ${failed.join(', ')}. Nothing was changed.` : 'Pick a series first.', failed.length ? 500 : 400);
  return { ids: done, failed };
}
