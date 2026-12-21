import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { api, ApiError } from './api.js';
import { useStudio } from './store.jsx';

// Client side of the background task queue: live list, progress, and promises for callers that want the result.
const Ctx = createContext(null);
export const useJobs = () => useContext(Ctx);
export const LIVE = (j) => j.state === 'queued' || j.state === 'running';

export function JobsProvider({ children }) {
  const { sid, refresh, toast } = useStudio();
  const [jobs, setJobs] = useState({});
  const waiters = useRef({}), early = useRef({}), seen = useRef({});
  const ctx = useRef({}); ctx.current = { sid, refresh, toast };

  useEffect(() => {
    let es, retry;
    const open = () => {
      es = new EventSource('/api/jobs/events');
      es.onmessage = (m) => {
        const d = JSON.parse(m.data);
        if (d.type === 'snapshot') return setJobs(Object.fromEntries(d.jobs.map((j) => [j.id, j])));
        setJobs((s) => ({ ...s, [d.id]: d }));
        // Profiles are saved section by section: show each as it lands.
        if (['profile', 'cast'].includes(d.kind) && LIVE(d) && d.done > (seen.current[d.id] || 0)) { seen.current[d.id] = d.done; if (d.sid === ctx.current.sid) ctx.current.refresh(d.target?.id); }
        if (LIVE(d)) return;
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
    if (j.kind === 'cast' && j.sid === sid) refresh();
    if (j.kind === 'direct' && j.sid === sid && j.state !== 'cancelled') refresh(j.target?.id);
    const w = waiters.current[j.id]; delete waiters.current[j.id];
    if (w) return answer(j, w);
    // A quick task can end before its caller starts waiting, so hold the result a moment before reporting it here.
    early.current[j.id] = j;
    setTimeout(() => { if (early.current[j.id]) { delete early.current[j.id]; report(j); } }, 1500);
  };
  const answer = (j, w) => {
    if (j.state === 'done') w.ok(j.result);
    else if (j.state === 'cancelled') w.no(Object.assign(new Error('Cancelled'), { cancelled: true }));
    else w.no(new ApiError(j.error || 'Task failed', j.code === 'no_provider' ? 412 : j.status || 500, j));
  };
  // Nobody on screen is waiting for it.
  const report = (j) => {
    const { toast } = ctx.current;
    if (j.state === 'error') toast(`${j.label}: ${j.error}`, 'error');
    else if (j.kind === 'cast' && j.result) {
      const { made, failed, error, changes } = j.result, sid = j.sid;
      toast(`${made} character${made === 1 ? '' : 's'} created${failed ? `, ${failed} unfinished. ${error}` : ''}`, failed ? 'warn' : 'ok', { label: 'Undo', run: async () => { await api.post('/undo', { changes }); if (ctx.current.sid === sid) ctx.current.refresh(); } });
    }
    else if (j.state === 'done' && j.kind === 'profile') toast(j.result?.failed ? `${j.label}: ${j.result.failed} part${j.result.failed > 1 ? 's' : ''} failed. ${j.result.error}` : `${j.label} written`, j.result?.failed ? 'warn' : 'ok');
    else if (j.state === 'done' && j.kind === 'direct') toast(j.result?.stopped ? `${j.label}: ${j.result.stopped}` : `${j.label}: ${j.result?.ok ?? 0} done${j.result?.failed ? `, ${j.result.failed} failed` : ''}`, j.result?.failed ? 'warn' : 'ok');
  };

  // Queue work and get a promise for its result. The task keeps running if the page closes.
  const run = useCallback(async (kind, args, label) => {
    const j = await api.post(`/series/${ctx.current.sid}/jobs`, { kind, args, label });
    setJobs((s) => ({ ...s, [j.id]: s[j.id] || j }));
    return new Promise((ok, no) => {
      const ended = early.current[j.id];
      if (ended) { delete early.current[j.id]; return answer(ended, { ok, no }); }
      const prev = waiters.current[j.id];
      waiters.current[j.id] = prev ? { ok: (r) => { prev.ok(r); ok(r); }, no: (e) => { prev.no(e); no(e); } } : { ok, no };
    });
  }, []);
  const cancel = useCallback((id) => api.del(`/jobs/${id}`), []);
  const clear = useCallback(async () => { await api.del('/jobs'); setJobs((s) => Object.fromEntries(Object.entries(s).filter(([, j]) => LIVE(j)))); }, []);
  // Live task for a record (and optionally a frame or slot), so buttons can show it after navigating back.
  const find = useCallback((kind, id, extra = {}) => Object.values(jobs).find((j) => LIVE(j) && j.kind === kind && j.target?.id === id && Object.entries(extra).every(([k, v]) => j.target?.[k] === v)), [jobs]);

  return <Ctx.Provider value={{ jobs, run, cancel, clear, find }}>{children}</Ctx.Provider>;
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
