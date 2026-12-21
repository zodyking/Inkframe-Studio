import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Sparkles, Wand2, ImagePlus, X } from 'lucide-react';
import { TYPES, fieldsOf } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { SmartText } from '../ui/SmartText.jsx';
import { Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';
import { viewFor } from '../ui/fields.jsx';
import { NameGen } from '../ui/names.jsx';
import { useJobs } from '../lib/jobs.jsx';

export default function Collection({ types, title }) {
  const { byType, nav } = useStudio();
  const [type, setType] = useState(types[0]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const T = TYPES[type];
  const facet = type === 'character' ? 'role' : 'kind';
  const all = byType[type] || [];
  const facets = [...new Set(all.map((e) => e.data[facet]).filter(Boolean))];
  const list = all.filter((e) => (!filter || e.data[facet] === filter) && (e.name + ' ' + (e.data.aliases || []).join(' ') + ' ' + (e.data.epithet || '')).toLowerCase().includes(q.toLowerCase()));
  const wide = type !== 'character';
  return (
    <div className="page">
      <div className="page-h">
        <h1>{title || T.plural}</h1>
        {types.length > 1 && <div className="seg">{types.map((t) => <button key={t} className={t === type ? 'on' : ''} onClick={() => { setType(t); setFilter(''); }}><TypeIcon type={t} size={14} />{TYPES[t].plural}</button>)}</div>}
        <span className="sp" />
        <div className="row" style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 10 }} className="mute" /><input className="inp" style={{ paddingLeft: 32, width: 220 }} placeholder={`Search ${T.plural.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn pri" onClick={() => setAdding(true)}><Plus size={16} />New {T.label.toLowerCase()}</button>
      </div>
      {facets.length > 1 && <div className="row wrap" style={{ marginBottom: 16 }}>
        <span className={'chip click' + (!filter ? ' acc' : '')} onClick={() => setFilter('')}>All {all.length}</span>
        {facets.map((f) => <span key={f} className={'chip click' + (filter === f ? ' acc' : '')} onClick={() => setFilter(f)}>{f} {all.filter((e) => e.data[facet] === f).length}</span>)}
      </div>}
      {!all.length ? (
        <div className="empty"><div className="ico"><TypeIcon type={type} size={28} /></div><h3>No {T.plural.toLowerCase()} yet</h3><button className="btn pri" onClick={() => setAdding(true)}><Plus size={16} />New {T.label.toLowerCase()}</button></div>
      ) : (
        <div className="cards" style={wide ? { gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' } : null}>
          {list.map((e) => { const p = portraitOf(e); return (
            <div key={e.id} className="ecard" onClick={() => nav(viewFor(type), e.id)}>
              <div className={'art' + (wide ? ' wide' : '')} style={!p && e.data.palette?.[0]?.hex ? { background: `color-mix(in srgb, ${e.data.palette[0].hex} 45%, var(--art))` } : null}>{p ? <img src={assetUrl(p)} alt="" loading="lazy" /> : <span className="initial">{e.name[0]}</span>}</div>
              <div className="meta"><b>{e.name}</b><span>{[e.data.epithet, e.data.role || e.data.kind || e.data.category].filter(Boolean).join(' · ') || T.label}</span></div>
            </div>); })}
          <div className="ecard new" onClick={() => setAdding(true)}><div className="col" style={{ alignItems: 'center' }}><Plus size={22} />New {T.label.toLowerCase()}</div></div>
        </div>
      )}
      {adding && <NewRecord type={type} onClose={() => setAdding(false)} />}
    </div>
  );
}

export function NewRecord({ type, onClose, data: preset = {} }) {
  const jobs = useJobs();
  const { create, nav, sid, update } = useStudio();
  const ai = useConnected('text');
  const [name, setName] = useState('');
  const [concept, setConcept] = useState('');
  const [photo, setPhoto] = useState(null);
  const [gender, setGender] = useState('');
  const data = gender ? { ...preset, gender } : preset;
  const [drag, setDrag] = useState(false);
  const pick = useRef();
  const [busy, run] = useAsync();
  const T = TYPES[type];
  const isChar = type === 'character';
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  const takePhoto = (fl) => fl?.type.startsWith('image/') && setPhoto({ file: fl, url: URL.createObjectURL(fl) });
  const go = () => run(async () => {
    // A likeness photo becomes the reference for the character's first art.
    const like = photo ? [{ asset: (await api.upload(sid, photo.file)).id }] : null;
    const e = await create(type, name.trim() || (concept || photo ? 'Untitled' : `New ${T.label.toLowerCase()}`), like ? { ...data, likeness: like } : data);
    if ((concept.trim() || like) && ai) {
      const secs = T.sections.filter((s) => s.fields.some((f) => f.t !== 'images')).slice(0, isChar ? 3 : 2);
      const idea = [concept.trim() && `Concept: ${concept.trim()}`, like && 'Based on the attached likeness photo'].filter(Boolean).join('. ');
      let merged = { ...data };
      for (const s of secs) {
        const r = await jobs.run('draft', { id: e.id, kind: 'section', section: s.id, instruction: `${idea}${name ? '' : '. Also invent a fitting name; put it in "name".'}` });
        const { name: n, ...patch } = r.patch;
        if (gender) delete patch.gender; merged = { ...merged, ...patch };
        update(e.id, (cur) => ({ ...cur, name: !name.trim() && n ? n : cur.name, data: { ...cur.data, ...patch } }));
      }
    }
    onClose(); nav(viewFor(type), e.id);
  });
  return (
    <Modal title={`New ${T.label.toLowerCase()}`} icon={<TypeIcon type={type} size={18} />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || (!name.trim() && !concept.trim() && !photo)} onClick={go}>{busy ? <Spinner /> : (concept || photo) && ai ? <Wand2 size={15} /> : <Plus size={15} />}{(concept || photo) && ai ? 'Create with AI' : 'Create'}</button></>}>
      <div className="col">
        <div><label className="f">Name</label><div className="name-wrap inp-wrap"><input className="inp" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !concept && !photo && go()} placeholder={type === 'character' ? 'e.g. Nami Okora' : ''} />{type === 'character' && <NameGen data={data} concept={concept} onPick={setName} />}</div></div>
        {isChar && <div><label className="f">Gender</label><select className="sel" value={gender} onChange={(e) => setGender(e.target.value)}><option value="">{ai && (concept || photo) ? 'Let AI decide' : '—'}</option>{fieldsOf('character').find((f) => f.k === 'gender').opts.map((o) => <option key={o}>{o}</option>)}</select></div>}
        {ai && <div><label className="f row"><Sparkles size={13} className="ai" />Concept</label><SmartText className="ta lg" value={concept} onChange={setConcept} placeholder={type === 'character' ? 'A cheerful fire-breathing courier who is secretly a dragon prince' : `Describe the ${T.label.toLowerCase()} in a sentence`} /></div>}
        {isChar && <div>
          <label className="f">Likeness photo</label>
          <div className={'like-drop' + (drag ? ' drag' : '') + (photo ? ' has' : '')} onClick={() => !photo && pick.current.click()}
            onDragOver={(ev) => { ev.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(ev) => { ev.preventDefault(); setDrag(false); takePhoto(ev.dataTransfer.files[0]); }}>
            {photo ? <><img src={photo.url} alt="" /><span className="dim small">{photo.file.name}</span><span className="sp" /><button className="btn sm icon ghost" aria-label="Remove photo" onClick={(ev) => { ev.stopPropagation(); setPhoto(null); }}><X size={14} /></button></>
              : <><ImagePlus size={16} className="mute" /><span className="dim small">Person or existing character</span></>}
          </div>
          <input ref={pick} type="file" accept="image/*" hidden onChange={(ev) => { takePhoto(ev.target.files[0]); ev.target.value = ''; }} />
        </div>}
        {busy && (concept || photo) && <div className="row dim small"><Spinner />Writing profile…</div>}
      </div>
    </Modal>
  );
}
