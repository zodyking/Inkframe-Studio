import { useEffect, useMemo, useState } from 'react';
import { Download, Trash2, MoreHorizontal, ArrowRight, Image as ImageIcon, Music, Film } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { Spinner, Confirm, Menu, useMenu, Lightbox } from '../ui/kit.jsx';
import { WorkRow, Ring, LineUp, castArt } from '../ui/Flow.jsx';
import { LightTable } from '../ui/Showpiece.jsx';
import { useFilters, FilterBar, Grouped } from '../ui/Filters.jsx';
import { ChapterCover } from './Manga.jsx';
import { EpisodeCover } from './Anime.jsx';
import { nextUp, seriesSteps } from '@shared/workflow.js';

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

export function Assets() {
  const { sid } = useStudio();
  const [kind, setKind] = useState('image');
  const [list, setList] = useState(null);
  const [lb, setLb] = useState(null);
  useEffect(() => { let on = true; setList(null); api.get(`/series/${sid}/assets?kind=${kind}`).then((l) => on && setList(l.map((a) => ({ ...a, type: 'asset', data: a.meta || {} })))); return () => { on = false; }; }, [sid, kind]);
  const F = useFilters('asset', list || NOTHING), show = (a) => setLb({ url: assetUrl(a.id), type: a.mime });
  const unused = useMemo(() => { const f = F.spec.facets.find((x) => x.k === 'used'); return (list || []).filter((a) => f.of(a).includes('Not used')).length; }, [list, F.spec]);
  return (
    <div className="page">
      <div className="page-h"><h1>Media</h1><div className="seg">{[['image', ImageIcon, 'Images'], ['audio', Music, 'Audio'], ['video', Film, 'Video']].map(([k, I, l]) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => { setKind(k); setList(null); }}><I size={14} />{l}</button>)}</div></div>
      {!list ? <Spinner /> : !list.length ? <div className="empty"><div className="ico"><ImageIcon size={28} /></div><h3>No {kind === 'image' ? 'images' : kind} yet</h3></div> : <>
        <LightTable key={kind} kind={kind} list={list} onOpen={show} unused={unused} onUnused={() => F.set({ picks: { used: ['Not used'] } })} />
        <FilterBar F={F} noun="media" />
        <Grouped F={F}>{(l) => (kind === 'audio' ? (
          <div className="card">{l.map((a) => <div key={a.id} className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}><span className="sp">{a.name}</span><span className="small mute">{a.meta?.model}</span><audio src={assetUrl(a.id)} controls style={{ height: 32 }} /></div>)}</div>
        ) : (
          <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
            {l.map((a) => <div key={a.id} className="ecard" onClick={() => show(a)} title={a.meta?.prompt || a.name}>
              <div className="art" style={{ aspectRatio: '1' }}>{kind === 'video' ? <video src={assetUrl(a.id)} muted /> : <img src={assetUrl(a.id)} alt="" loading="lazy" />}</div>
              <div className="meta"><b className="small">{a.name}</b><span>{a.meta?.model || 'Uploaded'}</span></div></div>)}
          </div>
        ))}</Grouped></>}
      <Lightbox src={lb} onClose={() => setLb(null)} />
    </div>
  );
}
const NOTHING = [];
