import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);
export const useStudio = () => useContext(Ctx);

const parseHash = () => {
  const [, s, sid, view, id, sub] = location.hash.split('/');
  return s === 's' ? { sid, view: view || 'home', id: id || null, sub: sub || null } : { sid: null, view: 'library' };
};

export function StudioProvider({ children }) {
  const [route, setRoute] = useState(parseHash);
  const [series, setSeries] = useState(null);
  const [ents, setEnts] = useState({});
  const [toasts, setToasts] = useState([]);
  const [assistant, setAssistant] = useState(() => localStorage.getItem('ink.assistant') === '1');
  const [settings, setSettings] = useState(null);
  const timers = useRef({}), pending = useRef({}), live = useRef({});
  live.current = ents;

  useEffect(() => { const f = () => setRoute(parseHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => localStorage.setItem('ink.assistant', assistant ? '1' : '0'), [assistant]);

  const toast = useCallback((text, kind = 'info', action) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);

  const loadSettings = useCallback(() => api.get('/settings').then(setSettings).catch(() => {}), []);
  useEffect(() => { loadSettings(); }, [loadSettings]);

  const load = useCallback(async (sid) => {
    const r = await api.get(`/series/${sid}`);
    if (!r.series) { location.hash = ''; return; }
    setSeries(r.series);
    setEnts(Object.fromEntries(r.entities.map((e) => [e.id, e])));
  }, []);
  useEffect(() => { if (route.sid && route.sid !== series?.id) load(route.sid).catch((e) => toast(e.message, 'error')); if (!route.sid) setSeries(null); }, [route.sid]);

  const nav = useCallback((view, id, sub) => {
    const sid = route.sid;
    if (view === 'library') { location.hash = ''; return; }
    location.hash = `/s/${sid}/${view}${id ? '/' + id : ''}${sub ? '/' + sub : ''}`;
  }, [route.sid]);

  const flush = useCallback(async (id) => {
    const e = live.current[id]; if (!e) return;
    delete pending.current[id];
    try {
      const r = await api.put(`/entities/${id}`, { name: e.name, data: e.data, expect: e.updated });
      setEnts((s) => {
        const n = s[id] ? { ...s, [id]: { ...s[id], updated: r.updated } } : { ...s };
        // Other characters whose relationships were linked by this save.
        for (const x of r.linked || []) if (!pending.current[x.id]) n[x.id] = x;
        return n;
      });
    } catch (err) {
      if (err.status === 409) { setEnts((s) => ({ ...s, [id]: err.data.current })); toast('This record changed elsewhere and was reloaded.', 'warn'); }
      else toast(`Couldn't save: ${err.message}`, 'error');
    }
  }, [toast]);

  const update = useCallback((id, fn) => {
    setEnts((s) => {
      const cur = s[id]; if (!cur) return s;
      const next = typeof fn === 'function' ? fn(cur) : { ...cur, ...fn };
      return { ...s, [id]: next };
    });
    pending.current[id] = true;
    clearTimeout(timers.current[id]);
    timers.current[id] = setTimeout(() => flush(id), 450);
  }, [flush]);
  const setField = useCallback((id, k, v) => update(id, (e) => ({ ...e, data: { ...e.data, [k]: v } })), [update]);

  const create = useCallback(async (type, name, data = {}) => {
    const e = await api.post(`/series/${route.sid}/entities`, { type, name, data });
    setEnts((s) => ({ ...s, [e.id]: e }));
    return e;
  }, [route.sid]);
  const remove = useCallback(async (id) => {
    const e = live.current[id];
    await api.del(`/entities/${id}`);
    setEnts((s) => { const n = { ...s }; delete n[id]; return n; });
    toast(`Deleted ${e?.name || 'record'}`, 'info', { label: 'Undo', run: async () => { const h = await api.get(`/entities/${id}/history`); await api.post('/undo', { changes: [{ id, deleted: true, hist: h[0]?.id }] }); load(route.sid); } });
  }, [route.sid, toast, load]);
  const refresh = useCallback(async (id) => {
    if (!id) return load(route.sid);
    if (pending.current[id]) return;
    const r = await api.get(`/series/${route.sid}`);
    setSeries(r.series); setEnts(Object.fromEntries(r.entities.map((e) => [e.id, e])));
  }, [route.sid, load]);
  const saveSeries = useCallback((patch) => {
    setSeries((s) => { const n = { ...s, ...patch, data: { ...s.data, ...(patch.data || {}) } }; clearTimeout(timers.current.__s); timers.current.__s = setTimeout(() => api.put(`/series/${n.id}`, { name: n.name, data: n.data }).catch((e) => toast(e.message, 'error')), 450); return n; });
  }, [toast]);

  const byType = useMemo(() => {
    const m = {};
    for (const e of Object.values(ents)) (m[e.type] ||= []).push(e);
    for (const k in m) m[k].sort((a, b) => (a.data.number ?? 0) - (b.data.number ?? 0) || a.name.localeCompare(b.name));
    return m;
  }, [ents]);

  const value = { route, nav, series, ents, byType, update, setField, create, remove, refresh, saveSeries, toast, toasts, setToasts, assistant, setAssistant, settings, loadSettings, sid: route.sid };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useConnected(cap) {
  const { settings } = useStudio();
  if (!settings) return false;
  return Object.values(settings.providers).some((p) => p.connected && p.caps.includes(cap));
}
