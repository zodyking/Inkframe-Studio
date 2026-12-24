import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flags, applyFix } from '@shared/audit.js';
import { inWizard } from '@shared/wizard.js';
import { api } from './api.js';
import { useStudio, useConnected } from './store.jsx';
import { useJobs, LIVE } from './jobs.jsx';

// The checker's flags for the open series. The rules run here on every edit. The AI reads what changed once
// the user has paused, never while another writing task is still filling records in.
const Ctx = createContext({ open: [], ignored: [], of: () => [] });
export const useChecks = () => useContext(Ctx);
const PAUSE = 40e3, APART = 120e3;

export function ChecksProvider({ children }) {
  const { series, ents, sid, update, toast, saveAll, settings, loadSettings } = useStudio();
  const { jobs, run: runJob } = useJobs(), ai = useConnected('text');
  const [saved, setSaved] = useState(null), [error, setError] = useState('');
  const now = useRef(sid), last = useRef(0), tried = useRef(''); now.current = sid;
  const calm = useDeferredValue(ents), state = saved?.sid === sid ? saved : null;
  const { open, ignored } = useMemo(() => (series ? flags(series, calm, state || undefined) : { open: [], ignored: [] }), [series, calm, state]);
  const byRecord = useMemo(() => { const m = new Map(); for (const f of open) if (f.about) m.set(f.about, [...(m.get(f.about) || []), f]); return m; }, [open]);
  const of = useCallback((id) => byRecord.get(id) || [], [byRecord]);

  const take = useCallback((id, r) => { if (now.current === id) setSaved({ ...r, sid: id }); return r; }, []);
  const load = useCallback((id) => api.get(`/series/${id}/audit`).then((r) => take(id, r)), [take]);
  const mine = Object.values(jobs).filter((j) => j.sid === sid && LIVE(j));
  const job = mine.find((j) => j.kind === 'audit'), writing = mine.some((j) => j.lane === 'text' || j.lane === 'front');
  // Batches show as they are read.
  useEffect(() => { if (series) load(series.id).catch(() => {}); }, [series?.id, job?.done, !!job, load]);

  const check = useCallback(async (args = {}) => {
    const id = sid; last.current = Date.now(); setError('');
    try { await saveAll(); const r = await runJob('audit', args); if (r?.failed && now.current === id) setError(r.error || ''); }
    catch (e) { if (!e.cancelled && now.current === id) setError(e.message); }
  }, [sid, saveAll, runJob]);

  const auto = settings?.prefs?.autoCheck !== false;
  const setAuto = async (on) => { await api.put('/settings', { prefs: { ...settings.prefs, autoCheck: on } }); loadSettings(); };
  const stamp = useMemo(() => `${series?.id}:${Object.keys(ents).length}:${Object.values(ents).reduce((a, e) => Math.max(a, e.updated || 0), 0)}`, [series?.id, ents]);
  const setup = inWizard(series), id = series?.id;
  useEffect(() => {
    if (!id || !ai || !auto || setup || writing || tried.current === stamp) return;
    const t = setTimeout(async () => {
      const r = await load(id).catch(() => null);
      if (now.current !== id) return;
      tried.current = stamp;
      if (r?.due) check();
    }, Math.max(PAUSE, last.current + APART - Date.now()));
    return () => clearTimeout(t);
  }, [stamp, id, ai, auto, setup, writing, load, check]);

  const ignore = useCallback(async (f, off) => {
    const id = sid;
    try { take(id, await api.post(`/series/${id}/audit/ignore`, { id: f.id, sig: f.sig, text: f.text, about: f.about, off })); } catch (e) { return toast(e.message, 'error'); }
    if (!off) toast('Ignored', 'info', { label: 'Undo', run: () => ignore(f, true) });
  }, [sid, take, toast]);
  const live = useRef(ents); live.current = ents;
  const fix = useCallback((f) => {
    const next = applyFix(f.fix, live.current), was = {};
    for (const id in next) {
      was[id] = {}; const old = live.current[id].data;
      for (const k in next[id]) if (next[id][k] !== old[k]) was[id][k] = old[k];
      const patch = Object.fromEntries(Object.keys(was[id]).map((k) => [k, next[id][k]]));
      update(id, (e) => ({ ...e, data: { ...e.data, ...patch } }));
    }
    toast('Fixed', 'ok', { label: 'Undo', run: () => { for (const id in was) update(id, (e) => ({ ...e, data: { ...e.data, ...was[id] } })); } });
  }, [update, toast]);

  return <Ctx.Provider value={{ open, ignored, of, job, check, ignore, fix, ai, auto, setAuto, error, due: state?.due || 0, at: state?.at || 0, cost: state?.cost || 0 }}>{children}</Ctx.Provider>;
}
