// One place: what it is, what it looks like, and the scenes that can play there.
import { useEffect, useRef, useState } from 'react';
import { BookPlus, ChevronDown, ChevronRight, Combine, Copy, Ellipsis, ExternalLink, Eraser, Grid2x2, ImagePlus, Map as MapIcon, MapPin, MapPinOff, PenTool, Plus, RefreshCw, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { TYPES, fieldOf, isEmpty } from '@shared/schema.js';
import { VIEWS, TIMES, artOf, blanksOf, isInside, scriptScene } from '@shared/world.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { useReadable } from '../lib/readable.js';
import { api, assetUrl } from '../lib/api.js';
import { copyPrompt } from '../lib/copyprompt.js';
import { isRegion, colorOf } from '../lib/regions.js';
import { AutoText, Lightbox, Menu, Picker, Spinner, useMenu } from '../ui/kit.jsx';
import { Field, FieldInput } from '../ui/fields.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
const F = (k) => fieldOf('location', k);
const GROUPS = [
  ['Life', ['climate', 'population', 'government', 'ruler', 'culture', 'economy']],
  ['History and conflict', ['history', 'tensions', 'ties', 'factions']],
  ['Look', ['architecture', 'landmarks', 'palette', 'images']],
].map(([name, keys]) => [name, keys.filter((k) => TYPES.location.sections.some((s) => s.fields.some((f) => f.k === k)))]);

// Drawing a place or one of its scenes. scene: an entry of data.scenes, or nothing for the place itself.
export function useDraw(l) {
  const { sid, saved, refresh, toast } = useStudio(), jobs = useJobs(), can = useConnected('image'), [asked, setAsked] = useState('');
  const live = (scene) => asked === (scene?.id || 'main') || Object.values(jobs.jobs).some((j) => LIVE(j) && j.kind === 'image' && j.target?.id === l.id && (j.target.place || '') === (scene?.id || ''));
  const draw = async (scene) => {
    const args = { id: l.id, ...(scene ? { place: scene.id } : { view: 'Establishing', time: 'Day' }) };
    setAsked(scene?.id || 'main');
    try { await saved(l.id); if (can) { await jobs.run('image', args); await refresh(l.id); } else toast(await copyPrompt(sid, args, l.data, []), 'ok'); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } finally { setAsked(''); }
  };
  return { can, live, draw };
}

export function Place({ l, world, map, geo, regions, fresh, tab, setTab, onTool, onDivide, onMerge, onUnmap, onClear, onDelete, onMap, onInside, onClose }) {
  const { ents, byType, update, setField, nav, sid, toast, saved } = useStudio(), jobs = useJobs(), canWrite = useConnected('text');
  const region = isRegion(l), more = useMenu(), merge = useMenu(), dr = useDraw(l), name = useRef(), up = useRef();
  const [open, setOpen] = useState(() => new Set(JSON.parse(localStorage.getItem('ink.placeopen') || '["Life"]'))), [big, setBig] = useState('');
  useEffect(() => { if (fresh) { name.current?.focus(); name.current?.select(); } }, [fresh]);
  useEffect(() => localStorage.setItem('ink.placeopen', JSON.stringify([...open])), [open]);
  const page = useReadable(l.name), here = (id) => id === l.id || isInside(ents[id], l.id, ents), art = artOf(l), scenes = l.data.scenes || [];
  const people = (byType.character || []).filter((c) => c.data.origin && here(c.data.origin)), factions = (byType.faction || []).filter((f) => (f.data.base && here(f.data.base)) || (f.data.territory || []).includes(l.id));
  const set = (k) => (v) => setField(l.id, k, v), writing = Object.values(jobs.jobs).some((j) => LIVE(j) && j.kind === 'places' && j.sid === sid && (JSON.parse(j.key).ids || [l.id]).includes(l.id));
  const write = async () => { try { await saved(l.id); await api.post(`/series/${sid}/jobs`, { kind: 'places', args: { world: world.id, ids: [l.id], scenes: true } }); } catch (e) { toast(e.message, 'error'); } };
  const complete = !blanksOf(l).length && !isEmpty(l.data.tensions) && scenes.length > 0;
  const kids = regions.filter((r) => r.data.parent === l.id && r.data.pin), do_ = (f) => () => { more.close(); f(); };
  const upload = async (file) => { const a = await api.upload(sid, file); update(l.id, (e) => ({ ...e, data: { ...e.data, images: [{ asset: a.id }, ...(e.data.images || [])] } })); };
  return (
    <aside className="wd-place" aria-label={l.name}>
      <div className="pl-art">
        {art ? <img src={assetUrl(art)} alt={l.name} onClick={() => setBig(assetUrl(art))} /> : <div className="pl-none"><button className="btn sm ai-btn" disabled={dr.live()} onClick={() => dr.draw()}>{dr.can ? <Sparkles size={14} /> : <Copy size={14} />}{dr.can ? 'Draw this place' : 'Copy picture prompt'}</button><button className="btn sm ghost" onClick={() => up.current.click()}><Upload size={14} />Upload</button></div>}
        {dr.live() && <div className="busy"><Spinner /></div>}
        <button className="pl-x" onClick={onClose} aria-label="Close"><X size={15} /></button>
        <input ref={up} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) upload(e.target.files[0]).catch((x) => toast(x.message, 'error')); e.target.value = ''; }} />
      </div>
      <div className="pl-head">
        <div className="row">
          {region ? <label className="swatch big" style={{ background: colorOf(l) }} title="Color"><input type="color" value={colorOf(l)} onChange={(e) => set('color')(e.target.value)} /></label> : <MapPin size={17} className="mute" />}
          <input ref={name} className="inp bare pl-name" value={l.name} onChange={(e) => update(l.id, { name: e.target.value })} aria-label="Name" />
          <button className="btn ghost sm icon" onClick={more.open} aria-label="More"><Ellipsis size={16} /></button>
        </div>
        <div className="pl-two">
          <FieldInput f={F('kind')} value={l.data.kind} onChange={set('kind')} entity={l} />
          <Parent l={l} world={world} />
        </div>
        <div className="row wrap">
          {canWrite && !complete && <button className="btn sm ai-btn" disabled={writing} onClick={write}>{writing ? <Spinner /> : <Sparkles size={14} />}{writing ? 'Writing' : 'Write with AI'}</button>}
          {map && (region ? !geo?.area?.length && <button className="btn sm" onClick={() => onTool('draw')}><PenTool size={14} />Draw border</button> : !geo?.pin && <button className="btn sm" onClick={() => onTool('place')}><MapPin size={14} />Place on map</button>)}
          <button className="btn sm" onClick={onMap}><MapIcon size={14} />{Object.values(ents).some((m) => m.type === 'map' && m.data.of === l.id) ? 'Open its map' : 'Add its map'}</button>
        </div>
      </div>
      {more.anchor && <Menu anchor={more.anchor} onClose={more.close} width={220}>
        <button onClick={do_(() => nav('world', l.id))}><ExternalLink size={15} />Open wiki page</button>
        <button onClick={do_(onInside)}><Plus size={15} />Add place inside</button>
        {art && <button onClick={do_(() => dr.draw())}><RefreshCw size={15} />{dr.can ? 'Draw a new picture' : 'Copy picture prompt'}</button>}
        {art && <button onClick={do_(() => up.current.click())}><Upload size={15} />Upload picture</button>}
        <div className="menu-sep" />
        {region && map && <button onClick={do_(() => onTool('draw'))}><PenTool size={15} />{geo?.area?.length ? 'Redraw border' : 'Draw border'}</button>}
        {region && geo?.area?.length > 0 && kids.length > 1 && <button onClick={do_(onDivide)}><Grid2x2 size={15} />Divide between regions inside</button>}
        {region && geo?.area?.length > 0 && <button onClick={() => { merge.open({ currentTarget: more.anchor }); more.close(); }}><Combine size={15} />Merge into…</button>}
        {geo?.area?.length > 0 && <button onClick={do_(onClear)}><Eraser size={15} />Clear border</button>}
        {(geo?.pin || geo?.area?.length > 0) && <button onClick={do_(onUnmap)}><MapPinOff size={15} />Take off map</button>}
        <div className="menu-sep" /><button onClick={do_(onDelete)}><Trash2 size={15} />Delete</button>
      </Menu>}
      {merge.anchor && <Picker anchor={merge.anchor} onClose={merge.close} placeholder="Merge into" items={regions.filter((r) => r.id !== l.id && !isInside(r, l.id, ents)).map((r) => ({ id: r.id, label: r.name, icon: <span className="swatch" style={{ background: colorOf(r) }} /> }))} onPick={(i) => onMerge(i.id)} />}
      <div className="pl-tabs" role="tablist">{[['about', 'About'], ['scenes', `Scenes${scenes.length ? ` ${scenes.length}` : ''}`]].map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
      <div className="pl-body" data-form="" ref={page}>
        {tab === 'scenes' ? <Scenes l={l} /> : <>
          <Field f={F('summary')} value={l.data.summary} onChange={set('summary')} entity={l} />
          {GROUPS.map(([g, keys]) => { const on = open.has(g), n = keys.filter((k) => !isEmpty(l.data[k])).length; return (
            <section key={g} className="pl-g"><button className="pl-gh" aria-expanded={on} onClick={() => setOpen((s) => { const x = new Set(s); on ? x.delete(g) : x.add(g); return x; })}>{on ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<b>{g}</b><span className="mute small">{n} of {keys.length}</span></button>
              {on && keys.map((k) => (F(k).t === 'list' || F(k).t === 'images' ? <div key={k} className="pl-list">{!isEmpty(l.data[k]) && <label className="f">{F(k).label}</label>}<Field f={F(k)} value={l.data[k]} onChange={set(k)} entity={l} /></div> : <Field key={k} f={F(k)} value={l.data[k]} onChange={set(k)} entity={l} />))}</section>); })}
          {people.length > 0 && <div><label className="f">From here</label><div className="row wrap">{people.map((c) => <button key={c.id} className="chip click face" onClick={() => nav('characters', c.id)}>{portraitOf(c) ? <img src={assetUrl(portraitOf(c))} alt="" /> : <TypeIcon type="character" size={12} />}{c.name}</button>)}</div></div>}
          {factions.length > 0 && <div><label className="f">Based here</label><div className="row wrap">{factions.map((f) => <button key={f.id} className="chip click vi" onClick={() => nav('codex', f.id)}><TypeIcon type="faction" size={12} />{f.name}</button>)}</div></div>}
        </>}
      </div>
      <Lightbox src={big} onClose={() => setBig('')} />
    </aside>
  );
}

function Parent({ l, world }) {
  const { ents, byType, update } = useStudio(), m = useMenu();
  const items = [{ id: '', label: world.name, hint: 'World' }, ...(byType.location || []).filter((x) => x.id !== l.id && !isInside(x, l.id, ents)).map((x) => ({ id: x.id, label: x.name, hint: x.data.kind, icon: isRegion(x) ? <span className="swatch" style={{ background: colorOf(x) }} /> : null }))];
  return <><button className="sel pl-in" onClick={m.open} title="Part of"><span className="mute">in</span> <span className="ell">{ents[l.data.parent]?.name || world.name}</span></button>
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={[l.data.parent || '']} onPick={(i) => update(l.id, (e) => ({ ...e, data: { ...e.data, parent: i.id || undefined, world: i.id ? undefined : world.id } }))} />}</>;
}

function Scenes({ l }) {
  const { update } = useStudio(), list = l.data.scenes || [];
  const add = () => update(l.id, (e) => { const have = e.data.scenes || [], v = VIEWS.find((x) => !have.some((s) => s.view === x.id)) || VIEWS[0]; return { ...e, data: { ...e.data, scenes: [...have, { id: uid(), name: '', view: v.id, time: 'Day' }] } }; });
  return <>{list.map((s) => <SceneCard key={s.id} l={l} s={s} edit />)}<button className="btn sm" style={{ alignSelf: 'start' }} onClick={add}><Plus size={14} />Add scene</button></>;
}

// edit: with its text fields open, as in the place panel; otherwise a card on the board.
export function SceneCard({ l, s, edit, onOpen }) {
  const { update, sid, toast, discard } = useStudio(), dr = useDraw(l), story = useMenu(), more = useMenu(), file = useRef(), [big, setBig] = useState('');
  const takes = (s.image || []).filter((x) => x?.asset), art = takes[0]?.asset, busy = dr.live(s);
  const put = (patch) => update(l.id, (e) => ({ ...e, data: { ...e.data, scenes: (e.data.scenes || []).map((x) => (x.id === s.id ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)) } }));
  const drop = () => { if (takes.length) return discard(s, s.name || 'scene', () => update(l.id, (e) => ({ ...e, data: { ...e.data, scenes: e.data.scenes.filter((x) => x.id !== s.id) } }))); const was = l.data.scenes, i = was.findIndex((x) => x.id === s.id); update(l.id, (e) => ({ ...e, data: { ...e.data, scenes: e.data.scenes.filter((x) => x.id !== s.id) } })); toast(`Deleted ${s.name || 'scene'}`, 'info', { label: 'Undo', run: () => update(l.id, (e) => { const n = [...(e.data.scenes || [])]; n.splice(i, 0, s); return { ...e, data: { ...e.data, scenes: n } }; }) }); };
  const upload = async (f) => { try { const a = await api.upload(sid, f); put((x) => ({ image: [{ asset: a.id }, ...(x.image || [])].slice(0, 8) })); } catch (e) { toast(e.message, 'error'); } };
  return (
    <article className={'sc-card' + (edit ? ' edit' : '')}>
      <div className="sc-pic" onClick={() => (edit ? art && setBig(assetUrl(art)) : onOpen())}>
        {art ? <img src={assetUrl(art)} alt={s.name} loading="lazy" /> : <span className="sc-none"><ImagePlus size={20} /></span>}
        {busy && <div className="busy"><Spinner /></div>}
        {!edit && <span className="sc-tag">{[s.view, s.time].filter(Boolean).join(', ')}</span>}
      </div>
      {edit && takes.length > 1 && <div className="sc-takes">{takes.map((t, i) => <button key={t.asset} className={i ? '' : 'on'} aria-label={`Take ${i + 1}`} onClick={() => put({ image: [t, ...takes.filter((x) => x !== t)] })}><img src={assetUrl(t.asset)} alt="" /></button>)}</div>}
      <div className="sc-b">
        {edit ? <>
          <input className="inp" value={s.name || ''} placeholder="Name this spot" aria-label="Scene name" onChange={(e) => put({ name: e.target.value })} />
          <div className="pl-two"><select className="sel" aria-label="View" value={s.view || 'Establishing'} onChange={(e) => put({ view: e.target.value })}>{VIEWS.map((v) => <option key={v.id}>{v.id}</option>)}</select><select className="sel" aria-label="Time" value={s.time || 'Day'} onChange={(e) => put({ time: e.target.value })}>{TIMES.map((t) => <option key={t}>{t}</option>)}</select></div>
          <AutoText value={s.look} onChange={(v) => put({ look: v })} placeholder="What we see" aria-label="What we see" />
          <AutoText value={s.hook} onChange={(v) => put({ hook: v })} placeholder="What can happen here" aria-label="What can happen here" />
        </> : <button className="sc-say" onClick={onOpen}><b>{s.name || 'Untitled'}</b>{(s.hook || s.look) && <span>{s.hook || s.look}</span>}</button>}
        <div className="row">
          <button className={'btn sm' + (art ? '' : ' ai-btn')} disabled={busy} onClick={() => dr.draw(s)}>{dr.can ? <Sparkles size={14} /> : <Copy size={14} />}{dr.can ? (art ? 'Redraw' : 'Draw') : 'Copy prompt'}</button>
          <button className="btn sm" onClick={story.open}><BookPlus size={14} />Use in story</button><span className="sp" />
          <button className="btn ghost sm icon" onClick={more.open} aria-label="More"><Ellipsis size={15} /></button>
        </div>
      </div>
      {story.anchor && <StoryPicker anchor={story.anchor} onClose={story.close} l={l} s={s} />}
      {more.anchor && <Menu anchor={more.anchor} onClose={more.close} width={190}>
        <button onClick={() => { more.close(); file.current.click(); }}><Upload size={15} />Upload picture</button>
        {art && <button onClick={() => { more.close(); update(l.id, (e) => ({ ...e, data: { ...e.data, images: [{ asset: art, view: s.view, time: s.time }, ...(e.data.images || []).filter((x) => x.asset !== art)] } })); toast(`Main picture of ${l.name}`, 'ok'); }}><ImagePlus size={15} />Use as main picture</button>}
        <button onClick={() => { more.close(); drop(); }}><Trash2 size={15} />Delete scene</button></Menu>}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) upload(e.target.files[0]); e.target.value = ''; }} />
      <Lightbox src={big} onClose={() => setBig('')} />
    </article>
  );
}

// Puts a scene at the end of a script and opens it there.
function StoryPicker({ anchor, onClose, l, s }) {
  const { byType, create, update, nav, toast } = useStudio();
  const units = [...(byType.chapter || []).map((e) => ({ e, group: 'Manga', word: 'Ch.' })), ...(byType.episode || []).map((e) => ({ e, group: 'Anime', word: 'Ep.' }))];
  const items = [{ id: 'chapter', label: 'New chapter', group: 'New', icon: <Plus size={14} /> }, { id: 'episode', label: 'New episode', group: 'New', icon: <Plus size={14} /> }, ...units.map(({ e, group, word }) => ({ id: e.id, label: `${word} ${e.data.number ?? ''} ${e.name}`, group }))];
  const pick = async ({ id }) => {
    const scene = scriptScene(l, s, uid());
    try {
      if (id === 'chapter' || id === 'episode') {
        const n = Math.max(0, ...(byType[id] || []).map((e) => +e.data.number || 0)) + 1;
        id = (await create(id, `${id === 'chapter' ? 'Chapter' : 'Episode'} ${n}`, { number: n, status: 'Idea', ...(id === 'chapter' ? { pages: [] } : { scenes: [] }), script: { scenes: [scene] } })).id;
      } else update(id, (e) => ({ ...e, data: { ...e.data, script: { ...e.data.script, scenes: [...(e.data.script?.scenes || []), scene] } } }));
      nav('story', id, 'script');
    } catch (e) { toast(e.message, 'error'); }
  };
  return <Picker anchor={anchor} onClose={onClose} items={items} onPick={pick} placeholder="Chapter or episode" />;
}
