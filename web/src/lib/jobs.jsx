import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { api, ApiError } from './api.js';
import { useStudio } from './store.jsx';
import { splitInto } from './sheet.js';
import { copyPrompt } from './copyprompt.js';
import { addTake } from '@shared/style.js';
import { addTitle } from '@shared/title.js';
import { addCover } from '@shared/cover.js';

// Client side of the background task queue: live list, progress, and promises for callers that want the result.
const Ctx = createContext(null);
export const useJobs = () => useContext(Ctx);
export const LIVE = (j) => j.state === 'queued' || j.state === 'running';

// A draft is a writing task whose result waits to be read. Its slot is the place it was asked from.
export function slotOf(kind, a) {
  if (kind === 'text') return `text:${JSON.stringify(a.where)}`;
  if (kind === 'plan') return `plan:${a.type}`;
  if (kind === 'summary') return `sum:${a.id}`;
  if (kind === 'worldplan' || kind === 'mapread') return `world:${a.world}`;
  if (kind === 'draft') return a.kind === 'section' ? (a.only ? `field:${a.id}:${a.only[0]}` : `sec:${a.id}:${a.section}`) : `doc:${a.id}:${a.kind}${a.part ? `:${a.part}` : ''}`;
  return kind;
}

export function JobsProvider({ children }) {
  const { sid, refresh, toast, saved, saveSeries } = useStudio();
  const [jobs, setJobs] = useState({});
  const [asking, ask] = useState(null); // { kind, args, note }: direction being typed before a draft starts
  const [reviewing, review] = useState(null); // id of the draft being read
  const [undos, setUndos] = useState({}); // slot -> { next, run }: fields the AI just changed
  const [sheetNotes, setSheetNotes] = useState({}); // character id -> why its sheet isn't done
  const waiters = useRef({}), early = useRef({}), seen = useRef({});
  const ctx = useRef({}); ctx.current = { sid, refresh, toast, saved, saveSeries, jobs };

  useEffect(() => {
    let es, retry;
    const open = () => {
      es = new EventSource('/api/jobs/events');
      es.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.type === 'snapshot') return setJobs(Object.fromEntries(d.jobs.map((j) => [j.id, j])));
        if (d.type === 'spent') return dispatchEvent(new CustomEvent('ink-spent', { detail: d.cost }));
        setJobs((s) => ({ ...s, [d.id]: d }));
        // Profiles are saved section by section: show each as it lands.
        if (['profile', 'stats', 'cast', 'dress', 'research', 'places', 'mockups', 'block'].includes(d.kind) && LIVE(d) && d.done > (seen.current[d.id] || 0)) { seen.current[d.id] = d.done; if (d.sid === ctx.current.sid) ctx.current.refresh(d.target?.id); }
        // Productions fill in shot by shot; a few seconds apart is live enough.
        if (['direct', 'episode', 'build'].includes(d.kind) && LIVE(d) && d.sid === ctx.current.sid && (d.done > (seen.current[d.id]?.done ?? 0) || (d.phase ?? 0) !== (seen.current[d.id]?.phase ?? 0)) && Date.now() - (seen.current[d.id]?.at || 0) > 3000) { seen.current[d.id] = { done: d.done, phase: d.phase ?? 0, at: Date.now() }; ctx.current.refresh(); }
        if (LIVE(d) || d.closed || d.renamed) return;
        settle(d);
      };
      es.onerror = () => { es.close(); retry = setTimeout(open, 2000); };
    };
    open();
    return () => { es?.close(); clearTimeout(retry); };
  }, []);

  const settle = (j) => {
    const { sid, refresh } = ctx.current;
    if (j.target?.id && j.sid === sid && j.state === 'done') refresh(j.target.id);
    if (['cast', 'stats', 'dress', 'research', 'places', 'mockups', 'build'].includes(j.kind) && j.sid === sid) refresh();
    if (['direct', 'episode'].includes(j.kind) && j.sid === sid) refresh(j.target?.id);
    if (j.kind === 'block' && j.sid === sid) refresh(); // the place keeps its set
    // The server saved the sample already; edits still on their way there must carry it too.
    if (j.kind === 'style' && j.state === 'done' && j.sid === sid) ctx.current.saveSeries((s) => ({ data: { styleArt: addTake(s.data.styleArt, j.result.slot, j.result.take) } }));
    if (j.kind === 'title' && j.state === 'done' && j.sid === sid) ctx.current.saveSeries((s) => ({ data: { titleArt: addTitle(s.data.titleArt, j.result.take) } }));
    if (j.kind === 'cover' && j.state === 'done' && j.sid === sid) ctx.current.saveSeries((s) => ({ data: { coverArt: addCover(s.data.coverArt, j.result.take), ...(j.result.title ? { titleArt: addTitle(s.data.titleArt, j.result.title) } : {}) } }));
    const art = j.state === 'done' && (j.result?.sheets || j.result);
    if (art?.uncut?.length || Object.keys(art?.problems || {}).length) finishSheets(j, art);
    const w = waiters.current[j.id]; delete waiters.current[j.id];
    if (w) return answer(j, w);
    if (j.kind === 'audit') return; // the Checks page says how it went
    if (j.keep) return report(j);
    // A quick task can end before its caller starts waiting, so hold the result a moment before reporting it here.
    early.current[j.id] = j;
    setTimeout(() => { if (early.current[j.id]) { delete early.current[j.id]; report(j); } }, 1500);
  };
  // Split the sheets the server could not read, then say what is wrong with any that still need the user.
  const finishSheets = async ({ sid, result }, { uncut = [], problems = {} }) => {
    const left = { ...problems };
    for (const { id, asset } of uncut) { const why = await splitInto(sid, id, asset).catch((e) => e.message || 'Could not open the image.'); if (why) left[id] = why; if (ctx.current.sid === sid) ctx.current.refresh(id); }
    setSheetNotes((s) => ({ ...s, ...left }));
    const ids = Object.keys(left).filter((id) => left[id]);
    // Failed drawings are already in the task's own message.
    if (ids.length && !shown(sid) && !(result.sheets || result).failed) ctx.current.toast(`${ids.length > 1 ? `${ids.length} character sheets need a look` : `Character sheet: ${left[ids[0]]}`}`, 'warn', { label: 'Open', run: () => { location.hash = `/s/${sid}/characters/${ids[0]}/look`; } });
  };
  // The guided character creator says how its own character went.
  const shown = (sid) => location.hash === `#/s/${sid}/create`;
  const answer = (j, w) => {
    if (j.state === 'done') w.ok(j.result);
    else if (j.state === 'cancelled') w.no(Object.assign(new Error('Cancelled'), { cancelled: true }));
    else w.no(new ApiError(j.error || 'Task failed', j.code === 'no_provider' ? 412 : j.status || 500, j));
  };
  // Nobody on screen is waiting for it.
  const report = (j) => {
    const { toast } = ctx.current;
    // The setup page shows all of this itself.
    if (j.kind === 'build') {
      const door = `#/s/${j.sid}/start`; if (location.hash === door || j.state === 'cancelled') return;
      const r = j.result || {};
      return toast(j.state === 'error' ? `Your series: ${j.error}` : r.waiting ? 'Your series needs a decision' : r.partly ? 'Your series is almost ready' : 'Your series is ready', j.state === 'error' ? 'error' : r.waiting || r.partly ? 'warn' : 'ok', { label: r.waiting ? 'Answer' : 'Open', run: () => { location.hash = door; } });
    }
    if (['profile', 'dress'].includes(j.kind) && shown(j.sid)) return;
    if (j.keep && j.state === 'error') {
      const a = JSON.parse(j.key), again = j.sid !== ctx.current.sid ? undefined : j.code === 'no_provider' ? { label: 'Settings', run: () => { location.hash = `/s/${j.sid}/settings`; } } : { label: 'Try again', run: () => (a.auto ? start(j.kind, a) : ask({ kind: j.kind, args: a })) };
      toast(`${j.label}: ${j.error}`, 'error', again);
    }
    else if (j.keep && j.state === 'done' && !JSON.parse(j.key).auto) toast(`${j.label} is ready`, 'ok', j.sid === ctx.current.sid ? { label: 'Review', run: () => review(j.id) } : undefined);
    else if (j.state === 'error') toast(`${j.label}: ${j.error}`, 'error');
    else if (['places', 'mockups'].includes(j.kind) && j.result) {
      const { ok, failed, error, changes } = j.result, sid = j.sid, what = j.kind === 'places' ? `place${ok === 1 ? '' : 's'} written` : `picture${ok === 1 ? '' : 's'} drawn`;
      toast(`${ok} ${what}${failed ? `, ${failed} left. ${error}` : ''}`, failed ? 'warn' : 'ok', changes?.length ? { label: 'Undo', run: async () => { await api.post('/undo', { changes }); if (ctx.current.sid === sid) ctx.current.refresh(); } } : undefined);
    }
    else if (j.kind === 'cast' && j.result) {
      const { made, failed, error, changes, sheets, copy, waiting } = j.result, sid = j.sid;
      const art = sheets ? `, ${sheets.ok} sheet${sheets.ok === 1 ? '' : 's'} drawn${sheets.failed ? `, ${sheets.failed} not drawn. ${sheets.error}` : ''}` : copy ? '. Connect an image service in Settings to draw their sheets' : '';
      toast(`${made} character${made === 1 ? '' : 's'} created${failed ? `, ${failed} unfinished. ${error}` : ''}${art}${waiting?.length ? `. ${waiting.length} need${waiting.length === 1 ? 's' : ''} an outfit` : ''}`, failed || sheets?.failed ? 'warn' : 'ok', { label: 'Undo', run: async () => { await api.post('/undo', { changes }); if (ctx.current.sid === sid) ctx.current.refresh(); } });
    }
    else if (j.state === 'done' && j.kind === 'research' && j.result) {
      const { ok, failed, emblems, changes, problems, names } = j.result, sid = j.sid;
      const what = names.length === 1 ? `${names[0]} ${changes.length ? 'filled in from the web' : 'has nothing new to fill in'}` : `${ok} of ${names.length} entries researched`;
      toast(`${what}${emblems && names.length > 1 ? `, ${emblems} emblem${emblems > 1 ? 's' : ''} added` : ''}${problems.length ? `. ${problems.slice(0, 2).join('. ')}${problems.length > 2 ? `. ${problems.length - 2} more had problems` : ''}` : ''}`, failed || problems.length ? 'warn' : 'ok',
        changes.length ? { label: 'Undo', run: async () => { await api.post('/undo', { changes }); if (ctx.current.sid === sid) ctx.current.refresh(); } } : undefined);
    }
    else if (j.state === 'done' && j.kind === 'profile' && j.result?.copy && !j.result.failed) toast(`${j.result?.name || j.label} written`, 'ok', { label: 'Copy sheet prompt', run: async () => {
      try { const e = await api.get(`/entities/${j.target.id}`); toast(await copyPrompt(j.sid, { id: e.id, slot: 'Sheet' }, e.data)); } catch (err) { toast(err.message, 'error'); }
    } });
    else if (j.state === 'done' && j.kind === 'dress') { const r = j.result || {}; if (r.made) toast(r.failed ? `Outfits: ${r.failed} unfinished. ${r.error}` : `Outfit${r.made > 1 ? 's' : ''} ready${r.drawn ? `, ${r.drawn} sheet${r.drawn > 1 ? 's' : ''} drawn` : ''}`, r.failed ? 'warn' : 'ok'); }
    else if (j.state === 'done' && j.kind === 'profile' && j.result?.ask && !j.result.failed) toast(`${j.result.name} needs an outfit`, 'ok', { label: 'Choose', run: () => { location.hash = `/s/${j.sid}/characters/${j.target.id}/outfits`; } });
    else if (j.state === 'done' && j.kind === 'profile') toast(j.result?.failed ? `${j.result?.name || j.label}: ${j.result.failed} part${j.result.failed > 1 ? 's' : ''} failed. ${j.result.error}` : `${j.result?.name || j.label} written`, j.result?.failed ? 'warn' : 'ok');
    else if (j.state === 'done' && ['title', 'cover'].includes(j.kind)) toast(j.kind === 'cover' ? 'Cover ready' : 'Title logo ready', 'ok', j.sid === ctx.current.sid ? { label: 'Open', run: () => { location.hash = `/s/${j.sid}/story/look`; } } : undefined);
    else if (j.state === 'done' && j.kind === 'style') toast('Art style sample ready', 'ok', j.sid === ctx.current.sid ? { label: 'Open', run: () => { location.hash = `/s/${j.sid}/story/look`; } } : undefined);
    else if (j.state === 'done' && j.kind === 'episode') { const r = j.result || {}; toast(r.stopped ? `${j.label}: ${r.stopped}` : `${j.label}: ${r.failed ? `${r.failed} left to retry. ${r.error}` : 'ready'}`, r.failed || r.stopped ? 'warn' : 'ok', { label: 'Open', run: () => { location.hash = `/s/${j.sid}/anime/${j.target.id}/production`; } }); }
    else if (j.state === 'done' && j.kind === 'direct') toast(j.result?.stopped ? `${j.label}: ${j.result.stopped}` : `${j.label}: ${j.result?.ok ?? 0} done${j.result?.failed ? `, ${j.result.failed} failed` : ''}`, j.result?.failed ? 'warn' : 'ok');
  };

  // Queue work and get a promise for its result. The task keeps running if the page closes.
  const run = useCallback(async (kind, args, label, started, front) => {
    const j = await api.post(`/series/${ctx.current.sid}/jobs`, { kind, args, label, front }); started?.(j);
    setJobs((s) => ({ ...s, [j.id]: s[j.id] || j }));
    return new Promise((ok, no) => {
      const ended = early.current[j.id];
      if (ended) { delete early.current[j.id]; return answer(ended, { ok, no }); }
      const prev = waiters.current[j.id];
      waiters.current[j.id] = prev ? { ok: (r) => { prev.ok(r); ok(r); }, no: (e) => { prev.no(e); no(e); } } : { ok, no };
    });
  }, []);
  const drafts = useMemo(() => Object.values(jobs).filter((j) => j.keep && j.sid === sid && (LIVE(j) || j.state === 'done')).sort((a, b) => a.created - b.created).map((j) => { const args = JSON.parse(j.key); return { ...j, args, slot: slotOf(j.kind, args) }; }), [jobs, sid]);
  const draftAt = useCallback((slot) => drafts.findLast((j) => j.slot === slot), [drafts]);
  const close = useCallback((id) => { setJobs((s) => (s[id] ? { ...s, [id]: { ...s[id], keep: false } } : s)); return api.post(`/jobs/${id}/close`).catch(() => {}); }, []);
  // Start writing and let go: nothing waits on it. auto: applied as soon as it is done, with Undo.
  const start = useCallback(async (kind, args) => {
    const { sid, saved, toast, jobs } = ctx.current, slot = slotOf(kind, args);
    try {
      await saved(args.id || args.where?.id || args.world);
      // A new draft takes the place of the last one asked for here, finished or not.
      for (const j of Object.values(jobs)) if (j.keep && j.sid === sid && slotOf(j.kind, JSON.parse(j.key)) === slot) { if (LIVE(j)) await api.del(`/jobs/${j.id}`); else if (j.state === 'done') close(j.id); }
      setUndos(({ [slot]: _, ...rest }) => rest);
      const j = await api.post(`/series/${sid}/jobs`, { kind, args, keep: true });
      setJobs((s) => ({ ...s, [j.id]: s[j.id] || j }));
    } catch (e) { toast(e.message, 'error'); }
  }, [close]);
  const cancel = useCallback((id) => api.del(`/jobs/${id}`), []);
  const clear = useCallback(async () => { await api.del('/jobs'); setJobs((s) => Object.fromEntries(Object.entries(s).filter(([, j]) => LIVE(j) || (j.keep && j.state === 'done')))); }, []);
  // Live task for a record (and optionally a frame or slot), so buttons can show it after navigating back.
  const find = useCallback((kind, id, extra = {}) => Object.values(jobs).find((j) => LIVE(j) && j.kind === kind && j.target?.id === id && Object.entries(extra).every(([k, v]) => j.target?.[k] === v)), [jobs]);

  return <Ctx.Provider value={{ jobs, run, cancel, clear, find, start, close, drafts, draftAt, asking, ask, reviewing, review, undos, setUndos, sheetNotes }}>{children}</Ctx.Provider>;
}

// 0..1. Exact for multi-step tasks; estimated from typical run time for single calls.
export function progressOf(j, now = Date.now()) {
  if (j.state === 'done') return 1;
  if (j.state === 'queued') return 0;
  // Multi-step: finished items plus an estimate for the one in flight.
  if (j.total) { const part = j.current && j.itemStarted ? Math.min(0.9, 1 - Math.exp(-1.6 * (now - j.itemStarted) / (j.item || j.eta || 30000))) : 0; return Math.min(1, (j.done + part) / j.total); }
  const t = (now - (j.started || now)) / (j.eta || 30000);
  return Math.min(0.95, 1 - Math.exp(-1.6 * t));
}

export function useTick(on, ms = 500) {
  const [, set] = useState(0);
  useEffect(() => { if (!on) return; const t = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(t); }, [on, ms]);
}
