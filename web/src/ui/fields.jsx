import { useRef, useState } from 'react';
import { Plus, X, Trash2, Copy, ChevronDown, ChevronRight, Upload, Sparkles, ImagePlus, ArrowUp, Scissors } from 'lucide-react';
import SheetSplit from './SheetSplit.jsx';
import { cutout } from '../lib/sheet.js';
import { TYPES } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Picker, useMenu, Img, Spinner, Lightbox, useAsync } from './kit.jsx';
import { TypeIcon } from './icons.jsx';
import { isRegion, colorOf } from '../lib/regions.js';

const uid = () => Math.random().toString(36).slice(2, 12);

export function Field({ f, value, onChange, entity, compact }) {
  const body = <FieldInput f={f} value={value} onChange={onChange} entity={entity} />;
  if (f.t === 'list' || (f.t === 'images' && !compact)) return body;
  return <div><label className="f">{f.label}</label>{body}</div>;
}

export function FieldInput({ f, value, onChange, entity }) {
  switch (f.t) {
    case 'long': return <AutoText value={value} onChange={onChange} placeholder="—" />;
    case 'num': return <input className="inp" type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : +e.target.value)} />;
    case 'select': return <select className="sel" value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{f.opts.map((o) => <option key={o}>{o}</option>)}</select>;
    case 'tags': return <Tags value={value || []} onChange={onChange} />;
    case 'ref': return <RefField type={f.ref} value={value} onChange={onChange} exclude={entity?.id} />;
    case 'refs': return <RefField type={f.ref} multi value={value || []} onChange={onChange} exclude={entity?.id} />;
    case 'colors': return <Colors value={value || []} onChange={onChange} />;
    case 'list': return <ListField f={f} value={value || []} onChange={onChange} entity={entity} />;
    case 'images': return <Images f={f} value={value || []} onChange={onChange} entity={entity} />;
    case 'unlock': return <Unlock value={value || {}} onChange={onChange} />;
    default: return <input className="inp" value={value || ''} onChange={(e) => onChange(e.target.value)} placeholder="—" />;
  }
}

export function Tags({ value, onChange, placeholder = 'Add…' }) {
  const [t, setT] = useState('');
  const add = () => { const v = t.trim().replace(/,$/, ''); if (v && !value.includes(v)) onChange([...value, v]); setT(''); };
  return (
    <div className="tags">
      {value.map((v) => <span key={v} className="chip">{v}<button onClick={() => onChange(value.filter((x) => x !== v))}><X size={12} /></button></span>)}
      <input value={t} placeholder={value.length ? '' : placeholder} onChange={(e) => setT(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } if (e.key === 'Backspace' && !t && value.length) onChange(value.slice(0, -1)); }} />
    </div>
  );
}

export function RefField({ type, value, onChange, multi, exclude }) {
  const { byType, ents, create, nav } = useStudio();
  const m = useMenu();
  const items = (byType[type] || []).filter((e) => e.id !== exclude).map((e) => ({ id: e.id, label: e.name, hint: [e.data.kind || e.data.role, type === 'location' && ents[e.data.parent]?.name].filter(Boolean).join(' · '),
    icon: type === 'location' ? (isRegion(e) ? <span className="swatch" style={{ background: colorOf(e) }} /> : <TypeIcon type="location" size={13} className="mute" />) : null }));
  if (type === 'location') items.sort((a, b) => isRegion(ents[b.id]) - isRegion(ents[a.id]) || a.label.localeCompare(b.label));
  const ids = multi ? value : value ? [value] : [];
  return (
    <div className="tags" style={{ cursor: 'pointer' }} onClick={(e) => e.target === e.currentTarget && m.open(e)}>
      {ids.map((id) => ents[id] && (
        <span key={id} className="chip click vi" onClick={() => nav(viewFor(type), id)}>{type === 'location' && isRegion(ents[id]) ? <span className="swatch" style={{ background: colorOf(ents[id]) }} /> : <TypeIcon type={type} size={12} />}{ents[id].name}{type === 'location' && ents[ents[id].data.parent] ? <span className="mute">· {ents[ents[id].data.parent].name}</span> : null}
          <button onClick={(e) => { e.stopPropagation(); onChange(multi ? value.filter((x) => x !== id) : ''); }}><X size={12} /></button></span>
      ))}
      {(multi || !ids.length) && <button className="btn ghost sm" onClick={m.open}><Plus size={14} />{ids.length ? '' : `Choose ${TYPES[type].label.toLowerCase()}`}</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={ids} multi={multi}
        onPick={(i) => onChange(multi ? (ids.includes(i.id) ? value.filter((x) => x !== i.id) : [...value, i.id]) : i.id)}
        onCreate={async (name) => { const e = await create(type, name); onChange(multi ? [...value, e.id] : e.id); }} />}
    </div>
  );
}
export const viewFor = (type) => ({ character: 'characters', location: 'world', world: 'world', faction: 'codex', item: 'codex', lore: 'codex', chapter: 'manga', episode: 'anime' }[type] || 'codex');

function Colors({ value, onChange }) {
  return (
    <div className="swatches">
      {value.map((c, i) => (
        <div key={i} className="sw" style={{ background: c.hex }} title={c.name || c.hex}>
          <input type="color" value={c.hex?.length === 7 ? c.hex : '#888888'} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} />
          <span className="x" onClick={() => onChange(value.filter((_, j) => j !== i))}>×</span>
        </div>
      ))}
      <button className="btn ghost sm icon" onClick={() => onChange([...value, { hex: '#ff6f8e', name: '' }])} aria-label="Add color"><Plus size={14} /></button>
      {value.length > 0 && <input className="inp bare" style={{ flex: 1, minWidth: 160 }} placeholder="Name the colors, e.g. teal hair, coral scarf" value={value.map((c) => c.name || '').join(', ').replace(/(, )+$/, '')}
        onChange={(e) => { const n = e.target.value.split(','); onChange(value.map((c, i) => ({ ...c, name: (n[i] || '').trim() }))); }} />}
    </div>
  );
}

function Unlock({ value, onChange }) {
  return (
    <div className="row">
      <input className="inp" type="number" min="0" placeholder="Manga ch." value={value.manga ?? ''} onChange={(e) => onChange({ ...value, manga: e.target.value ? +e.target.value : undefined })} />
      <input className="inp" type="number" min="0" placeholder="Anime ep." value={value.anime ?? ''} onChange={(e) => onChange({ ...value, anime: e.target.value ? +e.target.value : undefined })} />
    </div>
  );
}

function ListField({ f, value, onChange, entity }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const set = (i, k, v) => onChange(value.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const { ents } = useStudio();
  const title = (it) => it.name || it.rule || it.fact || (it.target && ents[it.target]?.name) || 'Untitled';
  const sub = f.of.find((s) => s.t === 'select');
  return (
    <div>
      {value.map((it, i) => {
        const id = it.id || i, isOpen = open.has(id) || (!it.name && !it.rule && !it.fact && !it.target);
        return (
          <div className="item" key={id}>
            <div className="item-h" onClick={() => toggle(id)}>
              {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              <b>{title(it)}</b>
              {sub && it[sub.k] && <span className="chip">{it[sub.k]}</span>}
              {(it.unlock?.manga || it.unlock?.anime) && <span className="chip vi">{it.unlock.manga ? `Ch ${it.unlock.manga}` : ''}{it.unlock.manga && it.unlock.anime ? ' · ' : ''}{it.unlock.anime ? `Ep ${it.unlock.anime}` : ''}</span>}
              <span onClick={(e) => e.stopPropagation()} className="row">
                {i > 0 && <button className="btn ghost sm icon" title="Move up" onClick={() => { const n = [...value]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><ArrowUp size={14} /></button>}
                <button className="btn ghost sm icon" title="Duplicate" onClick={() => onChange([...value.slice(0, i + 1), { ...structuredClone(it), id: uid(), name: it.name ? it.name + ' (copy)' : it.name }, ...value.slice(i + 1)])}><Copy size={14} /></button>
                <button className="btn ghost sm icon danger" title="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </span>
            </div>
            {isOpen && (
              <div className="item-b grid2" style={{ paddingTop: 12 }}>
                {f.of.map((s) => <div key={s.k} style={s.t === 'long' || s.t === 'images' ? { gridColumn: '1/-1' } : null}><label className="f">{s.label}</label><FieldInput f={s} value={it[s.k]} onChange={(v) => set(i, s.k, v)} entity={entity} /></div>)}
              </div>
            )}
          </div>
        );
      })}
      <button className="btn sm" onClick={() => { const n = { id: uid() }; setOpen((s) => new Set(s).add(n.id)); onChange([...value, n]); }}><Plus size={14} />Add {f.label.replace(/s$/, '').replace(/ies$/, 'y').toLowerCase()}</button>
    </div>
  );
}

const OLD_SLOTS = { Face: 'Close-up', Side: 'Left' };

// Images: slot sheet (character views) or free gallery.
export function Images({ f, value, onChange, entity }) {
  if (f.slots) value = value.map((v) => (OLD_SLOTS[v.slot] ? { ...v, slot: OLD_SLOTS[v.slot] } : v));
  const { sid, toast, refresh } = useStudio();
  const canGen = useConnected('image');
  const [busy, setBusy] = useState(null);
  const [lb, setLb] = useState(null);
  const [drag, setDrag] = useState(null);
  const [split, setSplit] = useState(null);
  const file = useRef(); const target = useRef(null);
  const upload = async (files, slot) => {
    for (const fl of files) {
      if (!fl.type.startsWith('image/')) continue;
      const a = await api.upload(sid, fl);
      if (slot) value = [...value.filter((v) => v.slot !== slot), { slot, asset: a.id }];
      else value = [...value, { asset: a.id }];
      if (slot === 'Sheet') setSplit(a.id);
    }
    onChange(value);
  };
  const gen = async (slot) => {
    setBusy(slot || '__g');
    try {
      const r = await api.post(`/series/${sid}/image`, { id: entity.id, slot });
      if (f.sheet && slot === 'Sheet') setSplit(r.asset);
      else if (f.sheet && r.asset) {
        // Single views come back keyed and trimmed, same as split views.
        const blob = await cutout(assetUrl(r.asset)).catch(() => null);
        if (blob) { const a = await api.upload(sid, new File([blob], `${entity.name} ${slot}.png`, { type: 'image/png' })); await api.post(`/series/${sid}/attach`, { id: entity.id, slot, asset: a.id }); }
      }
      await refresh(entity.id);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  const saveSplit = async (parts) => {
    let next = value;
    for (const { slot, blob } of parts) {
      const a = await api.upload(sid, new File([blob], `${entity?.name || 'View'} ${slot}.png`, { type: 'image/png' }));
      next = [...next.filter((v) => v.slot !== slot), { slot, asset: a.id }];
    }
    onChange(next);
  };
  const sheet = value.find((v) => v.slot === 'Sheet');
  const drop = (slot) => ({
    onDragOver: (e) => { e.preventDefault(); setDrag(slot ?? '__g'); }, onDragLeave: () => setDrag(null),
    onDrop: (e) => { e.preventDefault(); setDrag(null); upload([...e.dataTransfer.files], slot); },
  });
  const pickFile = (slot) => { target.current = slot; file.current.click(); };
  const canGenHere = canGen && entity && f.k !== 'image';
  const input = <input ref={file} type="file" accept="image/*" multiple={!target.current} hidden onChange={(e) => { upload([...e.target.files], target.current); e.target.value = ''; }} />;
  if (f.slots) return (
    <div className="col" style={{ gap: 12 }}>
    {f.sheet && (
      <div className={'sheet-bar' + (drag === 'Sheet' ? ' drag' : '')} {...drop('Sheet')}>
        {sheet ? <img className="checker" src={assetUrl(sheet.asset)} alt="Sheet" onClick={() => setLb(assetUrl(sheet.asset))} /> : <span className="dim small">Model sheet</span>}
        {busy === 'Sheet' && <Spinner />}
        <span className="sp" />
        <button className="btn sm" onClick={() => pickFile('Sheet')}><Upload size={14} />Import sheet</button>
        {sheet && <button className="btn sm" onClick={() => setSplit(sheet.asset)}><Scissors size={14} />Split</button>}
        {canGenHere && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => gen('Sheet')}><Sparkles size={14} />{sheet ? 'Redo sheet' : 'Generate sheet'}</button>}
      </div>
    )}
    <div className="slots">
      {input}
      {f.slots.map((slot) => {
        const v = value.find((x) => x.slot === slot);
        return (
          <div key={slot} className={'slot' + (f.sheet ? ' view' + (v ? ' checker' : '') : '') + (v ? '' : ' blank') + (drag === slot ? ' drag' : '')} {...drop(slot)}>
            <span className="lbl">{slot}</span>
            {v ? <img src={assetUrl(v.asset)} alt={slot} onClick={() => setLb(assetUrl(v.asset))} /> : null}
            <div className="acts">
              <button className="btn sm icon" title="Upload" onClick={() => pickFile(slot)}><Upload size={14} /></button>
              {canGenHere && <button className="btn sm ai-btn" onClick={() => gen(slot)}><Sparkles size={14} />{v ? 'Redo' : 'Generate'}</button>}
              {v && <button className="btn sm icon danger" title="Clear" onClick={() => onChange(value.filter((x) => x.slot !== slot))}><X size={14} /></button>}
            </div>
            {busy === slot && <div className="busy"><Spinner /></div>}
          </div>
        );
      })}
      <Lightbox src={lb} onClose={() => setLb(null)} />
    </div>
    {split && <SheetSplit src={assetUrl(split)} slots={f.slots} onSave={saveSplit} onClose={() => setSplit(null)} />}
    </div>
  );
  return (
    <div className="slots" style={{ gridTemplateColumns: f.k === 'image' ? 'repeat(auto-fill, 110px)' : undefined }}>
      {input}
      {value.map((v, i) => (
        <div key={i} className="slot" style={{ aspectRatio: f.k === 'image' ? '3/4' : '4/3' }}>
          <img src={assetUrl(v.asset)} alt="" onClick={() => setLb(assetUrl(v.asset))} />
          <div className="acts"><button className="btn sm icon danger" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={14} /></button></div>
        </div>
      ))}
      <div className={'slot blank' + (drag === '__g' ? ' drag' : '')} style={{ aspectRatio: f.k === 'image' ? '3/4' : '4/3' }} {...drop(null)}>
        <div className="col" style={{ alignItems: 'center' }}>
          <button className="btn sm" onClick={() => pickFile(null)}><ImagePlus size={14} />Add</button>
          {canGenHere && <button className="btn sm ai-btn" onClick={() => gen()}><Sparkles size={14} />Generate</button>}
        </div>
        {busy === '__g' && <div className="busy"><Spinner /></div>}
      </div>
      <Lightbox src={lb} onClose={() => setLb(null)} />
    </div>
  );
}
