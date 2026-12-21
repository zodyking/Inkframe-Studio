import { useEffect, useRef, useState } from 'react';
import { Plus, Upload, Download, Trash2, MoreHorizontal, ChevronRight, Image as ImageIcon, Music, Film } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Spinner, Confirm, Menu, useMenu, Lightbox, ThemeToggle } from '../ui/kit.jsx';
import { Tags } from '../ui/fields.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';
import { viewFor } from '../ui/fields.jsx';

export function Library() {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);
  const file = useRef();
  const load = () => api.get('/series').then(setList);
  useEffect(() => { load(); }, []);
  const open = (s) => (location.hash = `/s/${s.id}/home`);
  const make = async (b) => { setBusy(true); try { open(await api.post('/series', b)); } finally { setBusy(false); } };
  const imp = async (f) => { setBusy(true); try { const r = await fetch('/api/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: await f.text() }); const d = await r.json(); if (!r.ok) throw new Error(d.error); open(d); } catch (e) { alert(e.message); } finally { setBusy(false); } };
  return (
    <div className="lib">
      <div className="hero">
        <div className="row" style={{ marginBottom: 40 }}><img src="/logo.svg" width="34" alt="" /><b style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>Inkframe Studio</b><div className="sp" /><ThemeToggle /></div>
        <h1>From first <em>ink</em> to final <em>frame</em>.</h1>
        <p className="dim" style={{ fontSize: 16, margin: '10px 0 30px' }}>Characters, worlds, manga and anime — one canon, one studio.</p>
        {!list ? <Spinner /> : (
          <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
            <div className="scard" style={{ borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 10 }} onClick={() => !busy && make({ name: 'Untitled series' })}><Plus size={26} /><b>New series</b></div>
            {list.map((s) => <div key={s.id} className="scard" onClick={() => open(s)}><h3>{s.name}</h3><p>{s.data.logline || 'No logline yet'}</p><div className="row small mute" style={{ marginTop: 12 }}><span>{s.chars} characters</span><span className="sp" /><span>{new Date(s.updated).toLocaleDateString()}</span></div></div>)}
            {!list.some((s) => s.name === 'Tidebound') && <div className="scard" onClick={() => !busy && make({ sample: true })}><span className="chip acc" style={{ alignSelf: 'flex-start', marginBottom: 10 }}>Sample</span><h3>Tidebound</h3><p>Explore a finished setup: characters, a mapped world, a storyboarded chapter and its anime adaptation.</p></div>}
          </div>
        )}
        <input ref={file} type="file" accept=".inkframe,application/json" hidden onChange={(e) => e.target.files[0] && imp(e.target.files[0])} />
        <button className="btn ghost" style={{ marginTop: 20 }} onClick={() => file.current.click()}><Upload size={15} />Import backup</button>
      </div>
    </div>
  );
}

const dur = (eps) => { const t = eps.reduce((a, e) => a + (e.data.scenes || []).reduce((b, sc) => b + (sc.shots || []).reduce((c, f) => c + (+f.duration || 0), 0), 0), 0); return `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`; };
const latest = (list) => [...(list || [])].sort((a, b) => b.updated - a.updated)[0];

function Track({ icon, title, stats, last, onOpen, onLast }) {
  return (
    <div className="track card">
      <div className="track-h"><span className="track-ico"><TypeIcon type={icon} size={18} /></span><h3>{title}</h3><span className="sp" /><button className="btn sm" onClick={onOpen}>Open<ChevronRight size={14} /></button></div>
      <div className="track-stats">{stats.map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div>
      {last ? <button className="track-last" onClick={onLast}><span className="mute small">Continue</span><b>{last.name}</b><ChevronRight size={15} className="mute" /></button> : <button className="track-last" onClick={onOpen}><span className="mute small">Start</span><b>New {icon === 'chapter' ? 'chapter' : 'episode'}</b><Plus size={15} className="mute" /></button>}
    </div>
  );
}

export default function Home() {
  const { series, saveSeries, byType, nav, sid, ents } = useStudio();
  const [confirm, setConfirm] = useState(false);
  const more = useMenu();
  if (!series) return null;
  const d = series.data;
  const set = (k, v) => saveSeries({ data: { [k]: v } });
  const n = (...t) => t.reduce((a, x) => a + (byType[x]?.length || 0), 0);
  const chs = byType.chapter || [], eps = byType.episode || [];
  const canon = [['character', 'characters', 'Characters', n('character')], ['world', 'world', 'Worlds', n('world')], ['location', 'world', 'Locations', n('location')], ['codex', 'codex', 'Codex', n('faction', 'item', 'lore')]];
  const recent = Object.values(ents).filter((e) => e.type !== 'map' && e.type !== 'param').sort((a, b) => b.updated - a.updated).slice(0, 6);
  return (
    <div className="page">
      <div className="page-h ov-h">
        <input className="ov-name" value={series.name} onChange={(e) => saveSeries({ name: e.target.value })} aria-label="Series name" />
        <a className="btn" href={`/api/series/${sid}/export`}><Download size={15} />Back up</a>
        <button className="btn icon ghost" onClick={more.open} aria-label="More"><MoreHorizontal size={18} /></button>
        {more.anchor && <Menu anchor={more.anchor} onClose={more.close}><button onClick={() => { more.close(); setConfirm(true); }}><Trash2 size={15} />Delete series</button></Menu>}
      </div>
      <AutoText className="ta bare ov-log" value={d.logline} onChange={(v) => set('logline', v)} placeholder="Logline" />
      <div className="ov">
        <div className="col" style={{ gap: 24, minWidth: 0 }}>
          <section>
            <div className="sec-h"><h3>Production</h3></div>
            <div className="tracks">
              <Track icon="chapter" title="Manga" stats={[[chs.length, chs.length === 1 ? 'Chapter' : 'Chapters'], [chs.reduce((a, c) => a + (c.data.pages?.length || 0), 0), 'Pages']]} last={latest(chs)} onOpen={() => nav('manga')} onLast={() => nav('manga', latest(chs).id)} />
              <Track icon="episode" title="Anime" stats={[[eps.length, eps.length === 1 ? 'Episode' : 'Episodes'], [dur(eps), 'Runtime']]} last={latest(eps)} onOpen={() => nav('anime')} onLast={() => nav('anime', latest(eps).id)} />
            </div>
          </section>
          <section className="card">
            <div className="bible-g"><h4>Story</h4>
              <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div><label className="f">Genre</label><Tags value={d.genre || []} onChange={(v) => set('genre', v)} /></div>
                <div><label className="f">Audience</label><input className="inp" value={d.audience || ''} onChange={(e) => set('audience', e.target.value)} placeholder="Shonen" /></div>
                <div style={{ gridColumn: '1/-1' }}><label className="f">Tone</label><input className="inp" value={d.tone || ''} onChange={(e) => set('tone', e.target.value)} placeholder="Wistful, bright, with sudden dread" /></div>
              </div>
            </div>
            <div className="bible-g"><h4>Look</h4>
              <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div style={{ gridColumn: '1/-1' }}><label className="f">Art style</label><AutoText value={d.artStyle} onChange={(v) => set('artStyle', v)} placeholder="Line weight, shading, proportions" /></div>
                <div><label className="f">Manga finish</label><AutoText value={d.mangaStyle} onChange={(v) => set('mangaStyle', v)} placeholder="Black and white, screentones" /></div>
                <div><label className="f">Anime finish</label><AutoText value={d.animeStyle} onChange={(v) => set('animeStyle', v)} placeholder="Cel shading, cinematic lighting" /></div>
                <div><label className="f">Color script</label><input className="inp" value={d.coloring || ''} onChange={(e) => set('coloring', e.target.value)} /></div>
                <div><label className="f">Manga lettering</label><select className="inp" value={d.lettering || 'overlay'} onChange={(e) => set('lettering', e.target.value)}><option value="overlay">Editor balloons</option><option value="art">Drawn in the art</option></select></div>
                <div><label className="f">Never draw</label><input className="inp" value={d.negative || ''} onChange={(e) => set('negative', e.target.value)} placeholder="text, watermark" /></div>
              </div>
            </div>
          </section>
        </div>
        <aside className="col" style={{ gap: 24 }}>
          <section>
            <div className="sec-h"><h3>Canon</h3></div>
            <div className="card list">{canon.map(([t, v, l, c]) => <button key={t} className="li" onClick={() => nav(v)}><span className="li-ico"><TypeIcon type={t} size={15} /></span><span className="sp">{l}</span><b>{c}</b><ChevronRight size={15} className="mute" /></button>)}</div>
          </section>
          <section>
            <div className="sec-h"><h3>Recent</h3></div>
            <div className="card list">
              {!recent.length && <div className="li mute">Nothing yet</div>}
              {recent.map((e) => { const p = portraitOf(e); return (
                <button key={e.id} className="li" onClick={() => nav(viewFor(e.type), e.id)}>
                  <span className="li-ico">{p ? <img src={assetUrl(p)} alt="" /> : <TypeIcon type={e.type} size={15} />}</span>
                  <span className="sp ell">{e.name}</span><span className="small mute">{new Date(e.updated).toLocaleDateString()}</span>
                </button>); })}
            </div>
          </section>
        </aside>
      </div>
      {confirm && <Confirm title={`Delete ${series.name}?`} body="This removes the series and all its records. Back it up first if you might need it." onOk={async () => { await api.del(`/series/${sid}`); location.hash = ''; }} onClose={() => setConfirm(false)} />}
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
      <div className="page-h"><h1>Library</h1><div className="seg">{[['image', ImageIcon, 'Images'], ['audio', Music, 'Audio'], ['video', Film, 'Video']].map(([k, I, l]) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => setKind(k)}><I size={14} />{l}</button>)}</div></div>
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
