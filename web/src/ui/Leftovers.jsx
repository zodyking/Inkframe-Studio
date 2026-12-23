// Files earlier deletes and edits left behind. Everything is shown before anything goes.
import { useEffect, useState } from 'react';
import { Check, Music, Trash2, HardDrive } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { guarded } from '../lib/guard.jsx';
import { Modal, Spinner } from './kit.jsx';

export const sizeOf = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

export default function Leftovers({ stamp, onDone }) {
  const { sid, toast } = useStudio();
  const [found, setFound] = useState(null), [open, setOpen] = useState(false), [keep, setKeep] = useState(() => new Set()), [busy, setBusy] = useState(false);
  useEffect(() => { let on = true; api.get(`/series/${sid}/leftovers`).then((r) => on && setFound(r)).catch(() => {}); return () => { on = false; }; }, [sid, stamp]);
  if (!found || !(found.files.length || found.records)) return null;
  const { files, records } = found, going = files.filter((f) => !keep.has(f.id)), size = sizeOf(going.reduce((a, f) => a + f.size, 0));
  const flip = (id) => setKeep((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const old = records ? many(records, 'old record') : '';
  const go = async () => {
    setBusy(true);
    try {
      const r = await guarded('remove', going.length ? many(going.length, 'file') : old, (way) => api.post(`/series/${sid}/leftovers`, { ids: going.map((f) => f.id), records: !!records }, way), true);
      toast(r.gone ? `${many(r.gone, 'file')} deleted, ${size} freed` : `${old} deleted`, 'ok'); setOpen(false); onDone();
    } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setBusy(false); }
  };
  return <>
    <div className="lo-bar"><HardDrive size={18} /><span className="sp"><b>{[files.length && many(files.length, 'leftover file'), !files.length && old].filter(Boolean).join('')}</b>{files.length > 0 && <span className="dim"> · {sizeOf(files.reduce((a, f) => a + f.size, 0))}, used by nothing</span>}</span><button className="btn sm" onClick={() => setOpen(true)}>Review</button></div>
    {open && <Modal wide title="Leftover files" icon={<Trash2 size={18} />} onClose={() => !busy && setOpen(false)}
      footer={<>{files.length > 0 && <button className="btn ghost" onClick={() => setKeep(new Set(keep.size ? [] : files.map((f) => f.id)))}>{keep.size ? 'Pick all' : 'Pick none'}</button>}<span className="sp" /><button className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn pri" disabled={busy || !(going.length || records)} onClick={go}>{busy ? <Spinner /> : <Trash2 size={15} />}{going.length ? `Delete ${going.length} · ${size}` : `Delete ${old}`}</button></>}>
      {old && <p className="dim" style={{ margin: '0 0 14px' }}>Also saved copies of {many(records, 'record')} you deleted before.</p>}
      <div className="lo-g">{files.map((f) => (
        <button key={f.id} className={keep.has(f.id) ? '' : 'on'} aria-pressed={!keep.has(f.id)} title={f.name} onClick={() => flip(f.id)}>
          <span className="pk"><Check size={15} /></span>
          <i>{f.kind === 'image' ? <img src={assetUrl(f.id)} alt="" loading="lazy" /> : f.kind === 'video' ? <video src={assetUrl(f.id)} muted preload="metadata" /> : <Music size={26} />}</i>
          <span className="small ell">{f.name}</span><small>{sizeOf(f.size)}</small>
        </button>))}</div>
    </Modal>}
  </>;
}
