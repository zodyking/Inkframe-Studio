// Storyboard: the episode as panels, the way a studio pins it to the wall. Each panel is a sketch of its set-up, its
// picture or its clip, with the action and lines underneath. Board and Sheet are two layouts of the same panels,
// Shot opens one of them up close, and Play runs the whole board with its real timing.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play, Pause, Plus, Link2, Scissors, Copy, Trash2, Undo2, Redo2, Sparkles, Film, Upload, AlertTriangle, BadgeCheck, LayoutGrid, Rows3, Maximize2, Image as ImageIcon, Check, Eye, SlidersHorizontal,
  PenLine, Printer, MoreHorizontal, ArrowUp, ArrowDown, Recycle, Music, Square, X, SkipBack, SkipForward, Clapperboard, Video, Box,
} from 'lucide-react';
import { formatOf } from '@shared/schema.js';
import { moveOf } from '@shared/stage.js';
import { settle, peopleIn, plateOf, checkCut } from '@shared/continuity.js';
import { stageState } from '@shared/director.js';
import { cutNo, drawn, runtime, seconds } from '@shared/board.js';
import { captionCues, captionsOf, cut, mixOf, presetOf, shotAt } from '@shared/editor.js';
import { speakerName } from '@shared/filler.js';
import { stockOf } from '@shared/thrift.js';
import { usd } from '@shared/budget.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, progressOf, useTick } from '../lib/jobs.jsx';
import { useCut, typing, lastShot } from '../lib/cut.js';
import { usePlayer, useClockValue, Screen } from '../lib/player.jsx';
import { printBoard } from '../lib/printboard.js';
import { assetUrl } from '../lib/api.js';
import { SetCanvas, useDark } from '../ui/Set.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { Menu, Spinner, useMenu } from '../ui/kit.jsx';
import { DraftSlot } from '../ui/Draft.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import { StepBar } from '../ui/Flow.jsx';
import { StaleBanner } from './Pipeline.jsx';
import { useEstimate } from './Plan.jsx';
import { Checks, Dock, FIX, RedirectButton, Stage, StockPicker, Strip, nextScene, nextShot, useMake } from './Shot.jsx';
import Scene, { saveScene } from './Scene.jsx';
import { FRAMING } from '@shared/blocking.js';
import './storyboard.css';

const LAYOUTS = [['board', 'Board', LayoutGrid], ['sheet', 'Sheet', Rows3], ['shot', 'Shot', Maximize2], ['scene', 'Scene', Box]];
const SHOWS = [['sketch', 'Sketches', PenLine], ['picture', 'Pictures', ImageIcon], ['clip', 'Clips', Film]];
const LOOKS = ['shot', 'angle', 'lens', 'view', 'marks', 'on', 'depth', 'light', 'move', 'fx']; // what the sketch shows
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const clean = (n) => Math.round(n * 100) / 100;

// Remembered on this computer: how the board is laid out.
function useKept(key, first) {
  const [v, set] = useState(() => { try { return JSON.parse(localStorage.getItem(`ink.board.${key}`)) ?? first; } catch { return first; } });
  return [v, (x) => { set(x); try { localStorage.setItem(`ink.board.${key}`, JSON.stringify(x)); } catch { /* storage full */ } }];
}
// The same value back while nothing in it changed, so a panel is only drawn again when it is different.
function useSteady() {
  const kept = useRef(new Map());
  return (key, value, stamp = value) => { const s = JSON.stringify(stamp) ?? '', o = kept.current.get(key); if (o?.s === s) return o.value; kept.current.set(key, { s, value }); return value; };
}

export default function Storyboard({ e }) {
  const { ents, assistant, setAssistant, nav, toast, saved, update } = useStudio();
  const { run, hist } = useCut(e), q = useJobs(), { dark } = useDark(), est = useEstimate(e), steady = useSteady();
  const canImg = useConnected('image'), canVid = useConnected('video'), { live: liveOf, make, copy, put } = useMake(e, run);
  const scenes = e.data.scenes || [];
  const [pick, setPick] = useState(() => lastShot.get(e.id));
  const [tab, setTab] = useState('setup');
  const [layout, setLayout] = useKept('layout', 'board'), [show, setShow] = useKept('show', 'picture'), [size, setSize] = useKept('size', 260), [dock, setDock] = useKept('tools', false);
  const [turned, setTurned] = useState({}); // shot id -> shown differently from the rest of the board
  const [editing, setEditing] = useState(null); // 'action' or a line id, on the selected panel
  const [playing, setPlaying] = useState(false);
  const all = scenes.flatMap((s, si) => (s.shots || []).map((f, fi) => ({ s, si, f, fi })));
  const cur = all.find((x) => x.f.id === pick) || all[0];
  const { s: scene, si, f } = cur || {};
  const issues = useMemo(() => checkCut(e, ents), [e, ents]), fmt = formatOf('anime', e.data.format);
  const select = (id, edit = null) => { if (!id) return; setPick(id); lastShot.set(e.id, id); setEditing(edit); };
  const setAi = (x) => q.ask({ kind: 'draft', args: { id: e.id, kind: 'scenes', ...x } });
  const step = (by) => { const n = all[all.indexOf(cur) + by]; if (n) select(n.f.id); };
  const setShot = (id, patch) => {
    // A framing picked here takes over from the camera placed in the scene.
    const at = all.find((x) => x.f.id === id), own = at?.s.blocking?.shots?.[id], ops = [{ op: 'set_shot', shot: id, set: patch }];
    if (own?.cam && FRAMING.some((k) => k in patch)) { const { cam, lens, roll, ...rest } = own, b = at.s.blocking; ops.push({ op: 'set_scene', scene: at.si, set: { blocking: { ...b, shots: { ...b.shots, [id]: rest } } } }); }
    run(ops);
    // Touching the set-up shows the set-up, whatever the board is showing.
    if (LOOKS.some((k) => k in patch)) setTurned((t) => ({ ...t, [id]: 'sketch' }));
  };
  const remove = (id) => { const i = all.findIndex((x) => x.f.id === id), next = all[i + 1] || all[i - 1]; run([{ op: 'delete_shot', shot: id }]); if (next) select(next.f.id); };

  // New art shows itself.
  const art = useRef(null), artNow = Object.fromEntries(all.map(({ f }) => [f.id, `${f.image || ''}|${f.video || ''}`])), artKey = JSON.stringify(artNow);
  useEffect(() => {
    const was = art.current; art.current = artNow; if (!was) return;
    const fresh = Object.keys(artNow).filter((id) => was[id] !== undefined && was[id] !== artNow[id]);
    if (fresh.length) setTurned((t) => { const n = { ...t }; for (const id of fresh) if (was[id].split('|')[1] !== artNow[id].split('|')[1] && artNow[id].split('|')[1]) n[id] = 'clip'; else delete n[id]; return n; });
  }, [artKey]);
  const page = useRef();
  useEffect(() => { if (layout !== 'shot' && f) page.current?.querySelector(`[data-shot="${CSS.escape(f.id)}"]`)?.scrollIntoView({ block: 'nearest' }); }, [f?.id, layout]);

  // How many panels sit side by side, for the up and down keys.
  const across = () => { const l = [...(page.current?.querySelectorAll('.bp') || [])]; const i = l.findIndex((x) => x.dataset.shot === f?.id), top = l[i]?.offsetTop, row = l.filter((x) => x.offsetTop === top).length; return Math.max(1, row); };
  const wall = useRef('board'); if (!['shot', 'scene'].includes(layout)) wall.current = layout; // where Esc goes back to
  const keys = useRef(); keys.current = { wall, step, hist, layout, setLayout, playing, across, f, run, select, remove, editing, setEditing };
  useEffect(() => {
    const k = (ev) => {
      const K = keys.current;
      if (K.playing || document.querySelector('.modal, .menu')) return;
      if (typing(document.activeElement)) { if (ev.key === 'Escape') { document.activeElement.blur(); K.setEditing(null); } return; }
      const mod = ev.ctrlKey || ev.metaKey, key = ev.key.toLowerCase(), on = (fn) => { ev.preventDefault(); fn(); };
      if (mod && key === 'z') on(() => (ev.shiftKey ? K.hist.redo : K.hist.undo)());
      else if (mod && key === 'y') on(K.hist.redo);
      else if (mod && key === 'd' && K.f) on(() => K.select(K.run([{ op: 'duplicate_shot', shot: K.f.id }])));
      else if (mod || ev.altKey) return;
      else if (K.layout === 'scene' && key !== 'escape') return;
      else if (key === 'arrowleft') on(() => K.step(-1));
      else if (key === 'arrowright') on(() => K.step(1));
      else if (key === 'arrowup' && K.layout !== 'shot') on(() => K.step(-K.across()));
      else if (key === 'arrowdown' && K.layout !== 'shot') on(() => K.step(K.across()));
      else if (key === 'escape' && ['shot', 'scene'].includes(K.layout)) on(() => K.setLayout(K.wall.current));
      else if (document.activeElement?.closest?.('button, a')) return;
      else if (key === 'enter' && K.f && K.layout !== 'shot') on(() => K.setLayout('shot'));
      else if (key === ' ' && K.f) on(() => setPlaying(true));
      else if (key === 'delete' && K.f) on(() => K.remove(K.f.id));
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  const director = useMemo(() => ({ playhead: () => 0, selection: () => (f ? `shot ${f.id}` : ''), onEditor: (ev) => { if (ev.select && all.some((x) => x.f.id === ev.select)) select(ev.select); } }), [cur, all]);
  const [canUndo, canRedo] = hist.can();

  const start = async (kind, args) => { try { await saved(e.id); q.run(kind, { id: e.id, ...args }).then((r) => toast(r.stopped || (r.failed ? `${r.ok} drawn, ${r.failed} left to retry. ${r.error || ''}` : 'Panels drawn'), r.stopped || r.failed ? 'warn' : 'ok')).catch((err) => !err.cancelled && toast(err.message, 'error')); } catch (err) { toast(err.message, 'error'); } };
  const bar = (
    <StepBar e={e} stage="board" go={(s) => nav(s.view, e.id, s.sub)}>
      <button className="btn sm ghost icon" onClick={hist.undo} disabled={!canUndo} title="Undo (Ctrl Z)"><Undo2 size={15} /></button>
      <button className="btn sm ghost icon" onClick={hist.redo} disabled={!canRedo} title="Redo (Ctrl Shift Z)"><Redo2 size={15} /></button>
    </StepBar>);
  if (!cur) return (
    <div className="prod sb">{bar}
      <div className="empty" style={{ margin: 'auto' }}>
        <div className="ico"><LayoutGrid size={28} /></div><h3>Pin up your first panel</h3>
        <div className="row wrap" style={{ justifyContent: 'center' }}>
          <button className="btn" onClick={() => select(run([{ op: 'add_scene' }]))}><Plus size={15} />Blank panel</button>
          <button className="btn" onClick={() => nav('anime', e.id, 'production')}><Clapperboard size={15} />Make the whole episode</button>
          <DraftSlot slot={`doc:${e.id}:scenes`}><button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />{(e.data.script?.scenes || []).length ? 'Storyboard the script' : 'Storyboard with AI'}</button></DraftSlot>
        </div>
      </div>
    </div>);

  const whole = settle(e, scene, f), people = peopleIn(ents, whole), plate = plateOf(e, scene) || ents[whole.location]?.data.images?.[0]?.asset;
  const model = { f: whole, people, ents, plate, dark };
  const set = (patch) => setShot(f.id, patch), setScene = (patch) => run([{ op: 'set_scene', scene: si, set: patch }]);
  const mark = (id, m) => set({ marks: { ...(f.marks || {}), [id]: m } });
  const fix = (x) => { if (x.fix?.ops) run(x.fix.ops); else if (x.fix?.design) nav('characters', x.fix.design, 'look'); else if (x.fix) make(x.fix === 'reshoot' ? 'video' : 'image', all.find((y) => y.f.id === x.id).f); };
  const stale = stageState(e).board.status === 'stale';
  const busy = q.find('episode', e.id) || q.find('direct', e.id), left = all.filter((x) => !drawn(x.f)).length;
  const cost = est?.kinds ? (est.kinds.image?.cost || 0) + (est.kinds.set?.cost || 0) : 0;

  // Panels are only drawn again when something on them changes, so they get steady values and one steady set of actions.
  const act = { ents: () => ents, select, edit: (id, what) => select(id, what), set: setShot, run, make, copy, put, fix, open: (id) => { select(id); setLayout('shot'); }, remove, turn: (id, v) => setTurned((t) => ({ ...t, [id]: v })), move: (id, to) => { run([{ op: 'move_shot', shot: id, ...to }]); select(id); }, light: (id) => { select(id); setTab('light'); setAssistant(false); setDock(true); } };
  const acts = useActs(act);
  const panel = (s, i, x, j) => {
    const path = `s${i}.f${j}`, on = x.id === f.id, want = turned[x.id] || show;
    const view = want === 'clip' && x.video ? 'clip' : want !== 'sketch' && x.image ? 'picture' : want !== 'sketch' && x.video ? 'clip' : 'sketch';
    let sketch = null;
    if (view === 'sketch') { const w = settle(e, s, x), who = peopleIn(ents, w), p = plateOf(e, s) || ents[w.location]?.data.images?.[0]?.asset; sketch = steady(`m${x.id}`, { f: w, people: who, plate: p, dark, plain: true }, [w, who, p, dark, who.map((c) => ents[c.id]?.updated)]); }
    const running = busy && [`img:${path}`, `vid:${path}`].includes(busy.current);
    return <Panel key={x.id} f={x} no={cutNo(i, j)} si={i} on={on} view={view} sketch={sketch} editing={on ? editing : null} first={!j} acts={acts} live={liveOf(x.id) || running || null}
      issues={steady(`i${x.id}`, issues.filter((y) => y.id === x.id))} names={steady(`n${x.id}`, (x.dialogue || []).map((d) => speakerName(ents, d.speaker) || (['caption', 'sfx'].includes(d.kind) ? '' : 'Narrator')))}
      tight={layout === 'board'} cues={steady(`c${x.id}`, (e.data.cues || []).filter((c) => c.at === x.id).map((c) => c.label || c.prompt))}
      price={est?.one ? usd(est.one) : ''} canImg={canImg} canVid={canVid} />;
  };
  const dockEl = <Dock e={e} cur={cur} model={model} set={set} setScene={setScene} run={run} select={select} tab={tab} setTab={setTab} director={director} onClose={layout === 'shot' ? null : () => { setDock(false); setAssistant(false); }} />;
  const docked = dock || assistant, wide = !['shot', 'scene'].includes(layout);

  return (
    <div className="prod sb">{bar}
      <div className="sb-tools">
        <div className="seg" role="group" aria-label="Layout">{LAYOUTS.map(([k, l, Icon]) => <button key={k} className={layout === k ? 'on' : ''} aria-pressed={layout === k} onClick={(ev) => { ev.currentTarget.blur(); setLayout(k); }}><Icon size={14} />{l}</button>)}</div>
        {wide && <ViewMenu shows={SHOWS.filter(([k]) => k !== 'clip' || fmt.picture !== 'image' || all.some((x) => x.f.video))} show={show} setShow={(k) => { setShow(k); setTurned({}); }} size={layout === 'board' ? size : 0} setSize={setSize} print={() => printBoard(e, ents)} />}
        <span className="sb-sum"><b>{mmss(runtime(scenes))}</b>{all.length} {all.length === 1 ? 'panel' : 'panels'}</span>
        <span className="sp" />
        {layout !== 'scene' && issues.length > 0 && <CheckButton e={e} issues={issues} run={run} open={select} busy={busy} est={est} />}
        {layout !== 'scene' && <button className="btn sm" onClick={() => setPlaying(true)} title="Play the board (Space)"><Play size={14} />Play</button>}
        {busy ? <Progress job={busy} cancel={() => q.cancel(busy.id)} /> : left > 0 && canImg && <button className="btn sm pri" onClick={() => start('episode', { until: 'frames' })}><Sparkles size={14} />Draw {left === 1 ? '1 panel' : `${left} panels`}{cost ? ` · ${usd(cost)}` : ''}</button>}
        {left > 0 && !canImg && <button className="btn sm" onClick={() => nav('settings')}>Connect OpenRouter to draw</button>}
        {wide && <button className={'btn sm' + (docked ? ' sb-on' : '')} aria-pressed={!!docked} title="Set-ups, camera, light and action" onClick={() => { setDock(!docked); if (docked) setAssistant(false); }}><SlidersHorizontal size={14} />Shot tools</button>}
      </div>
      {layout === 'scene' ? (
        <div className={'sb-grid' + (assistant ? ' docked' : '')}><Scene e={e} pick={f.id} onPick={select} hist={hist} setFrame={setShot} save={(key, b) => { hist.brk(); update(e.id, (c) => ({ ...c, data: saveScene(c, key, b) })); }} />{assistant && dockEl}</div>
      ) : layout === 'shot' ? (
        <div className="dr-grid">
          <section className="dr-main">
            {stale && <Stale e={e} setAi={setAi} />}
            <Stage key={f.id} e={e} scene={scene} f={f} model={model} set={set} setScene={setScene} mark={mark} step={step} issues={issues.filter((x) => x.id === f.id)} fix={fix} run={run} toScene={() => setLayout('scene')} />
          </section>
          {dockEl}
          <Strip e={e} cur={cur} select={select} run={run} issues={issues} ents={ents} dark={dark} setAi={setAi} />
        </div>
      ) : (
        <div className={'sb-grid' + (docked ? ' docked' : '')}>
          <div className={`sb-page lay-${layout}`} ref={page} style={{ '--w': `${size}px` }}>
            {stale && <Stale e={e} setAi={setAi} />}
            {scenes.map((s, i) => (
              <section key={s.id || i} className="sb-scene" aria-label={`Scene ${i + 1}`}>
                <SceneHead e={e} s={s} i={i} last={scenes.length - 1} on={i === si} run={run} act={act} setAi={setAi} busy={busy} canImg={canImg} cost={est?.scenes?.[`s${i}`]?.image} start={start} />
                {layout === 'sheet' && <div className="sb-cols" aria-hidden="true"><span>Cut</span><span>Picture</span><span>Action</span><span>Dialogue and sound</span><span>Time</span></div>}
                <div className="sb-panels">
                  {(s.shots || []).map((x, j) => panel(s, i, x, j))}
                  <button className="bp-add" onClick={() => { const at = s.shots.at(-1); select(run([{ op: 'add_shot', ...(at ? { after: at.id } : { scene: i }), set: at ? nextShot(at) : {} }]), 'action'); }}><Plus size={18} />Panel</button>
                </div>
              </section>))}
            <button className="btn sb-more" onClick={() => select(run([{ op: 'add_scene', set: nextScene(scenes.at(-1)) }]), 'action')}><Plus size={15} />Scene</button>
          </div>
          {docked && dockEl}
        </div>
      )}
      {playing && <PlayThrough e={e} from={f.id} onClose={(id) => { setPlaying(false); select(id); }} />}
    </div>
  );
}
const Stale = ({ e, setAi }) => <StaleBanner e={e} medium="anime" onRebuild={() => setAi({ revise: true, instruction: 'Update the shots to match the current script.' })} />;

// Actions whose identity never changes and which always run the latest version.
function useActs(act) {
  const now = useRef(act); now.current = act;
  return useMemo(() => Object.fromEntries(Object.keys(act).map((k) => [k, (...a) => now.current[k](...a)])), []);
}

function CheckButton({ e, issues, run, open, busy, est }) {
  const m = useMenu();
  return <><button className="btn sm sb-check" onClick={m.open}><AlertTriangle size={14} />{issues.length} to check</button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={440}><div className="sb-checks"><Checks e={e} issues={issues} run={run} open={(id) => { open(id); m.close(); }} busy={busy} est={est} /></div></Menu>}</>;
}
// What the board shows, how big, and the paper copy.
function ViewMenu({ shows, show, setShow, size, setSize, print }) {
  const m = useMenu(), go = (fn) => () => { m.close(); fn(); };
  return <><button className="btn sm ghost" onClick={m.open}><Eye size={14} />View</button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>
      {shows.map(([k, l, Icon]) => <button key={k} aria-pressed={show === k} onClick={go(() => setShow(k))}><Icon size={14} />{l}<span className="sp" />{show === k && <Check size={14} />}</button>)}
      {size > 0 && <label className="sb-size">Panel size<input type="range" min="190" max="460" step="10" value={size} onChange={(ev) => setSize(+ev.target.value)} /></label>}
      <div className="menu-sep" /><button onClick={go(print)}><Printer size={14} />Print</button>
    </Menu>}</>;
}
function Progress({ job, cancel }) {
  useTick(true);
  return <span className="sb-run" role="status"><span className="small">{job.state === 'queued' ? 'Waiting' : job.total ? `${job.done}/${job.total}` : job.note || 'Drawing'}</span><span className="bar big"><i style={{ width: `${Math.max(3, progressOf(job) * 100)}%` }} /></span><button className="btn sm ghost icon" title="Stop" aria-label="Stop" onClick={cancel}><Square size={13} /></button></span>;
}

// ---------- Scene ----------
function SceneHead({ e, s, i, last, on, run, act, setAi, busy, canImg, cost, start }) {
  const { ents } = useStudio(), m = useMenu(), [pick, setPick] = useState(false);
  const stock = useMemo(() => (m.anchor || pick ? stockOf(ents) : []), [ents, m.anchor, pick]);
  const plate = plateOf(e, s) || ents[s.location]?.data.images?.[0]?.asset, shots = s.shots || [], todo = shots.map((f, j) => (f.image || f.video ? '' : `img:s${i}.f${j}`)).filter(Boolean);
  const go = (fn) => () => { m.close(); fn(); }, end = shots.at(-1)?.id;
  return (
    <header className={'sb-head' + (on ? ' on' : '')}>
      <b className="sb-no">{i + 1}</b>
      {plate && <button className="sb-set" onClick={() => shots[0] && act.light(shots[0].id)} title="Place and light" aria-label={`Place and light of scene ${i + 1}`}><img src={assetUrl(plate)} alt="" loading="lazy" /></button>}
      <div className="sb-what">
        <input className="sb-sum-in" value={s.summary || ''} placeholder="What happens in this scene" aria-label={`Scene ${i + 1} summary`} onChange={(ev) => run([{ op: 'set_scene', scene: i, set: { summary: ev.target.value } }])} />
        <span className="small mute ell">{[ents[s.location]?.name || 'No location', s.time, s.light, s.mood].filter(Boolean).join(' · ')}</span>
      </div>
      <span className="sb-len">{mmss(runtime([s]))}</span>
      {todo.length > 0 && canImg && last > 0 && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => start('direct', { only: todo })}><Sparkles size={13} />Draw {todo.length}{cost ? ` · ${usd(cost)}` : ''}</button>}
      <RedirectButton e={e} scene={s} setAi={setAi} />
      <button className="btn sm ghost icon" onClick={m.open} title="Scene options" aria-label={`Scene ${i + 1} options`}><MoreHorizontal size={16} /></button>
      {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={200}>
        <button onClick={go(() => act.select(run([{ op: 'add_scene', at: i + 1, set: nextScene(s) }]), 'action'))}><Plus size={14} />Add scene below</button>
        {stock.length > 0 && <button onClick={go(() => setPick(true))}><Recycle size={14} />Reuse a shot</button>}
        {i > 0 && <button onClick={go(() => run([{ op: 'move_scene', scene: i, to: i - 1 }]))}><ArrowUp size={14} />Move up</button>}
        {i < last && <button onClick={go(() => run([{ op: 'move_scene', scene: i, to: i + 1 }]))}><ArrowDown size={14} />Move down</button>}
        <button className="danger" onClick={go(() => run([{ op: 'delete_scene', scene: i }]))}><Trash2 size={14} />Delete scene</button>
      </Menu>}
      {pick && <StockPicker stock={stock} onClose={() => setPick(false)} onPick={(set) => { setPick(false); act.select(run([{ op: 'add_shot', ...(end ? { after: end } : { scene: i }), set }])); }} />}
    </header>
  );
}

// ---------- Panel ----------
// True once the panel has come near the screen; pictures, sketches and clips far away cost nothing.
function useNear(ref) {
  const [near, set] = useState(false);
  useEffect(() => { const io = new IntersectionObserver(([x]) => set(x.isIntersecting), { rootMargin: '400px' }); io.observe(ref.current); return () => io.disconnect(); }, []);
  return near;
}
const stop = (ev) => ev.stopPropagation();
const toEnd = ({ target: t }) => t.setSelectionRange(t.value.length, t.value.length);
const LINES = 2; // lines of dialogue on a board panel; the sheet has them all
let dragged = null;

const Panel = memo(function Panel({ f, no, on, view, sketch, editing, first, tight, acts, live, issues, names, cues, price, canImg, canVid }) {
  const more = useMenu(), warn = useMenu(), box = useRef(), inp = useRef(), near = useNear(box), [over, setOver] = useState(''), [hover, setHover] = useState(false);
  const move = moveOf(f.move).id, views = [['sketch', PenLine, 'Sketch', true], ['picture', ImageIcon, 'Picture', !!f.image], ['clip', Film, 'Clip', !!f.video]].filter((x) => x[3]);
  const set = (patch) => acts.set(f.id, patch), line = (id, text) => acts.run([{ op: 'set_line', id, set: { text } }]);
  const side = (ev) => { const r = box.current.getBoundingClientRect(); return (box.current.closest('.lay-sheet') ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2) ? 'after' : 'before'; };
  const drag = {
    onDragOver: (ev) => { const file = ev.dataTransfer.types.includes('Files'); if (!file && !dragged) return; ev.preventDefault(); setOver(file ? 'file' : dragged === f.id ? '' : side(ev)); },
    onDragLeave: (ev) => { if (!box.current.contains(ev.relatedTarget)) setOver(''); },
    onDrop: (ev) => {
      const file = [...ev.dataTransfer.files].find((x) => /^(image|video)\//.test(x.type)); setOver('');
      if (file) { ev.preventDefault(); acts.put(file, f); } else if (dragged && dragged !== f.id) { ev.preventDefault(); acts.move(dragged, { [side(ev)]: f.id }); }
      dragged = null;
    },
  };
  const pickOne = (fn) => () => { more.close(); fn(); };
  const tool = (Icon, label, fn, rest = {}) => <button key={label} title={label} aria-label={label} onClick={(ev) => { stop(ev); fn(); }} onDoubleClick={stop} {...rest}><Icon size={15} /></button>;
  return (
    <article ref={box} data-shot={f.id} className={'bp' + (more.anchor ? ' busy-menu' : '') + (on ? ' on' : '') + (over ? ` drop-${over}` : '') + (f.final ? ' final' : '')} onClick={() => !on && acts.select(f.id)} {...drag}>
      <div className="bp-h" draggable onDragStart={(ev) => { dragged = f.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', no); ev.dataTransfer.setDragImage(box.current, 20, 20); }} onDragEnd={() => { dragged = null; }}>
        <b>{no}</b>
        {f.link && !first && <span className="bp-c" title="Runs on from the panel before"><Link2 size={13} /></span>}
        {f.final && <BadgeCheck size={15} className="okc" aria-label="Approved" />}
        {f.video && <span className="bp-c" title="Has a clip"><Film size={13} /></span>}
        {issues.length > 0 && <button className="bp-w" title={issues.map((x) => x.text).join('\n')} aria-label={`${issues.length} to check`} onClick={(ev) => { stop(ev); acts.select(f.id); warn.open(ev); }}><AlertTriangle size={14} /></button>}
      </div>
      <div className="bp-pic" draggable={false} onDoubleClick={() => acts.open(f.id)} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        {!near ? null : view === 'sketch' ? <SetCanvas model={{ ...sketch, ents: acts.ents() }} /> : f.image && <img src={assetUrl(f.image)} alt="" draggable={false} />}
        {near && f.video && (view === 'clip' || (view === 'picture' && hover)) && <video key={f.video} src={assetUrl(f.video)} poster={f.image ? assetUrl(f.image) : undefined} muted loop playsInline autoPlay />}
        {view === 'sketch' && <MoveMark move={move} />}
        {live && <div className="busy col"><Spinner />{live !== true && <JobBar job={live} />}</div>}
        <div className="bp-tools">
          {!canImg && tool(Copy, 'Copy prompt', () => acts.copy(f), { disabled: !!f.final })}
          {canImg && tool(Sparkles, `${f.image ? 'Redraw' : 'Draw'}${price ? ` · ${price}` : ''}`, () => acts.make('image', f), { disabled: !!live || !!f.final })}
          {canVid && f.image && tool(Video, f.video ? 'Reshoot' : 'Animate', () => acts.make('video', f), { disabled: !!live || (!!f.final && !!f.video) })}
          {drawn(f) && tool(BadgeCheck, f.final ? 'Approved. Click to reopen.' : 'Approve', () => set({ final: f.final ? undefined : true }), { className: f.final ? 'okd' : '', 'aria-pressed': !!f.final })}
          <span className="sp" />
          {tool(Maximize2, 'Open (Enter)', () => acts.open(f.id))}
          <button title="More" aria-label={`More for panel ${no}`} onDoubleClick={stop} onClick={(ev) => { stop(ev); acts.select(f.id); more.open(ev); }}><MoreHorizontal size={16} /></button>
        </div>
        <input ref={inp} type="file" accept="image/*,video/*" hidden onClick={stop} onChange={(ev) => { if (ev.target.files[0]) acts.put(ev.target.files[0], f); ev.target.value = ''; }} />
      </div>
      <div className="bp-a">
        {editing === 'action' ? <SmartText autoFocus className="bp-in" value={f.action || ''} placeholder="What we see" onChange={(v) => set({ action: v })} onFocus={toEnd} onBlur={() => acts.edit(f.id, null)} />
          : <p className={f.action ? '' : 'mute'} title={tight ? f.action : undefined} onClick={(ev) => { stop(ev); acts.edit(f.id, 'action'); }}>{f.action || 'What we see'}</p>}
        <span className="bp-cam ell">{[f.shot || 'Medium', f.angle && f.angle !== 'Eye level' && f.angle, move !== 'Static' && move].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="bp-d">
        {(f.dialogue || []).map((d, i) => (tight && i >= LINES && editing !== d.id ? null : <div key={d.id || i} className="bp-l" title={tight ? d.text : undefined}>
          {d.id && editing === d.id ? <SmartText autoFocus className="bp-in" value={d.text || ''} placeholder="Line" onChange={(v) => line(d.id, v)} onFocus={toEnd} onBlur={() => acts.edit(f.id, null)} />
            : <>{names[i] && <b>{names[i]}</b>}<span onClick={(ev) => { stop(ev); if (d.id) acts.edit(f.id, d.id); else acts.select(f.id); }}>{d.text || '…'}</span></>}</div>))}
        {tight && f.dialogue?.length > LINES && <button className="bp-more" onClick={(ev) => { stop(ev); acts.open(f.id); }}>{f.dialogue.length - LINES} more</button>}
        {cues.length > 0 && <div className="bp-s" title={cues.join('\n')}><Music size={11} /><span className="ell">{cues.join(' · ')}</span></div>}
      </div>
      <label className="bp-t" onClick={stop}><input type="number" min="0.25" step="0.25" value={clean(seconds(f))} aria-label={`Seconds of panel ${no}`} onFocus={() => !on && acts.select(f.id)} onChange={(ev) => +ev.target.value > 0 && set({ duration: +ev.target.value })} />s</label>
      {warn.anchor && issues.length > 0 && <Menu anchor={warn.anchor} onClose={warn.close} width={340}><div className="bp-i" onClick={stop}>{issues.map((x) => <div key={x.kind} className="st-issue"><span className="sp">{x.text}</span>{x.ok && <button className="btn ghost sm" onClick={() => acts.run(x.ok)}>Looks fine</button>}{x.fix && <button className="btn sm" onClick={() => { warn.close(); acts.fix(x); }}>{FIX[x.kind] || 'Fix'}</button>}</div>)}</div></Menu>}
      {more.anchor && <Menu anchor={more.anchor} onClose={more.close} width={210}><div onClick={stop} onDoubleClick={stop}>
        {views.length > 1 && <>{views.map(([k, Icon, label]) => <button key={k} onClick={pickOne(() => acts.turn(f.id, k))}><Icon size={14} />Show {label.toLowerCase()}<span className="sp" />{view === k && <Check size={14} />}</button>)}<div className="menu-sep" /></>}
        <button onClick={pickOne(() => inp.current.click())}><Upload size={14} />Use your own art</button>
        {!first && <button onClick={pickOne(() => set({ link: f.link ? undefined : true }))}>{f.link ? <Scissors size={14} /> : <Link2 size={14} />}{f.link ? 'Cut before this' : 'Run on from the last'}</button>}
        <button onClick={pickOne(() => acts.select(acts.run([{ op: 'duplicate_shot', shot: f.id }])))}><Copy size={14} />Duplicate</button>
        <button className="danger" onClick={pickOne(() => acts.remove(f.id))}><Trash2 size={14} />Delete</button>
      </div></Menu>}
    </article>
  );
});

// The camera move, drawn on the panel the way board artists do: a frame for where a push or pull ends, arrows for the rest.
const IN = 'M26 16H134V74H26Z', corner = (x, y, dx, dy) => `M${x} ${y}L${x + dx} ${y + dy}`;
const MARKS = {
  'Push in': { box: IN, lines: [corner(4, 4, 15, 8), corner(156, 4, -15, 8), corner(4, 86, 15, -8), corner(156, 86, -15, -8)] },
  'Pull out': { box: IN, lines: [corner(24, 14, -15, -8), corner(136, 14, 15, -8), corner(24, 76, -15, 8), corner(136, 76, 15, 8)] },
  'Pan left': { lines: ['M116 45H46'] }, 'Pan right': { lines: ['M44 45H114'] }, 'Whip pan': { lines: ['M30 38H122', 'M44 52H130'] }, Tracking: { lines: ['M34 74H124'] },
  'Tilt up': { lines: ['M80 68V22'] }, 'Tilt down': { lines: ['M80 22V68'] }, 'Crane up': { lines: ['M136 72V18'] }, 'Crane down': { lines: ['M136 18V72'] },
  Orbit: { lines: ['M44 60C54 78 106 78 116 58'] }, '360 orbit': { lines: ['M108 32C92 16 46 22 42 46C40 72 112 78 118 50'] }, 'Bullet time': { lines: ['M108 32C92 16 46 22 42 46C40 72 112 78 118 50'] },
  'Drone dive': { lines: ['M30 14C76 18 92 38 98 70'] }, 'Barrel roll': { lines: ['M56 66C36 38 70 12 98 26C120 38 112 62 94 68'] }, Handheld: { lines: ['M44 76C52 66 58 86 66 76S80 66 88 76S102 86 112 74'], plain: true },
};
MARKS['Crash zoom'] = MARKS['Dolly zoom'] = MARKS['Ground rush'] = MARKS['Push in'];
const MoveMark = memo(function MoveMark({ move }) {
  const m = MARKS[move]; if (!m) return null;
  return <svg className="bp-mark" viewBox="0 0 160 90" aria-hidden="true"><defs><marker id="sb-tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" /></marker></defs>
    {['u', 'o'].map((k) => <g key={k} className={k}>{m.box && <path d={m.box} className="bx" />}{m.lines.map((d) => <path key={d} d={d} markerEnd={m.plain || k === 'u' ? undefined : 'url(#sb-tip)'} />)}</g>)}</svg>;
});

// ---------- Play the board ----------
const HD = presetOf('yt-1080');
function PlayThrough({ e, from, onClose }) {
  const { ents } = useStudio(), tl = useMemo(() => cut(e), [e]), mix = useMemo(() => mixOf(e.data), [e.data.mix]);
  const cfg = useMemo(() => ({ ...captionsOf(e.data), on: true }), [e.data.captions]), cues = useMemo(() => captionCues(tl, cfg, ents), [tl, cfg, ents]);
  const player = usePlayer({ data: e.data, ents, tl, mix }), { clock, playing, setPlaying } = player, t = useClockValue(clock), at = shotAt(tl, t), row = useRef();
  useEffect(() => { clock.set(tl.shots.find((s) => s.id === from)?.start ?? 0); setPlaying(true); }, []);
  const jump = (by) => { const i = tl.shots.indexOf(shotAt(tl, clock.t)), s = by < 0 && clock.t - tl.shots[i].start > 0.6 ? tl.shots[i] : tl.shots[Math.max(0, Math.min(tl.shots.length - 1, i + by))]; clock.set(s.start); };
  const close = () => onClose(shotAt(tl, clock.t)?.id);
  const keys = useRef(); keys.current = { jump, close, playing };
  useEffect(() => {
    const k = (ev) => { const K = keys.current, on = { ' ': () => setPlaying(!K.playing), ArrowLeft: () => K.jump(-1), ArrowRight: () => K.jump(1), Escape: () => K.close() }[ev.key]; if (on) { ev.preventDefault(); ev.stopPropagation(); on(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, []);
  useEffect(() => { row.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [at?.id]);
  const no = (s) => cutNo(s.scene, +s.path.split('.f')[1]);
  return (
    <div className="pt" role="dialog" aria-label="Play the board">
      <div className="pt-screen"><Screen player={player} model={{ tl, cues, cfg, preset: HD }} onClick={() => setPlaying(!playing)} /></div>
      <div className="pt-row" ref={row}>{tl.shots.map((s) => <button key={s.id} className={s.id === at?.id ? 'on' : ''} style={{ flexGrow: s.dur, minWidth: Math.max(44, s.dur * 14) }} onClick={() => clock.set(s.start)} title={s.f.action || ''}>
        {s.f.image && <img src={assetUrl(s.f.image)} alt="" loading="lazy" />}<b>{no(s)}</b>{s.id === at?.id && <i style={{ width: `${((t - s.start) / s.dur) * 100}%` }} />}</button>)}</div>
      <div className="pt-bar">
        <span className="pt-t">{at && <b>{no(at)}</b>}<span className="ell">{at?.f.action}</span></span>
        <button className="btn ghost icon" onClick={() => jump(-1)} title="Previous panel (←)" aria-label="Previous panel"><SkipBack size={17} /></button>
        <button className="btn icon play" onClick={() => setPlaying(!playing)} title="Play (Space)" aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        <button className="btn ghost icon" onClick={() => jump(1)} title="Next panel (→)" aria-label="Next panel"><SkipForward size={17} /></button>
        <span className="pt-t end">{mmss(t)} / {mmss(tl.total)}<button className="btn ghost sm" onClick={close} title="Back to the board (Esc)"><X size={15} />Close</button></span>
      </div>
    </div>
  );
}
