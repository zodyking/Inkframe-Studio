import { useEffect, useRef, useState } from 'react';
import { Scissors, Plus, Minus } from 'lucide-react';
import { Modal, Spinner } from './kit.jsx';
import { loadImage, analyze, inRow, cutSheet, SHEET_VIEWS } from '../lib/sheet.js';

// Split a character sheet into views. Dividers are placed automatically and can be dragged.
export default function SheetSplit({ src: given, slots, onSave, onClose }) {
  const [img, setImg] = useState(null);
  const [src, setSrc] = useState(given);
  const [cuts, setCuts] = useState(null);
  const [names, setNames] = useState(SHEET_VIEWS);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const info = useRef(null), stage = useRef(null);

  useEffect(() => {
    let live = true, url;
    loadImage(given).then(async (drawn) => {
      const row = await inRow(drawn), im = row?.img || drawn; url = row?.url;
      if (!live) { if (url) URL.revokeObjectURL(url); return; }
      const a = analyze(im, SHEET_VIEWS.length);
      info.current = a; setSrc(url || given); setImg(im); setCuts(a.cuts);
    }).catch(() => setErr('Could not read this image.'));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [given]);

  const drag = (i) => (e) => {
    e.preventDefault();
    const box = stage.current.getBoundingClientRect();
    const move = (ev) => setCuts((c) => {
      const x = Math.min(c[i + 1] - 0.02, Math.max(c[i - 1] + 0.02, (ev.clientX - box.left) / box.width));
      return c.map((v, j) => (j === i ? x : v));
    });
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
  const add = () => setCuts((c) => {
    let k = 0; for (let i = 1; i < c.length - 1; i++) if (c[i + 1] - c[i] > c[k + 1] - c[k]) k = i;
    return [...c.slice(0, k + 1), (c[k] + c[k + 1]) / 2, ...c.slice(k + 1)];
  });
  const remove = () => setCuts((c) => {
    let k = 1; for (let i = 2; i < c.length - 1; i++) if (c[i + 1] - c[i - 1] < c[k + 1] - c[k - 1]) k = i;
    return [...c.slice(0, k), ...c.slice(k + 1)];
  });
  const save = async () => {
    setBusy(true);
    try {
      const blobs = await cutSheet(img, info.current, cuts);
      await onSave(blobs.map((blob, i) => ({ slot: names[i] || slots[i], blob })).filter((x) => x.slot));
      onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };

  const n = cuts ? cuts.length - 1 : 0;
  return (
    <Modal wide title="Split sheet" icon={<Scissors size={18} />} onClose={onClose} footer={<>
      <button className="btn icon" onClick={remove} disabled={!cuts || n < 2} aria-label="Fewer views"><Minus size={15} /></button>
      <button className="btn icon" onClick={add} disabled={!cuts || n >= 8} aria-label="More views"><Plus size={15} /></button>
      <span className="sp" />
      <button className="btn" onClick={onClose}>Cancel</button>
      <button className="btn pri" onClick={save} disabled={!cuts || busy}>{busy ? <Spinner /> : <Scissors size={15} />}Split into {n} views</button>
    </>}>
      {err && <p className="small" style={{ color: 'var(--bad)' }}>{err}</p>}
      {!cuts ? !err && <div className="empty" style={{ padding: 40 }}><Spinner /></div> : <>
        <div className="split-wrap">
        <div className="split-stage checker" ref={stage}>
          <img src={src} alt="" draggable={false} />
          {cuts.slice(1, -1).map((x, i) => <div key={i} className="split-cut" style={{ left: `${x * 100}%` }} onPointerDown={drag(i + 1)}><span /></div>)}
        </div>
        <div className="split-names">
          {cuts.slice(0, -1).map((x, i) => (
            <div key={i} style={{ width: `${(cuts[i + 1] - x) * 100}%` }}>
              <select className="sel" value={names[i] || ''} onChange={(e) => setNames((s) => { const o = [...s]; o[i] = e.target.value; return o; })}>
                <option value="">Skip</option>
                {slots.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
          ))}
        </div>
        </div>
      </>}
    </Modal>
  );
}
