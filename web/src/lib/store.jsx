import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { api } from './api.js';
import { carryMedia, onlyMedia } from '@shared/editor.js';
import { mergeFields } from '@shared/merge.js';
import { filesIn } from '@shared/refs.js';
import { guarded } from './guard.jsx';

const Ctx = createContext(null);
export const useStudio = () => useContext(Ctx);

const parseHash = () => {
  const [, s, sid, view, id, sub] = location.hash.split('/');
  return s === 's' ? { sid, view: view || 'home', id: id || null, sub: sub || null } : { sid: null, view: s === 'welcome' ? 'welcome' : 'library' };
};

// The series in the address bar, read live: work that outlasts a switch must not touch the next series.
const isOpen = (sid) => parseHash().sid === sid;

export function StudioProvider({ children }) {
  const [route, setRoute] = useState(parseHash);
  const [series, setSeries] = useState(null);
  const [ents, setEnts] = useState({});
  const [toasts, setToasts] = useState([]);
  const [assistant, setAssistant] = useState(() => localStorage.getItem('ink.assistant') === '1');
  const [settings, setSettings] = useState(null);
  const timers = useRef({}), pending = useRef({}), live = useRef({}), synced = useRef({}), saving = useRef({}), missed = useRef({});
  const dirty = useRef(null), sending = useRef(false), touched = useRef(new Set()); // series edits not on the server yet
  const renaming = useRef(Promise.resolve()), seriesNow = useRef(null);
  live.current = ents; seriesNow.current = series;

  useEffect(() => { const f = () => setRoute(parseHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => localStorage.setItem('ink.assistant', assistant ? '1' : '0'), [assistant]);

  const toast = useCallback((text, kind = 'info', action) => {
    const id = Math.random();
    setToasts((t) => [...t, { id, text, kind, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' || action ? 8000 : 3500);
  }, []);

  const loadSettings = useCallback(() => api.get('/settings').then(setSettings).catch(() => {}), []);
  useEffect(() => { loadSettings(); }, [loadSettings]);

  // Adopt records from the server, keeping any with edits still on their way there.
  const take = useCallback((list) => setEnts((s) => Object.fromEntries(list.map((e) => { if (s[e.id] && (pending.current[e.id] || saving.current[e.id])) { missed.current[e.id] = true; return [e.id, s[e.id]]; } synced.current[e.id] = e.data; return [e.id, e]; }))), []);
  const adopt = (n) => setSeries((s) => (s?.id === n.id && (dirty.current || sending.current) ? s : n));
  const load = useCallback(async (sid) => {
    const get = () => api.get(`/series/${sid}`);
    const r = await get().catch(async (e) => {
      if (e.status !== 423) throw e;
      await guarded('open', e.data.name || 'series', (way) => api.post(`/series/${sid}/open`, {}, way));
      return get();
    });
    if (!isOpen(sid)) return;
    if (!r.series) { location.hash = ''; return; }
    adopt(r.series);
    take(r.entities);
  }, []);
  useEffect(() => { if (route.sid && route.sid !== series?.id) load(route.sid).catch((e) => { if (isOpen(route.sid)) { if (!e.cancelled) toast(e.message, 'error'); location.hash = ''; } }); if (!route.sid) setSeries(null); }, [route.sid]);

  // swap: take the place of this address instead of adding a step to go back to.
  const nav = useCallback((view, id, sub, swap) => {
    const sid = route.sid;
    if (!isOpen(sid)) return;
    if (view === 'library') { location.hash = ''; return; }
    const to = `/s/${sid}/${view}${id ? '/' + id : ''}${sub ? '/' + sub : ''}`;
    if (swap) location.replace(`#${to}`); else location.hash = to;
  }, [route.sid]);

  const flush = useCallback(async (id) => {
    const e = live.current[id]; if (!e) { delete pending.current[id]; return; }
    // One save at a time per record, so a slow save can't make the next one look stale.
    if (saving.current[id]) { timers.current[id] = setTimeout(() => flush(id), 150); return; }
    delete pending.current[id]; saving.current[id] = true;
    try {
      const r = await api.put(`/entities/${id}`, { ...(e.type === 'character' ? {} : { name: e.name }), data: e.data, expect: e.updated });
      synced.current[id] = e.data;
      if (missed.current[id]) { delete missed.current[id]; setTimeout(() => again.current?.(), 0); }
      setEnts((s) => {
        const n = s[id] ? { ...s, [id]: { ...s[id], updated: r.updated } } : { ...s };
        // Other characters whose relationships were linked by this save.
        for (const x of r.linked || []) if (!pending.current[x.id]) { n[x.id] = x; synced.current[x.id] = x.data; }
        return n;
      });
    } catch (err) {
      const now = err.status === 409 && err.data.current, base = synced.current[id];
      if (now && base && (now.type === 'episode' || now.type === 'chapter') && onlyMedia(base, now.data)) {
        // The AI attached art, clips or voices while this was being edited: keep both.
        synced.current[id] = now.data;
        setEnts((s) => (s[id] ? { ...s, [id]: { ...s[id], updated: now.updated, data: carryMedia(base, now.data, s[id].data) } } : s));
        pending.current[id] = true; clearTimeout(timers.current[id]); timers.current[id] = setTimeout(() => flush(id), 50);
      } else if (now && base && now.type !== 'episode' && now.type !== 'chapter') {
        // The AI or a linked character wrote other fields meanwhile: keep those and what was typed here.
        synced.current[id] = now.data;
        setEnts((s) => (s[id] ? { ...s, [id]: mergeFields(base, now, s[id]) } : s));
        pending.current[id] = true; clearTimeout(timers.current[id]); timers.current[id] = setTimeout(() => flush(id), 50);
      } else if (err.status === 409) { synced.current[id] = now.data; delete pending.current[id]; clearTimeout(timers.current[id]); setEnts((s) => ({ ...s, [id]: err.data.current })); toast('This record changed elsewhere and was reloaded.', 'warn'); }
      else toast(`Couldn't save: ${err.message}`, 'error');
    } finally { delete saving.current[id]; }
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
    if (!isOpen(route.sid)) return e;
    synced.current[e.id] = e.data;
    for (const x of e.linked || []) if (!pending.current[x.id]) synced.current[x.id] = x.data;
    setEnts((s) => ({ ...s, ...Object.fromEntries((e.linked || []).filter((x) => !pending.current[x.id]).map((x) => [x.id, x])), [e.id]: e }));
    return e;
  }, [route.sid]);
  // Deletes a record for good, with its old versions and the files only it used. True once it is gone.
  // how: 'sure' after asking "Delete?" here, 'undo' to take back something just made, which wipes nothing.
  const remove = useCallback(async (id, how) => {
    const e = live.current[id];
    try {
      if (how === 'undo') await api.post(`/entities/${id}/unmake`);
      else await guarded('remove', e?.name || 'record', (way) => api.del(`/entities/${id}`, way), how === 'sure');
    } catch (err) { if (!err.cancelled) toast(err.message, 'error'); return false; }
    clearTimeout(timers.current[id]); delete pending.current[id];
    setEnts((s) => { const n = { ...s }; delete n[id]; return n; });
    if (how !== 'undo') toast(`Deleted ${e?.name || 'record'}`);
    return true;
  }, [toast]);
  const refresh = useCallback(async () => {
    if (isOpen(route.sid)) await load(route.sid);
  }, [route.sid, load]);
  const again = useRef(); again.current = () => refresh().catch(() => {});
  const flushSeries = useCallback(async () => {
    const n = dirty.current, keys = [...touched.current]; if (!n) return;
    dirty.current = null; sending.current = true; touched.current = new Set();
    // Only what changed here is sent: tasks write to the series at the same time.
    try { await api.put(`/series/${n.id}`, { ...(keys.includes('/name') ? { name: n.name } : {}), data: Object.fromEntries(keys.filter((k) => k !== '/name').map((k) => [k, n.data[k]])), keys: keys.filter((k) => k !== '/name') }); } catch (e) { toast(e.message, 'error'); } finally { sending.current = false; }
  }, [toast]);
  const saveSeries = useCallback((patch) => {
    setSeries((s) => { if (s?.id !== route.sid) return s; const p = typeof patch === 'function' ? patch(s) : patch, n = { ...s, ...p, data: { ...s.data, ...(p.data || {}) } }; for (const k of [...Object.keys(p.data || {}), ...('name' in p ? ['/name'] : [])]) touched.current.add(k); dirty.current = n; clearTimeout(timers.current.__s); timers.current.__s = setTimeout(flushSeries, 450); return n; });
  }, [flushSeries, route.sid]);
  // Resolves once everything typed is on the server, so AI work starts from what is on screen.
  const settle = useCallback(async (id) => {
    clearTimeout(timers.current.__s); await flushSeries();
    for (let i = 0; id && i < 60 && (pending.current[id] || saving.current[id]); i++) {
      if (saving.current[id]) await new Promise((ok) => setTimeout(ok, 50));
      else { clearTimeout(timers.current[id]); await flush(id); }
    }
  }, [flush, flushSeries]);
  const saved = useCallback(async (id) => { await renaming.current; await settle(id); }, [settle]);
  // The same for every record, whatever page it was typed on.
  const saveAll = useCallback(async () => { await renaming.current; for (const k of Object.keys({ ...pending.current, ...saving.current })) await settle(k); await settle(); }, [settle]);
  // Takes `value` out of a page with `change`, and wipes the files it showed that nothing else uses.
  // Something without files is only an edit, so nobody is asked.
  const discard = useCallback(async (value, name, change) => {
    const ids = filesIn(value), sid = route.sid;
    if (!ids.length) { change(); return true; }
    try {
      const { pass } = await guarded('remove', name, (way) => api.post(`/series/${sid}/assets/pass`, { ids, name }, way));
      change();
      await new Promise((ok) => setTimeout(ok, 60)); // the edit reaches the store with the next render
      await saveAll();
      await api.post(`/series/${sid}/assets/wipe`, { pass });
      toast(`Deleted ${name}`);
      return true;
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); return false; }
  }, [route.sid, saveAll, toast]);
  // A character's new name shows at once; the server then changes every mention of the old one.
  const rename = useCallback((id, name) => {
    const was = live.current[id]?.name;
    setEnts((s) => (s[id] ? { ...s, [id]: { ...s[id], name } } : s));
    return (renaming.current = renaming.current.then(async () => {
      for (const k of Object.keys({ [id]: 1, ...pending.current })) await settle(k);
      const base = seriesNow.current;
      const { linked = [], series: told, ...r } = await api.post(`/entities/${id}/rename`, { name });
      const news = [r, ...linked].filter((x) => !pending.current[x.id] && !saving.current[x.id]);
      for (const x of news) synced.current[x.id] = x.data;
      setEnts((s) => ({ ...s, ...Object.fromEntries(news.filter((x) => s[x.id]).map((x) => [x.id, x.id === id ? { ...x, name: s[id].name } : x])) }));
      // Story text typed during the round trip stays; everything else takes the new name.
      if (told) setSeries((s) => {
        if (s?.id !== told.id) return s;
        const n = { ...told, name: s.name === base.name ? told.name : s.name, data: { ...told.data } };
        for (const k in s.data) if (s.data[k] !== base.data[k]) n.data[k] = s.data[k];
        if (dirty.current) dirty.current = n;
        return n;
      });
    }).catch((e) => { setEnts((s) => (s[id]?.name === name ? { ...s, [id]: { ...s[id], name: was } } : s)); toast(`Couldn't rename: ${e.message}`, 'error'); }));
  }, [settle, toast]);

  const byType = useMemo(() => {
    const m = {};
    for (const e of Object.values(ents)) (m[e.type] ||= []).push(e);
    for (const k in m) m[k].sort((a, b) => (a.data.number ?? 0) - (b.data.number ?? 0) || a.name.localeCompare(b.name));
    return m;
  }, [ents]);

  const value = { route, nav, series: series?.id === route.sid ? series : null, ents, byType, update, rename, setField, create, remove, discard, refresh, saveSeries, saved, saveAll, toast, toasts, setToasts, assistant, setAssistant, settings, loadSettings, sid: route.sid };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useConnected(cap) {
  const { settings } = useStudio();
  if (!settings) return false;
  return Object.values(settings.providers).some((p) => p.connected && p.caps.includes(cap));
}
// Only OpenRouter's models can look at pictures; ChatGPT sign-in reads text.
export const useSight = () => !!useStudio().settings?.providers.openrouter?.connected;
