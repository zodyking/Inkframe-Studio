// The last page of an episode: every format shown with the episode playing in it, then the files being made.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Captions, Check, CheckCheck, Clapperboard, Download, FileText, Film, FolderOpen, Image as ImageIcon, Pause, Play, RotateCcw, Square, Subtitles, X } from 'lucide-react';
import { FPS, PRESETS, captionCues, captionsOf, cut, mixOf, outputOf, presetOf, ratioOf, shotAt, vertical } from '@shared/editor.js';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { drawFrame } from '../lib/render.js';
import { usePlayer, useClockValue, Screen } from '../lib/player.jsx';
import { usePoster } from '../lib/media.js';
import { typing } from '../lib/cut.js';
import { clearExport, mb, progressOf, sizeOf, startExport, stopExport, useExporting, watchFrames } from '../lib/exporting.js';
import { StepBar } from '../ui/Flow.jsx';
import './export.css';

const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const reveal = (path) => api.post('/reveal', { path }).catch(() => {});

// YouTube comes in four sizes of one picture; the rest have a tile each, laid out in rows of equal height.
const SIZES = ['yt-720', 'yt-1080', 'yt-1440', 'yt-2160'];
const ROWS = [['yt-shorts', 'tiktok', 'ig-reels', 'ig-story', 'ig-portrait', 'ig-square'], ['x-video', 'scope']];
const NAMES = { 'yt-shorts': ['Shorts', 'YouTube'], tiktok: ['TikTok', '9:16'], 'ig-reels': ['Reels', 'Instagram'], 'ig-story': ['Story', 'Instagram'], 'ig-portrait': ['Feed', '4:5'], 'ig-square': ['Square', '1:1'], 'x-video': ['X', '720p'], scope: ['Cinema', '2.39:1'] };
const known = new Set([...SIZES, ...ROWS.flat()]);
const extra = PRESETS.filter((p) => !known.has(p.id)).map((p) => p.id); // formats added later still get a tile
const titleOf = (p) => (p.group === p.label || !p.label ? p.group : `${p.group} ${p.label}`);

const choices = new Map(); // episode id → what was picked, kept while the app is open

export default function Export({ e }) {
  const { ents, nav, sid, toast } = useStudio(), data = e.data;
  const tl = useMemo(() => cut(e), [data]), saved = useMemo(() => captionsOf(data), [data.captions]);
  const cues = useMemo(() => captionCues(tl, saved, ents), [tl, saved, ents]), mix = useMemo(() => mixOf(data), [data.mix]);
  const out = outputOf(data), player = usePlayer({ data, ents, tl, mix }), { clock, playing, setPlaying } = player;
  const [want, setWant] = useState(() => choices.get(e.id) || { ids: [presetOf(out.preset).id], fps: out.fps || 30, burn: saved.on, srt: cues.length > 0, cover: true, script: false, at: (tl.shots[0]?.dur || 0) / 2 });
  const [look, setLook] = useState(() => want.ids[0] || 'yt-1080');
  const set = (patch) => setWant((w) => ({ ...w, ...patch }));
  useEffect(() => { choices.set(e.id, want); }, [want]);
  const at = Math.min(want.at, Math.max(0, tl.total - 0.05));
  useEffect(() => { clock.set(at); }, []);

  const run = useExporting(), mine = run?.eid === e.id ? run : null, busy = !!run && !run.ended;
  const cfg = useMemo(() => ({ ...saved, on: want.burn }), [saved, want.burn]);
  const picked = PRESETS.filter((p) => want.ids.includes(p.id));
  const toggle = (id) => { const on = want.ids.includes(id); set({ ids: on ? want.ids.filter((x) => x !== id) : [...want.ids, id] }); if (!on) setLook(id); };
  // Opening a format picks it. Pressing the one already on screen drops it again.
  const press = (id) => { if (want.ids.includes(id) && look !== id) setLook(id); else toggle(id); };
  const preset = presetOf(look), blank = tl.shots.filter((s) => !s.f.image && !s.f.video).length;

  // The small screens show the same moment as the big one.
  const wall = useRef(new Map()), last = useRef(0);
  const screen = useCallback((id) => (c) => { if (c) wall.current.set(id, c); else wall.current.delete(id); }, []);
  const paint = (t) => {
    const now = performance.now(); if (clock.playing && now - last.current < 80) return; last.current = now;
    for (const [id, c] of wall.current) {
      const p = presetOf(id), W = Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1)), H = Math.round((W * p.h) / p.w);
      if (!W) continue;
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      drawFrame(c.getContext('2d'), W, H, t, { tl, cues, cfg, preset: p }, player.media);
    }
  };

  const keys = useRef(); keys.current = { playing, off: !!mine };
  useEffect(() => {
    const k = (ev) => {
      if (keys.current.off || typing(document.activeElement) || ev.ctrlKey || ev.metaKey || ev.altKey || document.querySelector('.modal, .menu')) return;
      if (ev.key === ' ' && !document.activeElement?.matches?.('button, a')) { ev.preventDefault(); setPlaying(!keys.current.playing); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); clock.set(clock.t - 1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); clock.set(clock.t + 1); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [clock]);

  const go = async () => {
    setPlaying(false);
    const r = await startExport({ e, sid, ents, tl, cues, cfg: saved, mix, main: out.preset, want: { ...want, srt: want.srt && cues.length > 0, presets: picked, at } });
    if (!r) return;
    const done = r.jobs.filter((j) => j.state === 'done'), bad = r.jobs.find((j) => j.state === 'error'), path = done.find((j) => j.path)?.path;
    if (bad) toast(`${bad.label}: ${bad.error}`, 'error');
    else if (done.length === r.jobs.length) toast(`${e.name} exported`, 'ok', path && { label: 'Show', run: () => reveal(path) });
  };

  const files = (want.srt && cues.length ? 1 : 0) + (want.cover ? 1 : 0) + (want.script ? 1 : 0), total = picked.length + files;
  const size = picked.reduce((n, p) => n + sizeOf(p, want.fps, tl.total), 0);

  if (!tl.shots.length) return (
    <div className="prod"><StepBar e={e} stage="export" go={(s) => nav(s.view, e.id, s.sub)} />
      <div className="empty" style={{ margin: 'auto' }}><div className="ico"><Film size={28} /></div><h3>No shots yet</h3><button className="btn pri" onClick={() => nav('anime', e.id, 'production')}><Clapperboard size={15} />Make episode</button></div>
    </div>);

  const tile = (id) => <Format key={id} id={id} name={NAMES[id]?.[0] || presetOf(id).label} note={NAMES[id]?.[1] || presetOf(id).group} on={want.ids.includes(id)} look={look === id} press={press} toggle={toggle} screen={screen} />;
  const tube = SIZES.filter((id) => want.ids.includes(id)), tubeLook = SIZES.includes(look);
  return (
    <div className="prod">
      <StepBar e={e} stage="export" go={(s) => nav(s.view, e.id, s.sub)} />
      <div className="xp">
        <section className="xp-stage">
          {mine && !mine.ended ? <Rendering run={mine} tl={tl} /> : <>
            <Hero player={player} model={{ tl, cues, cfg, preset }} onFrame={paint} toggle={() => setPlaying(!playing)} />
            <div className="xp-bar">
              <button className="btn icon xp-play" onClick={() => setPlaying(!playing)} aria-label={playing ? 'Pause' : 'Play'} title="Play (Space)">{playing ? <Pause size={18} /> : <Play size={18} />}</button>
              <Clock clock={clock} total={tl.total} />
              <span className="sp" />
              <b className="xp-now">{titleOf(preset)}<small>{preset.w} × {preset.h}</small></b>
            </div>
            <Strip tl={tl} clock={clock} stop={() => setPlaying(false)} cover={want.cover ? at : null} />
          </>}
        </section>

        {mine ? <Files run={mine} /> : (
          <section className="xp-side">
            <div className="xp-scroll">
              {blank > 0 && <button className="xp-warn" onClick={() => nav('anime', e.id, 'production')}><AlertTriangle size={16} /><span className="sp">{count(blank, 'shot has', 'shots have')} no picture yet</span>Shoot<ArrowRight size={15} /></button>}
              <h2>Formats</h2>
              <div className="xp-tube">
                <Format id={tubeLook ? look : tube.at(-1) || 'yt-1080'} name="YouTube" note="16:9" on={tube.length > 0} look={tubeLook} screen={screen}
                  press={(id) => (tube.length && !tubeLook ? setLook(tube.at(-1)) : tube.length ? set({ ids: want.ids.filter((x) => !SIZES.includes(x)) }) : toggle(id))}
                  toggle={(id) => (tube.length ? set({ ids: want.ids.filter((x) => !SIZES.includes(x)) }) : toggle(id))} />
                <div className="xp-sizes" role="group" aria-label="YouTube sizes">{SIZES.map((id) => { const p = presetOf(id), on = want.ids.includes(id); return (
                  <button key={id} className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggle(id)}><Tick on={on} /><b>{p.label}</b><small>{p.w} × {p.h}</small></button>); })}</div>
              </div>
              {[...ROWS, ...(extra.length ? [extra] : [])].map((r) => <div key={r[0]} className="xp-row">{r.map(tile)}</div>)}

              <h2>Captions and extras</h2>
              <div className="xp-opts">
                <Option icon={Captions} label="Captions on video" on={want.burn && cues.length > 0} off={!cues.length} set={(burn) => set({ burn })} />
                <Option icon={Subtitles} label="Caption file" note="SRT" on={want.srt && cues.length > 0} off={!cues.length} set={(srt) => set({ srt })} />
                <Option icon={ImageIcon} label="Cover picture" note="PNG" on={want.cover} set={(cover) => set({ cover })} />
                <Option icon={FileText} label="Script" note="Text" on={want.script} set={(script) => set({ script })} />
              </div>
              {want.cover && <Cover tl={tl} at={at} media={player.media} cues={cues} clock={clock} pick={() => { setPlaying(false); set({ at: clock.t }); }} show={() => { setPlaying(false); clock.set(at); }} />}

              <div className="xp-line"><h2 className="sp">Frame rate</h2><div className="seg" role="group" aria-label="Frame rate">{FPS.map((f) => <button key={f} className={want.fps === f ? 'on' : ''} aria-pressed={want.fps === f} onClick={() => set({ fps: f })}>{f} fps</button>)}</div></div>
            </div>
            <footer className="xp-foot">
              <div className="sp"><b>{total ? [picked.length && count(picked.length, 'video'), files && count(files, 'file')].filter(Boolean).join(', ') : 'Nothing picked'}</b>
                {picked.length > 0 && <small>{mmss(tl.total)} long, about {mb(size)}</small>}</div>
              <button className="btn pri xp-go" disabled={!total || busy} onClick={go}><Download size={18} />{busy ? 'Another export is running' : 'Export'}</button>
            </footer>
          </section>)}
      </div>
    </div>
  );
}

const Tick = ({ on }) => <span className={'xp-tick' + (on ? ' on' : '')} aria-hidden="true">{on && <Check size={12} strokeWidth={3.5} />}</span>;

// One format, with the episode playing in its shape.
function Format({ id, name, note, on, look, press, toggle, screen }) {
  const p = presetOf(id), ref = useMemo(() => screen(id), [id, screen]);
  return (
    <div className={'xp-f' + (on ? ' on' : '') + (look ? ' look' : '')} style={{ flexGrow: p.w / p.h }}>
      <button className="xp-pic" style={{ aspectRatio: `${p.w} / ${p.h}` }} onClick={() => press(id)} aria-pressed={on} aria-label={`${name}, ${note}`}><canvas ref={ref} /></button>
      <button className="xp-ck" onClick={() => toggle(id)} tabIndex={-1} aria-hidden="true"><Tick on={on} /></button>
      <span className="xp-n"><b>{name}</b><small>{note}</small></span>
    </div>
  );
}

const Option = ({ icon: Icon, label, note, on, off, set }) => (
  <button className={'xp-opt' + (on ? ' on' : '')} role="switch" aria-checked={on} disabled={off} onClick={() => set(!on)}><Icon size={18} /><span className="sp"><b>{label}</b>{note && <small>{note}</small>}</span><i /></button>);

// Fits a w × h picture in the room there is.
export function useFit(w, h) {
  const box = useRef(), [size, setSize] = useState({ width: 640, height: 360 });
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([en]) => { const r = w / h, W = Math.max(80, Math.min(en.contentRect.width, en.contentRect.height * r)); setSize({ width: Math.floor(W), height: Math.floor(W / r) }); });
    ro.observe(box.current); return () => ro.disconnect();
  }, [w, h]);
  return [box, size];
}

function Hero({ player, model, onFrame, toggle }) {
  const p = model.preset, [box, size] = useFit(p.w, p.h);
  return <div className="xp-hero" ref={box}><div className={'xp-screen' + (vertical(p) ? ' tall' : '')} style={size}><Screen player={player} model={model} onFrame={onFrame} onClick={toggle} /></div></div>;
}

function Clock({ clock, total }) { const t = useClockValue(clock); return <span className="xp-tc">{mmss(t)} / {mmss(total)}</span>; }

// The episode as a strip of film, to move through it.
const CELLS = 12;
function Strip({ tl, clock, stop, cover, done }) {
  const ref = useRef(), head = useRef();
  useEffect(() => { if (!clock) return; const f = (t) => { if (head.current) head.current.style.left = `${(t / (tl.total || 1)) * 100}%`; }; f(clock.t); return clock.sub(f); }, [clock, tl.total]);
  const seek = (ev) => { const r = ref.current.getBoundingClientRect(); clock.set(((ev.clientX - r.left) / r.width) * tl.total); };
  const down = (ev) => {
    if (!clock || ev.button !== 0) return;
    stop(); seek(ev);
    const up = () => { removeEventListener('pointermove', seek); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
    addEventListener('pointermove', seek); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  const shots = useMemo(() => Array.from({ length: CELLS }, (_, i) => shotAt(tl, ((i + 0.5) / CELLS) * tl.total)), [tl]);
  return (
    <div className={'xp-strip' + (clock ? '' : ' busy')} ref={ref} onPointerDown={down}>
      <div className="xp-cells">{shots.map((s, i) => <Cell key={i} f={s?.f} />)}</div>
      {done != null && <i className="xp-todo" style={{ left: `${done * 100}%` }} />}
      {cover != null && <span className="xp-flag" style={{ left: `${(cover / (tl.total || 1)) * 100}%` }} title="Cover picture"><ImageIcon size={11} /></span>}
      <i className="xp-head" ref={head} style={done != null ? { left: `${done * 100}%` } : undefined} />
    </div>
  );
}
function Cell({ f }) { const still = usePoster(f?.image ? null : f?.video, f?.seek), src = f?.image ? assetUrl(f.image) : still; return <span>{src && <img src={src} alt="" draggable={false} />}</span>; }

// The picture that goes with the upload.
function Cover({ tl, at, media, cues, clock, pick, show }) {
  const cv = useRef();
  useEffect(() => {
    const c = cv.current, s = shotAt(tl, at), im = s?.f.image && !s.f.video ? null : s?.f.video, preset = presetOf('yt-720'); let on = true;
    c.width = 320; c.height = 180;
    const draw = (v) => on && drawFrame(c.getContext('2d'), 320, 180, at, { tl, cues, cfg: { on: false }, preset }, { img: (id) => media.img(id), vid: () => v, ready: (x) => x, sets: media.sets });
    if (!im) { (s?.f.image ? media.image(s.f.image) : Promise.resolve()).then(() => draw(null)); return () => { on = false; }; }
    const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = assetUrl(im);
    v.onloadeddata = () => { v.currentTime = Math.min((v.duration || 0) - 0.04, (+s.f.seek || 0) + at - s.start); };
    v.onseeked = () => draw(v); v.onerror = () => draw(null);
    return () => { on = false; v.onloadeddata = v.onseeked = v.onerror = null; v.removeAttribute('src'); v.load(); };
  }, [tl, at]);
  const t = useClockValue(clock), here = Math.abs(t - at) < 0.04;
  return <div className="xp-cover"><button onClick={show} aria-label="Show the cover"><canvas ref={cv} /></button><div><b>Cover</b><small>{mmss(at)}</small></div><span className="sp" /><button className="btn sm" disabled={here} onClick={pick}><ImageIcon size={14} />{here ? 'This frame' : 'Use this frame'}</button></div>;
}

// ---------- While it renders ----------
function Rendering({ run, tl }) {
  const j = run.jobs.find((x) => x.state === 'run') || run.jobs.find((x) => x.state === 'wait') || run.jobs.at(-1);
  const shown = useRef(null); if (j.kind === 'video' || !shown.current) shown.current = run.jobs.find((x) => x === j && x.p)?.p || shown.current || presetOf('yt-1080');
  const p = shown.current, [box, size] = useFit(p.w, p.h), cv = useRef();
  useEffect(() => watchFrames((src) => { const c = cv.current; if (!c) return; const W = Math.min(src.width, Math.round(c.clientWidth * Math.min(2, devicePixelRatio || 1))); if (!W) return; const H = Math.round((W * src.height) / src.width); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } c.getContext('2d').drawImage(src, 0, 0, W, H); }), []);
  return <>
    <div className="xp-hero" ref={box}><div className={'xp-screen' + (vertical(p) ? ' tall' : '')} style={size}><canvas ref={cv} /></div></div>
    <div className="xp-bar"><b className="xp-now l">{j.label}<small>{j.p ? `${j.p.w} × ${j.p.h}` : ''}</small></b><span className="sp" /><span className="xp-tc">{mmss((j.p ? j.done : 1) * tl.total)} / {mmss(tl.total)}</span></div>
    <Strip tl={tl} done={j.p ? j.done : 1} />
  </>;
}

const left = (run, p) => { const s = ((Date.now() - run.started) / 1000) * (1 / p - 1); return p < 0.02 ? 'Starting' : s < 50 ? 'Less than a minute left' : `About ${count(Math.round(s / 60) || 1, 'minute')} left`; };

function Files({ run }) {
  const p = progressOf(run), ok = run.jobs.filter((j) => j.state === 'done'), bad = run.jobs.some((j) => j.state === 'error'), path = ok.find((j) => j.path)?.path;
  const title = !run.ended ? 'Exporting' : bad ? 'Some files failed' : ok.length < run.jobs.length ? 'Stopped' : 'Exported';
  return (
    <section className="xp-side">
      <div className="xp-scroll">
        <div className={'xp-big' + (run.ended ? bad ? ' bad' : ok.length === run.jobs.length ? ' ok' : ' off' : '')} role="status">
          <span>{title}</span>
          {run.ended ? <strong>{ok.length === run.jobs.length ? <CheckCheck size={52} strokeWidth={2.6} /> : `${ok.length} of ${run.jobs.length}`}</strong> : <strong>{Math.floor(p * 100)}<em>%</em></strong>}
          <small>{run.ended ? !ok.length ? 'Nothing saved' : `${count(ok.length, 'file')}, ${mb(ok.reduce((n, j) => n + (j.size || 0), 0))}` : left(run, p)}</small>
          {!run.ended && <i style={{ transform: `scaleX(${p})` }} />}
        </div>
        <ol className="xp-files">{run.jobs.map((j) => <li key={j.id} className={j.state}>
          <span className="xp-shape">{j.p ? <i style={{ aspectRatio: `${j.p.w} / ${j.p.h}`, [vertical(j.p) ? 'height' : 'width']: 30 }}><u style={{ height: `${(j.state === 'done' ? 1 : j.done) * 100}%` }} /></i> : j.kind === 'cover' ? <ImageIcon size={20} /> : j.kind === 'srt' ? <Subtitles size={20} /> : <FileText size={20} />}</span>
          <span className="sp"><b>{j.label}</b><small className={j.error || j.note ? 'bad' : ''}>{j.error || j.note || (j.p ? `${ratioOf(j.p)}, ${j.p.w} × ${j.p.h}` : j.file.split('.').at(-1).toUpperCase())}</small></span>
          {j.state === 'run' && <span className="xp-pc">{j.p ? `${Math.floor(j.done * 100)}%` : ''}</span>}
          {j.state === 'done' && <><span className="xp-pc">{mb(j.size)}</span>{j.path && <button className="btn ghost sm icon" onClick={() => reveal(j.path)} title="Show in folder" aria-label={`Show ${j.label} in its folder`}><FolderOpen size={15} /></button>}<Check size={18} className="okc" strokeWidth={3} /></>}
          {j.state === 'error' && <X size={18} className="badc" strokeWidth={3} />}
          {j.state === 'skip' && <span className="xp-pc">Stopped</span>}
        </li>)}</ol>
      </div>
      <footer className="xp-foot">
        {!run.ended ? <><span className="sp" /><button className="btn" onClick={stopExport}><Square size={14} />Stop</button></> : <>
          <button className="btn" onClick={clearExport}><RotateCcw size={15} />Export more</button>
          <span className="sp" />
          {path && <button className="btn pri xp-go" onClick={() => reveal(path)}><FolderOpen size={18} />Show in folder</button>}</>}
      </footer>
    </section>
  );
}
