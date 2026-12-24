// Backing up several series into one file, and picking which series to bring in from one.
import './backup.css';
import { useState } from 'react';
import { Check, Download, FileWarning, Upload } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, ApiError } from '../lib/api.js';
import { guarded } from '../lib/guard.jsx';
import { Confirm, Modal, Spinner } from './kit.jsx';
import { sizeOf } from './Leftovers.jsx';

const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const made = (n = {}) => ['character', 'chapter', 'episode'].filter((t) => n[t]).map((t) => many(n[t], t));
const day = (t) => new Date(t).toLocaleDateString(undefined, { dateStyle: 'medium' });

function Rows({ list, on, flip, more, extra }) {
  return <div className="bk">{list.map((s) => <div key={s.id} className={`bk-r${on.has(s.id) ? ' on' : ''}`}>
    <button className="bk-t" role="checkbox" aria-checked={on.has(s.id)} onClick={() => flip(s.id)}><i><Check size={14} /></i><span><b className="ell">{s.name}</b><small>{more(s)}</small></span></button>
    {extra?.(s)}
  </div>)}</div>;
}
const usePicks = (first) => { const [on, set] = useState(() => new Set(first)); return [on, (id) => set((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; })]; };

export function BackUp({ list, onClose }) {
  const { toast } = useStudio(), [on, flip] = usePicks(list.map((s) => s.id)), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { const { pass } = await guarded('backup', `${on.size} series`, (way) => api.post('/backup', { ids: [...on] }, way)); location.href = `/api/backup?pass=${pass}`; onClose(); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); setBusy(false); }
  };
  return <Modal title="Back up" icon={<Download size={18} />} onClose={() => !busy && onClose()}
    footer={<><button className="btn ghost" disabled={busy} onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on.size} onClick={go}>{busy ? <Spinner /> : <Download size={15} />}Back up {on.size || ''}</button></>}>
    <Rows list={list} on={on} flip={flip} more={(s) => [`Edited ${day(s.updated)}`, ...made(s.counts)].join(' · ')} />
  </Modal>;
}

// Reads the file first. Nothing comes in before it is picked.
export async function readBackup(file) {
  const r = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file }), d = await r.json();
  if (!r.ok) throw new ApiError(d.error, r.status, d);
  return d;
}

export function Import({ found, onDone, onClose }) {
  const { toast } = useStudio(), { id, series } = found;
  const [on, flip] = usePicks(series.filter((s) => !s.here || series.length === 1).map((s) => s.id));
  const [over, setOver] = useState(() => new Set()), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const replaced = series.filter((s) => on.has(s.id) && over.has(s.id));
  const leave = () => { if (busy) return; api.del(`/import/${id}`).catch(() => {}); onClose(); };
  const go = async () => {
    setSure(false); setBusy(true);
    try {
      const name = replaced.length === 1 ? replaced[0].here.name : replaced.length ? `${replaced.length} series` : 'series file';
      const r = await guarded(replaced.length ? 'restore' : 'open', name, (way) => api.post(`/import/${id}`, { picks: [...on].map((x) => ({ id: x, replace: over.has(x) })) }, way));
      if (r.failed.length) toast(`Could not import ${r.failed.join(', ')}`, 'error');
      onDone(r.ids);
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); if (e.status === 410 || e.status >= 500) onClose(); setBusy(false); }
  };
  const pick = (s, yes) => setOver((o) => { const n = new Set(o); if (yes) n.add(s.id); else n.delete(s.id); return n; });
  return <>
    <Modal title="Import" icon={<Upload size={18} />} onClose={leave}
      footer={<><button className="btn ghost" disabled={busy} onClick={leave}>Cancel</button><button className="btn pri" disabled={busy || !on.size} onClick={() => (replaced.length ? setSure(true) : go())}>{busy ? <Spinner /> : <Upload size={15} />}Import {on.size || ''}</button></>}>
      <Rows list={series} on={on} flip={flip} more={(s) => [`Edited ${day(s.updated)}`, sizeOf(s.size), ...made(s.counts)].join(' · ')}
        extra={(s) => s.here && <div className="bk-h"><small>Already in your library, edited {day(s.here.updated)}</small>{on.has(s.id) && <div className="seg" role="group" aria-label={s.name}>{[[false, 'Add a copy'], [true, 'Replace']].map(([v, l]) => <button key={l} className={over.has(s.id) === v ? 'on' : ''} aria-pressed={over.has(s.id) === v} disabled={busy} onClick={() => pick(s, v)}>{l}</button>)}</div>}</div>} />
    </Modal>
    {sure && <Confirm title={`Replace ${replaced.length === 1 ? replaced[0].here.name : `${replaced.length} series`}?`} body="The version in your library now is deleted. This can't be undone." ok="Replace" onOk={go} onClose={() => setSure(false)} />}
  </>;
}

const WHY = { other: 'belongs to another computer or Windows account', damaged: 'is damaged and could not be opened', busy: 'is in use by another program', space: 'has no file of its own yet. Free up some disk space', move: 'has no file of its own yet. It still works, and moving it is tried again next time' };
export const Trouble = ({ list }) => <div className="bk-no" role="status">{list.map((t, i) => <span key={i}><FileWarning size={16} /><span><b>{t.name}</b> {WHY[t.why] || WHY.damaged}.</span></span>)}</div>;
