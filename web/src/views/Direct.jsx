// Direct: set up every shot by eye. The viewfinder shows the real cast through the real lens, the floor plan
// places people, camera and light, and the strip below shows how each shot follows from the one before.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play, Square, Plus, Link2, Scissors, Copy, Trash2, Undo2, Redo2, Sparkles, Film, Upload, Wand2, AlertTriangle, ChevronLeft, ChevronRight, Aperture, Video, SunMedium,
  MessageSquareText, PenLine, MapPin, RotateCcw, Check, Layers, Recycle,
} from 'lucide-react';
import { SHOT_TYPES, ANGLES, MOVES } from '@shared/schema.js';
import { SETUPS, SEQUENCES, cameraFor, LENSES, FOCUS, SPEEDS, LIGHTS, EFFECTS, applySetup, sequenceShots, setupOf, moveOf, lensOf } from '@shared/stage.js';
import { settle, stateAt, peopleIn, plateOf, setKey, checkCut, shotPrompt } from '@shared/continuity.js';
import { formatOf } from '@shared/schema.js';
import { clipLines, stageState } from '@shared/director.js';
import { usd } from '@shared/budget.js';
import { lookAway, stockOf, fromStock } from '@shared/thrift.js';
import { addReel, reelSet } from '@shared/takes.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { useCut, typing, lastShot } from '../lib/cut.js';
import { api, assetUrl } from '../lib/api.js';
import { angleName, stepSize } from '../lib/stage.js';
import { SetCanvas, FloorPlan, Tile, useDark } from '../ui/Set.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { AutoText, Menu, Modal, useMenu, Spinner } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import { DraftSlot } from '../ui/Draft.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import { StepBar } from '../ui/Flow.jsx';
import Assistant from '../ui/Assistant.jsx';
import { CastEditor, DialogueEditor } from './Frame.jsx';
import { StaleBanner } from './Pipeline.jsx';
import { useEstimate } from './Plan.jsx';
import './editor.css';
import './direct.css';

const FEELS = ['Quiet talk', 'Tense', 'Emotional', 'Comedy', 'Chase', 'Duel', 'Big reveal', 'Horror'];
const TIMES = ['Dawn', 'Day', 'Dusk', 'Night'];
const TABS = [['setup', 'Set-ups', Layers], ['camera', 'Camera', Aperture], ['light', 'Light', SunMedium], ['action', 'Action', PenLine]];

export default function Direct({ e }) {
  const { ents, series, assistant, setAssistant, nav, saved, sid, toast } = useStudio();
  const { run, hist } = useCut(e), q = useJobs(), { dark } = useDark();
  const scenes = e.data.scenes || [];
  const [pick, setPick] = useState(() => lastShot.get(e.id));
  const [tab, setTab] = useState('setup');
  const all = scenes.flatMap((s, si) => (s.shots || []).map((f, fi) => ({ s, si, f, fi })));
  const cur = all.find((x) => x.f.id === pick) || all[0];
  const select = (id) => { setPick(id); lastShot.set(e.id, id); };
  const { s: scene, si, f, fi } = cur || {};
  const issues = useMemo(() => checkCut(e, ents), [e, ents]);
  const setAi = (x) => q.ask({ kind: 'draft', args: { id: e.id, kind: 'scenes', ...x } });

  const step = (by) => { const i = all.indexOf(cur), n = all[i + by]; if (n) select(n.f.id); };
  const keys = useRef(); keys.current = { step, hist };
  useEffect(() => {
    const k = (ev) => {
      if (typing(document.activeElement) || document.querySelector('.modal, .menu')) return;
      const mod = ev.ctrlKey || ev.metaKey;
      if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); (ev.shiftKey ? keys.current.hist.redo : keys.current.hist.undo)(); }
      else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); keys.current.hist.redo(); }
      else if (!mod && ev.key === 'ArrowLeft') { ev.preventDefault(); keys.current.step(-1); }
      else if (!mod && ev.key === 'ArrowRight') { ev.preventDefault(); keys.current.step(1); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const director = useMemo(() => ({ playhead: () => 0, selection: () => (cur ? `shot ${cur.f.id}` : ''), onEditor: (ev) => { if (ev.select && all.some((x) => x.f.id === ev.select)) select(ev.select); } }), [cur, all]);
  const [canUndo, canRedo] = hist.can();
  const bar = (
    <StepBar e={e} stage="board" go={(s) => nav(s.view, e.id, s.sub)}>
      <button className="btn sm ghost icon" onClick={hist.undo} disabled={!canUndo} title="Undo (Ctrl Z)"><Undo2 size={15} /></button>
      <button className="btn sm ghost icon" onClick={hist.redo} disabled={!canRedo} title="Redo (Ctrl Shift Z)"><Redo2 size={15} /></button>
    </StepBar>);
  if (!cur) return (
    <div className="prod dr">{bar}
      <div className="empty" style={{ margin: 'auto' }}>
        <div className="ico"><Video size={28} /></div><h3>Set up your first shot</h3>
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={() => select(run([{ op: 'add_scene' }]))}><Plus size={15} />Add scene</button>
          <button className="btn" onClick={() => nav('anime', e.id, 'production')}><Film size={15} />Make the whole episode</button>
          <DraftSlot slot={`doc:${e.id}:scenes`}><button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />{(e.data.script?.scenes || []).length ? 'Direct the script' : 'Direct with AI'}</button></DraftSlot>
        </div>
      </div>
    </div>);

  const whole = settle(e, scene, f), people = peopleIn(ents, whole), plate = plateOf(e, scene) || ents[whole.location]?.data.images?.[0]?.asset;
  const model = { f: whole, people, ents, plate, dark };
  const set = (patch) => run([{ op: 'set_shot', shot: f.id, set: patch }]);
  const setScene = (patch) => run([{ op: 'set_scene', scene: si, set: patch }]);
  const mark = (id, m) => set({ marks: { ...(f.marks || {}), [id]: m } });
  const mine = issues.filter((x) => x.id === f.id);
  const fix = async (x) => {
    if (x.fix?.ops) return run(x.fix.ops);
    if (x.fix?.design) return nav('characters', x.fix.design, 'look');
    if (x.fix) { await saved(e.id); q.run(x.fix === 'reshoot' ? 'video' : 'image', { id: e.id, frame: `s${x.scene}.f${scenes[x.scene].shots.findIndex((y) => y.id === x.id)}`, frameId: x.id }).catch((err) => !err.cancelled && toast(err.message, 'error')); }
  };
  const stale = stageState(e).board.status === 'stale';

  return (
    <div className="prod dr">{bar}
      <div className="dr-grid">
        <section className="dr-main">
          {stale && <StaleBanner e={e} medium="anime" onRebuild={() => setAi({ revise: true, instruction: 'Update the shots to match the current script.' })} />}
          <Stage key={f.id} e={e} scene={scene} si={si} f={f} fi={fi} model={model} set={set} setScene={setScene} mark={mark} step={step} issues={mine} fix={fix} run={run} />
        </section>
        <aside className="dr-dock">
          <div className="ed-tabs" role="tablist">
            {TABS.map(([k, label, Icon]) => <button key={k} role="tab" aria-selected={!assistant && tab === k} className={!assistant && tab === k ? 'on' : ''} onClick={() => { setTab(k); setAssistant(false); }}><Icon size={14} />{label}</button>)}
            <button role="tab" aria-selected={assistant} className={assistant ? 'on' : ''} onClick={() => setAssistant(true)} title="Director chat" aria-label="Director chat"><MessageSquareText size={15} /></button>
          </div>
          {assistant ? <Assistant director={director} /> : <div className="ed-pane pad">
            {tab === 'setup' && <Setups f={f} model={model} set={set} insert={(seq) => { const cast = sceneCast(scene); const id = run(sequenceShots(seq, cast, (x) => ents[x]?.name || '').reverse().map((x) => ({ op: 'add_shot', after: f.id, set: x }))); if (id) select(id); }} />}
            {tab === 'camera' && <Camera f={f} model={model} set={set} />}
            {tab === 'light' && <Light e={e} scene={scene} f={f} model={model} set={set} setScene={setScene} />}
            {tab === 'action' && <Action e={e} scene={scene} f={f} set={set} run={run} series={series} />}
          </div>}
        </aside>
        <Strip e={e} cur={cur} select={select} run={run} issues={issues} ents={ents} dark={dark} setAi={setAi} />
      </div>
    </div>
  );
}
const sceneCast = (s) => [...new Map((s.shots || []).flatMap((x) => x.cast || []).map((c) => [c.id, { id: c.id }])).values()];

// ---------- Viewfinder and floor plan ----------
function Stage({ e, scene, si, f, fi, model, set, setScene, mark, step, issues, fix, run }) {
  const { ents, saved, toast, sid } = useStudio();
  const canImg = useConnected('image'), canVid = useConnected('video'), q = useJobs(), est = useEstimate(e);
  const [view, setView] = useState(f.video ? 'clip' : f.image ? 'picture' : 'setup');
  const [playing, setPlaying] = useState(false);
  const last = useRef(), inp = useRef(), box = useRef();
  // New art shows itself; touching the set-up brings the set back.
  const had = useRef([f.image, f.video]);
  useEffect(() => { const [i, v] = had.current; had.current = [f.image, f.video]; if (f.video && f.video !== v) setView('clip'); else if (f.image && f.image !== i) setView('picture'); }, [f.image, f.video]);
  const setSig = JSON.stringify([f.shot, f.angle, f.lens, f.view, f.marks, f.on, f.depth, f.light, f.move, f.fx, scene.sun, scene.light]), was = useRef(setSig);
  useEffect(() => { if (was.current !== setSig) { was.current = setSig; setView('setup'); } }, [setSig]);
  // Mouse wheel steps the framing closer or wider.
  const wheel = useRef(); wheel.current = (by) => set({ shot: stepSize(f.shot, by) });
  useEffect(() => { const el = box.current; let acc = 0; const on = (ev) => { if (el.dataset.view !== 'setup') return; ev.preventDefault(); acc += ev.deltaY; if (Math.abs(acc) > 60) { wheel.current(acc < 0 ? 1 : -1); acc = 0; } }; el.addEventListener('wheel', on, { passive: false }); return () => el.removeEventListener('wheel', on); }, []);

  const grab = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect(), d = last.current; if (!d || ev.button) return;
    const x = (ev.clientX - r.left) * d.k, y = (ev.clientY - r.top) * d.k, hit = [...d.boxes].reverse().find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    const from = [ev.clientX, ev.clientY], c0 = cameraFor(model.f, model.people), p0 = hit && model.people.find((p) => p.id === hit.id), scale = hit && hit.s / d.k, a = (c0.az * Math.PI) / 180;
    let moved = false;
    const mv = (m) => {
      const dx = m.clientX - from[0], dy = m.clientY - from[1]; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; setPlaying(false);
      if (hit) { // Along the floor: sideways with the pointer, up is further away.
        const sx = dx / scale, sz = (dy / scale) * 2.2, lim = (v) => Math.round(Math.max(-4, Math.min(4, v)) * 20) / 20;
        mark(hit.id, { x: lim(p0.x + Math.cos(a) * sx + Math.sin(a) * sz), z: lim(p0.z - Math.sin(a) * sx + Math.cos(a) * sz), face: p0.face });
      } else {
        const el = Math.round(Math.max(-70, Math.min(85, c0.el + dy * 0.3))), az = Math.round(((((c0.az - dx * 0.4) + 180) % 360) + 360) % 360 - 180);
        set({ view: { ...(f.view || {}), az, el }, ...(f.angle === 'Dutch' ? {} : { angle: angleName(el) }) });
      }
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved && hit && model.people.length > 1) set({ on: f.on === hit.id ? undefined : hit.id }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const path = `s${si}.f${fi}`, live = q.find('image', e.id, { frameId: f.id }) || q.find('video', e.id, { frameId: f.id });
  const make = async (kind) => { try { await saved(e.id); await q.run(kind, { id: e.id, frame: path, frameId: f.id, prompt: kind === 'image' ? f.prompt || undefined : undefined }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } };
  const put = async (file) => { try { const a = await api.upload(sid, file); set(file.type.startsWith('video') ? { reels: addReel(f, { video: a.id }), video: a.id, seek: undefined, spoken: undefined, filmed: undefined } : { image: a.id, drawn: undefined, by: undefined, takes: [...(f.takes || []), a.id] }); } catch (err) { toast(err.message, 'error'); } };
  const words = [f.shot || 'Medium', f.angle || 'Eye level', `${lensOf(f.lens).mm}mm`, moveOf(f.move).id].join(' · ');
  const placed = f.view || f.marks;
  return (
    <div className="stg">
      <div className="st-view">
        <div className="st-box" ref={box} data-view={view}>
          {view === 'setup' && <SetCanvas className="st-cv" model={{ ...model, sel: f.on }} playing={playing} loop={Math.max(1200, (+f.duration || 3) * 1000)} onDraw={(d) => { if (!playing) last.current = d; }} onPointerDown={grab} aria-label="Viewfinder" />}
          {view === 'picture' && (f.image ? <img src={assetUrl(f.image)} alt="" /> : <div className="st-none">No picture yet</div>)}
          {view === 'clip' && (f.video ? <video key={f.video} src={assetUrl(f.video)} controls autoPlay loop muted={!f.spoken} /> : <div className="st-none">No clip yet</div>)}
          {live && <div className="busy col"><Spinner /><JobBar job={live} /></div>}
          <button className="st-arrow l" onClick={() => step(-1)} aria-label="Previous shot"><ChevronLeft size={20} /></button>
          <button className="st-arrow r" onClick={() => step(1)} aria-label="Next shot"><ChevronRight size={20} /></button>
        </div>
        <div className="st-bar">
          <button className="btn icon play" onClick={() => { setView('setup'); setPlaying(!playing || view !== 'setup'); }} title={playing ? 'Stop' : 'Preview the move'} aria-label={playing ? 'Stop' : 'Preview the move'}>{playing && view === 'setup' ? <Square size={15} /> : <Play size={17} />}</button>
          <div className="seg sm">{[['setup', 'Set-up'], ['picture', 'Picture'], ['clip', 'Clip']].map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
          <span className="st-words ell" title={words}>{words}</span>
          {view === 'clip' && f.reels?.length > 1 && <div className="seg sm" role="group" aria-label="Takes">{f.reels.map((r, i) => <button key={r.video} className={f.video === r.video ? 'on' : ''} title={`Take ${i + 1}`} onClick={() => set(reelSet(r))}>{i + 1}</button>)}</div>}
          {view !== 'clip' && f.takes?.length > 1 && <div className="st-takes">{f.takes.slice(-4).map((t, i) => <img key={t} src={assetUrl(t)} alt={`Take ${i + 1}`} className={f.image === t ? 'on' : ''} onClick={() => { set({ image: t, ...(t === f.image ? {} : { drawn: undefined }) }); setView('picture'); }} />)}</div>}
          <input ref={inp} type="file" accept="image/*,video/*" hidden onChange={(ev) => { if (ev.target.files[0]) put(ev.target.files[0]); ev.target.value = ''; }} />
          <button className="btn sm icon ghost" onClick={() => inp.current.click()} title="Upload a picture or clip" aria-label="Upload a picture or clip"><Upload size={15} /></button>
          {canImg && <button className="btn sm ai-btn" disabled={!!live} onClick={() => make('image')}><Sparkles size={14} />{f.image ? 'Redraw' : 'Draw'}{est?.one ? ` · ${usd(est.one)}` : ''}</button>}
          {canVid && f.image && <button className="btn sm ai-btn" disabled={!!live} onClick={() => make('video')}><Film size={14} />{f.video ? 'Reshoot' : 'Animate'}</button>}
        </div>
        {issues.map((x) => <div key={x.kind} className="st-issue"><AlertTriangle size={14} /><span className="sp">{x.text}</span>{x.ok && <button className="btn ghost sm" onClick={() => run(x.ok)}>Looks fine</button>}{x.fix && <button className="btn sm" onClick={() => fix(x)}>{FIX[x.kind] || 'Fix'}</button>}</div>)}
      </div>
      <div className="st-plan">
        <div className="row"><b className="sp">Floor plan</b>{placed && <button className="btn ghost sm icon" title="Reset positions" aria-label="Reset positions" onClick={() => set({ view: undefined, marks: undefined })}><RotateCcw size={13} /></button>}</div>
        <FloorPlan f={model.f} people={model.people} ents={ents} sun={scene.sun} onMark={mark} onView={(v) => set({ view: { ...(f.view || {}), ...v } })} onSun={(sun) => setScene({ sun })} onPick={(id) => set({ on: f.on === id ? undefined : id })} />
        {model.people.length > 1 && <div><label className="f">Camera on</label><div className="row wrap" style={{ gap: 5 }}>
          {model.people.map((p) => <button key={p.id} className={'chip click' + (f.on === p.id ? ' acc' : '')} onClick={() => set({ on: f.on === p.id ? undefined : p.id })}>{ents[p.id].name.split(' ')[0]}</button>)}
          <button className={'chip click' + (f.on === 'all' ? ' acc' : '')} onClick={() => set({ on: f.on === 'all' ? undefined : 'all' })}>Everyone</button></div></div>}
      </div>
    </div>
  );
}
export const FIX = { stale: 'Redraw', maker: 'Redraw', reshoot: 'Reshoot', line: 'Switch sides', jump: 'Run on', prompt: 'Use set-up', art: 'Design', picture: 'Redraw', clip: 'Reshoot', voices: 'One shot each', long: 'Split', small: 'Move closer', open: 'Add opening', react: 'Show listener' };

// ---------- Dock ----------
function Setups({ f, model, set, insert }) {
  const ids = model.people.map((p) => p.id);
  const isOn = (s) => Object.entries(applySetup(s, ids)).every(([k, v]) => k === 'on' || JSON.stringify(f[k] ?? undefined) === JSON.stringify(v));
  return (
    <div className="col" style={{ gap: 18 }}>
      {['Simple', 'Drama', 'Epic'].map((g) => <div key={g}><h4 className="dk-h">{g}</h4><div className="tiles">
        {SETUPS.filter((s) => s.group === g).map((s) => { const p = clean(applySetup(s, ids.length ? ids : ['stand-in-1', 'stand-in-2'])); return <Tile key={s.id} label={s.id} on={isOn(s)} model={model} set={{ view: undefined, fx: undefined, light: model.f.light, ...p }} onClick={() => set(applySetup(s, ids))} />; })}
      </div></div>)}
      <div><h4 className="dk-h">Sequences</h4><div className="col" style={{ gap: 8 }}>
        {SEQUENCES.map((s) => <button key={s.id} className="seq" onClick={() => insert(s)}><span className="sp"><b>{s.id}</b><small>{s.beats.map((b) => setupOf(b[0]).id).join(', ')}</small></span><span className="seq-n"><Plus size={13} />{s.note}</span></button>)}
      </div></div>
    </div>
  );
}
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

function Camera({ f, model, set }) {
  const roll = f.view?.roll ?? (f.angle === 'Dutch' ? 14 : 0);
  return (
    <div className="col" style={{ gap: 18 }}>
      <div><h4 className="dk-h">Framing</h4><div className="tiles">{SHOT_TYPES.map((s) => <Tile key={s} label={s} on={(f.shot || 'Medium') === s} model={model} set={{ shot: s, move: 'Static' }} onClick={() => set({ shot: s })} />)}</div></div>
      <div><h4 className="dk-h">Angle</h4><div className="tiles">{ANGLES.map((a) => { const v = f.view && { ...f.view, el: undefined, roll: undefined }; return <Tile key={a} label={a} on={(f.angle || 'Eye level') === a} model={model} set={{ angle: a, view: v, move: 'Static' }} onClick={() => set({ angle: a, view: v && clean(v).az != null ? clean(v) : undefined })} />; })}</div></div>
      <div><h4 className="dk-h">Lens</h4><div className="tiles">{LENSES.map((l) => <Tile key={l.mm} label={`${l.mm}mm ${l.label.toLowerCase()}`} on={(f.lens || 35) === l.mm} model={model} set={{ lens: l.mm, move: 'Static' }} onClick={() => set({ lens: l.mm })} />)}</div></div>
      <div><h4 className="dk-h">Movement</h4><div className="tiles">{MOVES.map((m) => <Tile key={m} label={m} on={moveOf(f.move).id === m} model={model} set={{ move: m }} onClick={() => set({ move: m, ...(moveOf(m).bold ? { key: true } : {}) })} />)}</div></div>
      <div><h4 className="dk-h">Speed</h4><div className="seg sm wrap">{SPEEDS.map((s) => <button key={s.id} className={(f.speed || 'normal') === s.id ? 'on' : ''} onClick={() => set({ speed: s.id === 'normal' ? undefined : s.id })}>{s.label}</button>)}</div></div>
      <div><h4 className="dk-h">Focus</h4><div className="seg sm wrap"><button className={!f.depth ? 'on' : ''} onClick={() => set({ depth: undefined })}>Auto</button>{FOCUS.map((s) => <button key={s.id} className={f.depth === s.id ? 'on' : ''} onClick={() => set({ depth: s.id })}>{s.label}</button>)}</div></div>
      <div><h4 className="dk-h">Horizon {roll ? `${Math.round(roll)}°` : 'level'}</h4><input type="range" min="-35" max="35" value={roll} aria-label="Horizon tilt" onChange={(ev) => set({ view: { ...(f.view || {}), roll: +ev.target.value } })} style={{ width: '100%' }} /></div>
    </div>
  );
}

function Light({ e, scene, f, model, set, setScene }) {
  const { ents, saved, toast } = useStudio(), q = useJobs(), canImg = useConnected('image');
  const own = plateOf(e, scene), shared = (e.data.scenes || []).filter((s) => scene.location && setKey(s) === setKey(scene)).length;
  const live = q.find('plate', e.id);
  const draw = async () => { try { await saved(e.id); await q.run('plate', { id: e.id, scene: scene.id }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } };
  const fx = f.fx || [];
  return (
    <div className="col" style={{ gap: 18 }}>
      <div><h4 className="dk-h">The set</h4>
        <div className="set-card">{own ? <img src={assetUrl(own)} alt="" /> : <span><MapPin size={18} />{ents[scene.location]?.name || 'No location'}</span>}{live && <div className="busy"><Spinner /></div>}</div>
        <div className="row" style={{ marginTop: 8 }}><span className="small mute sp">{shared > 1 ? `Shared by ${shared} scenes` : ''}</span>{canImg && scene.location && scene.id && <button className="btn sm ai-btn" disabled={!!live} onClick={draw}><Sparkles size={13} />{own ? 'Redraw set' : 'Draw set'}</button>}</div>
        <div style={{ marginTop: 8 }}><RefField type="location" value={scene.location} onChange={(v) => setScene({ location: v, plate: undefined })} /></div>
      </div>
      <div><h4 className="dk-h">Time</h4><div className="row wrap" style={{ gap: 6 }}>{TIMES.map((x) => <button key={x} className={'chip click' + (scene.time === x ? ' acc' : '')} onClick={() => setScene({ time: scene.time === x ? '' : x, plate: undefined })}>{x}</button>)}<input className="inp" style={{ width: 110, height: 30 }} value={TIMES.includes(scene.time) ? '' : scene.time || ''} placeholder="Other" aria-label="Time" onChange={(ev) => setScene({ time: ev.target.value, plate: undefined })} /></div></div>
      <div><h4 className="dk-h">Scene light</h4><div className="tiles">{LIGHTS.map((l) => <Tile key={l.id} label={l.id} on={scene.light === l.id} model={model} set={{ light: l.id, move: 'Static' }} onClick={() => setScene({ light: scene.light === l.id ? undefined : l.id, plate: undefined })} />)}</div></div>
      <div><h4 className="dk-h">This shot only</h4><select className="sel" value={f.light || ''} aria-label="Light for this shot" onChange={(ev) => set({ light: ev.target.value || undefined })}><option value="">Same as the scene</option>{LIGHTS.map((l) => <option key={l.id}>{l.id}</option>)}</select></div>
      <div><h4 className="dk-h">Effects</h4><div className="tiles">{EFFECTS.map((x) => <Tile key={x.id} label={x.id} on={fx.includes(x.id)} model={model} set={{ fx: [x.id], move: 'Static', shot: 'Full', angle: 'Eye level', view: undefined, depth: undefined }} at={0.35} onClick={() => set({ fx: fx.includes(x.id) ? fx.filter((y) => y !== x.id) : [...fx, x.id] })} />)}</div></div>
      <div><h4 className="dk-h">Mood</h4><input className="inp" value={scene.mood || ''} placeholder="Tense" aria-label="Mood" onChange={(ev) => setScene({ mood: ev.target.value })} /></div>
    </div>
  );
}

function Action({ e, scene, f, set, run, series }) {
  const { ents, toast } = useStudio(), [open, setOpen] = useState(!!f.prompt);
  const prompt = useMemo(() => (open ? shotPrompt(ents, { series, e, scene, frame: f }) : ''), [open, ents, series, e, scene, f]);
  const fmt = formatOf('anime', e.data.format), talks = clipLines(e, f, { retake: true }).length > 0, speaks = (f.dialogue || []).some((d) => d.speaker && d.text);
  const before = stateAt(e, scene, f);
  const away = () => { const { shot, angle, lens, on, view, cast } = lookAway(scene, f); return { off: true, shot, angle, lens, on, view, cast }; };
  return (
    <div className="col" style={{ gap: 16 }}>
      <div><label className="f">What happens</label><SmartText value={f.action || ''} onChange={(v) => set({ action: v })} placeholder="She draws her sword" /></div>
      <div><label className="f">What it leaves behind</label><SmartText value={f.leaves || ''} onChange={(v) => set({ leaves: v || undefined })} placeholder={before.now || 'Window smashed, glass on the floor'} /></div>
      <div className="grid2" style={{ gridTemplateColumns: '90px 1fr', gap: 10, alignItems: 'end' }}>
        <div><label className="f">Seconds</label><input className="inp" type="number" min="0.25" step="0.25" value={f.duration ?? 3} onChange={(ev) => set({ duration: +ev.target.value })} /></div>
        {fmt.picture === 'key' && <label className="row small" style={{ gap: 8, height: 38, cursor: 'pointer' }}><input type="checkbox" checked={!!f.key || talks} disabled={talks} onChange={(ev) => set({ key: ev.target.checked })} />{talks ? 'Animated, someone speaks' : 'Animate this shot'}</label>}
      </div>
      {speaks && <label className="row small tog"><input type="checkbox" checked={!!f.off} onChange={(ev) => set(ev.target.checked ? away() : { off: undefined })} />Mouth out of sight</label>}
      {f.bank && <span className="row small"><span className="chip">Reuses an earlier drawing</span><a className="wl" onClick={() => set({ bank: undefined })}>Draw its own</a></span>}
      <CastEditor cast={f.cast || []} carried={before.carried} onChange={(v) => set({ cast: v, ...(f.on && f.on !== 'all' && !v.some((c) => c.id === f.on) ? { on: undefined } : {}) })} />
      <DialogueEditor lines={f.dialogue || []} cast={f.cast || []} medium="anime" reads={(l) => !clipLines(e, f, { retake: true }).includes(l)} onVoice={(id, audio) => run([{ op: 'set_line', id, set: { audio } }])} onChange={(v) => set({ dialogue: v })} />
      <div><a className="wl small" onClick={() => setOpen(!open)}>{open ? 'Hide prompt' : 'Show prompt'}</a>
        {open && <><AutoText className="ta mono" style={{ marginTop: 8 }} value={f.prompt ?? prompt} onChange={(v) => set({ prompt: v === prompt ? undefined : v })} />
          <div className="meter">{f.prompt !== undefined && <a className="wl" onClick={() => set({ prompt: undefined })}>Reset</a>}<a className="wl" onClick={() => { navigator.clipboard.writeText(f.prompt ?? prompt); toast('Prompt copied'); }}><Copy size={11} /> Copy</a></div></>}
      </div>
    </div>
  );
}

// ---------- Strip ----------
function Strip({ e, cur, select, run, issues, ents, dark, setAi }) {
  const scenes = e.data.scenes || [], { s: scene, si, f } = cur, live = useRef(), feel = useMenu(), [pick, setPick] = useState(false), stock = useMemo(() => stockOf(ents, { skip: f.id }), [ents, f.id]);
  useEffect(() => { live.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [f.id]);
  const bad = (i) => issues.filter((x) => x.scene === i).length;
  const next = scene.shots[scene.shots.indexOf(f) + 1] || scene.shots[scene.shots.indexOf(f) - 1];
  return (
    <div className="strip">
      <div className="strip-h">
        <div className="strip-tabs">{scenes.map((s, i) => <button key={s.id || i} className={i === si ? 'on' : ''} onClick={() => s.shots?.[0] && select(s.shots[0].id)}><span>{i + 1}</span>{s.summary || ents[s.location]?.name || 'Scene'}{bad(i) > 0 && <i title={`${bad(i)} to check`} />}</button>)}
          <button onClick={() => select(run([{ op: 'add_scene', at: si + 1, set: { location: scene.location, time: scene.time, light: scene.light, sun: scene.sun } }]))} title="Add scene" aria-label="Add scene"><Plus size={14} /></button></div>
        <span className="sp" />
        <DraftSlot sm slot={`doc:${e.id}:scenes:${scene.id}`}><button className="btn sm ai-btn" onClick={feel.open}><Wand2 size={13} />Redirect scene</button></DraftSlot>
        {feel.anchor && <Menu anchor={feel.anchor} onClose={feel.close} width={200}>{FEELS.map((x) => <button key={x} onClick={() => { feel.close(); setAi({ part: scene.id, instruction: `Direct this scene as: ${x.toLowerCase()}. Choose framing, lenses, camera moves, light and pacing to match, and keep the story and dialogue.` }); }}>{x}</button>)}</Menu>}
        {stock.length > 0 && <button className="btn ghost sm" onClick={() => setPick(true)}><Recycle size={14} />Reuse a shot</button>}
        {pick && <Modal wide title="Reuse a shot" icon={<Recycle size={18} />} onClose={() => setPick(false)}><div className="stock">{stock.map((x) => <button key={x.id} onClick={() => { setPick(false); select(run([{ op: 'add_shot', after: f.id, set: fromStock(x) }])); }}><span className="shot-pic"><img src={assetUrl(x.image)} alt="" loading="lazy" />{x.video && <Film size={12} className="b" />}</span><small className="ell">Ep. {x.ep} · {x.shot.action || x.shot.shot}</small></button>)}</div></Modal>}
        <button className="btn ghost sm icon" title="Duplicate shot" aria-label="Duplicate shot" onClick={() => select(run([{ op: 'duplicate_shot', shot: f.id }]))}><Copy size={14} /></button>
        <button className="btn ghost sm icon danger" title="Delete shot" aria-label="Delete shot" onClick={() => { run([{ op: 'delete_shot', shot: f.id }]); select(next?.id); }}><Trash2 size={14} /></button>
      </div>
      <div className="strip-b">
        {scene.shots.map((x, i) => { const whole = settle(e, scene, x), my = issues.filter((y) => y.id === x.id); return [
          i > 0 && <button key={'j' + x.id} className={'join' + (x.link ? ' on' : '')} onClick={() => run([{ op: 'set_shot', shot: x.id, set: { link: x.link ? undefined : true } }])} title={x.link ? 'Runs on without a cut. Click to cut.' : 'Cut. Click to run on without one.'} aria-label={x.link ? 'Runs on' : 'Cut'}>{x.link ? <Link2 size={14} /> : <Scissors size={13} />}</button>,
          <button key={x.id} ref={x.id === f.id ? live : null} className={'shot' + (x.id === f.id ? ' on' : '')} onClick={() => select(x.id)}>
            <span className="shot-pic">{x.image ? <img src={assetUrl(x.image)} alt="" /> : <SetCanvas model={{ f: whole, people: peopleIn(ents, whole), ents, plate: plateOf(e, scene), plain: true, dark }} />}
              {x.video && <Film size={12} className="b" />}{my.length > 0 && <span className="w" title={my.map((y) => y.text).join('\n')}><AlertTriangle size={11} /></span>}{x.image && !my.length && !x.video && <span className="k"><Check size={10} strokeWidth={3} /></span>}</span>
            <span className="shot-t"><b>{i + 1}</b><span className="ell">{x.shot || 'Medium'}{moveOf(x.move).id !== 'Static' ? ` · ${moveOf(x.move).id}` : ''}</span><small>{+x.duration || 3}s</small></span>
          </button>]; })}
        <button className="shot add" onClick={() => { const at = scene.shots.at(-1); select(run([{ op: 'add_shot', after: f.id || at?.id, set: { cast: (f.cast || []).map((c) => ({ id: c.id })), shot: stepSize(f.shot, f.shot === 'Close-up' ? -2 : 1) } }])); }}><Plus size={18} />Shot</button>
      </div>
    </div>
  );
}
