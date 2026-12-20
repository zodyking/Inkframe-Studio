import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, RefreshCw } from 'lucide-react';
import { pronounce } from '@shared/pronounce.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { Menu, Spinner } from './kit.jsx';

const placeholderName = (n) => !n || /^(new \w+|untitled)$/i.test(n.trim());
const asking = new Set();

// How a character's name is said: typed override, spelling rules, then a one-time AI reading.
export function useSay(e) {
  const { sid, update } = useStudio();
  const ai = useConnected('text');
  const name = e?.name || '';
  const typed = e?.data?.pronunciation?.trim();
  const rule = useMemo(() => (placeholderName(name) ? null : pronounce(name)), [name]);
  const cached = e?.data?.sayAuto?.name === name ? e.data.sayAuto : null;
  const need = !typed && rule && !rule.sure && !cached && ai;
  useEffect(() => {
    if (!need) return;
    const key = e.id + name;
    const t = setTimeout(() => {
      if (asking.has(key)) return;
      asking.add(key);
      api.post(`/series/${sid}/say`, { name }).then((r) => {
        if (r?.text) update(e.id, (cur) => (cur.name === name ? { ...cur, data: { ...cur.data, sayAuto: { name, text: r.text, ipa: r.ipa || '' } } } : cur));
      }).catch(() => {}).finally(() => asking.delete(key));
    }, 900);
    return () => clearTimeout(t);
  }, [need, name, e?.id, sid, update]);
  if (typed) return { text: typed, ipa: '' };
  if (rule?.sure) return rule;
  return cached || rule;
}

export function Say({ e }) {
  const s = useSay(e);
  if (!s?.text) return null;
  return <div className="say"><span>{s.text}</span>{s.ipa && <span className="ipa">/{s.ipa}/</span>}</div>;
}

// Sparkle inside a name field: opens AI suggestions that fit the series and character.
export function NameGen({ type = 'character', id, data, concept, onPick }) {
  const { sid } = useStudio();
  const ai = useConnected('text');
  const [anchor, setAnchor] = useState(null);
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const seen = useRef([]);
  if (!ai) return null;
  const load = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.post(`/series/${sid}/names`, { type, id, data, concept, avoid: seen.current });
      seen.current = [...seen.current, ...r.names.map((x) => x.name)];
      setList(r.names);
      if (!r.names.length) setErr('No names came back');
    } catch (x) { setErr(x.message || 'Something went wrong'); }
    setBusy(false);
  };
  const open = (ev) => { setAnchor(ev.currentTarget); if (!list.length) load(); };
  return (
    <>
      <button type="button" className={'btn icon ghost sm name-gen' + (anchor ? ' on' : '')} onClick={(ev) => (anchor ? setAnchor(null) : open(ev))} title="Suggest names" aria-label="Suggest names">
        <Sparkles size={15} className="ai" />
      </button>
      {anchor && <Menu anchor={anchor} width={280} onClose={() => setAnchor(null)}>
        {busy && !list.length && <div className="row dim small" style={{ padding: '8px 10px' }}><Spinner />Thinking of names…</div>}
        {err && <div className="dim small" style={{ padding: '8px 10px' }}>{err}</div>}
        {list.map((n) => (
          <button key={n.name} onClick={() => { onPick(n.name); setAnchor(null); }} title={n.meaning || undefined}>
            <span className="name-opt"><b>{n.name}</b>{n.meaning && <small>{n.meaning}</small>}</span>
          </button>
        ))}
        {list.length > 0 && <><div className="menu-sep" /><button onClick={load} disabled={busy}>{busy ? <Spinner /> : <RefreshCw size={14} />}More names</button></>}
      </Menu>}
    </>
  );
}
