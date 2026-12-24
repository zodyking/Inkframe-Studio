import { createContext, useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { flags, applyFix, goTo, isIgnored } from '@shared/audit.js';
import { impact, maybeFlag } from '@shared/breaks.js';
import { SERIES, withSeries } from '@shared/ripple.js';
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
  const { series, ents, sid, update, saveSeries, nav, toast, saveAll, settings, loadSettings } = useStudio();
  const { jobs, run: runJob } = useJobs(), ai = useConnected('text');
  const [saved, setSaved] = useState(null), [error, setError] = useState('');
  const now = useRef(sid), last = useRef(0), tried = useRef(''); now.current = sid;
  const calm = useDeferredValue(ents), state = saved?.sid === sid ? saved : null;
  // What edits broke is searched once typing rests: it goes through every script and page.
  const [rest, setRest] = useState(null), base = useRef({}), mending = useRef(new Set());
  useEffect(() => { const t = setTimeout(() => setRest({ series, ents: calm }), rest?.series?.id === series?.id ? 900 : 0); return () => clearTimeout(t); }, [series, calm]);
  const broken = useMemo(() => (rest?.series && state && rest.series.id === sid ? impact(rest.series, rest.ents, base.current.sid === sid ? base.current.of : null, { read: state.read, quiet: mending.current, goTo }) : []), [rest, state, sid]);
  const { open, ignored } = useMemo(() => (series ? flags(series, calm, { ...state, edits: broken }) : { open: [], ignored: [] }), [series, calm, state, broken]);
  // Each open edit with the places that are wrong and the ones only worth a look.
  const edits = useMemo(() => {
    const g = rest?.series ? withSeries(rest.series, rest.ents) : {};
    return broken.map((c) => ({ ...c, places: open.filter((f) => f.change === c.about), look: c.maybe.filter((m) => m.strong).map((m) => maybeFlag(c, m, g, goTo)).filter((f) => !isIgnored(f, state?.ignored)) }))
      .filter((c) => c.places.length || c.look.length).sort((a, b) => !!b.places.length - !!a.places.length || (rest.ents[b.about]?.updated || 0) - (rest.ents[a.about]?.updated || 0));
  }, [broken, open, state, rest]);
  // Putting a broken place right is the end of an edit, not a new one.
  useEffect(() => { for (const f of open) if (f.change) mending.current.add(`${f.at.id}|${f.at.k}`); }, [open]);
  useEffect(() => { mending.current = new Set(); }, [sid]);
  const byRecord = useMemo(() => { const m = new Map(); for (const f of open) if (f.about) m.set(f.about, [...(m.get(f.about) || []), f]); return m; }, [open]);
  const of = useCallback((id) => byRecord.get(id) || [], [byRecord]);

  const take = useCallback((id, r) => { if (now.current === id) { if (r.base) base.current = { sid: id, v: r.v, of: r.base }; setSaved({ ...r, base: undefined, sid: id }); } return r; }, []);
  const load = useCallback((id) => api.get(`/series/${id}/audit?v=${base.current.sid === id ? base.current.v : ''}`).then((r) => take(id, r)), [take]);
  const mine = Object.values(jobs).filter((j) => j.sid === sid && LIVE(j));
  const job = mine.find((j) => j.kind === 'audit'), writing = mine.some((j) => j.lane === 'text' || j.lane === 'front');
  // Batches show as they are read.
  useEffect(() => { if (series) load(series.id).catch(() => {}); }, [series?.id, job?.done, !!job, load]);

  // Edits with nothing left to decide are closed. What was put right goes along, so it is not taken for a new edit.
  const settle = useCallback(async (id, withAI) => { await saveAll(); return take(id, await api.post(`/series/${id}/audit/settle`, { ai: withAI, quiet: [...mending.current], v: base.current.sid === id ? base.current.v : '' })); }, [saveAll, take]);
  const check = useCallback(async (args = {}) => {
    const id = sid; last.current = Date.now(); setError('');
    try { await saveAll(); const r = await runJob('audit', args); if (r?.failed && now.current === id) setError(r.error || '');
      const n = (r?.broke || []).reduce((a, x) => a + x.places, 0), [x] = r?.broke || [];
      if (n && now.current === id && !location.hash.startsWith(`#/s/${id}/checks`)) toast(`${r.broke.length > 1 ? 'Your edits break' : x.isNew ? `Adding ${x.name} breaks` : `Your edit to ${x.name} breaks`} ${n} place${n > 1 ? 's' : ''}`, 'warn', { label: 'See them', run: () => nav('checks') }); }
    catch (e) { if (!e.cancelled && now.current === id) setError(e.message); }
  }, [sid, saveAll, runJob, toast, nav]);

  const auto = settings?.prefs?.autoCheck !== false;
  const setAuto = async (on) => { await api.put('/settings', { prefs: { ...settings.prefs, autoCheck: on } }); loadSettings(); };
  const stamp = useMemo(() => `${series?.id}:${Object.keys(ents).length}:${Object.values(ents).reduce((a, e) => Math.max(a, e.updated || 0), 0)}`, [series?.id, ents]);
  const setup = inWizard(series), id = series?.id;
  useEffect(() => {
    if (!id || setup || writing || tried.current === stamp) return;
    const t = setTimeout(async () => {
      const r = await settle(id, ai).catch(() => null);
      if (now.current !== id) return;
      tried.current = stamp;
      if (r?.due && ai && auto) check();
    }, Math.max(PAUSE, last.current + APART - Date.now()));
    return () => clearTimeout(t);
  }, [stamp, id, ai, auto, setup, writing, settle, check]);

  const ignore = useCallback(async (f, off) => {
    const id = sid;
    try { take(id, await api.post(`/series/${id}/audit/ignore`, { id: f.id, sig: f.sig, text: f.text, about: f.about, off, v: base.current.v })); } catch (e) { return toast(e.message, 'error'); }
    if (!off) toast('Ignored', 'info', { label: 'Undo', run: () => ignore(f, true) });
  }, [sid, take, toast]);
  // A whole edit waved through at once.
  const keep = useCallback(async (list, off) => {
    const id = sid;
    try { let r; for (const f of list) r = await api.post(`/series/${id}/audit/ignore`, { id: f.id, sig: f.sig, text: f.text, about: f.about, off, v: base.current.v }); if (r) take(id, r); } catch (e) { return toast(e.message, 'error'); }
    if (!off) toast('Kept as written', 'info', { label: 'Undo', run: () => keep(list, true) });
  }, [sid, take, toast]);
  const live = useRef(ents), told = useRef(series); live.current = ents; told.current = series;
  // One flag's fix, or several as one step to undo.
  const fix = useCallback((list) => {
    const all = [].concat(list), g = withSeries(told.current, live.current), next = applyFix({ ops: all.flatMap((f) => f.fix?.ops || []) }, g), was = {};
    const write = (id, patch) => (id === SERIES ? saveSeries({ data: patch }) : update(id, (e) => ({ ...e, data: { ...e.data, ...patch } })));
    for (const id in next) {
      was[id] = {}; const old = g[id].data;
      for (const k in next[id]) if (next[id][k] !== old[k]) was[id][k] = old[k];
      write(id, Object.fromEntries(Object.keys(was[id]).map((k) => [k, next[id][k]])));
    }
    toast(all.length > 1 ? `Fixed ${all.length} places` : 'Fixed', 'ok', { label: 'Undo', run: () => { for (const id in was) write(id, was[id]); } });
    // The next edit is then held against the corrected story.
    if (all[0].change) { const id = sid; setTimeout(() => settle(id, ai).catch(() => {}), 1200); }
  }, [update, saveSeries, toast, settle, sid, ai]);

  return <Ctx.Provider value={{ open, ignored, edits, keep, mend: (f) => mending.current.add(`${f.at.id}|${f.at.k}`), of, job, check, ignore, fix, ai, auto, setAuto, error, due: state?.due || 0, at: state?.at || 0, cost: state?.cost || 0 }}>{children}</Ctx.Provider>;
}
