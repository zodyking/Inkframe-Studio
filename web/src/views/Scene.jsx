// The scene as code, played and changed by hand: the same page for anime shots and manga panels. Everything here edits
// one thing, the scene's blocking, so the player, the plan, the code and the AI always agree.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, Sparkles, Code2, ListChecks, Plus, Trash2, History, Download, MoreHorizontal, Crosshair, Send, X, Check, Copy, Box, User, Film, FolderOpen, MapPin, RotateCcw, ChevronDown, Hand } from 'lucide-react';
import { SHAPES, WALKABLE, copyBlocking, editPerson, mmOf, fovOf, placeCamera, scenesOf, startBlocking, stillOf, straight, withBlocking } from '@shared/blocking.js';
import { drawView, figureOf, PERSON } from '@shared/raster.js';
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
import { useDark } from '../ui/Set.jsx';
import './scene.css';

const D = (r) => (r * 180) / Math.PI, r1 = (x) => Math.round(x * 10) / 10, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mmss = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1), ratio = (a) => { const [w, h] = String(a || '16:9').split(':').map(Number); return w && h ? w / h : 16 / 9; };
const css = (i) => `rgb(${figureOf(i)[1].join()})`;
const NEW = { box: [1, 1, 1], wall: [4, 2.8, 0.2], pillar: [0.5, 3, 0.5], platform: [3, 0.4, 3], steps: [2, 0.9, 1.6], ramp: [2, 0.8, 3], ball: [1, 1, 1] };

// pick: the shot or panel to open on. save(blocking): keeps it with the episode or chapter. setFrame(id, patch): changes a shot or panel.
export default function Scene({ e, pick, onPick, save, setFrame, hist }) {
  const { ents, toast, saved, update } = useStudio(), q = useJobs(), { dark } = useDark(), canWrite = useConnected('text');
  const all = useMemo(() => scenesOf(e), [e]), s = all.find((x) => x.frames.some((f) => f.id === pick)) || all.find((x) => x.frames.length) || all[0];
  const f = s?.frames.find((x) => x.id === pick) || s?.frames[0], still = !!s?.still, b = s?.blocking;
  const sc = useMemo(() => (b ? openCode(e, s, ents) : null), [b, s?.frames, ents]);
  const [local, setLocal] = useState(0), [playing, setPlaying] = useState(false), [hold, setHold] = useState(null), [sel, setSel] = useState(null), [tab, setTab] = useState('plan'), [look, setLook] = useState('code');
  const len = sc?.clock.get(f?.id)?.len || 0, t = sc && f ? sc.world(f.id, local) : 0, name = (id) => speakerName(ents, id) || extraLabel(id);
  const notes = useMemo(() => (sc ? codeNotes(e, s, ents, (x) => ratio(frameAspect(e, x))).filter((n) => !s.frames.find((x) => x.id === n.id)?.fine?.includes(n.kind)) : []), [sc]);
  const live = q.find('block', e.id), go = (id, at = 0) => { onPick(id); setLocal(at); setHold(null); };
  useEffect(() => { if (sc && f) setLocal(stillOf(sc, f.id)); }, [f?.id, !!sc]);
  useEffect(() => { if (hold || !f?.image) setLook('code'); }, [hold, f?.image]);
  const keep = (next) => { save(s.key, next); setHold(null); };

  // Playing runs through the shots the way the cut does.
  const clock = useRef({}); clock.current = { local, f, s, sc };
  useEffect(() => {
    if (!playing) return; let raf, was = performance.now();
    const tick = (now) => { const c = clock.current, n = c.local + (now - was) / 1000, L = c.sc.clock.get(c.f.id).len; was = now; if (n < L) { c.local = n; setLocal(n); } else { const i = c.s.frames.indexOf(c.f), x = c.s.frames[i + 1]; if (!x) { setLocal(L); return setPlaying(false); } c.f = x; c.local = 0; onPick(x.id); setLocal(0); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [playing]);
  const play = () => { setHold(null); setLook('code'); if (!playing && f === s.frames.at(-1) && local >= len - 0.05) go(s.frames[0].id); setPlaying(!playing); };
  const stepBy = (n) => { setPlaying(false); const i = s.frames.indexOf(f) + n; if (s.frames[i]) go(s.frames[i].id); };
  const keys = useRef(); keys.current = (ev) => {
    if (!sc || typing(document.activeElement) || document.querySelector('.modal, .menu') || ev.altKey) return;
    const k = ev.key.toLowerCase(), on = (fn) => { ev.preventDefault(); ev.stopImmediatePropagation(); fn(); };
    if (ev.ctrlKey || ev.metaKey) return;
    if (k === ' ' && !still) return on(play); if (k === 'arrowleft') return on(() => stepBy(-1)); if (k === 'arrowright') return on(() => stepBy(1)); if (k === 'escape' && hold) return on(() => setHold(null));
    const m = { w: [0, 0, 1], s: [0, 0, -1], a: [-1, 0, 0], d: [1, 0, 0], q: [0, -1, 0], e: [0, 1, 0] }[k];
    if (m) on(() => { const c = hold || straight(sc.camera(f.id, local)), { F, R } = basis(c), flat = Math.hypot(F[0], F[2]) || 1, by = ev.shiftKey ? 0.5 : 0.15; setPlaying(false); setHold({ ...c, aim: c.aim.map((v, i) => v + by * (R[i] * m[0] + (i === 1 ? m[1] : (F[i] / flat) * m[2]))) }); });
  };
  useEffect(() => { const h = (ev) => keys.current(ev); addEventListener('keydown', h, true); return () => removeEventListener('keydown', h, true); }, []);

  const write = async (args, ok) => { try { await saved(e.id); const r = await q.run('block', { id: e.id, ...args }); toast(r.failed ? `${r.ok} scenes written, ${r.failed} left. ${r.error}` : ok || 'Scene written', r.failed ? 'warn' : 'ok'); } catch (err) { if (!err.cancelled) toast(err.message, 'error', err.status === 412 ? { label: 'Settings', run: () => { location.hash = location.hash.replace(/\/s\/([^/]+).*/, '/s/$1/settings'); } } : undefined); } };
  const byHand = () => { const f0 = s.frames[0], marks = still ? defaultMarks([...new Set(s.frames.flatMap((x) => (x.cast || []).map((c) => c.id)))]) : stateAt(e, s.scene, f0).marks; save(s.key, startBlocking(s.frames, marks, ents[s.location]?.data.stage)); };
  if (!s || !f) return <div className="empty" style={{ margin: 'auto' }}><div className="ico"><Box size={28} /></div><h3>{e.type === 'chapter' ? 'No panels yet' : 'No shots yet'}</h3></div>;

  const bare = all.filter((x) => !x.blocking && x.frames.length), head = (
    <div className="sx-head">
      <ScenePick all={all} s={s} ents={ents} pick={(x) => { setPlaying(false); setSel(null); go(x.frames[0].id); }} />
      <span className="sp" />
      {live ? <span className="sx-live"><Spinner /><JobBar job={live} /><button className="btn sm ghost icon" title="Stop" aria-label="Stop" onClick={() => q.cancel(live.id)}><X size={14} /></button></span> : <>
        {bare.length > 1 && canWrite && <button className="btn sm" onClick={() => write({ keys: bare.map((x) => x.key) })}><Sparkles size={14} />Stage {bare.length} scenes</button>}
        {sc && <Versions b={b} back={(p) => { const { past, ...now } = b; keep({ ...p.b, past: [...past.filter((x) => x !== p), { at: Date.now(), label: 'Before going back', b: now }].slice(-6) }); }} />}
        {sc && <Save e={e} s={s} />}
        {sc && <More e={e} s={s} ents={ents} keep={keep} write={() => write({ key: s.key, fresh: true })} canWrite={canWrite} toast={toast} update={update} drop={() => save(s.key, undefined)} />}
      </>}
    </div>);
  if (!sc) return (
    <div className="sx">{head}
      <div className="empty" style={{ margin: 'auto' }}><div className="ico"><Box size={28} /></div><h3>Stage this scene</h3><p>{s.frames.length} {still ? 'panels' : 'shots'}{ents[s.location] ? ` at ${ents[s.location].name}` : ''}</p>
        <div className="row wrap" style={{ justifyContent: 'center' }}><button className="btn" disabled={!!live} onClick={byHand}><Hand size={15} />Start by hand</button><CopyFrom e={e} ents={ents} s={s} keep={(x) => save(s.key, x)} />{canWrite && <button className="btn pri" disabled={!!live} onClick={() => write({ key: s.key })}><Sparkles size={15} />Write with AI</button>}</div></div>
    </div>);

  const path = framesOf(e).find((x) => x.f.id === f.id)?.path, drawing = q.find('image', e.id, { frameId: f.id }), own = !!b.shots?.[f.id]?.cam?.length;
  const lens = Math.round(mmOf((hold || sc.camera(f.id, local)).fov));
  const zoom = (mm) => { const c = hold || straight(sc.camera(f.id, local)); setPlaying(false); setHold({ ...c, fov: fovOf(mm) }); };
  return (
    <div className="sx">{head}
      <div className={'sx-grid' + (tab === 'code' ? ' wide' : '')}>
        <section className="sx-main">
          <View sc={sc} f={f} s={s} e={e} local={local} hold={hold} setHold={setHold} stop={() => setPlaying(false)} playing={playing} dark={dark} picture={look === 'picture' && f.image} name={name} live={live} write={(instruction, at) => write({ key: s.key, instruction, at }, 'Scene changed')} canWrite={canWrite}
            onTap={(id) => { if (id) { setSel({ who: id }); setTab('plan'); } }}
            bar={<>
              {!still && <><button className="btn sm ghost icon" onClick={() => stepBy(-1)} title="Shot before" aria-label="Shot before"><SkipBack size={15} /></button>
                <button className="sx-play" onClick={play} title={`${playing ? 'Pause' : 'Play'} (Space)`} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
                <button className="btn sm ghost icon" onClick={() => stepBy(1)} title="Next shot" aria-label="Next shot"><SkipForward size={15} /></button>
                <span className="sx-time">{mmss(t)}</span></>}
              {hold ? <><button className="btn sm pri" onClick={() => keep(placeCamera(sc, f.id, hold, local, false))}><Check size={14} />Use camera</button>{!still && local > 0.2 && <button className="btn sm" onClick={() => keep(placeCamera(sc, f.id, hold, local, true))}><Film size={14} />Move to here</button>}<button className="btn sm ghost" onClick={() => setHold(null)}><RotateCcw size={14} />Reset</button></>
                : own && <button className="btn sm ghost" title="Frame it from its size, angle and move" onClick={() => { const { cam, lens: _, roll, ...rest } = b.shots[f.id]; keep({ ...b, shots: { ...b.shots, [f.id]: rest } }); }}><RotateCcw size={14} />Auto camera</button>}
              <span className="sp" />
              <label className="sx-lens" title="Lens">{lens} mm<input type="range" min="10" max="135" value={lens} aria-label="Lens" onChange={(ev) => zoom(+ev.target.value)} /></label>
              {f.image && <div className="seg sm"><button className={look === 'code' ? 'on' : ''} onClick={() => setLook('code')}>Scene</button><button className={look === 'picture' ? 'on' : ''} onClick={() => { setPlaying(false); setLook('picture'); }}>Picture</button></div>}
              <DrawButton e={e} f={f} path={path} busy={drawing} saved={saved} q={q} toast={toast} />
            </>} />
          {!still && <Timeline sc={sc} s={s} f={f} local={local} notes={notes} go={(id, at) => { setPlaying(false); go(id, at); }} />}
          {still && <label className="sx-moment"><span>Moment</span><input type="range" min="0" max={Math.max(4, sc.end + 1)} step="0.05" value={t} aria-label="Moment of the panel" onChange={(ev) => keep({ ...b, shots: { ...b.shots, [f.id]: { ...b.shots?.[f.id], from: +ev.target.value } } })} /><b>{t.toFixed(1)} s</b></label>}
          <Thumbs sc={sc} s={s} f={f} e={e} dark={dark} go={(id) => { setPlaying(false); go(id); }} bad={new Set(notes.map((n) => n.id))} />
        </section>
        <aside className="sx-dock">
          <div className="ed-tabs" role="tablist">{[['plan', 'Plan', MapPin], ['notes', notes.length ? `Notes ${notes.length}` : 'Notes', ListChecks], ['code', 'Code', Code2]].map(([k, l, Icon]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon size={14} />{l}</button>)}</div>
          <div className="sx-pane">
            {tab === 'plan' && <Plan sc={sc} s={s} f={f} t={t} hold={hold} setHold={(c) => { setPlaying(false); setHold(c); }} local={local} sel={sel} setSel={setSel} keep={(x) => { setPlaying(false); save(s.key, x); }} name={name} ents={ents} />}
            {tab === 'notes' && <Notes notes={notes} s={s} sc={sc} go={(n) => { const at = n.t == null ? 0 : Math.max(0, (n.t - sc.clock.get(n.id || f.id).from) / (sc.clock.get(n.id || f.id).rate || 1)); setPlaying(false); go(n.id || f.id, Math.min(at, sc.clock.get(n.id || f.id).len)); }} fine={(n) => { const x = s.frames.find((y) => y.id === n.id); setFrame(x.id, { fine: [...(x.fine || []), n.kind] }); }} fix={canWrite && !live ? () => write({ key: s.key, instruction: `Put these right:\n${notes.map((n) => `${n.id ? `${still ? 'Panel' : 'Shot'} ${s.labels[s.frames.findIndex((x) => x.id === n.id)]}: ` : ''}${n.text}`).join('\n')}` }, 'Scene changed') : null} />}
            {tab === 'code' && <Code key={s.key} b={b} s={s} ents={ents} save={(x) => save(s.key, x)} hist={hist} />}
          </div>
        </aside>
      </div>
    </div>
  );
}

function ScenePick({ all, s, ents, pick }) {
  const m = useMenu();
  return <><button className="btn sm sx-pick" onClick={m.open}><b>Scene {s.n}</b><span className="ell">{ents[s.location]?.name || s.title || ''}</span><ChevronDown size={14} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={360}><div className="sx-scenes">{all.map((x) => <button key={x.key} aria-pressed={x.key === s.key} disabled={!x.frames.length} onClick={() => { m.close(); pick(x); }}><b>{x.n}</b><span className="sp ell">{ents[x.location]?.name || x.title || 'No location'}</span><span className="small mute">{x.labels.length ? `${x.labels[0]}${x.labels.length > 1 ? ` to ${x.labels.at(-1)}` : ''}` : ''}</span>{x.blocking && <Check size={14} />}</button>)}</div></Menu>}</>;
}
function Versions({ b, back }) {
  const m = useMenu(); if (!b.past?.length) return null;
  return <><button className="btn sm ghost" onClick={m.open}><History size={14} />Versions</button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={320}>{[...b.past].reverse().map((p, i) => <button key={p.at + i} onClick={() => { m.close(); back(p); }}><RotateCcw size={14} /><span className="sp ell">Before: {p.label}</span><span className="small mute">{new Date(p.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></button>)}</Menu>}</>;
}
function Save({ e, s }) {
  const m = useMenu(), q = useJobs(), { toast, saved } = useStudio(), busy = q.find('film', e.id);
  const run = async (all) => { m.close(); try { await saved(e.id); const r = await q.run('film', { id: e.id, key: s.key, all }); toast('Saved to Exports', 'ok', { label: 'Show', run: () => api.post('/reveal', { path: r.path }) }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } };
  return <><button className="btn sm ghost" disabled={!!busy} onClick={m.open}>{busy ? <Spinner /> : <Download size={14} />}Save</button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={250}>{!s.still && <button onClick={() => run(false)}><Film size={14} />Motion film</button>}<button onClick={() => run(true)}><FolderOpen size={14} />{s.still ? 'Every panel' : 'Every shot'} with depth and prompts</button></Menu>}</>;
}
// Scenes of the whole series that are already code, from either medium.
const coded = (ents, not) => Object.values(ents).filter((x) => ['chapter', 'episode'].includes(x.type)).flatMap((x) => scenesOf(x).filter((s) => s.blocking && s.key !== not).map((s) => ({ e: x, s })));
function CopyFrom({ ents, s, keep, plain }) {
  const m = useMenu(), list = useMemo(() => coded(ents, s.key), [ents, s.key]); if (!list.length) return null;
  return <>{plain ? <button onClick={m.open}><Copy size={14} />Copy another scene</button> : <button className="btn" onClick={m.open}><Copy size={15} />Copy a scene</button>}
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} width={360} placeholder="Search scenes…" items={list.map(({ e, s: x }) => ({ id: x.key, label: `${e.name}, scene ${x.n}`, hint: ents[x.location]?.name || '' }))} onPick={(x) => { m.close(); keep(copyBlocking(list.find((y) => y.s.key === x.id).s, s.frames)); }} />}</>;
}
function More({ s, ents, keep, write, canWrite, toast, update, drop }) {
  const m = useMenu(), loc = ents[s.location], go = (fn) => () => { m.close(); fn(); }, same = JSON.stringify(loc?.data.stage || []) === JSON.stringify(s.blocking.set || []);
  return <><button className="btn sm ghost icon" onClick={m.open} title="More" aria-label="More"><MoreHorizontal size={16} /></button>{m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={260}>
    {canWrite && <button onClick={go(write)}><Sparkles size={14} />Write it again</button>}
    {loc && !same && s.blocking.set?.length > 0 && <button onClick={go(() => { update(loc.id, (cur) => ({ ...cur, data: { ...cur.data, stage: s.blocking.set } })); toast(`Set saved for ${loc.name}`, 'ok'); })}><MapPin size={14} /><span className="ell">Save set for {loc.name}</span></button>}
    {loc?.data.stage?.length > 0 && !same && <button onClick={go(() => keep({ ...s.blocking, set: structuredClone(loc.data.stage) }))}><MapPin size={14} /><span className="ell">Use the set of {loc.name}</span></button>}
    <CopyFrom ents={ents} s={s} keep={(x) => { m.close(); keep(x); }} plain />
    <div className="menu-sep" /><button className="danger" onClick={go(drop)}><Trash2 size={14} />Remove scene code</button></Menu>}</>;
}
function DrawButton({ e, f, path, busy, saved, q, toast }) {
  const can = useConnected('image'); if (!can || !path) return null;
  return <button className="btn sm ai-btn" disabled={!!busy || f.final} onClick={async () => { try { await saved(e.id); await q.run('image', { id: e.id, frame: path, frameId: f.id }); } catch (err) { if (!err.cancelled) toast(err.message, 'error'); } }}>{busy ? <Spinner /> : <Sparkles size={14} />}{f.image ? 'Redraw' : 'Draw'}</button>;
}

// ---------- The view ----------
// Drawn small while something moves and sharp once it stands still.
function paint(cv, sc, view, { dark, w, h, sharp }) {
  const W = Math.round(Math.min(w, sharp ? 1280 : 704)), H = Math.round((W * h) / w), c = cv.getContext('2d'); if (W < 2 || H < 2) return null;
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const im = c.createImageData(W, H), r = drawView(sc, view, { w: W, h: H, data: im.data, dark }); c.putImageData(im, 0, 0); return { w: W, h: H, ids: r.ids.slice() };
}
const seenBy = (sc, id, local, cam) => { const v = sc.look(id, local); return cam ? { ...v, cam, at: projector(cam) } : v; };
function View({ sc, f, s, e, local, hold, setHold, stop, playing, dark, picture, bar, write, canWrite, live, name, onTap }) {
  const cv = useRef(), box = useRef(), pic = useRef(), aspect = ratio(frameAspect(e, f)), [size, setSize] = useState([0, 0]), [aim, setAim] = useState(false), [rect, setRect] = useState(null), [text, setText] = useState(''), [list, setList] = useState([]);
  useEffect(() => { const ro = new ResizeObserver(([x]) => setSize([x.contentRect.width, x.contentRect.height])); ro.observe(box.current); return () => ro.disconnect(); }, []);
  const [bw, bh] = size, w = Math.floor(Math.min(bw, bh * aspect)), h = Math.floor(w / aspect);
  const draw = useCallback((sharp) => { if (w > 2 && cv.current) pic.current = paint(cv.current, sc, seenBy(sc, f.id, local, hold), { dark, w: w * Math.min(2, devicePixelRatio || 1), h: h * Math.min(2, devicePixelRatio || 1), sharp }); }, [sc, f.id, local, hold, dark, w, h]);
  useEffect(() => { if (picture) return; draw(false); if (playing) return; const x = setTimeout(() => draw(true), 90); return () => clearTimeout(x); }, [draw, playing, picture]);
  useEffect(() => { setRect(null); }, [f.id]);
  const cam = () => hold || straight(sc.camera(f.id, local)), now = useRef(); now.current = { cam, setHold, stop, picture };
  useEffect(() => { const el = cv.current; if (!el) return; const on = (ev) => { ev.preventDefault(); const N = now.current; N.stop(); const c = N.cam(); N.setHold({ ...c, dist: clamp(c.dist * Math.exp(ev.deltaY * 0.0012), 0.25, 80) }); }; el.addEventListener('wheel', on, { passive: false }); return () => el.removeEventListener('wheel', on); }, [picture]);
  // Everybody and everything inside a stretch of the picture.
  const within = (x0, y0, x1, y1) => { const p = pic.current; if (!p) return []; const n = new Map(); for (let y = Math.max(0, Math.floor(y0 * p.h)); y < Math.min(p.h, y1 * p.h); y += 2) for (let x = Math.max(0, Math.floor(x0 * p.w)); x < Math.min(p.w, x1 * p.w); x += 2) { const i = p.ids[y * p.w + x]; if (i > 1) n.set(i, (n.get(i) || 0) + 1); } const area = Math.max(1, ((x1 - x0) * p.w * (y1 - y0) * p.h) / 4); return [...n].filter(([, c]) => c > area * 0.04).sort((a, b) => (b[0] >= 100) - (a[0] >= 100) || b[1] - a[1]).map(([i]) => (i >= PERSON ? { who: sc.ids[i - PERSON], name: name(sc.ids[i - PERSON]) } : i >= 100 ? { name: sc.b.props[i - 100]?.name } : { name: sc.b.set[i - 2]?.name })).filter((x) => x.name); };
  const down = (ev) => {
    if (ev.button > 2) return; ev.preventDefault(); document.activeElement?.blur?.(); stop();
    const r = cv.current.getBoundingClientRect(), at = (m) => [clamp((m.clientX - r.left) / r.width, 0, 1), clamp((m.clientY - r.top) / r.height, 0, 1)], a = at(ev), c0 = cam(), pan = ev.shiftKey || ev.button === 2, { R, U } = basis(c0); let moved = false;
    const mv = (m) => {
      const dx = m.clientX - ev.clientX, dy = m.clientY - ev.clientY; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true;
      if (aim) { const z = at(m); setRect([Math.min(a[0], z[0]), Math.min(a[1], z[1]), Math.max(a[0], z[0]), Math.max(a[1], z[1])]); return; }
      if (pan) { const k = (2 * c0.dist * Math.tan((c0.fov * Math.PI) / 360)) / r.height; setHold({ ...c0, aim: c0.aim.map((v, i) => v - R[i] * dx * k + U[i] * dy * k) }); } else setHold({ ...c0, az: norm(c0.az - dx * 0.35), el: clamp(c0.el + dy * 0.25, -80, 88) });
    };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) { const hit = within(a[0] - 0.004, a[1] - 0.006, a[0] + 0.004, a[1] + 0.006)[0]; onTap(hit?.who); } };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const label = s.labels[s.frames.indexOf(f)], who = rect ? within(...rect) : [];
  const line = () => `${s.still ? 'Panel' : 'Shot'} ${label}${s.still ? '' : ` at ${r1(local)} s`}${who.length ? `, pointing at ${who.map((x) => x.name).join(' and ')}` : ''}: ${text.trim()}`;
  const add = () => { if (!text.trim()) return; setList([...list, line()]); setText(''); setRect(null); setAim(false); };
  const send = () => { const every = text.trim() ? [...list, line()] : list; if (!every.length) return; if (every.length === 1 && text.trim()) write(text.trim(), { frameId: f.id, t: local, who: who.map((x) => x.name) }); else write(every.join('\n')); setList([]); setText(''); setRect(null); setAim(false); };
  return <>
    <div className="sx-view" ref={box}>
      <div className="sx-screen" style={{ width: w, height: h }}>
        {picture ? <img src={assetUrl(f.image)} alt="" /> : <canvas ref={cv} className={aim ? 'aim' : ''} onPointerDown={down} onContextMenu={(ev) => ev.preventDefault()} aria-label="Scene through the camera" title="Drag to look around, Shift to slide, wheel to move closer, W A S D to walk" />}
        {rect && !picture && <i className="sx-rect" style={{ left: `${rect[0] * 100}%`, top: `${rect[1] * 100}%`, width: `${(rect[2] - rect[0]) * 100}%`, height: `${(rect[3] - rect[1]) * 100}%` }} />}
        <span className="sx-no">{label}</span>
      </div>
    </div>
    <div className="sx-bar">{bar}</div>
    {canWrite && <div className="sx-say">
      {list.length > 0 && <div className="sx-list">{list.map((x, i) => <span key={i} className="chip">{x}<button aria-label="Remove note" onClick={() => setList(list.filter((_, j) => j !== i))}><X size={12} /></button></span>)}</div>}
      <div className="row"><button className={'btn sm icon' + (aim ? ' sx-on' : ' ghost')} aria-pressed={aim} title="Point at something" aria-label="Point at something" onClick={() => { setAim(!aim); setRect(null); }}><Crosshair size={15} /></button>
        <input className="inp" value={text} placeholder={who.length ? `Change ${who[0].name}…` : 'Tell the AI what to change…'} aria-label="What to change" onChange={(ev) => setText(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); if (ev.shiftKey) add(); else send(); } }} />
        <button className="btn sm ghost" disabled={!text.trim()} title="Add it and keep looking (Shift Enter)" onClick={add}><Plus size={14} />Note</button>
        <button className="btn sm ai-btn" disabled={!!live || (!text.trim() && !list.length)} onClick={send}><Send size={14} />Send</button></div>
    </div>}
  </>;
}

function Timeline({ sc, s, f, local, notes, go }) {
  const ref = useRef(), lens = s.frames.map((x) => sc.clock.get(x.id).len), total = lens.reduce((a, b) => a + b, 0) || 1, at = lens.slice(0, s.frames.indexOf(f)).reduce((a, b) => a + b, 0) + local;
  const seek = (ev) => { const r = ref.current.getBoundingClientRect(); let x = clamp((ev.clientX - r.left) / r.width, 0, 0.9999) * total; for (const [i, l] of lens.entries()) { if (x < l || i === lens.length - 1) return go(s.frames[i].id, Math.min(x, l)); x -= l; } };
  const down = (ev) => { ev.preventDefault(); seek(ev); const up = () => { removeEventListener('pointermove', seek); removeEventListener('pointerup', up); }; addEventListener('pointermove', seek); addEventListener('pointerup', up); };
  return <div className="sx-line" ref={ref} onPointerDown={down} role="slider" aria-label="Time" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(at)}>{s.frames.map((x, i) => <span key={x.id} className={x === f ? 'on' : ''} style={{ flexGrow: lens[i] }}>{s.labels[i]}{notes.some((n) => n.id === x.id) && <i />}</span>)}<b style={{ left: `${(at / total) * 100}%` }} /></div>;
}

function Thumbs({ sc, s, f, e, dark, go, bad }) {
  return <div className="sx-thumbs">{s.frames.map((x, i) => <Thumb key={x.id} sc={sc} x={x} on={x === f} label={s.labels[i]} aspect={ratio(frameAspect(e, x))} dark={dark} go={go} bad={bad.has(x.id)} />)}</div>;
}
function Thumb({ sc, x, on, label, aspect, dark, go, bad }) {
  const cv = useRef(), el = useRef(), h = 74, w = Math.round(clamp(h * aspect, 40, 168));
  useEffect(() => { const id = setTimeout(() => cv.current && paint(cv.current, sc, sc.look(x.id, stillOf(sc, x.id)), { dark, w: w * 1.6, h: h * 1.6 }), 60); return () => clearTimeout(id); }, [sc, x.id, dark, w]);
  useEffect(() => { if (on) el.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [on]);
  return <button ref={el} className={'sx-thumb' + (on ? ' on' : '')} onClick={() => go(x.id)} title={x.action || ''}><canvas ref={cv} style={{ width: w, height: h }} /><span>{label}{bad && <i />}{x.image && <Check size={11} />}</span></button>;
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
    <div className="row sx-ph"><b className="sp">Floor plan</b><button className="btn sm ghost" onClick={add.open}><Plus size={14} />Add</button></div>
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

function Notes({ notes, s, go, fine, fix }) {
  if (!notes.length) return <div className="sx-clear"><Check size={18} />Nothing to check</div>;
  return <><div className="row sx-ph"><b className="sp">{notes.length} to check</b>{fix && <button className="btn sm ai-btn" onClick={fix}><Sparkles size={13} />Fix with AI</button>}</div>
    {notes.map((n, i) => { const j = s.frames.findIndex((x) => x.id === n.id); return <div key={i} className="sx-note"><button onClick={() => go(n)}>{j >= 0 ? s.labels[j] : `${n.t ?? 0}s`}</button><span className="sp">{n.text}</span>{j >= 0 && <button className="btn ghost sm" onClick={() => fine(n)}>Looks fine</button>}</div>; })}</>;
}

// The code itself. It is kept as you type, as long as it can be read.
function Code({ b, s, ents, save, hist }) {
  const people = useMemo(() => ({ ...Object.fromEntries(Object.values(ents).filter((x) => x.type === 'character').map((c) => [c.id, c.name])), ...Object.fromEntries(s.frames.flatMap((f) => f.extras || []).map((x) => [x, extraLabel(x)])) }), [ents, s.frames]);
  const frames = s.frames.map((f, i) => ({ ...f, label: s.labels[i] })), print = (x) => printScene(x, { people, frames, still: s.still });
  const [text, setText] = useState(() => print(b)), [errors, setErrors] = useState([]), mine = useRef(b), ta = useRef(), nums = useRef();
  useEffect(() => { if (mine.current !== b) { mine.current = b; setText(print(b)); setErrors([]); } }, [b]);
  useEffect(() => {
    const id = setTimeout(() => { const r = parseScene(text, { people, frames, was: b }); setErrors(r.errors); if (r.errors.length || print(r.blocking) === print(b)) return; const next = { ...r.blocking, ...(b.past ? { past: b.past } : {}) }; mine.current = next; hist?.brk(); save(next); }, 450);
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
