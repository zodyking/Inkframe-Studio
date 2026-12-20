import { useEffect, useRef, useState } from 'react';
import { Plus, Clapperboard, Sparkles, Trash2, Play, Wand2, BookOpen, Check, Copy, Star } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Modal, Spinner, useAsync, Confirm } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import { FrameInspector } from './Frame.jsx';
import { StageChip } from './Manga.jsx';
import { useStage, PipelineHeader, ScriptStage, ProductionStage, DeliveryStage, StaleBanner, AiDraft, mergeDraft, Screening } from './Pipeline.jsx';
import { approve, builtFrom, fitDurations, timeline } from '@shared/director.js';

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
              <div className="meta"><span>Episode {e.data.number}</span><b>{e.name}</b><div className="row" style={{ marginTop: 6 }}><StageChip e={e} /><span className="small mute">{(e.data.scenes || []).length} scenes · {fmt(len(e))}</span>{e.data.adapts?.length > 0 && <span className="chip vi">Ch {e.data.adapts.map((a) => chs.find((c) => c.id === a)?.data.number).filter(Boolean).join(', ')}</span>}</div></div>
            </div>); })}
        </div>
      )}
    </div>
  );
}

function EpisodeEditor({ id }) {
  const { ents, nav } = useStudio();
  const e = ents[id];
  if (!e) return null;
  return <EpisodeStages e={e} back={() => nav('anime')} />;
}

function EpisodeStages({ e, back }) {
  const [stage, setStage, state] = useStage(e);
  return (
    <div className="prod">
      <PipelineHeader e={e} medium="anime" stage={stage} setStage={setStage} state={state} back={back} />
      {stage === 'script' ? <ScriptStage e={e} medium="anime" state={state} onNext={() => setStage('board')} />
        : stage === 'production' ? <ProductionStage e={e} medium="anime" />
        : stage === 'delivery' ? <DeliveryStage e={e} medium="anime" />
        : <ShotList id={e.id} state={state} onNext={() => setStage('production')} />}
    </div>
  );
}

function ShotList({ id, state, onNext }) {
  const { ents, update, nav, remove, byType, toast } = useStudio();
  const e = ents[id];
  const [si, setSi] = useState(0);
  const [fi, setFi] = useState(0);
  const [ai, setAi] = useState(null);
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
  const hasScript = (e.data.script?.scenes || []).length > 0;
  const st = state.board.status;

  return (
    <div className="split">
      <div className="side">
        <div className="small mute" style={{ marginBottom: 10 }}>{fmt(len(e))} runtime</div>
        <label className="f">Adapts</label>
        <div className="row wrap" style={{ marginBottom: 14 }}>{chs.map((c) => { const on = (e.data.adapts || []).includes(c.id); return <span key={c.id} className={'chip click' + (on ? ' vi' : '')} onClick={() => setData((d) => ({ ...d, adapts: on ? d.adapts.filter((x) => x !== c.id) : [...(d.adapts || []), c.id] }))}>Ch {c.data.number}</span>; })}{!chs.length && <span className="small mute">Anime original</span>}</div>
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Scenes</b><button className="btn sm icon" onClick={addScene}><Plus size={14} /></button></div>
        <div className="tree">{scenes.map((s, i) => <div key={s.id} className={'node' + (i === si ? ' on' : '')} onClick={() => { setSi(i); setFi(0); }}><span className="mute small">{i + 1}</span><span className="sp" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.summary || ents[s.location]?.name || 'Scene'}</span><span className="mute small">{s.shots.length}</span></div>)}</div>
        <div style={{ height: 20 }} />
        <button className="btn sm ghost danger" onClick={() => setConfirm(true)}><Trash2 size={13} />Delete episode</button>
      </div>

      <div className="stage" style={{ alignItems: 'stretch' }}>
        {st === 'stale' && <StaleBanner e={e} medium="anime" onRebuild={() => setAi({ revise: true, initial: 'Update the shots to match the current script.' })} />}
        <div className="row wrap">
          <button className="btn sm ai-btn" onClick={() => setAi(scenes.length ? { revise: true } : {})}><Wand2 size={14} />{scenes.length ? 'Revise with AI' : hasScript ? 'Shot list from script' : e.data.adapts?.length ? 'Adapt with AI' : 'Break down with AI'}</button>
          {scene && <button className="btn sm ai-btn" onClick={() => setAi({ scope: Math.min(si, scenes.length - 1) })}><Wand2 size={14} />Redo scene</button>}
          <span className="sp" />
          {scenes.some((s) => s.shots.some((f) => f.image)) && <button className="btn sm" onClick={() => setPlay(true)}><Play size={14} />Animatic</button>}
          <button className="btn sm" onClick={() => { exportScript(e, ents); toast('Shot list copied'); }}><Copy size={14} /></button>
          {scenes.length > 0 && <button className="btn sm pri" onClick={() => { setData((d) => ({ ...d, stages: approve({ ...e, data: d }, 'board') })); if (st === 'approved') onNext(); else toast('Storyboard approved'); }}><Check size={14} />{st === 'approved' ? 'Production' : 'Approve'}</button>}
        </div>
        {!scene ? <div className="empty"><h3>No scenes yet</h3><p>Add a scene or let AI break down the synopsis.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={addScene}><Plus size={15} />Add scene</button><button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />{hasScript ? 'Shot list from script' : 'Break down with AI'}</button></div></div> : (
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
      {ai && <AiDraft e={e} kind="scenes" {...ai} onClose={() => setAi(null)} onApply={(res) => {
        setData((d) => { const next = { ...d, scenes: fitDurations(mergeDraft(d.scenes || [], res, ai.scope)) }; return { ...next, stages: Number.isInteger(ai.scope) ? next.stages : builtFrom({ ...e, data: next }) }; });
        if (!Number.isInteger(ai.scope)) { setSi(0); setFi(0); }
      }} />}
      {play && <Screening e={e} tl={timeline(e)} onClose={() => setPlay(false)} />}
      {confirm && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(id); nav('anime'); }} onClose={() => setConfirm(false)} />}
    </div>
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
