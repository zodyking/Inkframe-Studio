// Exports in progress. They live outside the page, so you can keep working while an episode renders.
import { useSyncExternalStore } from 'react';
import { bitrateOf, presetOf, toSrt } from '@shared/editor.js';
import { speakerName } from '@shared/filler.js';
import { exportVideo, exportStill } from './render.js';

const SOUND = 192e3;
export const safeName = (s) => String(s || 'Episode').replace(/[<>:"/\\|?*]/g, '').trim();
export const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
export const sizeOf = (p, fps, seconds) => ((bitrateOf(p, fps) + SOUND) * seconds) / 8;
export const mb = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

let now = null, ctrl = null; // { eid, name, jobs: [{ id, kind, label, p, state, done, path, size, note, error }], started, ended }
const subs = new Set(), looks = new Set();
const put = (next) => { now = next; subs.forEach((f) => f()); };
const sub = (f) => { subs.add(f); return () => subs.delete(f); };
export const useExporting = () => useSyncExternalStore(sub, () => now);
// The frame being written, as it is drawn: f(canvas).
export const watchFrames = (f) => { looks.add(f); return () => looks.delete(f); };
export const stopExport = () => ctrl?.abort();
export const clearExport = () => { if (now?.ended) put(null); };

// How far along the whole batch is. Bigger pictures take longer, so they count for more.
const weight = (j) => (j.kind === 'video' ? j.p.w * j.p.h : 2e4);
export const progressOf = (run) => { const all = run.jobs.reduce((n, j) => n + weight(j), 0); return all ? run.jobs.reduce((n, j) => n + weight(j) * (j.state === 'wait' ? 0 : j.state === 'run' ? j.done : 1), 0) / all : 0; };

export function scriptOf(e, ents) {
  const out = [`EPISODE ${e.data.number}: ${e.name.toUpperCase()}`, ''];
  (e.data.scenes || []).forEach((s, i) => {
    out.push(`${i + 1}. ${(ents[s.location]?.name || 'LOCATION').toUpperCase()}${s.time ? ' — ' + s.time.toUpperCase() : ''}`, s.summary || '', '');
    s.shots.forEach((f) => { out.push(`  [${[f.shot, f.angle, f.move].filter(Boolean).join(', ')} · ${f.duration || 3}s] ${f.action || ''}`); (f.dialogue || []).forEach((d) => out.push(`      ${speakerName(ents, d.speaker).toUpperCase()}${d.direction ? ` (${d.direction})` : ''}: ${d.text}`)); });
    out.push('');
  });
  return out.join('\n');
}

// want: { presets, fps, burn, srt, cover, script, at }
export async function startExport({ e, sid, ents, tl, cues, cfg, mix, main, want }) {
  if (now && !now.ended) return null;
  const base = safeName(`${String(e.data.number || '').padStart(2, '0')} ${e.name}`);
  const list = [
    ...want.presets.map((p) => ({ id: p.id, kind: 'video', label: `${p.group} ${p.label}`, p, file: `${base} - ${p.group} ${p.label}.mp4` })),
    ...(want.srt ? [{ id: 'srt', kind: 'srt', label: 'Caption file', file: `${base}.srt` }] : []),
    ...(want.cover ? [{ id: 'cover', kind: 'cover', label: 'Cover picture', file: `${base} - cover.png` }] : []),
    ...(want.script ? [{ id: 'script', kind: 'script', label: 'Script', file: `${base} - script.txt` }] : []),
  ].map((j) => ({ ...j, state: 'wait', done: 0 }));
  const ac = ctrl = new AbortController();
  const upd = (id, patch) => put({ ...now, jobs: now.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) });
  put({ eid: e.id, sid, name: e.name, jobs: list, started: Date.now(), ended: 0 });
  const post = async (q, body) => { const r = await fetch(`/api/series/${sid}/renders?${q}`, { method: 'POST', body }), d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
  for (const j of list) {
    if (ac.signal.aborted) { upd(j.id, { state: 'skip' }); continue; }
    upd(j.id, { state: 'run' });
    try {
      if (j.kind === 'video') {
        const { file } = await post(`open=1&name=${encodeURIComponent(j.file)}`);
        try {
          let size = 0;
          const { missing } = await exportVideo({ tl, cues, cfg: { ...cfg, on: want.burn }, preset: j.p, fps: want.fps, mix, signal: ac.signal,
            onProgress: (done, canvas) => { upd(j.id, { done }); if (canvas) looks.forEach((f) => f(canvas)); },
            sink: (data, at) => { size = Math.max(size, at + data.byteLength); return post(`file=${file}&at=${at}`, data); } });
          const { path } = await post(`file=${file}&end=1`);
          upd(j.id, { state: 'done', path, size, note: missing ? `${missing} sound${missing === 1 ? '' : 's'} couldn't be read` : '' });
        } catch (err) { post(`file=${file}&drop=1`).catch(() => {}); throw err; }
        continue;
      }
      const blob = j.kind === 'cover' ? await exportStill({ tl, cues, cfg, preset: want.presets.find((p) => p.w >= p.h) || want.presets[0] || presetOf(main), t: want.at })
        : new Blob([j.kind === 'srt' ? toSrt(cues) : scriptOf(e, ents)], { type: 'text/plain' });
      if (!blob) throw new Error("The cover picture couldn't be drawn.");
      let path = null;
      try { ({ path } = await post(`name=${encodeURIComponent(j.file)}`, blob)); } catch { download(blob, j.file); }
      upd(j.id, { state: 'done', path, size: blob.size, note: path ? '' : 'Saved to Downloads' });
    } catch (err) {
      upd(j.id, err.name === 'AbortError' ? { state: 'skip' } : { state: 'error', error: err.message });
    }
  }
  put({ ...now, ended: Date.now() });
  return now;
}
