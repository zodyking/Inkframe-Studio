import { useEffect, useRef, useState } from 'react';
import { Plus, Clapperboard, Sparkles, Trash2, ChevronLeft, Play, Pause, Wand2, BookOpen, Check, Copy } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Modal, Spinner, useAsync, Confirm } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import { FrameInspector } from './Frame.jsx';
import { STATUSES } from './Manga.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
const blankShot = () => ({ id: uid(), duration: 3, cast: [], dialogue: [] });
const len = (e) => (e.data.scenes || []).reduce((a, s) => a + s.shots.reduce((b, f) => b + (+f.duration || 0), 0), 0);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export default function Anime({ id }) {
  const { byType, create, nav } = useStudio();
  if (id) return <EpisodeEditor id={id} />;
  const eps = byType.episode || [], chs = byType.chapter || [];
  const adapted = new Set(eps.flatMap((e) => e.data.adapts || []));
  const add = async (adapts = []) => { const n = (eps.at(-1)?.data.number || 0) + 1; const src = chs.find((c) => c.id === adapts[0]); const e = await create('episode', src ? src.name : `Episode ${n}`, { number: n, status: 'Idea', adapts, scenes: [], synopsis: src?.data.synopsis || '' }); nav('anime', e.id); };
  return (
    <div className="page">
      <div className="page-h"><h1>Anime</h1><span className="chip">{eps.length} episodes · {fmt(eps.reduce((a, e) => a + len(e), 0))}</span><span className="sp" /><button className="btn pri" onClick={() => add()}><Plus size={16} />New episode</button></div>
      {chs.length > 0 && <div className="card pad" style={{ marginBottom: 20 }}>
        <div className="row" style={{ marginBottom: 10 }}><BookOpen size={15} className="ai" /><b className="sp">Adaptation</b><span className="small dim">{adapted.size} of {chs.length} chapters adapted</span></div>
        <div style={{ height: 6, background: 'var(--bg2)', borderRadius: 9, overflow: 'hidden', marginBottom: 12 }}><div style={{ width: `${(adapted.size / chs.length) * 100}%`, height: '100%', background: 'var(--grad)' }} /></div>
        <div className="row wrap">{chs.map((c) => adapted.has(c.id) ? <span key={c.id} className="chip vi"><Check size={11} />Ch {c.data.number}</span> : <span key={c.id} className="chip click" title="Create an episode from this chapter" onClick={() => add([c.id])}><Plus size={11} />Ch {c.data.number}</span>)}</div>
      </div>}
      {!eps.length ? <div className="empty"><div className="ico"><Clapperboard size={28} /></div><h3>No episodes yet</h3><p>Write anime-original episodes or adapt manga chapters at your own pace.</p><button className="btn pri" onClick={() => add()}><Plus size={16} />New episode</button></div> : (
        <div className="cards" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {eps.map((e) => { const cover = (e.data.scenes || []).flatMap((s) => s.shots).find((f) => f.image)?.image; return (
            <div key={e.id} className="ecard" onClick={() => nav('anime', e.id)}>
              <div className="art wide">{cover ? <img src={assetUrl(cover)} alt="" /> : <Clapperboard size={30} />}</div>
              <div className="meta"><span>Episode {e.data.number}</span><b>{e.name}</b><div className="row" style={{ marginTop: 6 }}><span className="chip">{e.data.status || 'Idea'}</span><span className="small mute">{(e.data.scenes || []).length} scenes · {fmt(len(e))}</span>{e.data.adapts?.length > 0 && <span className="chip vi">Ch {e.data.adapts.map((a) => chs.find((c) => c.id === a)?.data.number).filter(Boolean).join(', ')}</span>}</div></div>
            </div>); })}
        </div>
      )}
    </div>
  );
}

function EpisodeEditor({ id }) {
  const { ents, update, nav, remove, byType, toast } = useStudio();
  const e = ents[id];
  const [si, setSi] = useState(0);
  const [fi, setFi] = useState(0);
  const [ai, setAi] = useState(false);
  const [play, setPlay] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!e) return null;
  const scenes = e.data.scenes || [];
  const scene = scenes[Math.min(si, scenes.length - 1)];
  const shot = scene?.shots?.[fi];
  const setData = (fn) => update(id, (cur) => ({ ...cur, data: fn(cur.data) }));
  const setScenes = (fn) => setData((d) => ({ ...d, scenes: fn(d.scenes || []) }));
  const setScene = (patch) => setScenes((ss) => ss.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  const setShot = (f) => setScenes((ss) => ss.map((s, i) => (i === si ? { ...s, shots: s.shots.map((x, j) => (j === fi ? f : x)) } : s)));
  const addScene = () => { setScenes((ss) => [...ss, { id: uid(), summary: '', shots: [blankShot()] }]); setSi(scenes.length); setFi(0); };
  const chs = byType.chapter || [];

  return (
    <div className="split" style={{ height: '100%' }}>
      <div className="side">
        <button className="btn ghost sm" onClick={() => nav('anime')}><ChevronLeft size={14} />Episodes</button>
        <div style={{ margin: '12px 0' }}>
          <div className="small mute">Episode {e.data.number} · {fmt(len(e))}</div>
          <input className="inp bare" style={{ fontWeight: 650, fontSize: 16 }} value={e.name} onChange={(ev) => update(id, { name: ev.target.value })} />
          <select className="sel" style={{ marginTop: 6 }} value={e.data.status || 'Idea'} onChange={(ev) => setData((d) => ({ ...d, status: ev.target.value }))}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
        <label className="f">Adapts</label>
        <div className="row wrap" style={{ marginBottom: 14 }}>{chs.map((c) => { const on = (e.data.adapts || []).includes(c.id); return <span key={c.id} className={'chip click' + (on ? ' vi' : '')} onClick={() => setData((d) => ({ ...d, adapts: on ? d.adapts.filter((x) => x !== c.id) : [...(d.adapts || []), c.id] }))}>Ch {c.data.number}</span>; })}{!chs.length && <span className="small mute">Anime original</span>}</div>
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Scenes</b><button className="btn sm icon" onClick={addScene}><Plus size={14} /></button></div>
        <div className="tree">{scenes.map((s, i) => <div key={s.id} className={'node' + (i === si ? ' on' : '')} onClick={() => { setSi(i); setFi(0); }}><span className="mute small">{i + 1}</span><span className="sp" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.summary || ents[s.location]?.name || 'Scene'}</span><span className="mute small">{s.shots.length}</span></div>)}</div>
        <div style={{ height: 20 }} />
        <button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete episode</button>
      </div>

      <div className="stage" style={{ alignItems: 'stretch' }}>
        <AutoText className="ta" value={e.data.synopsis} onChange={(v) => setData((d) => ({ ...d, synopsis: v }))} placeholder="Episode synopsis" />
        <div className="row">
          <button className="btn sm ai-btn" onClick={() => setAi(true)}><Wand2 size={14} />{e.data.adapts?.length ? 'Adapt with AI' : 'Break down with AI'}</button>
          <span className="sp" />
          {scenes.some((s) => s.shots.some((f) => f.image)) && <button className="btn sm" onClick={() => setPlay(true)}><Play size={14} />Animatic</button>}
          <button className="btn sm" onClick={() => { exportScript(e, ents); toast('Script copied'); }}><Copy size={14} />Copy script</button>
        </div>
        {!scene ? <div className="empty"><h3>No scenes yet</h3><p>Add a scene or let AI break down the synopsis.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={addScene}><Plus size={15} />Add scene</button><button className="btn pri" onClick={() => setAi(true)}><Sparkles size={15} />Break down with AI</button></div></div> : (
          <div className="scene">
            <div className="fluid" style={{ marginBottom: 12 }}>
              <div style={{ gridColumn: '1/-1' }}><label className="f">Scene</label><input className="inp" value={scene.summary || ''} onChange={(ev) => setScene({ summary: ev.target.value })} placeholder="What this scene is about" /></div>
              <div><label className="f">Time</label><input className="inp" value={scene.time || ''} onChange={(ev) => setScene({ time: ev.target.value })} placeholder="Night" /></div>
              <div><label className="f">Mood</label><input className="inp" value={scene.mood || ''} onChange={(ev) => setScene({ mood: ev.target.value })} placeholder="Ominous" /></div>
            </div>
            <div style={{ marginBottom: 14 }}><label className="f">Location</label><RefField type="location" value={scene.location} onChange={(v) => setScene({ location: v })} /></div>
            <div className="shots">
              {scene.shots.map((f, j) => (
                <div key={f.id} className={'shot' + (j === fi ? ' on' : '')} onClick={() => setFi(j)}>
                  <div className="art">{f.image ? <img src={assetUrl(f.image)} alt="" /> : <Clapperboard size={20} />}<span className="chip" style={{ position: 'absolute', right: 6, bottom: 6, background: '#000a', color: '#fff', borderColor: 'transparent' }}>{f.duration || 3}s</span></div>
                  <div className="meta"><b>{j + 1}. {f.shot || 'Shot'}</b><div className="dim" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.action || '—'}</div></div>
                </div>
              ))}
              <div className="shot" style={{ display: 'grid', placeItems: 'center', borderStyle: 'dashed', minHeight: 150 }} onClick={() => { setScene({ shots: [...scene.shots, blankShot()] }); setFi(scene.shots.length); }}><span className="dim row"><Plus size={15} />Shot</span></div>
            </div>
            <div className="row" style={{ marginTop: 10 }}><span className="sp" />
              <button className="btn sm ghost danger" onClick={() => { setScene({ shots: scene.shots.filter((_, j) => j !== fi) }); setFi(Math.max(0, fi - 1)); }} disabled={!shot}><Trash2 size={13} />Shot</button>
              <button className="btn sm ghost danger" onClick={() => { setScenes((ss) => ss.filter((_, i) => i !== si)); setSi(Math.max(0, si - 1)); }}><Trash2 size={13} />Scene</button>
            </div>
          </div>
        )}
      </div>

      <div className="insp">
        {shot ? <><div className="row" style={{ marginBottom: 12 }}><b className="sp">Shot {fi + 1}</b><span className="small mute">Scene {si + 1}</span></div>
          <FrameInspector e={e} path={`s${si}.f${fi}`} frame={shot} scene={scene} medium="anime" onChange={setShot} /></> : <p className="dim">Select a shot.</p>}
      </div>
      {ai && <BreakdownAI e={e} onClose={() => setAi(false)} onApply={(ss, mode) => { setScenes((cur) => (mode === 'replace' ? ss : [...cur, ...ss])); setSi(0); setFi(0); }} />}
      {play && <Animatic e={e} onClose={() => setPlay(false)} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(id); nav('anime'); }} onClose={() => setConfirm(false)} />}
    </div>
  );
}

function BreakdownAI({ e, onClose, onApply }) {
  const { sid, ents } = useStudio();
  const on = useConnected('text');
  const [note, setNote] = useState('');
  const [busy, run] = useAsync();
  const [res, setRes] = useState(null);
  const has = (e.data.scenes || []).length > 0;
  return (
    <Modal wide title={e.data.adapts?.length ? 'Adapt chapters' : 'Break down episode'} icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={res ? <><button className="btn ghost" onClick={() => setRes(null)}>Back</button>{has && <button className="btn" onClick={() => { onApply(res, 'append'); onClose(); }}>Append</button>}<button className="btn pri" onClick={() => { onApply(res, 'replace'); onClose(); }}>{has ? 'Replace scenes' : 'Use breakdown'}</button></>
        : <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on} onClick={() => run(async () => setRes((await api.post(`/series/${sid}/draft`, { id: e.id, kind: 'scenes', instruction: note })).patch.scenes))}>{busy ? <Spinner /> : <Sparkles size={15} />}Draft</button></>}>
      {!on && <p className="dim">Connect a text model in Settings.</p>}
      {!res ? <AutoText value={note} onChange={setNote} autoFocus placeholder={e.data.adapts?.length ? 'Direction — e.g. expand the dive into a full underwater sequence, add an original scene with Kaito' : 'Direction — e.g. cold open, 3 acts, end on a stinger'} />
        : res.map((s, i) => <div key={s.id} className="item" style={{ padding: 12 }}><b>{i + 1}. {s.summary}</b> <span className="mute small">{ents[s.location]?.name} {s.time}</span>
          {s.shots.map((f, j) => <div key={f.id} className="small" style={{ marginTop: 5 }}><span className="mute">{f.shot} · {f.move} · {f.duration}s</span> {f.action}{(f.dialogue || []).map((d) => <span key={d.id} className="dim"> — {ents[d.speaker]?.name}: “{d.text}”</span>)}</div>)}</div>)}
    </Modal>
  );
}

function Animatic({ e, onClose }) {
  const shots = (e.data.scenes || []).flatMap((s) => s.shots);
  const [i, setI] = useState(0);
  const [on, setOn] = useState(true);
  const audio = useRef();
  useEffect(() => {
    if (!on) return;
    const f = shots[i]; if (!f) return;
    audio.current?.pause();
    const line = (f.dialogue || []).find((d) => d.audio);
    if (line) { audio.current = new Audio(assetUrl(line.audio)); audio.current.play().catch(() => {}); }
    const t = setTimeout(() => (i + 1 < shots.length ? setI(i + 1) : setOn(false)), (f.duration || 3) * 1000);
    return () => clearTimeout(t);
  }, [i, on]);
  useEffect(() => () => audio.current?.pause(), []);
  const f = shots[i] || {};
  return (
    <Modal wide title={`${e.name} — animatic`} onClose={onClose}>
      <div style={{ aspectRatio: '16/9', background: '#000', borderRadius: 12, overflow: 'hidden', position: 'relative', display: 'grid', placeItems: 'center' }}>
        {f.video ? <video src={assetUrl(f.video)} autoPlay muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : f.image ? <img src={assetUrl(f.image)} style={{ width: '100%', height: '100%', objectFit: 'cover', animation: f.move && f.move !== 'Static' ? `kb ${f.duration || 3}s linear` : 'none' }} alt="" /> : <span className="dim">{f.action}</span>}
        {(f.dialogue || [])[0]?.text && <div style={{ position: 'absolute', bottom: 18, left: 0, right: 0, textAlign: 'center', fontSize: 18, color: '#fff', textShadow: '0 2px 6px #000' }}>{f.dialogue[0].text}</div>}
      </div>
      <style>{'@keyframes kb{from{transform:scale(1)}to{transform:scale(1.08)}}'}</style>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn icon" onClick={() => { if (!on && i + 1 >= shots.length) setI(0); setOn(!on); }}>{on ? <Pause size={16} /> : <Play size={16} />}</button>
        <input type="range" min="0" max={shots.length - 1} value={i} onChange={(ev) => setI(+ev.target.value)} style={{ flex: 1 }} />
        <span className="small mute">{i + 1}/{shots.length}</span>
      </div>
    </Modal>
  );
}

function exportScript(e, ents) {
  const out = [`EPISODE ${e.data.number}: ${e.name.toUpperCase()}`, ''];
  (e.data.scenes || []).forEach((s, i) => {
    out.push(`${i + 1}. ${(ents[s.location]?.name || 'LOCATION').toUpperCase()} — ${(s.time || '').toUpperCase()}`, s.summary || '', '');
    s.shots.forEach((f) => { out.push(`  [${[f.shot, f.angle, f.move].filter(Boolean).join(', ')} · ${f.duration || 3}s] ${f.action || ''}`); (f.dialogue || []).forEach((d) => out.push(`      ${(ents[d.speaker]?.name || '').toUpperCase()}${d.direction ? ` (${d.direction})` : ''}: ${d.text}`)); });
    out.push('');
  });
  navigator.clipboard.writeText(out.join('\n'));
}
