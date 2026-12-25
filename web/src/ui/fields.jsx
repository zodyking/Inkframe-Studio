import { useEffect, useRef, useState } from 'react';
import { Plus, X, Trash2, Copy, ChevronDown, ChevronRight, Upload, Sparkles, ImagePlus, ArrowUp, Scissors } from 'lucide-react';
import SheetSplit from './SheetSplit.jsx';
import { copyPrompt } from '../lib/copyprompt.js';
import { cutout } from '../lib/sheet.js';
import { TYPES, kindFromName, isId, isEmpty } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Picker, useMenu, Img, Spinner, Lightbox, useAsync, Modal } from './kit.jsx';
import { CORE_PARTS, PARTS, partLabel, partOf, rename, startHex } from '@shared/palette.js';
import { hasArt, hasLook } from '@shared/charprompt.js';
import { TypeIcon } from './icons.jsx';
import { isRegion, colorOf } from '../lib/regions.js';
import { pronounce } from '@shared/pronounce.js';
import { BoostInput } from '../views/Gifts.jsx';
import { RankField, OutfitSelect, hasChoice } from '../views/Uniforms.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { JobBar } from './Tasks.jsx';
import { FieldAi } from './Draft.jsx';
import { Crest } from './Research.jsx';
import { RelationsField } from './Relations.jsx';

const autoSay = (e) => (e.data.sayAuto?.name === e.name ? e.data.sayAuto.text : pronounce(e.name)?.text) || '—';
const uid = () => Math.random().toString(36).slice(2, 12);

export function Field({ f, value, onChange, entity, compact }) {
  const body = <FieldInput f={f} value={value} onChange={onChange} entity={entity} />;
  if (f.t === 'list' || (f.t === 'images' && !compact && !f.source && !f.emblem)) return body;
  return <div className="fld"><div className="f-h"><label className="f">{f.edit || f.label}</label><FieldAi f={f} entity={entity} value={value} /></div>{body}</div>;
}

export function FieldInput({ f, value, onChange, entity, part }) {
  switch (f.t) {
    case 'long': return <AutoText value={value} onChange={onChange} placeholder="—" />;
    case 'num': return <input className="inp" type="number" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : +e.target.value)} />;
    case 'select': return <select className="sel" value={value || ''} onChange={(e) => onChange(e.target.value)}><option value="">—</option>
      {value && !f.opts.includes(value) && <option>{value}</option>}
      {f.opts.map((o) => <option key={o}>{o}</option>)}</select>;
    case 'tags': if (f.ranks) return <RankField value={value || []} onChange={onChange} entity={entity} />; return <Tags value={value || []} onChange={onChange} />;
    case 'ref': return <RefField type={f.ref} value={value} onChange={onChange} exclude={entity?.id} />;
    case 'refs': return <RefField type={f.ref} multi value={value || []} onChange={onChange} exclude={entity?.id} />;
    case 'colors': return f.parts ? <PartColors value={value || []} onChange={onChange} entity={entity} /> : <Colors value={value || []} onChange={onChange} />;
    case 'list': return f.k === 'relations' && entity ? <RelationsField value={value || []} onChange={onChange} entity={entity} /> : <ListField f={f} value={value || []} onChange={onChange} entity={entity} />;
    case 'images': if (f.emblem && entity) return <Crest value={value} onChange={onChange} entity={entity} />; return <Images f={f} value={value || []} onChange={onChange} entity={entity} part={part} />;
    case 'stats': return <BoostInput value={value} onChange={onChange} />;
    case 'unlock': return <Unlock value={value || {}} onChange={onChange} />;
    default: return <input className="inp" value={value || ''} onChange={(e) => onChange(e.target.value)} onBlur={f.measure && ((e) => { const v = f.measure(e.target.value); if (v !== e.target.value) onChange(v); })} placeholder={f.auto === 'say' && entity ? autoSay(entity) : '—'} />;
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

export function RefField({ type, value, onChange, multi, exclude, add }) {
  const { byType, ents, create, nav } = useStudio();
  const m = useMenu();
  const items = (byType[type] || []).filter((e) => e.id !== exclude).map((e) => ({ id: e.id, label: e.name, hint: [e.data.kind || e.data.role, type === 'location' && ents[e.data.parent]?.name].filter(Boolean).join(' · '),
    icon: type === 'location' ? (isRegion(e) ? <span className="swatch" style={{ background: colorOf(e) }} /> : <TypeIcon type="location" size={13} className="mute" />) : null }));
  if (type === 'location') items.sort((a, b) => isRegion(ents[b.id]) - isRegion(ents[a.id]) || a.label.localeCompare(b.label));
  const ids = multi ? value : value ? [value] : [];
  const make = async (name) => { const kind = kindFromName(type, name); return (await create(type, name.trim(), kind ? { kind } : {})).id; };
  const swap = (from, to) => onChange(multi ? [...new Set(value.map((x) => (x === from ? to : x)))] : to);
  return (
    <div className="tags" style={{ cursor: 'pointer' }} onClick={(e) => e.target === e.currentTarget && m.open(e)}>
      {ids.map((id) => ents[id] ? (
        <span key={id} className="chip click vi" onClick={() => nav(viewFor(type), id)}>{type === 'location' && isRegion(ents[id]) ? <span className="swatch" style={{ background: colorOf(ents[id]) }} /> : <TypeIcon type={type} size={12} />}{ents[id].name}{type === 'location' && ents[ents[id].data.parent] ? <span className="mute">· {ents[ents[id].data.parent].name}</span> : null}
          <button onClick={(e) => { e.stopPropagation(); onChange(multi ? value.filter((x) => x !== id) : ''); }}><X size={12} /></button></span>
      ) : !isId(id) && (
        <span key={id} className="chip click pend" title={`Create ${TYPES[type].label.toLowerCase()}`} onClick={async () => swap(id, await make(id))}><Plus size={12} />{id}
          <button onClick={(e) => { e.stopPropagation(); onChange(multi ? value.filter((x) => x !== id) : ''); }}><X size={12} /></button></span>
      ))}
      {(multi || !ids.length) && <button className="btn ghost sm" onClick={m.open}><Plus size={14} />{ids.length ? '' : add ?? `Add ${TYPES[type].label.toLowerCase()}`}</button>}
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={ids} multi={multi}
        onPick={(i) => onChange(multi ? (ids.includes(i.id) ? value.filter((x) => x !== i.id) : [...value, i.id]) : i.id)}
        onCreate={async (name) => { const id = await make(name); onChange(multi ? [...value, id] : id); }} />}
    </div>
  );
}

// Typed names left in ref fields (AI drafts) become records, so every chip links somewhere.
export async function createMissingRefs(type, data, ents, create) {
  const out = { ...data };
  for (const f of (TYPES[type]?.sections || []).flatMap((s) => s.fields)) {
    if (f.t !== 'refs' || !f.create || !Array.isArray(out[f.k])) continue;
    const ids = [];
    for (const v of out[f.k]) {
      if (ents[v] || isId(v)) { ids.push(v); continue; }
      const hit = Object.values(ents).find((x) => x.type === f.ref && x.name.toLowerCase() === String(v).trim().toLowerCase());
      if (hit) { ids.push(hit.id); continue; }
      const kind = kindFromName(f.ref, v);
      ids.push((await create(f.ref, String(v).trim(), kind ? { kind } : {})).id);
    }
    out[f.k] = [...new Set(ids)];
  }
  return out;
}
export const viewFor = (type) => ({ character: 'characters', location: 'world', world: 'world', faction: 'codex', item: 'codex', lore: 'codex', chapter: 'manga', episode: 'anime', note: 'story' }[type] || 'codex');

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

// Named body colors: hair, eyes and skin are always offered, the rest are added when the character has them.
function PartColors({ value, onChange, entity }) {
  const m = useMenu(), d = entity?.data || {};
  const split = value.some((c) => /^(Left|Right) eye$/.test(c.part)), taken = new Set(value.map((c) => c.part));
  const open = CORE_PARTS.filter((p) => !taken.has(p) && !(p === 'Eyes' && split));
  const add = (part) => { const hex = startHex(d, part); onChange(place([...value, { part, hex, name: rename('', hex, part) }])); };
  const set = (c, patch) => onChange(place(value.map((x) => (x === c ? { ...x, ...patch } : x))));
  const drop = (c) => onChange(value.filter((x) => x !== c));
  const free = PARTS.filter((p) => !taken.has(p));
  return (
    <div className="parts">
      {CORE_PARTS.map((p) => { const c = value.find((x) => x.part === p); return c ? <PartColor key={p} c={c} set={set} drop={drop} />
        : open.includes(p) && <button key={p} type="button" className="part blank" onClick={() => add(p)}><span className="sw"><Plus size={14} /></span><span className="mute">{partLabel(p)}</span></button>; })}
      {value.filter((c) => !CORE_PARTS.includes(c.part)).map((c, i) => <PartColor key={c.part || `loose${i}`} c={c} set={set} drop={drop} free={c.part ? null : free} />)}
      <button type="button" className="btn ghost sm" onClick={m.open}><Plus size={14} />Add color</button>
      {m.anchor && <Picker anchor={m.anchor} onClose={m.close} placeholder="Body part" items={free.map((p) => ({ id: p, label: partLabel(p) }))}
        onPick={(i) => add(i.id)} onCreate={(name) => { const p = partOf(name); if (!taken.has(p)) add(p); }} />}
    </div>
  );
}
const place = (list) => { const at = (c) => (c.part ? PARTS.indexOf(c.part) + 1 || 90 : 99); return [...list].sort((a, b) => at(a) - at(b)); };

function PartColor({ c, set, drop, free }) {
  const pick = useRef(), now = useRef(); now.current = { c, set };
  // The name follows once the picker settles, not on every step of the drag.
  useEffect(() => {
    const el = pick.current, done = () => { const { c: x, set: put } = now.current; put(x, { hex: el.value, name: rename(x.name, el.value, x.part) }); };
    el.addEventListener('change', done);
    return () => el.removeEventListener('change', done);
  }, []);
  const label = partLabel(c.part);
  return (
    <div className="part">
      <span className="sw" style={{ background: c.hex }}><input ref={pick} type="color" aria-label={label} value={c.hex} onChange={(e) => set(c, { hex: e.target.value })} /></span>
      <div className="part-t">
        {free ? <select aria-label="Body part" value="" onChange={(e) => set(c, { part: e.target.value })}><option value="">Choose a body part</option>{free.map((p) => <option key={p}>{p}</option>)}</select> : <small>{label}</small>}
        <input value={c.name || ''} placeholder={c.hex} aria-label={`${label} name`} onChange={(e) => set(c, { name: e.target.value })} />
      </div>
      <button type="button" className="btn ghost sm icon" aria-label={`Remove ${label.toLowerCase()}`} onClick={() => drop(c)}><X size={13} /></button>
    </div>
  );
}

function Unlock({ value, onChange }) {
  return (
    <div className="row">
      <input className="inp" type="number" min="0" placeholder="Manga ch." aria-label="Manga chapter" value={value.manga ?? ''} onChange={(e) => onChange({ ...value, manga: e.target.value ? +e.target.value : undefined })} />
      <input className="inp" type="number" min="0" placeholder="Anime ep." aria-label="Anime episode" value={value.anime ?? ''} onChange={(e) => onChange({ ...value, anime: e.target.value ? +e.target.value : undefined })} />
    </div>
  );
}

function ListField({ f, value, onChange, entity }) {
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const set = (i, k, v) => onChange(value.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const { ents, discard } = useStudio();
  const title = (it) => it.name || it.rule || it.fact || it.event || (it.target && ents[it.target]?.name) || 'Untitled';
  const sub = f.of.find((s) => s.t === 'select');
  return (
    <div>
      {value.map((it, i) => {
        const id = it.id || i, isOpen = open.has(id) || (!it.name && !it.rule && !it.fact && !it.event && !it.target);
        return (
          <div className="item" key={id}>
            <div className="item-h" onClick={() => toggle(id)}>
              {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              <b>{title(it)}</b>
              {sub && it[sub.k] && it[sub.k] !== title(it) && <span className="chip">{it[sub.k]}</span>}
              {(it.unlock?.manga || it.unlock?.anime) && <span className="chip vi">{it.unlock.manga ? `Ch ${it.unlock.manga}` : ''}{it.unlock.manga && it.unlock.anime ? ' · ' : ''}{it.unlock.anime ? `Ep ${it.unlock.anime}` : ''}</span>}
              <span onClick={(e) => e.stopPropagation()} className="row">
                {i > 0 && <button className="btn ghost sm icon" title="Move up" onClick={() => { const n = [...value]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><ArrowUp size={14} /></button>}
                <button className="btn ghost sm icon" title="Duplicate" onClick={() => onChange([...value.slice(0, i + 1), { ...structuredClone(it), id: uid(), name: it.name ? it.name + ' (copy)' : it.name }, ...value.slice(i + 1)])}><Copy size={14} /></button>
                <button className="btn ghost sm icon danger" title="Remove" onClick={() => discard(it, title(it), () => onChange(value.filter((_, j) => j !== i)))}><Trash2 size={14} /></button>
              </span>
            </div>
            {isOpen && (
              <div className="item-b grid2" style={{ paddingTop: 12 }}>
                {f.of.map((s) => <div key={s.k} style={s.t === 'long' || s.t === 'images' ? { gridColumn: '1/-1' } : null}><label className="f">{s.label}</label><FieldInput f={s} value={it[s.k]} onChange={(v) => set(i, s.k, v)} entity={entity} part={s.t === 'images' && ['forms', 'outfits', 'scenes'].includes(f.k) ? { list: f.k, index: i, item: it } : undefined} /></div>)}
              </div>
            )}
          </div>
        );
      })}
      <div className="row fld"><button className="btn sm" onClick={() => { const n = { id: uid() }; setOpen((s) => new Set(s).add(n.id)); onChange([...value, n]); }}><Plus size={14} />Add {f.label.replace(/ies$/, 'y').replace(/s$/, '').toLowerCase()}</button><FieldAi f={f} entity={entity} value={value} /></div>
    </div>
  );
}

const OLD_SLOTS = { Face: 'Close-up', Side: 'Left' };

// Clipboard gets the prompt and the reference image together, ready to paste into ChatGPT.
const keyed = async (src, name, heads) => {
  const blob = await cutout(src, heads).catch(() => null);
  return blob && new File([blob], `${name}.png`, { type: 'image/png' });
};

// Images: slot sheet (character views) or free gallery.
export function Images({ f, value, onChange, entity, part }) {
  const jobs = useJobs();
  if (f.slots) value = value.map((v) => (OLD_SLOTS[v.slot] ? { ...v, slot: OLD_SLOTS[v.slot] } : v));
  const { sid, toast, refresh, update, ents, discard } = useStudio();
  const canGen = useConnected('image');
  const canWrite = useConnected('text');
  const [busyHere, setBusy] = useState(null);
  // A queued image task for this record keeps its slot busy across page visits.
  const liveJob = entity && Object.values(jobs.jobs).find((j) => j.kind === 'image' && j.target?.id === entity.id && (j.state === 'queued' || j.state === 'running'));
  const busy = busyHere || (liveJob && !part ? liveJob.target.slot || '__g' : null);
  const [lb, setLb] = useState(null);
  const [drag, setDrag] = useState(null);
  const [split, setSplit] = useState(null);
  const [ask, setAsk] = useState(null);
  const file = useRef(); const target = useRef(null);
  const isChar = entity?.type === 'character';
  const isArt = isChar || ['item', 'uniform'].includes(entity?.type);
  // First art for a character with a blank Appearance: the writer describes what was drawn.
  const filling = useRef(false);
  const fillLook = (views) => {
    const d = entity?.data || {};
    if (!f.sheet || !canWrite || filling.current || ['build', 'face', 'hair', 'eyes', 'skin', 'marks'].some((k) => String(d[k] || '').trim())) return;
    filling.current = true;
    jobs.run('draft', { id: entity.id, kind: 'section', section: 'look', art: views.filter((v) => v.asset), instruction: `Describe ${entity.name}'s appearance exactly as drawn.` })
      .then((r) => {
        if (!r.seen) return;
        const add = Object.entries(r.patch || {}).filter(([k, v]) => k !== 'name' && !isEmpty(v));
        if (!add.length) return;
        update(entity.id, (cur) => ({ ...cur, data: { ...cur.data, ...Object.fromEntries(add.filter(([k]) => isEmpty(cur.data[k]))) } }));
        toast('Appearance written from art');
      })
      .catch(() => {}).finally(() => { filling.current = false; });
  };
  const upload = async (files, slot) => {
    for (let fl of files) {
      if (!fl.type.startsWith('image/')) continue;
      if (isArt && slot !== 'Sheet' && !f.source) {
        const url = URL.createObjectURL(fl);
        fl = (await keyed(url, fl.name.replace(/\.\w+$/, ''), slot === 'Expressions')) || fl;
        URL.revokeObjectURL(url);
      }
      const a = await api.upload(sid, fl);
      if (slot) value = [...value.filter((v) => v.slot !== slot), { slot, asset: a.id }];
      else value = [...value, { asset: a.id }];
      if (slot === 'Sheet') setSplit(a.id);
    }
    onChange(value);
    if (slot && slot !== 'Sheet') fillLook(value);
  };
  const gen = async (slot, brief, notes, outfit) => {
    const place = part?.list === 'scenes' ? part.item?.id : undefined; // a scene keeps its own takes, background and all
    const body = { id: entity.id, slot, brief: brief || undefined, notes: notes || undefined, part: place ? undefined : part, place, outfit: outfit || undefined };
    if (!canGen) {
      // ChatGPT sign-in can't draw: hand the prompt over for use in ChatGPT.
      try { toast(await copyPrompt(sid, body, entity.data, value)); } catch (e) { toast(e.message, 'error'); }
      return;
    }
    setBusy(slot || '__g');
    try {
      const r = await jobs.run('image', body);
      if (part && !place) {
        const fl = await keyed(assetUrl(r.asset), `${entity.name} ${part.item?.name || ''}`.trim());
        const a = fl ? await api.upload(sid, fl) : { id: r.asset };
        onChange([...value, { asset: a.id }]);
        return;
      }
      if (f.sheet && slot === 'Sheet') {
        // Split on arrival; the split dialog opens only when that fails or there are views to replace.
        const why = r.unread ? await splitInto(sid, entity.id, r.asset).catch((e) => e.message) : r.why;
        if (r.fresh && !why) fillLook((await api.get(`/entities/${entity.id}`)).data.views);
        else { if (why) toast(why, 'warn'); setSplit(r.asset); }
      }
      else if (f.sheet && r.asset) {
        // Single views come back keyed and trimmed, same as split views.
        const fl = await keyed(assetUrl(r.asset), `${entity.name} ${slot}`, slot === 'Expressions');
        if (fl) { const a = await api.upload(sid, fl); await api.post(`/series/${sid}/attach`, { id: entity.id, slot, asset: a.id }); fillLook([...value.filter((v) => v.slot !== slot), { slot, asset: a.id }]); }
      }
      await refresh(entity.id);
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  // Every Generate opens a popup for optional design instructions. First art for a character with
  // no Appearance yet asks for a concept instead (required, saved to the record).
  const start = (slot, filled) => {
    const name = part ? part.item?.name || ({ forms: 'Transformation', scenes: 'Scene' }[part.list] || 'Outfit') : slot === 'Sheet' ? 'Model sheet' : slot ? (slot === 'Expressions' ? 'Expressions' : `${slot} view`) : entity?.name || 'Image';
    if (isChar && !filled && slot !== 'Expressions' && !hasArt(entity) && !hasLook(entity))
      return setAsk({ slot, concept: true, title: `Describe ${entity.name || 'the character'}`, text: entity.data?.concept || '', hint: 'Build, hair, outfit, colors, vibe' });
    const hint = part ? ({ forms: 'What changes: hair, eyes, aura, armor', scenes: 'Mood, lighting, weather, details' }[part.list] || 'Garments, materials, accessories')
      : slot === 'Expressions' ? 'Extra emotions, style of the chibi set, accessories' : entity?.type === 'item' ? 'Shape, materials, engravings, wear' : entity?.type === 'uniform' ? 'Cut, layers, emblem, headwear' : isChar ? 'Pose, outfit details, accessories, changes' : 'Mood, lighting, composition, details';
    setAsk({ slot, title: name, text: '', hint, optional: true, wear: isChar && !part && slot !== 'Expressions' && hasChoice(entity, ents) ? '' : undefined });
  };
  const submitAsk = () => {
    const { slot, concept, text } = ask;
    setAsk(null);
    if (concept) {
      if (text.trim() !== (entity.data?.concept || '')) update(entity.id, (cur) => ({ ...cur, data: { ...cur.data, concept: text.trim() } }));
      // Saved to the record; also sent along in case the save has not landed yet.
      return gen(slot, text.trim());
    }
    gen(slot, undefined, text.trim(), ask.wear);
  };
  const askBox = ask && (
    <Modal title={ask.title} icon={<Sparkles size={16} />} onClose={() => setAsk(null)}
      footer={<><button className="btn ghost" onClick={() => setAsk(null)}>Cancel</button><button className="btn pri" disabled={ask.concept && !ask.text.trim()} onClick={submitAsk}><Sparkles size={14} />{canGen ? 'Generate' : 'Copy prompt'}</button></>}>
      {ask.wear !== undefined && <div className="fld" style={{ marginBottom: 14 }}><label className="f">Wearing</label><OutfitSelect ch={entity} value={ask.wear} others={false} onChange={(wear) => setAsk({ ...ask, wear })} /></div>}
      {ask.optional && <label className="dim small" style={{ display: 'block', marginBottom: 6 }}>Design instructions (optional)</label>}
      <textarea className="ta" autoFocus rows={4} style={{ width: '100%' }} placeholder={ask.hint} value={ask.text}
        onChange={(e) => setAsk({ ...ask, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submitAsk(); }} />
    </Modal>
  );
  const saveSplit = async (parts) => {
    let next = value;
    for (const { slot, blob } of parts) {
      const a = await api.upload(sid, new File([blob], `${entity?.name || 'View'} ${slot}.png`, { type: 'image/png' }));
      next = [...next.filter((v) => v.slot !== slot), { slot, asset: a.id }];
    }
    onChange(next);
    fillLook(next);
  };
  const sheet = value.find((v) => v.slot === 'Sheet');
  const drop = (slot) => ({
    onDragOver: (e) => { e.preventDefault(); setDrag(slot ?? '__g'); }, onDragLeave: () => setDrag(null),
    onDrop: (e) => { e.preventDefault(); setDrag(null); upload([...e.dataTransfer.files], slot); },
  });
  const pickFile = (slot) => { target.current = slot; file.current.click(); };
  const canGenHere = entity && !f.source && (isArt || part ? f.k !== 'image' || !!part : canGen && f.k !== 'image');
  const input = <input ref={file} type="file" accept="image/*" multiple={!target.current} hidden onChange={(e) => { upload([...e.target.files], target.current); e.target.value = ''; }} />;
  if (f.slots) return (
    <div className="col" style={{ gap: 12 }}>
    {f.sheet && (
      <div className={'sheet-bar' + (drag === 'Sheet' ? ' drag' : '')} {...drop('Sheet')}>
        {sheet ? <img className="checker" src={assetUrl(sheet.asset)} alt="Sheet" onClick={() => setLb(assetUrl(sheet.asset))} /> : <span className="dim small">Model sheet</span>}
        {busy === 'Sheet' && (liveJob ? <JobBar job={liveJob} /> : <Spinner />)}
        <span className="sp" />
        <button className="btn sm" onClick={() => pickFile('Sheet')}><Upload size={14} />Import sheet</button>
        {sheet && <button className="btn sm" onClick={() => setSplit(sheet.asset)}><Scissors size={14} />Split</button>}
        {canGenHere && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => start('Sheet', !!sheet)}><Sparkles size={14} />{sheet ? 'Redo sheet' : 'Generate sheet'}</button>}
      </div>
    )}
    <div className={'slots' + (f.sheet ? ' views' : '')}>
      {input}
      {f.slots.map((slot) => {
        const v = value.find((x) => x.slot === slot);
        // Empty Expressions slot previews the face close-up it will be drawn from.
        const ph = !v && slot === 'Expressions' && value.find((x) => x.slot === 'Close-up');
        return (
          <div key={slot} className={'slot' + (f.sheet ? ' view' + (v ? ' checker' : '') : '') + (v ? '' : ' blank') + (ph ? ' ph' : '') + (drag === slot ? ' drag' : '')} {...drop(slot)}>
            <span className="lbl">{slot}</span>
            {v ? <img src={assetUrl(v.asset)} alt={slot} onClick={() => setLb(assetUrl(v.asset))} /> : ph ? <img src={assetUrl(ph.asset)} alt="" /> : null}
            <div className="acts">
              <button className="btn sm icon" title="Upload" onClick={() => pickFile(slot)}><Upload size={14} /></button>
              {canGenHere && <button className="btn sm ai-btn" onClick={() => start(slot, !!v)}><Sparkles size={14} />{v ? 'Redo' : 'Generate'}</button>}
              {v && <button className="btn sm icon danger" title="Delete" onClick={() => discard([v], `${slot} view`, () => onChange(value.filter((x) => x.slot !== slot)))}><X size={14} /></button>}
            </div>
            {busy === slot && <div className="busy col"><Spinner />{liveJob && <JobBar job={liveJob} style={{ width: '60%' }} />}</div>}
          </div>
        );
      })}
      <Lightbox src={lb} onClose={() => setLb(null)} />{askBox}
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
          <div className="acts"><button className="btn sm icon danger" title="Delete" onClick={() => discard([v], f.source ? 'likeness photo' : 'picture', () => onChange(value.filter((_, j) => j !== i)))}><Trash2 size={14} /></button></div>
        </div>
      ))}
      <div className={'slot blank' + (drag === '__g' ? ' drag' : '')} style={{ aspectRatio: f.k === 'image' ? '3/4' : '4/3' }} {...drop(null)}>
        <div className="col" style={{ alignItems: 'center' }}>
          <button className="btn sm" onClick={() => pickFile(null)}><ImagePlus size={14} />Add</button>
          {canGenHere && <button className="btn sm ai-btn" onClick={() => start()}><Sparkles size={14} />Generate</button>}
        </div>
        {busy === '__g' && <div className="busy col"><Spinner />{liveJob && <JobBar job={liveJob} style={{ width: '60%' }} />}</div>}
      </div>
      <Lightbox src={lb} onClose={() => setLb(null)} />{askBox}
    </div>
  );
}
