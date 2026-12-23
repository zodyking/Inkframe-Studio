import { signatureHex } from '@shared/palette.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Users, Search, Sparkles, Wand2, ImagePlus, X } from 'lucide-react';
import { TYPES, fieldOf } from '@shared/schema.js';
import { genderIn } from '@shared/relations.js';
import { nameTaken } from '@shared/profile.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { SmartText } from '../ui/SmartText.jsx';
import { Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { ResearchButton, ResearchBars } from '../ui/Research.jsx';
import { crestOf } from '@shared/emblem.js';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';
import { viewFor } from '../ui/fields.jsx';
import { NameGen } from '../ui/names.jsx';
import { RelationPick, CharacterPick } from '../ui/Relations.jsx';
import { wornBy } from './Uniforms.jsx';
import { OutfitPick, WaitingBars } from './Dress.jsx';
import { belongsTo, dressAs, outfitGroups } from '@shared/uniforms.js';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import { CastLineup } from '../ui/CastLineup.jsx';

export default function Collection({ types, title }) {
  const { byType, nav, sid, ents } = useStudio();
  const [type, setType] = useState(types[0]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [several, setSeveral] = useState(false);
  const jobs = useJobs();
  const ai = useConnected('text');
  const T = TYPES[type];
  const facet = type === 'character' ? 'role' : type === 'uniform' ? 'occasion' : 'kind';
  const all = byType[type] || [];
  const facets = [...new Set(all.map((e) => e.data[facet]).filter(Boolean))];
  const list = all.filter((e) => (!filter || e.data[facet] === filter) && (e.name + ' ' + (e.data.aliases || []).join(' ') + ' ' + (e.data.epithet || '')).toLowerCase().includes(q.toLowerCase()));
  const wide = type !== 'character';
  const casting = wide ? [] : Object.values(jobs.jobs).filter((j) => j.kind === 'cast' && j.sid === sid && LIVE(j));
  return (
    <div className="page">
      <div className="page-h">
        <h1>{title || T.plural}</h1>
        {types.length > 1 && <div className="seg">{types.map((t) => <button key={t} className={t === type ? 'on' : ''} onClick={() => { setType(t); setFilter(''); }}>{TYPES[t].plural}</button>)}</div>}
        <span className="sp" />
        <div className="row" style={{ position: 'relative' }}><Search size={15} style={{ position: 'absolute', left: 10 }} className="mute" /><input className="inp" style={{ paddingLeft: 32, width: types.length > 1 ? 180 : 220 }} placeholder={`Search ${T.plural.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {!wide && ai && <button className="btn" onClick={() => setSeveral(true)}><Users size={16} />Create several</button>}
        {wide && <ResearchButton key={type} list={all} />}
        <button className="btn pri" onClick={() => setAdding(true)}><Plus size={16} />New {T.label.toLowerCase()}</button>
      </div>
      {!wide && all.length > 0 && <CastLineup chars={all} onOpen={(id) => nav(viewFor(type), id)} />}
      {casting.map((j) => <div key={j.id} className="todo-bar"><Spinner /><span className="dim small">Creating characters{j.note ? ` · ${j.note}` : ''}</span><JobBar job={j} /><button className="btn ghost sm" onClick={() => jobs.cancel(j.id)}>Stop</button></div>)}
      {wide && <ResearchBars />}
      {!wide && <WaitingBars chars={all} />}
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
              <div className={'art' + (wide ? ' wide' : '') + (crestOf(e) ? ' crested' : '')} style={(!p || crestOf(e)) && signatureHex(e.data) ? { background: `color-mix(in srgb, ${signatureHex(e.data)} 45%, var(--art))` } : null}>{p ? <img src={assetUrl(p)} alt="" loading="lazy" /> : <span className="initial">{e.name[0]}</span>}</div>
              <div className="meta"><b>{e.name}</b><span>{type === 'uniform' ? wornBy(e, ents) : [e.data.epithet, e.data.role || e.data.kind || e.data.category].filter(Boolean).join(' · ') || T.label}</span></div>
            </div>); })}
          <div className="ecard new" onClick={() => setAdding(true)}><div className="col" style={{ alignItems: 'center' }}><Plus size={22} />New {T.label.toLowerCase()}</div></div>
        </div>
      )}
      {adding && <NewRecord type={type} onClose={() => setAdding(false)} />}
      {several && <NewCast onClose={() => setSeveral(false)} />}
    </div>
  );
}

// Picks from the outfit list that are still on it after the text changed. null: no answer.
const stillThere = (picks, groups) => { const left = picks?.filter((id) => groups.some((x) => x.items.some((u) => u.id === id))); return picks?.length && !left.length ? null : left ?? null; };

// One prompt, several characters, written in the background.
function NewCast({ onClose }) {
  const { sid, ents } = useStudio();
  const [picks, setPicks] = useState(null); // unanswered until something is picked
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState('');
  const [full, setFull] = useState(false);
  const [sheets, setSheets] = useState(true);
  const [price, setPrice] = useState({});
  useEffect(() => { api.get('/sheet-price').then(setPrice).catch(() => {}); }, []);
  const n = Math.min(30, Math.max(0, +count || 0)), usd = (x) => `$${x.toFixed(2)}`;
  const cost = price.each == null ? 'Price not listed' : !price.each ? 'Free, on this computer' : `About ${usd(price.each)} each${n ? `, ${usd(price.each * n)} for ${n}` : ''}`;
  const groups = useMemo(() => outfitGroups([belongsTo(prompt, ents)], ents), [prompt, ents]);
  const outfits = stillThere(picks, groups);
  const [busy, run] = useAsync();
  const go = () => prompt.trim() && !busy && run(async () => { await api.post(`/series/${sid}/jobs`, { kind: 'cast', args: { prompt: prompt.trim(), count: +count || 0, full, sheets, ...(groups.length && outfits ? { outfits } : {}) } }); onClose(); });
  return (
    <Modal title="Create several characters" icon={<Users size={18} />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !prompt.trim()} onClick={go}>{busy ? <Spinner /> : <Wand2 size={15} />}Create</button></>}>
      <div className="col">
        <div><label className="f">Who they are</label><SmartText className="ta lg" autoFocus value={prompt} onChange={setPrompt} placeholder="Filler members of the Ash clan, weak, nothing special" onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && go()} /></div>
        <div className="nc-row two">
          <div><label className="f">How many</label><input className="inp" type="number" min="1" max="30" aria-label="How many" placeholder="From the prompt" value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <div><label className="f">Detail</label><div className="seg"><button className={full ? '' : 'on'} onClick={() => setFull(false)}>Simple</button><button className={full ? 'on' : ''} onClick={() => setFull(true)}>Full profile</button></div></div>
        </div>
        {groups.length > 0 && <div><label className="f">Outfit for everyone</label><OutfitPick groups={groups} value={outfits} onChange={setPicks} /></div>}
        {price.model && <label className="row small" style={{ gap: 8, cursor: 'pointer' }}><input type="checkbox" checked={sheets} onChange={(e) => setSheets(e.target.checked)} />Draw character sheets<span className="dim">{cost}</span></label>}
      </div>
    </Modal>
  );
}

export function NewRecord({ type, onClose, data: preset = {} }) {
  const jobs = useJobs();
  const { create, nav, sid, update, toast, byType, ents } = useStudio();
  const ai = useConnected('text');
  const [name, setName] = useState('');
  const [concept, setConcept] = useState('');
  const [photo, setPhoto] = useState(null);
  const [facts, setFacts] = useState({});
  const [home, setHome] = useState({ affiliation: '', origin: '' });
  const [picks, setPicks] = useState(null); // unanswered until something is picked
  const [rel, setRel] = useState({ target: '', is: '' });
  const data = { ...preset, ...(home.affiliation ? { affiliation: [home.affiliation] } : {}), ...(home.origin ? { origin: home.origin } : {}), ...Object.fromEntries(Object.entries(facts).filter(([, v]) => v)) };
  const [drag, setDrag] = useState(false);
  const pick = useRef();
  const [busy, run] = useAsync();
  const T = TYPES[type];
  const isChar = type === 'character';
  const self = useMemo(() => (isChar ? belongsTo(concept, ents, { affiliation: home.affiliation ? [home.affiliation] : [], origin: home.origin }) : null), [isChar, concept, home, ents]);
  const groups = useMemo(() => (self ? outfitGroups([self], ents) : []), [self, ents]);
  const outfits = stillThere(picks, groups);
  useEffect(() => () => photo && URL.revokeObjectURL(photo.url), [photo]);
  const takePhoto = (fl) => fl?.type.startsWith('image/') && setPhoto({ file: fl, url: URL.createObjectURL(fl) });
  const withAi = !!(ai && (concept.trim() || photo));
  const clash = isChar && nameTaken(name, byType.character || []);
  const dressed = () => { const { uniforms, dress, passed } = dressAs({ ...self, data: { ...self.data } }, outfits, ents, groups.flatMap((x) => x.items.map((u) => u.id))); return { uniforms, dress, passed }; };
  const go = () => run(async () => {
    // A likeness photo becomes the reference for the character's first art.
    const like = photo ? [{ asset: (await api.upload(sid, photo.file)).id }] : null;
    const e = await create(type, name.trim() || (withAi ? 'Untitled' : `New ${T.label.toLowerCase()}`), {
      ...data, ...(type === 'uniform' && !withAi ? { occasion: 'Everyday' } : {}), ...(groups.length && outfits ? dressed() : {}), ...(like ? { likeness: like } : {}),
      ...(isChar && concept.trim() ? { concept: concept.trim() } : {}),
      ...(rel.target && rel.is ? { relations: [{ id: Math.random().toString(36).slice(2, 12), ...rel }] } : {}),
    });
    if (withAi && isChar) {
      // Written in the background, section by section, while the page is open.
      await api.post(`/series/${sid}/jobs`, { kind: 'profile', args: { id: e.id, concept: concept.trim(), sheet: true } });
    } else if (withAi) {
      // Written in the background too, and filled in as soon as it is ready.
      const secs = T.sections.filter((s) => s.fields.some((f) => f.t !== 'images')).slice(0, 2).map((s) => s.id);
      jobs.start('draft', { id: e.id, kind: 'section', section: secs.join('+'), auto: true, ...(Object.keys(preset).length ? { only: T.sections.flatMap((s) => s.fields).filter((f) => secs.includes(T.sections.find((s) => s.fields.includes(f)).id) && f.t !== 'images' && !f.manual && !(f.k in preset)).map((f) => f.k) } : {}), instruction: `Concept: ${concept.trim()}${name.trim() ? '' : '. Also invent a fitting name; put it in "name".'}` });
    }
    onClose(); nav(viewFor(type), e.id, isChar || withAi ? 'core' : undefined);
  });
  return (
    <Modal title={`New ${T.label.toLowerCase()}`} icon={<TypeIcon type={type} size={18} />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || (!name.trim() && !concept.trim() && !photo)} onClick={go}>{busy ? <Spinner /> : withAi ? <Wand2 size={15} /> : <Plus size={15} />}{withAi ? 'Create with AI' : 'Create'}</button></>}>
      <div className="col">
        <div><label className="f">Name</label><div className="name-wrap inp-wrap"><input className="inp" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !concept && !photo && go()} placeholder={type === 'character' ? 'e.g. Nami Okora' : ''} />{type === 'character' && <NameGen data={data} concept={concept} onPick={setName} />}</div></div>
        {clash && <div className="small warn-t">{clash.name} already exists</div>}
        {isChar && <div className="nc-row">{['gender', 'role', 'age'].map((k) => { const f = fieldOf('character', k); return (
          <div key={k}><label className="f">{f.label}</label>{f.opts
            ? <select className="sel" aria-label={f.label} value={facts[k] || ''} onChange={(e) => setFacts({ ...facts, [k]: e.target.value })}><option value="">{withAi ? 'Let AI decide' : '—'}</option>{f.opts.map((o) => <option key={o}>{o}</option>)}</select>
            : <input className="inp" aria-label={f.label} placeholder={withAi ? 'Let AI decide' : '—'} value={facts[k] || ''} onChange={(e) => setFacts({ ...facts, [k]: e.target.value })} />}</div>); })}</div>}
        {isChar && (byType.faction?.length > 0 || byType.location?.length > 0) && <div className="nc-row two">{[['affiliation', 'faction'], ['origin', 'location']].filter(([, t]) => byType[t]?.length).map(([k, t]) => (
          <div key={k}><label className="f">{fieldOf('character', k).label}</label><select className="sel" aria-label={fieldOf('character', k).label} value={home[k]} onChange={(e) => setHome({ ...home, [k]: e.target.value })}><option value="">{withAi ? 'Let AI decide' : '—'}</option>{byType[t].map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>))}</div>}
        {isChar && byType.character?.length > 0 && <div><label className="f">Relationship</label><div className="nc-rel">
          <RelationPick value={rel.is} gender={facts.gender} otherGender={ents[rel.target]?.data.gender} onChange={(is, they) => { setRel({ ...rel, is, they }); if (!facts.gender && genderIn(is)) setFacts({ ...facts, gender: genderIn(is) }); }} />
          <span>of</span><CharacterPick value={rel.target} onChange={(target) => setRel({ ...rel, target })} />
          {(rel.is || rel.target) && <button type="button" className="btn ghost sm icon" aria-label="Clear relationship" onClick={() => setRel({ target: '', is: '' })}><X size={14} /></button>}</div></div>}
        {ai && <div><label className="f row"><Sparkles size={13} className="ai" />Concept</label><SmartText className="ta lg" value={concept} onChange={setConcept} placeholder={type === 'character' ? 'A cheerful fire-breathing courier who is secretly a dragon prince' : `Describe the ${T.label.toLowerCase()} in a sentence`} /></div>}
        {groups.length > 0 && <div><label className="f">Outfit</label><OutfitPick groups={groups} value={outfits} onChange={setPicks} /></div>}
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
      </div>
    </Modal>
  );
}
