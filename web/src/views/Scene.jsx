// The scene as code, played and changed by hand: the same page for anime shots and manga panels. Everything here edits
// one thing, the scene's blocking, so the player, the plan, the code and the AI always agree.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Sparkles, Plus, Trash2, History, Download, MoreHorizontal, Send, X, Check, Copy, Box, User, Film, FolderOpen, MapPin, RotateCcw, ChevronDown, ChevronLeft, ChevronRight, Hand, Clapperboard, Layers, Image as ImageIcon, Video, LayoutGrid, Clock, SquareDashed, ArrowUp, MessageCircle } from 'lucide-react';
import { SHAPES, WALKABLE, copyBlocking, editPerson, mmOf, fovOf, placeCamera, scenesOf, startBlocking, stillOf, straight, withBlocking } from '@shared/blocking.js';
import { depthPicture, drawView, figureOf, PERSON } from '@shared/raster.js';
import { parseScene, printScene } from '@shared/scenetext.js';
import { POSE_NAMES } from '@shared/poses.js';
import { basis, defaultMarks, eye, norm, projector } from '@shared/stage.js';
import { codeNotes, openCode, stateAt } from '@shared/continuity.js';
import { frameAspect, frames as framesOf } from '@shared/director.js';
import { extraLabel, speakerName } from '@shared/filler.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { api, assetUrl } from '../lib/api.js';
import { typing } from '../lib/cut.js';
import { uid } from '../lib/uid.js';
import { Menu, Picker, Spinner, useMenu } from '../ui/kit.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import './scene.css';

const D = (r) => (r * 180) / Math.PI, r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100, r3 = (x) => Math.round(x * 1000) / 1000, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mmss = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1), ratio = (a) => { const [w, h] = String(a || '16:9').split(':').map(Number); return w && h ? w / h : 16 / 9; };
const css = (i) => `rgb(${figureOf(i)[1].join()})`;
const NEW = { box: [1, 1, 1], wall: [4, 2.8, 0.2], pillar: [0.5, 3, 0.5], platform: [3, 0.4, 3], steps: [2, 0.9, 1.6], ramp: [2, 0.8, 3], ball: [1, 1, 1] };

const FPS = 24, KEYS = { w: [0, 0, 1], s: [0, 0, -1], a: [-1, 0, 0], d: [1, 0, 0], q: [0, -1, 0], e: [0, 1, 0] };

// pick: the shot or panel to open on. save(blocking): keeps it with the episode or chapter. setFrame(id, patch): changes a shot or panel.
export default function Scene({ e, pick, onPick, save, setFrame, hist }) {
  const { ents, toast, saved, update } = useStudio(), q = useJobs(), canWrite = useConnected('text');
  const all = useMemo(() => scenesOf(e), [e]), s = all.find((x) => x.frames.some((f) => f.id === pick)) || all.find((x) => x.frames.length) || all[0];
  const f = s?.frames.find((x) => x.id === pick) || s?.frames[0], still = !!s?.still, b = s?.blocking;
  const sc = useMemo(() => (b ? openCode(e, s, ents) : null), [b, s?.frames, ents]);
  const [local, setLocal] = useState(0), [playing, setPlaying] = useState(false), [hold, setHold] = useState(null), [sel, setSel] = useState(null), [tab, setTab] = useState('talk'), [look, setLook] = useState('code');
  const [tool, setTool] = useState(null), [spot, setSpot] = useState(null), [marks, setMarks] = useState({}), [down, setDown] = useState(() => new Set());
  const len = sc?.clock.get(f?.id)?.len || 0, t = sc && f ? sc.world(f.id, local) : 0, name = (id) => speakerName(ents, id) || extraLabel(id);
  const notes = useMemo(() => (sc ? codeNotes(e, s, ents, (x) => ratio(frameAspect(e, x))).filter((n) => !s.frames.find((x) => x.id === n.id)?.fine?.includes(n.kind)) : []), [sc]);
  const live = q.find('block', e.id), go = (id, at = 0) => { onPick(id); setLocal(at); setHold(null); };
  // The shots one after the other, as the cut plays them.
  const cut = useMemo(() => { let from = 0; return sc ? s.frames.map((x) => { const l = still ? 1 : sc.clock.get(x.id).len, c = { f: x, from, len: l }; from += l; return c; }) : []; }, [sc]);
  const total = cut.length ? cut.at(-1).from + cut.at(-1).len : 0, now = (cut.find((x) => x.f.id === f?.id)?.from || 0) + local;
  const seek = (x) => { const v = clamp(x, 0, total), c = cut.find((y) => v < y.from + y.len - 1e-6) || cut.at(-1); setPlaying(false); go(c.f.id, Math.min(v - c.from, c.len)); };
  const placeOf = (x) => { const c = cut.find((y) => x <= y.from + y.len + 1e-6) || cut.at(-1); return { f: c.f.id, t: r2(x - c.from) }; };
  useEffect(() => { if (sc && f) setLocal(stillOf(sc, f.id)); }, [s?.key, !!sc, still && f?.id]);
  useEffect(() => { setSpot(null); setTool(null); }, [f?.id, s?.key]);
  useEffect(() => { setMarks({}); }, [s?.key]);
  useEffect(() => { if (hold || (look === 'picture' && !f?.image)) setLook('code'); }, [hold, f?.image]);
  const keep = (next) => { save(s.key, next); setHold(null); };

  // Playing runs through the shots the way the cut does.
  const clock = useRef({}); clock.current = { local, f, s, sc };
  useEffect(() => {
    if (!playing) return; let raf, was = performance.now();
    const tick = (at) => { const c = clock.current, n = c.local + (at - was) / 1000, L = c.sc.clock.get(c.f.id).len; was = at; if (n < L) { c.local = n; setLocal(n); } else { const i = c.s.frames.indexOf(c.f), x = c.s.frames[i + 1]; if (!x) { setLocal(L); return setPlaying(false); } c.f = x; c.local = 0; onPick(x.id); setLocal(0); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [playing]);
  const play = () => { setHold(null); setSpot(null); setTool(null); if (look === 'picture') setLook('code'); if (!playing && f === s.frames.at(-1) && local >= len - 0.05) go(s.frames[0].id); setPlaying(!playing); };
  const shotBy = (n) => { setPlaying(false); const i = s.frames.indexOf(f) + n; if (s.frames[i]) go(s.frames[i].id); };
  const stepBy = (n, big) => (still || big ? shotBy(n) : seek(Math.round(now * FPS + n) / FPS));
  const mark = (k) => { const x = r2(now), m = { ...marks, [k]: marks[k] === x ? undefined : x }; if (m.a != null && m.z != null && m.a > m.z) delete m[k === 'a' ? 'z' : 'a']; setPlaying(false); setMarks(m); };
  const base = () => straight(sc.camera(f.id, local));

  // Walking: held keys move the camera a little every frame, so it glides.
  const walk = useRef(new Set()), fast = useRef(false), here = useRef(); here.current = { sc, base };
  useEffect(() => {
    if (!down.size) return; let raf, was = performance.now();
    const tick = (at) => {
      const dt = Math.min(0.05, (at - was) / 1000) * (fast.current ? 6 : 2.2), m = [0, 0, 0]; was = at; for (const k of walk.current) KEYS[k].forEach((v, i) => { m[i] += v; });
      setHold((cur) => { const c = cur || here.current.base(), { F, R } = basis(c), flat = Math.hypot(F[0], F[2]) || 1; return { ...c, aim: c.aim.map((v, i) => v + dt * (R[i] * m[0] + (i === 1 ? m[1] : (F[i] / flat) * m[2]))) }; });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [down.size > 0]);
  const keys = useRef(); keys.current = (ev) => {
    const k = ev.key.toLowerCase();
    if (ev.type !== 'keydown') { fast.current = ev.shiftKey; if (ev.type === 'blur' ? walk.current.size : walk.current.delete(k)) { if (ev.type === 'blur') walk.current.clear(); setDown(new Set(walk.current)); } return; }
    if (!sc || typing(document.activeElement) || document.querySelector('.modal, .menu') || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const on = (fn) => { ev.preventDefault(); ev.stopImmediatePropagation(); fn(); }; fast.current = ev.shiftKey;
    if (k === ' ' && !still) return on(play); if (k === 'arrowleft') return on(() => stepBy(-1, ev.shiftKey)); if (k === 'arrowright') return on(() => stepBy(1, ev.shiftKey));
    if (!still && !ev.repeat && (k === 'i' || k === 'o')) return on(() => mark(k === 'i' ? 'a' : 'z'));
    if (k === 'escape' && (tool || spot)) return on(() => { setTool(null); setSpot(null); }); if (k === 'escape' && hold) return on(() => setHold(null)); if (k === 'escape' && (marks.a != null || marks.z != null)) return on(() => setMarks({}));
    if (KEYS[k]) on(() => { if (walk.current.has(k)) return; setPlaying(false); walk.current.add(k); setDown(new Set(walk.current)); });
  };
  useEffect(() => { const h = (ev) => keys.current(ev.key ? ev : { type: 'blur', key: '' }), on = [['keydown', h, true], ['keyup', h, true], ['blur', h]]; on.forEach((x) => addEventListener(...x)); return () => on.forEach((x) => removeEventListener(...x)); }, []);

  const write = async (args, ok) => { try { await saved(e.id); const r = await q.run('block', { id: e.id, ...args }); toast(r.failed ? `${r.ok} scenes written, ${r.failed} left. ${r.error}` : ok || 'Scene written', r.failed ? 'warn' : 'ok'); return true; } catch (err) { if (!err.cancelled) toast(err.message, 'error', err.status === 412 ? { label: 'Settings', run: () => { location.hash = location.hash.replace(/\/s\/([^/]+).*/, '/s/$1/settings'); } } : undefined); return false; } };
  const byHand = () => { const f0 = s.frames[0], at = still ? defaultMarks([...new Set(s.frames.flatMap((x) => (x.cast || []).map((c) => c.id)))]) : stateAt(e, s.scene, f0).marks; save(s.key, startBlocking(s.frames, at, ents[s.location]?.data.stage)); };

  // Comments wait here while the AI is busy, then go to it together.
  const talk = b?.talk || [], [queue, setQueue] = useState([]), [failed, setFailed] = useState(() => new Set()), sending = useRef(null);
  const setTalk = (fn) => { const x = fn(talk).slice(-60); save(s.key, { ...b, talk: x }); };
  const ask = (ids) => { setFailed((was) => new Set([...was].filter((x) => !ids.includes(x)))); setQueue((was) => [...new Set([...was, ...ids])]); };
  const due = queue.filter((id) => talk.some((c) => c.id === id && !c.done));
  useEffect(() => {
    if (!due.length || live || sending.current) return; sending.current = due;
    write({ key: s.key, talk: due }, 'Scene changed').then((ok) => { const ids = sending.current; sending.current = null; if (!ok) setFailed((was) => new Set([...was, ...ids])); setQueue((was) => was.filter((x) => !ids.includes(x))); });
  }, [due.join(), !!live, queue]);
  const post = (text, send, at) => { const id = uid(), ranged = marks.a != null || marks.z != null, from = placeOf(marks.a ?? 0), to = placeOf(marks.z ?? total); setTalk((x) => [...x, { id, at: Date.now(), text, ...(at || (ranged ? { ...from, f2: to.f, t2: to.t } : { f: f.id, ...(still ? {} : { t: r2(local) }) })), ...(spot && !at ? { box: spot.box, who: spot.who } : {}) }]); if (send) ask([id]); setSpot(null); setTool(null); setMarks({}); };
  if (!s || !f) return <div className="empty" style={{ margin: 'auto' }}><div className="ico"><Box size={28} /></div><h3>{e.type === 'chapter' ? 'No panels yet' : 'No shots yet'}</h3></div>;

  const bare = all.filter((x) => !x.blocking && x.frames.length), head = (
    <header className="sx-head">
      <div className="sx-id"><ScenePick all={all} s={s} ents={ents} pick={(x) => { setPlaying(false); setSel(null); go(x.frames[0].id); }} />{sc && <Versions b={b} back={(p) => { const { past, talk: said, ...was } = b; keep({ ...p.b, ...(said ? { talk: said } : {}), past: [...past.filter((x) => x !== p), { at: Date.now(), label: 'Before going back', b: was }].slice(-6) }); }} />}</div>
      {sc ? <div className="sx-seg" role="group" aria-label="Show">{[['code', 'Scene', Clapperboard], ['depth', 'Depth', Layers], ...(f.image ? [['picture', 'Picture', ImageIcon]] : [])].map(([k, l, Icon]) => <button key={k} aria-pressed={look === k} onClick={() => { if (k === 'picture') { setPlaying(false); setHold(null); } setLook(k); }}><Icon size={15} />{l}</button>)}</div> : <span />}
      <div className="sx-acts">{live ? <span className="sx-live"><i />{live.state === 'queued' ? 'Waiting' : 'Staging'}<JobBar job={live} /><button className="sx-ib" title="Stop" aria-label="Stop" onClick={() => q.cancel(live.id)}><X size={14} /></button></span> : bare.length > 1 && canWrite && <button className="sx-b" onClick={() => write({ keys: bare.map((x) => x.key) })}><Sparkles size={14} />Stage {bare.length} scenes</button>}
        {sc && <More e={e} s={s} ents={ents} keep={keep} write={() => write({ key: s.key, fresh: true })} canWrite={canWrite && !live} toast={toast} update={update} drop={() => save(s.key, undefined)} />}</div>
    </header>);
  if (!sc) return (
    <div className="sx room">{head}
      <div className="sx-start sx-card"><Box size={34} strokeWidth={1.4} /><h3>Stage this scene</h3><p>{s.frames.length} {still ? 'panel' : 'shot'}{s.frames.length === 1 ? '' : 's'}{ents[s.location] ? ` at ${ents[s.location].name}` : ''}</p>
        <div className="row wrap" style={{ justifyContent: 'center' }}>{canWrite && <button className="sx-b go" disabled={!!live} onClick={() => write({ key: s.key })}><Sparkles size={15} />Write with AI</button>}<button className="sx-b" disabled={!!live} onClick={byHand}><Hand size={15} />Start by hand</button><CopyFrom e={e} ents={ents} s={s} keep={(x) => save(s.key, x)} /></div></div>
    </div>);

  const path = framesOf(e).find((x) => x.f.id === f.id)?.path, drawing = q.find('image', e.id, { frameId: f.id }), own = !!b.shots?.[f.id]?.cam?.length, lens = Math.round(mmOf((hold || sc.camera(f.id, local)).fov));
  const zoom = (mm) => { const c = hold || base(); setPlaying(false); setHold({ ...c, fov: fovOf(clamp(mm, 10, 200)) }); };
  const auto = () => { const { cam, lens: _, roll, ...rest } = b.shots[f.id]; keep({ ...b, shots: { ...b.shots, [f.id]: rest } }); };
  const labelOf = (id) => s.labels[s.frames.findIndex((x) => x.id === id)], ranged = marks.a != null || marks.z != null, clear = () => setMarks({});
  const when = (c) => { const l = labelOf(c.f); return !l ? 'Scene' : `${still ? 'Panel' : 'Shot'} ${l}${c.t == null ? '' : ` · ${mmss(c.t)}`}${c.f2 ? ` to ${c.f2 === c.f ? '' : `${labelOf(c.f2) || '?'} · `}${mmss(c.t2)}` : ''}`; };
  const open = talk.filter((c) => !c.done), shown = open.filter((c) => c.box && c.f === f.id && (still || c.f2 || Math.abs((c.t || 0) - local) < 0.3));
  return (
    <div className="sx room">{head}
      <div className={'sx-grid' + (tab === 'code' ? ' wide' : '')}>
        <section className="sx-card sx-player">
          <View sc={sc} f={f} s={s} e={e} local={local} hold={hold} setHold={setHold} stop={() => setPlaying(false)} playing={playing} look={look} name={name} tool={tool} spot={spot} onSpot={(x) => { setSpot(x); setTool(null); setTab('talk'); }} pins={shown.map((c) => ({ ...c, n: talk.indexOf(c) + 1 }))} down={down}
            onTap={(id) => { if (id) { setSel({ who: id }); setTab('plan'); } else if (!still && !hold) play(); }} />
          <div className="sx-controls">
            {still ? <input className="sx-range" type="range" min="0" max={Math.max(4, sc.end + 1)} step="0.05" value={t} style={{ '--at': `${(t / Math.max(4, sc.end + 1)) * 100}%` }} aria-label="Moment of the panel" onChange={(ev) => keep({ ...b, shots: { ...b.shots, [f.id]: { ...b.shots?.[f.id], from: +ev.target.value } } })} />
              : <Rail cut={cut} total={total} now={now} seek={seek} marks={marks} notes={notes} talk={open} />}
            <div className="sx-tools">
              <div className="sx-time"><b>{mmss(still ? t : now)}</b>{!still && <span>{mmss(total)}</span>}</div>
              <div className="sx-transport"><button onClick={() => stepBy(-1)} title={still ? 'Panel before (←)' : 'Frame before (←)'} aria-label={still ? 'Panel before' : 'Frame before'}><SkipBack size={18} fill="currentColor" /></button>
                {!still && <button className="play" onClick={play} title={`${playing ? 'Pause' : 'Play'} (Space)`} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>}
                <button onClick={() => stepBy(1)} title={still ? 'Next panel (→)' : 'Next frame (→)'} aria-label={still ? 'Next panel' : 'Next frame'}><SkipForward size={18} fill="currentColor" /></button></div>
              <div className="sx-marks">{!still && <>{ranged && <button className="sx-b clear" onClick={clear} title="Clear range (Esc)"><X size={13} />Clear</button>}<button className="sx-b" aria-pressed={marks.a != null} onClick={() => mark('a')} title="Range starts here (I)"><kbd>I</kbd>In</button><button className="sx-b" aria-pressed={marks.z != null} onClick={() => mark('z')} title="Range ends here (O)"><kbd>O</kbd>Out</button></>}</div>
            </div>
            <div className="sx-cam">
              <button className="sx-b" aria-pressed={!!hold} onClick={() => { setPlaying(false); setHold(hold ? null : base()); }}><Video size={15} />Move camera</button>
              <label className="sx-lens"><span>Lens</span><input className="sx-range" type="range" min="10" max="135" value={Math.min(135, lens)} style={{ '--at': `${((Math.min(135, lens) - 10) / 125) * 100}%` }} aria-label="Lens" onChange={(ev) => zoom(+ev.target.value)} /></label>
              <Mm value={lens} set={zoom} />
              <span className="sp" />
              {hold ? <><button className="sx-b quiet" onClick={() => setHold(null)}>Cancel</button>{!still && local > 0.2 && <button className="sx-b" onClick={() => keep(placeCamera(sc, f.id, hold, local, true))}><Film size={14} />Move to here</button>}<button className="sx-b go" onClick={() => keep(placeCamera(sc, f.id, hold, local, false))}><Check size={14} />Use camera</button></>
                : <>{own && <button className="sx-b quiet" title="Frame it from its size, angle and move" onClick={auto}><RotateCcw size={14} />Reset {still ? 'panel' : 'shot'}</button>}<DrawButton e={e} f={f} path={path} busy={drawing} saved={saved} q={q} toast={toast} /></>}
            </div>
          </div>
        </section>
        <aside className="sx-card sx-side">
          <div className="sx-seg full" role="tablist">{[['talk', 'Comments', open.length + notes.length], ['plan', 'Plan'], ['code', 'Code']].map(([k, l, n]) => <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}{n > 0 && <em>{n}</em>}</button>)}</div>
          {tab === 'talk' && <Talk talk={talk} notes={notes} s={s} still={still} canWrite={canWrite} live={live} queue={queue} sending={sending.current || []} failed={failed} when={when} post={post} ask={ask} setTalk={setTalk} tool={tool} setTool={(k) => { setPlaying(false); setHold(null); if (look === 'picture') setLook('code'); setSpot(null); setTool(tool === k ? null : k); }} spot={spot} clearSpot={() => setSpot(null)} stop={() => setPlaying(false)}
            here={ranged ? when({ ...placeOf(marks.a ?? 0), f2: placeOf(marks.z ?? total).f, t2: placeOf(marks.z ?? total).t }) : when({ f: f.id, ...(still ? {} : { t: local }) })}
            jump={(c) => { if (labelOf(c.f)) { setPlaying(false); go(c.f, still ? 0 : Math.min(c.t || 0, sc.clock.get(c.f).len)); } }}
            see={(n) => { const id = n.id || f.id, k = sc.clock.get(id); setPlaying(false); go(id, n.t == null ? 0 : clamp((n.t - k.from) / (k.rate || 1), 0, k.len)); }} fine={(n) => { const x = s.frames.find((y) => y.id === n.id); setFrame(x.id, { fine: [...(x.fine || []), n.kind] }); }} />}
          {tab === 'plan' && <div className="sx-pane"><Plan sc={sc} s={s} f={f} t={t} hold={hold} setHold={(c) => { setPlaying(false); setHold(c); }} local={local} sel={sel} setSel={setSel} keep={(x) => { setPlaying(false); save(s.key, x); }} name={name} ents={ents} /></div>}
          {tab === 'code' && <div className="sx-pane"><Code key={s.key} b={b} s={s} ents={ents} save={(x) => save(s.key, x)} hist={hist} /></div>}
          <footer><Export e={e} s={s} /></footer>
        </aside>
        <Strip sc={sc} s={s} f={f} e={e} go={(id) => { setPlaying(false); go(id); }} bad={new Set(notes.map((n) => n.id))} said={open} />
      </div>
    </div>
  );
}

function Mm({ value, set }) {
  const [text, setText] = useState(null), done = () => { if (text && +text) set(+text); setText(null); };
  return <label className="sx-mm"><input inputMode="numeric" value={text ?? value} aria-label="Lens in millimeters" onFocus={(ev) => ev.target.select()} onChange={(ev) => setText(ev.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={done} onKeyDown={(ev) => { if (ev.key === 'Enter') ev.target.blur(); }} />mm</label>;
}

function ScenePick({ all, s, ents, pick }) {
  const m = useMenu();
  return <><button className="sx-pick" onClick={m.open}><b>Scene {s.n}</b><span className="ell">{ents[s.location]?.name || s.title || ''}</span><ChevronDown size={14} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={360}><div className="sx-scenes">{all.map((x) => <button key={x.key} aria-pressed={x.key === s.key} disabled={!x.frames.length} onClick={() => { m.close(); pick(x); }}><b>{x.n}</b><span className="sp ell">{ents[x.location]?.name || x.title || 'No location'}</span><span className="small mute">{x.labels.length ? `${x.labels[0]}${x.labels.length > 1 ? ` to ${x.labels.at(-1)}` : ''}` : ''}</span>{x.blocking && <Check size={14} />}</button>)}</div></Menu>}</>;
}
function Versions({ b, back }) {
  const m = useMenu(); if (!b.past?.length) return null;
  return <><button className="sx-b" onClick={m.open}><History size={14} />Versions</button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={320}>{[...b.past].reverse().map((p, i) => <button key={p.at + i} onClick={() => { m.close(); back(p); }}><RotateCcw size={14} /><span className="sp ell">Before: {p.label}</span><span className="small mute">{new Date(p.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></button>)}</Menu>}</>;
}
function Export({ e, s }) {
  const m = useMenu(), q = useJobs(), { toast, saved } = useStudio(), busy = q.find('film', e.id);
  const run = async (all) => { m.close(); try { await saved(e.id); const r = await q.run('film', { id: e.id, key: s.key, all }); toast('Saved to Exports', 'ok', { label: 'Show', run: () => api.post('/reveal', { path: r.path }) }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } };
  return <><button className="sx-b wide" disabled={!!busy} onClick={m.open}>{busy ? <Spinner /> : <Download size={16} />}{busy ? 'Exporting' : 'Export'}</button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={250}>{!s.still && <button onClick={() => run(false)}><Film size={14} />Motion film</button>}<button onClick={() => run(true)}><FolderOpen size={14} />{s.still ? 'Every panel' : 'Every shot'} with depth and prompts</button></Menu>}</>;
}
// Scenes of the whole series that are already code, from either medium.
const coded = (ents, not) => Object.values(ents).filter((x) => ['chapter', 'episode'].includes(x.type)).flatMap((x) => scenesOf(x).filter((s) => s.blocking && s.key !== not).map((s) => ({ e: x, s })));
function CopyFrom({ ents, s, keep, plain }) {
  const m = useMenu(), list = useMemo(() => coded(ents, s.key), [ents, s.key]); if (!list.length) return null;
  return <>{plain ? <button onClick={m.open}><Copy size={14} />Copy another scene</button> : <button className="sx-b" onClick={m.open}><Copy size={15} />Copy a scene</button>}
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} width={360} placeholder="Search scenes…" items={list.map(({ e, s: x }) => ({ id: x.key, label: `${e.name}, scene ${x.n}`, hint: ents[x.location]?.name || '' }))} onPick={(x) => { m.close(); keep(copyBlocking(list.find((y) => y.s.key === x.id).s, s.frames)); }} />}</>;
}
function More({ s, ents, keep, write, canWrite, toast, update, drop }) {
  const m = useMenu(), loc = ents[s.location], go = (fn) => () => { m.close(); fn(); }, same = JSON.stringify(loc?.data.stage || []) === JSON.stringify(s.blocking.set || []);
  return <><button className="sx-ib" onClick={m.open} title="More" aria-label="More"><MoreHorizontal size={16} /></button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={260}>
    {canWrite && <button onClick={go(write)}><Sparkles size={14} />Write it again</button>}
    {loc && !same && s.blocking.set?.length > 0 && <button onClick={go(() => { update(loc.id, (cur) => ({ ...cur, data: { ...cur.data, stage: s.blocking.set } })); toast(`Set saved for ${loc.name}`, 'ok'); })}><MapPin size={14} /><span className="ell">Save set for {loc.name}</span></button>}
    {loc?.data.stage?.length > 0 && !same && <button onClick={go(() => keep({ ...s.blocking, set: structuredClone(loc.data.stage) }))}><MapPin size={14} /><span className="ell">Use the set of {loc.name}</span></button>}
    <CopyFrom ents={ents} s={s} keep={(x) => { m.close(); keep(x); }} plain />
    <div className="menu-sep" /><button className="danger" onClick={go(drop)}><Trash2 size={14} />Remove scene code</button></Menu>}</>;
}
function DrawButton({ e, f, path, busy, saved, q, toast }) {
  const can = useConnected('image'); if (!can || !path) return null;
  return <button className="sx-b ai" disabled={!!busy || f.final} onClick={async () => { try { await saved(e.id); await q.run('image', { id: e.id, frame: path, frameId: f.id }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } }}>{busy ? <Spinner /> : <Sparkles size={14} />}{f.image ? 'Redraw' : 'Draw'}</button>;
}

// ---------- The view ----------
// Drawn small while something moves and sharp once it stands still.
function paint(cv, sc, view, { w, h, sharp, deep }) {
  const W = Math.round(Math.min(w, sharp ? 1440 : 704)), H = Math.round((W * h) / w), c = cv.getContext('2d'); if (W < 2 || H < 2) return null;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const im = c.createImageData(W, H), r = drawView(sc, view, { w: W, h: H, data: im.data }); if (deep) im.data.set(depthPicture(r)); c.putImageData(im, 0, 0); return { w: W, h: H, ids: r.ids.slice() };
}
const seenBy = (sc, id, local, cam) => { const v = sc.look(id, local); return cam ? { ...v, cam, at: projector(cam) } : v; };
const at100 = ([x0, y0, x1, y1]) => ({ left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` });
function View({ sc, f, s, e, local, hold, setHold, stop, playing, look, name, onTap, tool, spot, onSpot, pins, down: held }) {
  const cv = useRef(), box = useRef(), pic = useRef(), aspect = ratio(frameAspect(e, f)), [size, setSize] = useState([0, 0]), [rect, setRect] = useState(null), picture = look === 'picture' && f.image, deep = look === 'depth';
  useEffect(() => { const ro = new ResizeObserver(([x]) => setSize([x.contentRect.width, x.contentRect.height])); ro.observe(box.current); return () => ro.disconnect(); }, []);
  const [bw, bh] = size, w = Math.floor(Math.min(bw, bh * aspect)), h = Math.floor(w / aspect);
  const draw = useCallback((sharp) => { if (w > 2 && cv.current) pic.current = paint(cv.current, sc, seenBy(sc, f.id, local, hold), { w: w * Math.min(2, devicePixelRatio || 1), h: h * Math.min(2, devicePixelRatio || 1), sharp, deep }); }, [sc, f.id, local, hold, w, h, deep]);
  useEffect(() => { if (picture) return; draw(false); if (playing) return; const x = setTimeout(() => draw(true), 90); return () => clearTimeout(x); }, [draw, playing, picture]);
  const cam = () => hold || straight(sc.camera(f.id, local)), now = useRef(); now.current = { cam, setHold, stop };
  useEffect(() => { const el = cv.current; if (!el) return; const on = (ev) => { ev.preventDefault(); const N = now.current; N.stop(); const c = N.cam(); N.setHold({ ...c, dist: clamp(c.dist * Math.exp(ev.deltaY * 0.0012), 0.25, 80) }); }; el.addEventListener('wheel', on, { passive: false }); return () => el.removeEventListener('wheel', on); }, [picture]);
  // Everybody and everything inside a stretch of the picture.
  const within = (x0, y0, x1, y1) => { const p = pic.current; if (!p) return []; const n = new Map(); for (let y = Math.max(0, Math.floor(y0 * p.h)); y < Math.min(p.h, y1 * p.h); y += 2) for (let x = Math.max(0, Math.floor(x0 * p.w)); x < Math.min(p.w, x1 * p.w); x += 2) { const i = p.ids[y * p.w + x]; if (i > 1) n.set(i, (n.get(i) || 0) + 1); } const area = Math.max(1, ((x1 - x0) * p.w * (y1 - y0) * p.h) / 4); return [...n].filter(([, c]) => c > area * 0.04).sort((a, b) => (b[0] >= 100) - (a[0] >= 100) || b[1] - a[1]).map(([i]) => (i >= PERSON ? { who: sc.ids[i - PERSON], name: name(sc.ids[i - PERSON]) } : i >= 100 ? { name: sc.b.props[i - 100]?.name } : { name: sc.b.set[i - 2]?.name })).filter((x) => x.name).filter((x, _, l) => x.who || !l.some((y) => y.who)); };
  const near = ([x, y]) => within(x - 0.004, y - 0.006, x + 0.004, y + 0.006), done = (r) => onSpot({ box: r.map(r3), who: (r.length === 2 ? near(r) : within(...r)).map((x) => x.name).slice(0, 4) });
  const down = (ev) => {
    if (ev.button > 2) return; ev.preventDefault(); document.activeElement?.blur?.(); stop();
    const r = cv.current.getBoundingClientRect(), at = (m) => [clamp((m.clientX - r.left) / r.width, 0, 1), clamp((m.clientY - r.top) / r.height, 0, 1)], a = at(ev), c0 = cam(), pan = ev.shiftKey || ev.button === 2, { R, U } = basis(c0); let moved = false, last = null;
    const mv = (m) => {
      const dx = m.clientX - ev.clientX, dy = m.clientY - ev.clientY; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; if (tool === 'pin') return;
      if (tool) { const z = at(m); last = [Math.min(a[0], z[0]), Math.min(a[1], z[1]), Math.max(a[0], z[0]), Math.max(a[1], z[1])]; setRect(last); return; }
      if (pan) { const k = (2 * c0.dist * Math.tan((c0.fov * Math.PI) / 360)) / r.height; setHold({ ...c0, aim: c0.aim.map((v, i) => v - R[i] * dx * k + U[i] * dy * k) }); } else setHold({ ...c0, az: norm(c0.az - dx * 0.35), el: clamp(c0.el + dy * 0.25, -80, 88) });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setRect(null); if (tool === 'pin') done(a); else if (tool) { if (last) done(last); } else if (!moved && ev.button === 0) onTap(near(a)[0]?.who); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const Mark = ({ box: r, n, draft }) => (r.length === 2 ? <span className={'sx-pin' + (draft ? ' draft' : '')} style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%` }}>{n}</span> : <i className={'sx-rect' + (draft ? ' draft' : '')} style={at100(r)}>{n && <span>{n}</span>}</i>), kb = (k, l = k) => <kbd className={held.has(k) ? 'down' : ''}>{l.toUpperCase()}</kbd>;
  return (
    <div className="sx-view" ref={box}>
      <div className="sx-screen" style={{ width: w, height: h }}>
        {picture ? <img src={assetUrl(f.image)} alt="" /> : <canvas ref={cv} className={tool ? 'aim' : ''} onPointerDown={down} onContextMenu={(ev) => ev.preventDefault()} aria-label="Scene through the camera" />}
        {!picture && !hold && !playing && pins.map((c) => <Mark key={c.id} box={c.box} n={c.n} />)}{rect && <Mark box={rect} draft />}{spot && !hold && <Mark box={spot.box} n="+" draft />}
        <span className="sx-badge">{hold ? <><i />Moving camera</> : `${s.still ? 'Panel' : 'Shot'} ${s.labels[s.frames.indexOf(f)]}`}</span>
        {tool && <span className="sx-tip">{tool === 'box' ? 'Drag over what you mean' : 'Click what you mean'}</span>}
        {hold && !tool && w > 420 && <div className="sx-hints"><span><b className="wasd">{kb('w')}{kb('a')}{kb('s')}{kb('d')}</b>Walk</span><span className="row"><b className="qe">{kb('q')}{kb('e')}</b>Down, up</span><span className="sp" /><span>Drag to look, Shift to slide, wheel to move in</span></div>}
      </div>
    </div>
  );
}

// The whole scene as one line, with its cuts, its range and what was said where.
function Rail({ cut, total, now, seek, marks, notes, talk }) {
  const ref = useRef(), pc = (x) => `${(x / (total || 1)) * 100}%`, from = (id) => cut.find((x) => x.f.id === id)?.from;
  const to = (ev) => { const r = ref.current.getBoundingClientRect(); seek(clamp((ev.clientX - r.left) / r.width, 0, 1) * total); };
  const down = (ev) => { ev.preventDefault(); to(ev); const up = () => { removeEventListener('pointermove', to); removeEventListener('pointerup', up); }; addEventListener('pointermove', to); addEventListener('pointerup', up); };
  const a = marks.a ?? 0, z = marks.z ?? total, ranged = marks.a != null || marks.z != null, bad = new Set(notes.map((n) => n.id));
  return <div className="sx-rail" ref={ref} onPointerDown={down} role="slider" tabIndex={0} aria-label="Time" aria-valuemin={0} aria-valuemax={r1(total)} aria-valuenow={r1(now)}>
    <div className="track">{cut.map((c) => <span key={c.f.id} className={bad.has(c.f.id) ? 'bad' : ''} style={{ flexGrow: c.len }}><i style={{ width: `${clamp((now - c.from) / c.len, 0, 1) * 100}%` }} /></span>)}</div>
    {ranged && <u style={{ left: pc(a), width: pc(z - a) }} />}
    {talk.filter((c) => from(c.f) != null).map((c) => <em key={c.id} style={{ left: pc(from(c.f) + (c.t || 0)) }} />)}
    <b style={{ left: pc(now) }} /></div>;
}

function Strip({ sc, s, f, e, go, bad, said }) {
  const el = useRef(), [all, setAll] = useState(false), [ends, setEnds] = useState([true, true]);
  const see = useCallback(() => { const x = el.current; if (x) setEnds([x.scrollLeft < 2, x.scrollLeft + x.clientWidth > x.scrollWidth - 2]); }, []);
  useEffect(() => { const ro = new ResizeObserver(see); ro.observe(el.current); see(); return () => ro.disconnect(); }, [see, s.frames.length, all]);
  const by = (n) => el.current.scrollBy({ left: n * el.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  return <section className={'sx-card sx-strip' + (all ? ' all' : '')}>
    <div className="sx-sh"><h4>{s.still ? 'Panels' : 'Shots'}<span>{s.frames.length}</span></h4><div>
      {(all || !(ends[0] && ends[1])) && <button className="sx-ib" aria-pressed={all} title={all ? 'One row' : 'Show all'} aria-label={all ? 'One row' : 'Show all'} onClick={() => setAll(!all)}><LayoutGrid size={14} /></button>}
      {!all && !(ends[0] && ends[1]) && <><button className="sx-ib" disabled={ends[0]} aria-label="Scroll left" onClick={() => by(-1)}><ChevronLeft size={15} /></button><button className="sx-ib" disabled={ends[1]} aria-label="Scroll right" onClick={() => by(1)}><ChevronRight size={15} /></button></>}</div></div>
    <div className="sx-thumbs" ref={el} onScroll={see}>{s.frames.map((x, i) => <Thumb key={x.id} sc={sc} x={x} on={x === f} label={s.labels[i]} aspect={ratio(frameAspect(e, x))} go={(id) => { go(id); setAll(false); }} bad={bad.has(x.id)} said={said.filter((c) => c.f === x.id).length} still={s.still} />)}</div></section>;
}
function Thumb({ sc, x, on, label, aspect, go, bad, said, still }) {
  const cv = useRef(), el = useRef(), h = still ? 92 : 76, w = Math.round(clamp(h * aspect, 56, 210));
  useEffect(() => { const id = setTimeout(() => cv.current && paint(cv.current, sc, sc.look(x.id, stillOf(sc, x.id)), { w: w * 2, h: h * 2 }), 60); return () => clearTimeout(id); }, [sc, x.id, w]);
  useEffect(() => { if (on) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [on]);
  return <button ref={el} className={'sx-thumb' + (on ? ' on' : '')} style={{ width: w }} onClick={() => go(x.id)} aria-current={on || undefined} title={x.action || ''}><span className="pic"><canvas ref={cv} style={{ width: w, height: h }} /><em>{label}{x.image && <Check size={11} />}</em>{(bad || said > 0) && <u className={bad ? 'bad' : ''}>{said || ''}</u>}</span>{!still && <span className="cap"><b className="ell">{x.action || x.shot || ''}</b><small>{r1(sc.clock.get(x.id).len)} s</small></span>}</button>;
}

// ---------- Comments ----------
function Talk({ talk, notes, s, still, canWrite, live, queue, sending, failed, when, here, post, ask, setTalk, tool, setTool, spot, clearSpot, stop, jump, see, fine }) {
  const [text, setText] = useState(''), [every, setEvery] = useState(false), ta = useRef(), open = talk.filter((c) => !c.done), waiting = open.filter((c) => !queue.includes(c.id));
  useEffect(() => { if (spot) ta.current?.focus(); }, [spot]);
  const send = (go) => { if (!text.trim()) return; post(text.trim(), go && canWrite); setText(''); };
  const label = (n) => { const j = s.frames.findIndex((x) => x.id === n.id); return j >= 0 ? `${still ? 'Panel' : 'Shot'} ${s.labels[j]}` : 'Scene'; };
  const fix = (list) => post(list.length === 1 ? `Fix this: ${list[0].text}` : `Fix these:\n${list.map((n) => `${label(n)}: ${n.text}`).join('\n')}`, true, list.length === 1 && list[0].id ? { f: list[0].id } : { f: '' });
  const state = (c) => (c.done ? ['done', 'Done'] : failed.has(c.id) ? ['bad', 'Not changed'] : queue.includes(c.id) ? (sending.includes(c.id) ? ['wip', 'Working'] : ['', 'Next']) : ['', 'Open']);
  const list = [...(every ? talk : open)].reverse();
  return <div className="sx-talk">
    <div className="sx-compose">
      <div className="at"><Clock size={14} /><span className="sp ell">{here}</span>{spot && <button onClick={clearSpot} title="Remove the mark"><span className="ell">{spot.who[0] || 'Marked spot'}</span><X size={12} /></button>}</div>
      <textarea ref={ta} value={text} rows={3} maxLength={2000} placeholder={spot?.who[0] ? `What should change about ${spot.who[0]}?` : 'Add a comment…'} aria-label="Comment" onFocus={stop} onChange={(ev) => setText(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(true); } if (ev.key === 'Escape') ev.target.blur(); }} />
      <div className="row"><button className="sx-ib" aria-pressed={tool === 'pin'} title="Point at something" aria-label="Point at something" onClick={() => setTool('pin')}><MapPin size={16} /></button><button className="sx-ib" aria-pressed={tool === 'box'} title="Draw a box" aria-label="Draw a box" onClick={() => setTool('box')}><SquareDashed size={16} /></button><span className="sp" />
        {canWrite && <button className="sx-b quiet" disabled={!text.trim()} onClick={() => send(false)}>Keep for later</button>}<button className="sx-post" disabled={!text.trim()} title={canWrite ? 'Send to the AI (Enter)' : 'Add (Enter)'} aria-label={canWrite ? 'Send to the AI' : 'Add'} onClick={() => send(true)}><ArrowUp size={17} strokeWidth={2.6} /></button></div>
    </div>
    <div className="row"><div className="sx-seg sm">{[[false, 'Open', open.length + notes.length], [true, 'All', talk.length + notes.length]].map(([k, l, n]) => <button key={l} aria-pressed={every === k} onClick={() => setEvery(k)}>{l} {n}</button>)}</div><span className="sp" />{canWrite && waiting.length > 1 && <button className="sx-b ai" onClick={() => ask(waiting.map((c) => c.id))}><Send size={13} />Send {waiting.length}</button>}</div>
    <div className="sx-entries">
      {list.map((c) => { const [k, l] = state(c); return <article key={c.id}>
        <div className="row"><button className="jump" onClick={() => jump(c)}><b>{talk.indexOf(c) + 1}</b>{when(c)}</button><span className="sp" /><span className={`pill ${k}`}>{l}</span></div>
        {c.who?.length > 0 && <small>{c.who.join(', ')}</small>}<p>{c.text}</p>{c.reply && <div className="reply"><Sparkles size={13} /><span>{c.reply}</span></div>}
        {k !== 'wip' && <div className="acts">{!c.done && canWrite && !queue.includes(c.id) && <button onClick={() => ask([c.id])}>{failed.has(c.id) ? 'Try again' : 'Send to AI'}</button>}<button onClick={() => setTalk((x) => x.map((y) => (y.id === c.id ? { ...y, done: !y.done } : y)))}>{c.done ? 'Open again' : 'Mark done'}</button><button onClick={() => setTalk((x) => x.filter((y) => y.id !== c.id))}>Delete</button></div>}
      </article>; })}
      {notes.length > 0 && <div className="row sx-ch"><b className="sp">Checks</b>{canWrite && notes.length > 1 && <button className="sx-b ai" disabled={!!live} onClick={() => fix(notes)}><Sparkles size={13} />Fix all</button>}</div>}
      {notes.map((n, i) => <article key={`n${i}`}><div className="row"><button className="jump" onClick={() => see(n)}>{label(n)}{n.t != null && !still ? ` · ${mmss(n.t)}` : ''}</button><span className="sp" /><span className="pill warn">Check</span></div><p>{n.text}</p>
        <div className="acts">{canWrite && <button disabled={!!live} onClick={() => fix([n])}>Fix with AI</button>}{n.id && <button onClick={() => fine(n)}>Looks fine</button>}</div></article>)}
      {!list.length && !notes.length && <div className="none"><MessageCircle size={34} strokeWidth={1.3} />{talk.length ? 'Nothing open' : 'No comments yet'}</div>}
    </div>
  </div>;
}

// ---------- Plan ----------
function Plan({ sc, s, f, t, hold, setHold, local, sel, setSel, keep, name, ents }) {
  const svg = useRef(), add = useMenu(), b = sc.b, cam = hold || sc.camera(f.id, local), E = eye(cam).pos, { F } = basis(cam);
  const view = useMemo(() => { const xs = [], zs = [], put = (x, z) => { xs.push(x); zs.push(z); }; for (const id of sc.ids) for (const k of sc.tracks[id].keys) put(k.x, k.z); for (const q of b.set || []) if (Math.max(q.w, q.d) < 16) { put(q.x - q.w / 2, q.z - q.d / 2); put(q.x + q.w / 2, q.z + q.d / 2); } for (const x of s.frames) { const p = eye(sc.camera(x.id, 0)).pos; if (Math.hypot(p[0], p[2]) < 14) put(p[0], p[2]); } if (!xs.length) put(0, 0); const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, r = clamp(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2 + 1, 3, 20); return [cx - r, cz - r, r * 2]; }, [sc]);
  const [ox, oz, W] = view, u = W / 22, spot = (ev) => { const r = svg.current.getBoundingClientRect(); return [ox + ((ev.clientX - r.left) / r.width) * W, oz + ((ev.clientY - r.top) / r.height) * W]; };
  const drag = (fn, tap) => (ev) => { ev.preventDefault(); ev.stopPropagation(); const a = spot(ev); let moved = false; const mv = (m) => { if (!moved && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) < 3) return; moved = true; fn(spot(m), a); }; const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) tap?.(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); };
  const half = Math.min(1.2, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * (16 / 9))), dir = Math.atan2(F[0], F[2]), ray = (a) => [E[0] + Math.sin(a) * 40, E[2] + Math.cos(a) * 40];
  const base = useRef(b), latest = useRef(b); latest.current = b; const grip = () => { base.current = latest.current; };
  const who = sel?.who && sc.ids.includes(sel.who) ? sel.who : null, shape = sel?.set && (b.set || []).find((x) => x.id === sel.set), person = (id, patch) => keep(editPerson(base.current, id, t, patch, sc));
  const setShape = (id, patch) => keep({ ...latest.current, set: latest.current.set.map((x) => (x.id === id ? { ...x, ...patch } : x)) });
  const missing = [...new Set(s.frames.flatMap((x) => [...(x.cast || []).map((c) => c.id), ...(x.extras || [])]))].filter((id) => !sc.ids.includes(id) && name(id)), key = who && b.people[who].keys.find((k) => Math.abs(k.t - t) < 0.12);
  const look = who && [...b.people[who].keys].reverse().find((k) => k.t <= t + 0.05 && k.look !== undefined)?.look;
  return <>
    <div className="row sx-ph"><b className="sp">Floor plan</b><button className="sx-b" onClick={add.open}><Plus size={14} />Add</button></div>
    {add.anchor && <Menu anchor={add.anchor} onClose={add.close} width={210}>
      {missing.map((id) => <button key={id} onClick={() => { add.close(); keep(editPerson(b, id, 0, { x: 0, z: 0, face: 0 })); setSel({ who: id }); }}><User size={14} />{name(id)}</button>)}{missing.length > 0 && <div className="menu-sep" />}
      {SHAPES.map((k) => <button key={k} onClick={() => { add.close(); const id = `s${uid().slice(0, 6)}`, [w, h, d] = NEW[k]; keep({ ...b, set: [...(b.set || []), { id, k, name: `${cap(k)} ${(b.set || []).filter((x) => x.k === k).length + 1}`, x: r1(ox + W / 2), z: r1(oz + W / 2 - 2), w, h, d }] }); setSel({ set: id }); }}><Box size={14} />{cap(k)}</button>)}</Menu>}
    <svg ref={svg} className="plan-svg sx-plan" viewBox={`${ox} ${oz} ${W} ${W}`} role="group" aria-label="Floor plan" onPointerDown={() => setSel(null)}>
      <defs><pattern id="sxgrid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" className="pl-grid" /></pattern></defs>
      <rect x={ox} y={oz} width={W} height={W} fill="url(#sxgrid)" />
      {(b.set || []).map((q) => <g key={q.id} transform={`translate(${q.x} ${q.z}) rotate(${-(q.turn || 0)})`} className={`sx-shape${shape?.id === q.id ? ' on' : ''}${WALKABLE.has(q.k) ? ' low' : ''}`} onPointerDown={(ev) => { grip(); drag(([x, z], a) => { const o = base.current.set.find((y) => y.id === q.id); setShape(q.id, { x: r1(o.x + x - a[0]), z: r1(o.z + z - a[1]) }); }, () => setSel({ set: q.id }))(ev); }}><title>{q.name}</title>{['pillar', 'ball'].includes(q.k) ? <circle r={q.w / 2} /> : <rect x={-q.w / 2} y={-q.d / 2} width={q.w} height={q.d} />}</g>)}
      <path className="pl-cone" d={`M${E[0]} ${E[2]} L${ray(dir + half)} L${ray(dir - half)} Z`} />
      {sc.ids.map((id, i) => { const tr = sc.tracks[id], end = tr.keys.at(-1)?.t || 0, pts = []; for (let k = tr.keys[0]?.t || 0; k <= end + 0.01; k += 0.15) { const p = sc.spot(id, k); pts.push(`${p.x.toFixed(2)},${p.z.toFixed(2)}`); } return <polyline key={id} className="sx-way" points={pts.join(' ')} style={{ stroke: css(i), strokeWidth: u * 0.14, opacity: who === id ? 1 : 0.45 }} />; })}
      {who && sc.tracks[who].keys.filter((k) => !k.stay).map((k, i) => <circle key={i} cx={k.x} cy={k.z} r={u * 0.22} className="sx-key" style={{ fill: css(sc.ids.indexOf(who)) }} />)}
      <g className="pl-cam" transform={`translate(${E[0]} ${E[2]}) rotate(${-D(dir) + 180}) scale(${u * 1.5})`} onPointerDown={(ev) => { const c = hold || straight(sc.camera(f.id, local)); drag(([x, z], a) => { setHold({ ...c, aim: [c.aim[0] + x - a[0], c.aim[1], c.aim[2] + z - a[1]] }); })(ev); }}><title>Camera</title><rect x="-.27" y="-.12" width=".54" height=".4" rx=".08" /><path d="M-.14 -.12 L-.22 -.36 H.22 L.14 -.12 Z" /></g>
      {sc.ids.map((id, i) => { const p = sc.person(id, t), h = (p.face * Math.PI) / 180; return <g key={id} transform={`translate(${p.x} ${p.z}) scale(${u})`}>
        <path className="sx-turn" transform={`translate(${Math.sin(h) * 1.05} ${Math.cos(h) * 1.05}) rotate(${-p.face + 180})`} d="M0 -.32 L.32 .2 H-.32 Z" fill={css(i)} onPointerDown={(ev) => { grip(); drag(([x, z]) => person(id, { face: Math.round(norm(D(Math.atan2(x - p.x, z - p.z))) / 5) * 5 }), () => setSel({ who: id }))(ev); }}><title>Turn</title></path>
        <g className={'sx-who' + (who === id ? ' on' : '')} onPointerDown={(ev) => { grip(); drag(([x, z]) => person(id, { x: r1(x), z: r1(z) }), () => setSel({ who: id }))(ev); }}><title>{name(id)}</title><circle r=".7" fill={css(i)} /><text y=".26" textAnchor="middle">{name(id)[0]?.toUpperCase()}</text></g></g>; })}
    </svg>
    {who && <div className="sx-edit"><div className="row"><i className="sx-dot" style={{ background: css(sc.ids.indexOf(who)) }} /><b className="sp ell">{name(who)}</b><span className="small mute">{t.toFixed(1)} s</span>{key && b.people[who].keys.length > 1 && <button className="btn sm ghost icon" title="Forget this moment" aria-label="Forget this moment" onClick={() => keep({ ...b, people: { ...b.people, [who]: { ...b.people[who], keys: b.people[who].keys.filter((k) => k !== key) } } })}><Trash2 size={14} /></button>}</div>
      <div className="sx-two"><label className="f">Pose<select className="sel" value={sc.stance(who, t)} onChange={(ev) => keep(editPerson(b, who, t, { pose: ev.target.value }, sc))}>{POSE_NAMES.map((p) => <option key={p} value={p}>{cap(p)}</option>)}</select></label>
        <label className="f">Looks at<select className="sel" value={look?.who || (look === 'ahead' || !look ? '' : 'point')} onChange={(ev) => keep(editPerson(b, who, t, { look: ev.target.value ? { who: ev.target.value } : 'ahead' }, sc))}><option value="">Straight ahead</option>{look && look !== 'ahead' && !look.who && <option value="point">Something here</option>}{sc.ids.filter((x) => x !== who).map((x) => <option key={x} value={x}>{name(x)}</option>)}</select></label></div></div>}
    {shape && <div className="sx-edit"><div className="row"><input className="inp sp" value={shape.name} aria-label="Name" onChange={(ev) => setShape(shape.id, { name: ev.target.value.replace(/"/g, '') })} /><button className="btn sm ghost icon danger" title="Delete" aria-label="Delete" onClick={() => { keep({ ...b, set: b.set.filter((x) => x.id !== shape.id) }); setSel(null); }}><Trash2 size={14} /></button></div>
      <div className="sx-four">{[['w', 'Width'], ['h', 'Height'], ['d', 'Depth'], ['turn', 'Turn']].map(([k, l]) => <label key={k} className="f">{l}<input className="inp" type="number" step={k === 'turn' ? 15 : 0.1} value={shape[k] ?? 0} onChange={(ev) => ev.target.value !== '' && setShape(shape.id, { [k]: k === 'turn' ? +ev.target.value : Math.max(0.05, +ev.target.value) })} /></label>)}</div></div>}
    {!who && !shape && <div className="sx-cast">{sc.ids.map((id, i) => <button key={id} className="chip click" onClick={() => setSel({ who: id })}><i className="sx-dot" style={{ background: css(i) }} />{name(id)}</button>)}</div>}
  </>;
}

// The code itself. It is kept as you type, as long as it can be read.
function Code({ b, s, ents, save, hist }) {
  const people = useMemo(() => ({ ...Object.fromEntries(Object.values(ents).filter((x) => x.type === 'character').map((c) => [c.id, c.name])), ...Object.fromEntries(s.frames.flatMap((f) => f.extras || []).map((x) => [x, extraLabel(x)])) }), [ents, s.frames]);
  const frames = s.frames.map((f, i) => ({ ...f, label: s.labels[i] })), print = (x) => printScene(x, { people, frames, still: s.still });
  const [text, setText] = useState(() => print(b)), [errors, setErrors] = useState([]), mine = useRef(b), ta = useRef(), nums = useRef();
  useEffect(() => { if (mine.current !== b) { mine.current = b; setText(print(b)); setErrors([]); } }, [b]);
  useEffect(() => {
    const id = setTimeout(() => { const r = parseScene(text, { people, frames, was: b }); setErrors(r.errors); if (r.errors.length || print(r.blocking) === print(b)) return; const next = { ...r.blocking, ...(b.past ? { past: b.past } : {}), ...(b.talk ? { talk: b.talk } : {}) }; mine.current = next; hist?.brk(); save(next); }, 450);
    return () => clearTimeout(id);
  }, [text]);
  const jump = (n) => { const l = text.split('\n'), from = l.slice(0, n - 1).join('\n').length + (n > 1 ? 1 : 0); ta.current.focus(); ta.current.setSelectionRange(from, from + l[n - 1].length); ta.current.scrollTop = (n - 4) * 18; };
  const bad = new Set(errors.map((x) => x.line));
  return <div className="sx-code">
    <div className="sx-ed"><div className="sx-nums" ref={nums} aria-hidden="true">{text.split('\n').map((_, i) => <span key={i} className={bad.has(i + 1) ? 'bad' : ''}>{i + 1}</span>)}</div>
      <textarea ref={ta} value={text} spellCheck={false} wrap="off" aria-label="Scene code" onChange={(ev) => setText(ev.target.value)} onScroll={(ev) => { nums.current.scrollTop = ev.target.scrollTop; }} onKeyDown={(ev) => { if (ev.key === 'Tab') { ev.preventDefault(); const el = ev.target, a = el.selectionStart; setText(`${text.slice(0, a)}  ${text.slice(el.selectionEnd)}`); requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2)); } }} /></div>
    {errors.length > 0 && <div className="sx-errs">{errors.slice(0, 5).map((x, i) => <button key={i} onClick={() => jump(x.line)}><b>{x.line}</b>{x.text}</button>)}</div>}
  </div>;
}

// Keeps a scene's code with its chapter or episode.
export const saveScene = (e, key, blocking) => withBlocking(e, key, blocking, uid());
