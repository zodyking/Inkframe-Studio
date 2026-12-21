import { useEffect, useRef, useState } from 'react';
import { Plus, Upload, Download, Trash2, MoreHorizontal, ArrowRight, Image as ImageIcon, Music, Film } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Spinner, Confirm, Menu, useMenu, Lightbox, ThemeToggle } from '../ui/kit.jsx';
import { Tags } from '../ui/fields.jsx';
import { WorkRow, Ring, LineUp, castArt } from '../ui/Flow.jsx';
import { ChapterCover } from './Manga.jsx';
import { EpisodeCover } from './Anime.jsx';
import { nextUp, seriesSteps } from '@shared/workflow.js';

// Each series keeps one cover color.
const hue = (id) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 4;

export function Library() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const load = () => api.get('/series').then(setList);
  useEffect(() => { load(); }, []);
  const open = (s, view = 'home') => (location.hash = `/s/${s.id}/${view}`);
  const make = async (b, view) => { setBusy(true); try { open(await api.post('/series', b), view); } finally { setBusy(false); } };
  const imp = async (f) => { setBusy(true); try { const r = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: await f.text() }); const d = await r.json(); if (!r.ok) throw new Error(d.error); open(d); } catch (e) { alert(e.message); } finally { setBusy(false); } };
  const add = () => !busy && make({ name: 'Untitled series' }, 'story');
  const sample = () => !busy && make({ sample: true });
  return (
    <div className="lib">
      <header className="lib-h"><img src="/logo.svg" width="32" alt="" /><b>Inkframe Studio</b><div className="sp" />
        <button className="btn ghost" onClick={() => file.current.click()}><Upload size={15} />Import backup</button><ThemeToggle /></header>
      <input ref={file} type="file" accept=".inkframe,application/json" hidden onChange={(e) => e.target.files[0] && imp(e.target.files[0])} />
      {!list ? <div className="lib-b"><Spinner /></div> : !list.length ? (
        <div className="lib-b"><div className="first">
          <h1>Make your first series</h1>
          <div className="row"><button className="btn lg dark" onClick={add}><Plus size={18} />New series</button><button className="btn lg plain" onClick={sample}>Open the sample</button></div>
        </div></div>
      ) : (
        <div className="lib-b">
          <div className="page-h"><h1>Your series</h1><span className="sp" /><button className="btn pri" onClick={add}><Plus size={16} />New series</button></div>
          <div className="covers">
            {list.map((s) => <button key={s.id} className={'cover c' + hue(s.id)} onClick={() => open(s)}>
              <span className="cover-art">{s.cast?.length ? <LineUp ids={s.cast} /> : <span className="cover-i">{s.name[0]}</span>}</span>
              <span className="cover-t"><b>{s.name}</b><span>{s.data.logline || `${s.chars} character${s.chars === 1 ? '' : 's'}`}</span></span></button>)}
            {!list.some((s) => s.name === 'Tidebound') && <button className="cover ghosted" onClick={sample}><span className="cover-art"><Plus size={26} /></span><span className="cover-t"><b>Tidebound</b><span>Sample series</span></span></button>}
          </div>
        </div>
      )}
    </div>
  );
}

const NAMES = { story: 'Story', characters: 'Characters', world: 'World', manga: 'Manga', anime: 'Anime' };

// Home: the next thing to do, where the series stands, and everything in production.
export default function Home() {
  const { series, saveSeries, byType, nav, sid } = useStudio();
  const [confirm, setConfirm] = useState(false);
  const more = useMenu();
  if (!series) return null;
  const todo = nextUp(series, byType), first = todo[0], then = todo.slice(1, 4);
  const go = (n) => nav(n.view, n.id, n.sub);
  const steps = seriesSteps(series, byType).filter((s) => NAMES[s.id]);
  const units = [...(byType.chapter || []), ...(byType.episode || [])].sort((a, b) => b.updated - a.updated).slice(0, 8);
  const art = castArt(byType.character);
  return (
    <div className="page home">
      <div className="page-h">
        <input className="ov-name" value={series.name} onChange={(e) => saveSeries({ name: e.target.value })} aria-label="Series name" />
        <button className="btn icon ghost" onClick={more.open} aria-label="More"><MoreHorizontal size={18} /></button>
        {more.anchor && <Menu anchor={more.anchor} onClose={more.close}>
          <button onClick={() => { more.close(); location.href = `/api/series/${sid}/export`; }}><Download size={15} />Back up series</button>
          <button onClick={() => { more.close(); setConfirm(true); }}><Trash2 size={15} />Delete series</button></Menu>}
      </div>
      <section className={'next' + (art.length ? ' has-art' : '')}>
        <div className="next-t">
          <span>{first ? 'Next up' : 'All caught up'}</span>
          <h1>{first?.label || 'Everything is finished'}</h1>
          {first?.about && <p>{first.about}</p>}
          <button className="btn lg dark" onClick={() => (first ? go(first) : nav('manga'))}>{first ? 'Start' : 'New chapter'}<ArrowRight size={17} /></button>
        </div>
        <LineUp ids={art} />
      </section>
      {then.length > 0 && <div className="then"><b>Then</b>{then.map((n, i) => <button key={i} onClick={() => go(n)} title={n.about}>{n.label}<ArrowRight size={14} /></button>)}</div>}
      <ol className="path">{steps.map((s) => <li key={s.id} className={s.status}><button onClick={() => nav(s.view)}><Ring value={s.progress} done={s.status === 'done'} size={22} /><span><b>{NAMES[s.id]}</b><small>{s.note}</small></span></button></li>)}</ol>
      {units.length > 0 && <section><h2 className="h2">In production</h2>
        <div className="wlist">{units.map((e) => <WorkRow key={e.id} e={e} cover={e.type === 'chapter' ? <ChapterCover e={e} /> : <EpisodeCover e={e} />} />)}</div></section>}
      {confirm && <Confirm title={`Delete ${series.name}?`} body="This removes the series and all its records. Back it up first if you might need it." onOk={async () => { await api.del(`/series/${sid}`); location.hash = ''; }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

// Story: the premise and the look every script and picture follows.
export function Story() {
  const { series, saveSeries } = useStudio();
  if (!series) return null;
  const d = series.data;
  const set = (k, v) => saveSeries({ data: { [k]: v } });
  return (
    <div className="page narrow">
      <div className="page-h"><h1>Story</h1></div>
      <section className="form-sec"><h2>Premise</h2><div className="grid2 two">
        <div className="wide"><label className="f">Logline</label><AutoText className="ta big" value={d.logline} onChange={(v) => set('logline', v)} placeholder="A salvager girl finds a memory of the end of the world" /></div>
        <div><label className="f">Genre</label><Tags value={d.genre || []} onChange={(v) => set('genre', v)} /></div>
        <div><label className="f">Audience</label><input className="inp" value={d.audience || ''} onChange={(e) => set('audience', e.target.value)} placeholder="Shonen" /></div>
        <div className="wide"><label className="f">Tone</label><input className="inp" value={d.tone || ''} onChange={(e) => set('tone', e.target.value)} placeholder="Wistful, bright, with sudden dread" /></div>
      </div></section>
      <section className="form-sec"><h2>Look</h2><div className="grid2 two">
        <div className="wide"><label className="f">Art style</label><AutoText value={d.artStyle} onChange={(v) => set('artStyle', v)} placeholder="Line weight, shading, proportions" /></div>
        <div className="wide"><label className="f">Color script</label><input className="inp" value={d.coloring || ''} onChange={(e) => set('coloring', e.target.value)} placeholder="Teal, coral and pearl" /></div>
        <div className="wide"><label className="f">Never draw</label><input className="inp" value={d.negative || ''} onChange={(e) => set('negative', e.target.value)} placeholder="text, watermark" /></div>
      </div></section>
      <section className="form-sec"><h2>Manga</h2><div className="grid2 two">
        <div className="wide"><label className="f">Finish</label><AutoText value={d.mangaStyle} onChange={(v) => set('mangaStyle', v)} placeholder="Black and white, screentones" /></div>
        <div><label className="f">Lettering</label><select className="sel" value={d.lettering || 'overlay'} onChange={(e) => set('lettering', e.target.value)}><option value="overlay">Editor balloons</option><option value="art">Drawn in the art</option></select></div>
      </div></section>
      <section className="form-sec"><h2>Anime</h2><div className="grid2 two">
        <div className="wide"><label className="f">Finish</label><AutoText value={d.animeStyle} onChange={(v) => set('animeStyle', v)} placeholder="Cel shading, cinematic lighting" /></div>
      </div></section>
    </div>
  );
}

export function Assets() {
  const { sid } = useStudio();
  const [kind, setKind] = useState('image');
  const [list, setList] = useState(null);
  const [lb, setLb] = useState(null);
  useEffect(() => { setList(null); api.get(`/series/${sid}/assets?kind=${kind}`).then(setList); }, [sid, kind]);
  return (
    <div className="page">
      <div className="page-h"><h1>Media</h1><div className="seg">{[['image', ImageIcon, 'Images'], ['audio', Music, 'Audio'], ['video', Film, 'Video']].map(([k, I, l]) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}><I size={14} />{l}</button>)}</div></div>
      {!list ? <Spinner /> : !list.length ? <div className="empty"><div className="ico"><ImageIcon size={28} /></div><h3>No {kind === 'image' ? 'images' : kind} yet</h3></div> : kind === 'audio' ? (
        <div className="card">{list.map((a) => <div key={a.id} className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}><span className="sp">{a.name}</span><span className="small mute">{a.meta?.model}</span><audio src={assetUrl(a.id)} controls style={{ height: 32 }} /></div>)}</div>
      ) : (
        <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
          {list.map((a) => <div key={a.id} className="ecard" onClick={() => setLb({ url: assetUrl(a.id), type: a.mime })} title={a.meta?.prompt || a.name}>
            <div className="art" style={{ aspectRatio: '1' }}>{kind === 'video' ? <video src={assetUrl(a.id)} muted /> : <img src={assetUrl(a.id)} alt="" loading="lazy" />}</div>
            <div className="meta"><b className="small">{a.name}</b><span>{a.meta?.model || 'Uploaded'}</span></div></div>)}
        </div>
      )}
      <Lightbox src={lb} onClose={() => setLb(null)} />
    </div>
  );
}
