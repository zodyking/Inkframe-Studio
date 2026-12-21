// Anime episode video editor: monitor, multi-track timeline, interactive script,
// captions, inspector, director chat and platform exports. Preview and export share one compositor.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, Play, Pause, SkipBack, SkipForward, Scissors, Trash2, Copy, Plus, Type, Music, AudioLines, Wind, ZoomIn, ZoomOut, Maximize2,
  Undo2, Redo2, Download, Clapperboard, Sparkles, Wand2, Captions, Film, Image as ImageIcon, Upload, Volume2, VolumeX, Grid3x3, FolderOpen, Check, X,
  FileText, Subtitles, Star, MessageSquareText, SlidersHorizontal, Mic, Square,
} from 'lucide-react';
import { FORMATS, formatOf } from '@shared/schema.js';
import { MIN_SHOT, stageState, builtFrom, fitDurations, scriptText, planJobs, sunoText } from '@shared/director.js';
import {
  PRESETS, presetOf, ratioOf, vertical, FPS, captionsOf, outputOf, mixOf, captionCues, toSrt, toVtt, cut, shotAt, anchor, applyOps, keepAnchors, carryMedia, onlyMedia, smartColor, speakerColor,
  CAPTION_MODES, CAPTION_PREFIX, CAPTION_STYLES, CAPTION_POS, TRANSITIONS, TITLE_STYLES, MIX_TRACKS,
} from '@shared/editor.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { Media, drawFrame, audioItems, syncClips, exportVideo, exportStill } from '../lib/render.js';
import { Mixer, soundInfo, useSound } from '../lib/sound.js';
import { probe, usePoster } from '../lib/media.js';
import { SmartText } from '../ui/SmartText.jsx';
import { Modal, Spinner, useAsync, Confirm } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import Assistant from '../ui/Assistant.jsx';
import { FrameInspector } from './Frame.jsx';
import { ScriptStage, StaleBanner, AiDraft, mergeDraft, DirectorCard, CueInspector } from './Pipeline.jsx';
import './editor.css';
import { useJobs } from '../lib/jobs.jsx';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tc = (s, fps = 30) => { s = Math.max(0, s); const f = Math.floor((s % 1) * fps); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}:${String(f).padStart(2, '0')}`; };
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const typing = (el) => el && (el.isContentEditable || (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(range|checkbox|color|button|file)$/.test(el.type))));
const download = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
const safeName = (s) => String(s || 'Episode').replace(/[<>:"/\\|?*]/g, '').trim();

// Script while writing, editor once there is a cut.
export function animeMode(e, sub) {
  if (sub === 'script' || sub === 'edit') return sub;
  return (e?.data.scenes || []).length ? 'edit' : 'script';
}

export function EpisodeWorkspace({ e, back }) {
  const { route, nav } = useStudio();
  const mode = animeMode(e, route.sub);
  const setMode = (m) => nav('anime', e.id, m);
  if (mode === 'edit') return <Editor key={e.id} e={e} back={back} setMode={setMode} />;
  return (
    <div className="prod">
      <EpisodeBar e={e} mode={mode} setMode={setMode} back={back} />
      <ScriptStage e={e} medium="anime" state={stageState(e)} next="Editor" onNext={() => setMode('edit')} />
    </div>
  );
}

function EpisodeBar({ e, mode, setMode, back, children }) {
  const { update } = useStudio();
  const fmt = formatOf('anime', e.data.format);
  return (
    <div className="ph ed-bar">
      <button className="btn ghost sm" onClick={back}><ChevronLeft size={14} />Episodes</button>
      <div className="ph-title">
        <span className="small mute">Episode {e.data.number}</span>
        <input className="inp bare" value={e.name} onChange={(ev) => update(e.id, { name: ev.target.value })} />
      </div>
      <div className="seg">
        <button className={mode === 'script' ? 'on' : ''} onClick={() => setMode('script')}><FileText size={14} />Script</button>
        <button className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}><Film size={14} />Editor</button>
      </div>
      <span className="sp" />
      {children}
      <select className="sel fmt" value={fmt.id} onChange={(ev) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, format: ev.target.value } }))} title={fmt.note}>
        {FORMATS.anime.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>
    </div>
  );
}

// ---------- Undo: every change to the episode, coalesced into bursts ----------
function useHistory(e, update) {
  const h = useRef({ past: [], future: [], prev: e.data, updated: e.updated, at: 0, skip: false });
  useEffect(() => {
    const s = h.current;
    const outside = s.updated !== e.updated; s.updated = e.updated;
    if (s.prev === e.data) return;
    // Art, clips and voices arriving from the AI are not an edit: undo keeps them.
    if (outside) { s.skip = false; const add = (d) => carryMedia(s.prev, e.data, d); s.past = s.past.map(add); s.future = s.future.map(add); if (!onlyMedia(s.prev, e.data)) { s.past.push(add(s.prev)); s.future = []; s.at = 0; } }
    else if (s.skip) s.skip = false;
    else { const now = Date.now(); if (now - s.at > 700) { s.past.push(s.prev); if (s.past.length > 200) s.past.shift(); s.future = []; } s.at = now; }
    s.prev = e.data;
  }, [e.data, e.updated]);
  const go = useCallback((from, to) => {
    const s = h.current; if (!s[from].length) return false;
    const d = s[from].pop(); s[to].push(s.prev); s.skip = true; s.at = 0;
    update(e.id, (cur) => ({ ...cur, data: d }));
    return true;
  }, [e.id, update]);
  // brk: the next change is its own undo step. quiet: apply to every version without making a step.
  const brk = useCallback(() => { h.current.at = 0; }, []);
  const quiet = useCallback((fn) => { const s = h.current; s.past = s.past.map(fn); s.future = s.future.map(fn); s.skip = true; }, []);
  return { brk, quiet, undo: () => go('past', 'future'), redo: () => go('future', 'past'), can: () => [h.current.past.length > 0, h.current.future.length > 0] };
}

// ---------- Playback clock: 60fps subscribers without re-rendering the editor ----------
function useClock(total) {
  const c = useRef(null);
  if (!c.current) c.current = { t: 0, playing: false, subs: new Set(), total, set(t) { this.t = clamp(t, 0, this.total); this.subs.forEach((f) => f(this.t)); }, sub(f) { this.subs.add(f); return () => this.subs.delete(f); } };
  c.current.total = total;
  return c.current;
}
function useClockValue(clock, hz = 8) {
  const [t, setT] = useState(clock.t);
  useEffect(() => { let last = 0; return clock.sub((x) => { const now = performance.now(); if (!clock.playing || now - last > 1000 / hz) { last = now; setT(x); } }); }, [clock, hz]);
  return t;
}

// ---------- Editor ----------
function Editor({ e, back, setMode }) {
  const { ents, update, assistant, setAssistant, toast, sid, remove, nav } = useStudio();
  const data = e.data;
  const tl = useMemo(() => cut(e), [data]);
  const cfg = useMemo(() => captionsOf(data), [data.captions]);
  const capCues = useMemo(() => captionCues(tl, cfg, ents), [tl, cfg, ents]);
  const out = outputOf(data), preset = presetOf(out.preset), mix = useMemo(() => mixOf(data), [data.mix]);
  const clock = useClock(tl.total);
  const t = useClockValue(clock);
  const [playing, setPlaying] = useState(false);
  const [sel, setSel] = useState(null); // { kind: shot|line|cue|title|scene, id, line, scene }
  const [left, setLeft] = useState('script');
  const [ai, setAi] = useState(null);
  const [dlg, setDlg] = useState(null); // export | produce | delete
  const hist = useHistory(e, update);
  const latest = useRef(data); latest.current = data;
  const tlRef = useRef(tl); tlRef.current = tl;
  const media = useRef(null);
  if (!media.current) media.current = new Media(() => { media.current.dirty = true; });
  useEffect(() => () => media.current.dispose(), []);

  const run = useCallback((ops) => {
    if (ops.some((o) => !/^set_/.test(o.op))) hist.brk();
    const next = applyOps(latest.current, ops);
    latest.current = next;
    update(e.id, (cur) => ({ ...cur, data: next }));
    return next._last;
  }, [e.id, update, hist.brk]);
  const seek = useCallback((x) => clock.set(x), [clock]);

  // Playback: the clock drives the picture (Monitor) and the sound mix.
  const mixer = useRef(null); mixer.current ||= new Mixer();
  const items = useMemo(() => audioItems(tl, mix), [tl, mix]);
  const itemsRef = useRef(items); itemsRef.current = items;
  useEffect(() => {
    clock.playing = playing;
    if (!playing) return;
    if (clock.t >= tlRef.current.total - 0.05) clock.set(0);
    let raf, last = performance.now();
    const tick = (now) => {
      const nt = clock.t + Math.max(0, now - last) / 1000; last = now;
      if (nt >= tlRef.current.total) { clock.set(tlRef.current.total); setPlaying(false); return; }
      clock.set(nt);
      mixer.current.sync(itemsRef.current, nt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); mixer.current.silence(); };
  }, [playing, clock]);
  useEffect(() => () => mixer.current.close(), []);
  useEffect(() => { if (clock.t > tl.total) clock.set(tl.total); }, [tl.total, clock]);
  // Recorded lines take their real length, so captions and the lines after them stay in step.
  const untimed = tl.lines.filter((l) => l.d.audio && l.d.timed !== l.d.audio).map((l) => l.d.audio).join();
  useEffect(() => {
    if (!untimed) return; let on = true;
    Promise.all([...new Set(untimed.split(','))].map(async (id) => [id, (await soundInfo(id))?.dur])).then((r) => {
      const lengths = Object.fromEntries(r.filter(([, d]) => d > 0).map(([id, d]) => [id, Math.round(d * 100) / 100]));
      if (!on || !Object.keys(lengths).length) return;
      const ops = [{ op: 'time_lines', lengths }];
      hist.quiet((d) => applyOps(d, ops)); run(ops);
    });
    return () => { on = false; };
  }, [untimed]);

  // Selection helpers
  const selShot = sel?.kind === 'shot' || sel?.kind === 'line' ? tl.shots.find((s) => s.id === sel.id) : null;
  const curShot = shotAt(tl, t);
  const select = useCallback((s, go) => { setSel(s); if (go != null) seek(go); }, [seek]);
  const splitAt = () => {
    const T = tlRef.current, c = sel?.kind === 'cue' && T.cues.find((x) => x.id === sel.id);
    if (c) { const id = run([{ op: 'split_cue', id: c.id, at: clock.t - c.start }]); if (id) setSel({ kind: 'cue', id }); return; }
    const s = shotAt(T, clock.t); if (!s || clock.t - s.start < MIN_SHOT || s.start + s.dur - clock.t < MIN_SHOT) return;
    const id = run([{ op: 'split_shot', shot: s.id, at: clock.t - s.start }]); if (id) setSel({ kind: 'shot', id });
  };
  const del = () => {
    if (!sel) return;
    if (sel.kind === 'shot') run([{ op: 'delete_shot', shot: sel.id }]);
    else if (sel.kind === 'line') run([{ op: 'delete_line', shot: sel.id, line: sel.line }]);
    else if (sel.kind === 'cue') run([{ op: 'delete_cue', id: sel.id }]);
    else if (sel.kind === 'title') run([{ op: 'delete_title', id: sel.id }]);
    else if (sel.kind === 'scene') run([{ op: 'delete_scene', scene: sel.scene }]);
    setSel(null);
  };
  const dup = () => { if (sel?.kind === 'shot') { const id = run([{ op: 'duplicate_shot', shot: sel.id }]); if (id) setSel({ kind: 'shot', id }); } };
  const addShot = () => { const after = selShot?.id || curShot?.id; const id = run([after ? { op: 'add_shot', after } : { op: 'add_scene' }]); if (id) setSel({ kind: 'shot', id }); };
  const addCue = (kind) => { const a = anchor(tl, clock.t); const id = run([{ op: 'add_cue', set: { kind, ...a, duration: kind === 'music' ? 30 : kind === 'ambience' ? 15 : 2, volume: kind === 'music' ? 0.6 : 0.9 } }]); setSel({ kind: 'cue', id }); };
  const addTitle = (style = 'title') => { const a = anchor(tl, clock.t); const id = run([{ op: 'add_title', set: { style, text: style === 'card' || style === 'title' ? e.name : '', ...a } }]); setSel({ kind: 'title', id }); };

  // Keyboard
  const keys = useRef(); keys.current = { splitAt, del, dup, hist, playing, setPlaying, fps: out.fps };
  useEffect(() => {
    const k = (ev) => {
      if (typing(document.activeElement) || document.querySelector('.modal')) return;
      const K = keys.current, mod = ev.ctrlKey || ev.metaKey, T = tlRef.current;
      const bounds = T.shots.map((s) => s.start).concat(T.total);
      if (ev.key === ' ') { ev.preventDefault(); K.setPlaying(!K.playing); }
      else if (mod && ev.key.toLowerCase() === 'z') { ev.preventDefault(); (ev.shiftKey ? K.hist.redo : K.hist.undo)(); }
      else if (mod && ev.key.toLowerCase() === 'y') { ev.preventDefault(); K.hist.redo(); }
      else if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); K.dup(); }
      else if (mod) return;
      else if (ev.key === 's' || ev.key === 'S') { ev.preventDefault(); K.splitAt(); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); K.del(); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); clock.set(clock.t - (ev.shiftKey ? 1 : 1 / K.fps)); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); clock.set(clock.t + (ev.shiftKey ? 1 : 1 / K.fps)); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); clock.set([...bounds].reverse().find((b) => b < clock.t - 0.01) ?? 0); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); clock.set(bounds.find((b) => b > clock.t + 0.01) ?? T.total); }
      else if (ev.key === 'Home') clock.set(0);
      else if (ev.key === 'End') clock.set(T.total);
      else if (ev.key === 'Escape') setSel(null);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [clock]);

  // Director chat hooks
  const director = useMemo(() => ({
    playhead: () => clock.t,
    selection: () => (sel ? `${sel.kind} ${sel.id ?? sel.scene}${sel.kind === 'line' ? ` line ${sel.line}` : ''}` : ''),
    onEditor: (ev) => {
      if (ev.seek != null) clock.set(+ev.seek);
      if (ev.select) { const id = ev.select; const T = tlRef.current; const s = T.shots.find((x) => x.id === id); setSel(s ? { kind: 'shot', id } : T.cues.some((c) => c.id === id) ? { kind: 'cue', id } : T.titles.some((x) => x.id === id) ? { kind: 'title', id } : null); }
      if (ev.play != null) setPlaying(!!ev.play);
      if (ev.panel) setLeft(ev.panel);
    },
  }), [clock, sel]);

  const applyDraft = (res) => {
    update(e.id, (cur) => { const d = cur.data; const next = keepAnchors(d, { ...d, scenes: fitDurations(mergeDraft(d.scenes || [], res, ai.scope)) }); return { ...cur, data: { ...next, stages: Number.isInteger(ai.scope) ? next.stages : builtFrom({ ...e, data: next }) } }; });
    setSel(null);
  };
  const st = stageState(e);
  const [canUndo, canRedo] = hist.can();
  const empty = !tl.shots.length;

  return (
    <div className="prod ed">
      <EpisodeBar e={e} mode="edit" setMode={setMode} back={back}>
        <button className="btn sm ghost icon" onClick={hist.undo} disabled={!canUndo} title="Undo (Ctrl Z)"><Undo2 size={15} /></button>
        <button className="btn sm ghost icon" onClick={hist.redo} disabled={!canRedo} title="Redo (Ctrl Shift Z)"><Redo2 size={15} /></button>
        <button className="btn sm" onClick={() => setDlg('produce')} disabled={empty}><Clapperboard size={14} />Produce</button>
        <button className="btn sm pri" onClick={() => setDlg('export')} disabled={empty}><Download size={14} />Export</button>
      </EpisodeBar>

      <div className={'ed-grid' + (assistant ? ' wide-r' : '')}>
        <aside className="ed-left">
          <div className="ed-tabs">
            <button className={left === 'script' ? 'on' : ''} onClick={() => setLeft('script')}><FileText size={14} />Script</button>
            <button className={left === 'media' ? 'on' : ''} onClick={() => setLeft('media')}><ImageIcon size={14} />Shots</button>
            <button className={left === 'captions' ? 'on' : ''} onClick={() => setLeft('captions')}><Captions size={14} />Captions</button>
          </div>
          <div className="ed-pane">
            {left === 'script' && <CutScript e={e} tl={tl} t={t} cfg={cfg} sel={sel} select={select} run={run} stale={st.board.status === 'stale'} onRebuild={() => setAi({ revise: true, initial: 'Update the shots to match the current script.' })} />}
            {left === 'media' && <ShotBin e={e} tl={tl} t={t} sel={sel} select={select} run={run} />}
            {left === 'captions' && <CaptionsPanel e={e} tl={tl} cfg={cfg} cues={capCues} run={run} />}
          </div>
        </aside>

        <section className="ed-center">
          {empty ? (
            <div className="empty" style={{ margin: 'auto' }}>
              <div className="ico"><Film size={28} /></div><h3>Build the cut</h3>
              <div className="row" style={{ justifyContent: 'center' }}>
                <button className="btn" onClick={() => { const id = run([{ op: 'add_scene' }]); setSel({ kind: 'shot', id }); }}><Plus size={15} />Add scene</button>
                <button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />{(data.script?.scenes || []).length ? 'Cut from script' : 'Break down with AI'}</button>
              </div>
            </div>
          ) : <Monitor clock={clock} tl={tl} cues={capCues} cfg={cfg} preset={preset} out={out} media={media.current} playing={playing} setPlaying={setPlaying} run={run} />}
        </section>

        <aside className="ed-right">
          <div className="ed-tabs">
            <button className={!assistant ? 'on' : ''} onClick={() => setAssistant(false)}><SlidersHorizontal size={14} />Inspector</button>
            <button className={assistant ? 'on' : ''} onClick={() => setAssistant(true)}><MessageSquareText size={14} />Director</button>
          </div>
          {assistant ? <Assistant director={director} /> : (
            <div className="ed-pane pad">
              <Inspector e={e} tl={tl} sel={sel} setSel={setSel} run={run} clock={clock} cfg={cfg} setAi={setAi} onDelete={() => setDlg('delete')} />
            </div>
          )}
        </aside>

        <Timeline e={e} tl={tl} clock={clock} playing={playing} setPlaying={setPlaying} sel={sel} select={select} run={run} mix={mix} cfg={cfg} ents={ents} fps={out.fps}
          tools={{ splitAt, del, dup, addShot, addCue, addTitle }} />
      </div>

      {ai && <AiDraft e={e} kind="scenes" {...ai} onClose={() => setAi(null)} onApply={applyDraft} />}
      {dlg === 'produce' && <Modal wide title="Produce" icon={<Clapperboard size={18} className="ai" />} onClose={() => setDlg(null)}><DirectorCard e={e} medium="anime" bare /></Modal>}
      {dlg === 'export' && <ExportDialog e={e} tl={tl} cues={capCues} cfg={cfg} out={out} mix={mix} t={clock.t} onClose={() => setDlg(null)} run={run} />}
      {dlg === 'delete' && <Confirm title={`Delete ${e.name}?`} body="You can undo this right after." onOk={() => { remove(e.id); nav('anime'); }} onClose={() => setDlg(null)} />}
    </div>
  );
}

// ---------- Monitor ----------
function Monitor({ clock, tl, cues, cfg, preset, out, media, playing, setPlaying, run }) {
  const box = useRef(), cv = useRef(), tcRef = useRef();
  const [size, setSize] = useState({ w: 640, h: 360 });
  const model = useRef({}); model.current = { tl, cues, cfg, preset, guides: out.guides };
  media.dirty = true;
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([en]) => {
      const { width, height } = en.contentRect, r = preset.w / preset.h;
      const w = Math.max(80, Math.min(width, height * r)), h = w / r;
      setSize({ w: Math.floor(w), h: Math.floor(h) });
    });
    ro.observe(box.current); return () => ro.disconnect();
  }, [preset.w, preset.h]);
  useEffect(() => {
    let raf, lastT = -1;
    const off = clock.sub(() => {});
    const loop = () => {
      const c = cv.current; if (!c) return;
      const t = clock.t, m = model.current;
      // keep clips in step with the clock
      const vid = syncClips(m.tl, t, media, clock.playing);
      if (media.dirty || t !== lastT || (vid && !vid.paused)) {
        media.dirty = false; lastT = t;
        const dpr = Math.min(2, devicePixelRatio || 1);
        const W = Math.min(preset.w, Math.round(c.clientWidth * dpr)), H = Math.round(W * preset.h / preset.w);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        drawFrame(c.getContext('2d'), W, H, t, m, media);
        if (tcRef.current) tcRef.current.textContent = `${tc(t, out.fps)} / ${tc(m.tl.total, out.fps)}`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); off(); };
  }, [clock, media, preset.w, preset.h, out.fps]);
  const T = tl.shots.map((s) => s.start).concat(tl.total);
  const full = () => { const el = box.current?.parentElement; if (document.fullscreenElement) document.exitFullscreen(); else el?.requestFullscreen?.(); };
  return (
    <div className="mon">
      <div className="mon-stage" ref={box} onDoubleClick={full}>
        <canvas ref={cv} style={{ width: size.w, height: size.h }} onClick={() => setPlaying(!playing)} />
      </div>
      <div className="mon-bar">
        <select className="sel sm mon-preset" value={preset.id} onChange={(ev) => run([{ op: 'set_output', set: { preset: ev.target.value } }])} title="Canvas">
          {Object.entries(Object.groupBy ? Object.groupBy(PRESETS, (p) => p.group) : PRESETS.reduce((a, p) => ((a[p.group] ||= []).push(p), a), {})).map(([g, ps]) => <optgroup key={g} label={g}>{ps.map((p) => <option key={p.id} value={p.id}>{g} {p.label} · {ratioOf(p)}</option>)}</optgroup>)}
        </select>
        <span className="sp" />
        <button className="btn ghost sm icon" onClick={() => clock.set([...T].reverse().find((b) => b < clock.t - 0.01) ?? 0)} title="Previous shot (↑)"><SkipBack size={16} /></button>
        <button className="btn icon play" onClick={() => setPlaying(!playing)} title="Play (Space)">{playing ? <Pause size={18} /> : <Play size={18} />}</button>
        <button className="btn ghost sm icon" onClick={() => clock.set(T.find((b) => b > clock.t + 0.01) ?? tl.total)} title="Next shot (↓)"><SkipForward size={16} /></button>
        <span className="sp mono-tc" ref={tcRef} />
        <button className={'btn ghost sm icon' + (out.guides ? ' on' : '')} onClick={() => run([{ op: 'set_output', set: { guides: !out.guides } }])} title="Safe zones"><Grid3x3 size={15} /></button>
        <button className={'btn ghost sm icon' + (cfg.on ? ' on' : '')} onClick={() => run([{ op: 'set_captions', set: { on: !cfg.on } }])} title="Captions"><Captions size={15} /></button>
        <button className="btn ghost sm icon" onClick={full} title="Full screen"><Maximize2 size={15} /></button>
      </div>
    </div>
  );
}

// ---------- Timeline ----------
const ROWS = [
  { k: 'video', label: 'Video', icon: Film, h: 66 },
  { k: 'clips', label: 'Clips', icon: Volume2, h: 34, mix: true },
  { k: 'text', label: 'Titles', icon: Type, h: 30 },
  { k: 'dialogue', label: 'Dialogue', icon: Mic, h: 34, mix: true },
  { k: 'music', label: 'Music', icon: Music, h: 34, mix: true },
  { k: 'ambience', label: 'Ambience', icon: Wind, h: 34, mix: true },
  { k: 'sfx', label: 'SFX', icon: AudioLines, h: 34, mix: true },
];
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300];

function Timeline({ e, tl, clock, playing, setPlaying, sel, select, run, mix, cfg, ents, fps, tools }) {
  const scroll = useRef(), head = useRef(), tcRef = useRef();
  const [px, setPx] = useState(null);
  const [drop, setDrop] = useState(null); // insertion marker x
  const [ghost, setGhost] = useState(null); // dialogue line being dragged
  const tlRef = useRef(tl); tlRef.current = tl;
  const fit = useCallback(() => { const w = scroll.current?.clientWidth || 800; setPx(clamp((w - 40) / Math.max(5, tl.total), 4, 400)); }, [tl.total]);
  useEffect(() => { if (px == null) fit(); }, [px, fit]);
  const P = px || 30;
  const width = Math.max((tl.total + 8) * P, (scroll.current?.clientWidth || 0));
  const pxRef = useRef(P); pxRef.current = P;
  useEffect(() => clock.sub((t) => {
    if (head.current) head.current.style.transform = `translateX(${t * pxRef.current}px)`;
    if (tcRef.current) tcRef.current.textContent = tc(t, fps);
    const sc = scroll.current; if (clock.playing && sc) { const x = t * pxRef.current; if (x > sc.scrollLeft + sc.clientWidth - 60 || x < sc.scrollLeft) sc.scrollLeft = x - 80; }
  }), [clock, fps]);
  useEffect(() => { clock.set(clock.t); }, [P, clock]);
  const step = STEPS.find((s) => s * P >= 70) || 300;
  const timeAt = (ev) => { const r = scroll.current.getBoundingClientRect(); return (ev.clientX - r.left + scroll.current.scrollLeft) / pxRef.current; };
  const snaps = () => [0, clock.t, ...tlRef.current.shots.flatMap((s) => [s.start, s.start + s.dur])];
  const snap = (x, to = snaps()) => { for (const p of to) if (Math.abs(p - x) * pxRef.current < 7) return p; return x; };

  // Scrub on ruler / empty lane
  const scrub = (ev) => {
    if (ev.button !== 0) return;
    setPlaying(false); clock.set(timeAt(ev));
    const mv = (m) => clock.set(timeAt(m));
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  // Drag a clip: kind shot|cue|title, mode move|trim
  const drag = (ev, item, mode) => {
    if (ev.button !== 0) return;
    ev.stopPropagation();
    const x0 = ev.clientX, orig = { start: item.start, dur: item.dur, seek: +item.seek || 0, clip: item.clip };
    let moved = false, target = null;
    const mv = (m) => {
      const dx = (m.clientX - x0) / pxRef.current;
      if (!moved && Math.abs(m.clientX - x0) < 4) return;
      moved = true;
      if (item.kind === 'shot' && mode === 'trim') run([{ op: 'set_shot', shot: item.id, set: { duration: Math.max(MIN_SHOT, Math.round((snap(orig.start + orig.dur + dx, [clock.t]) - orig.start) * 100) / 100) } }]);
      else if (item.kind === 'shot' && mode === 'head') {
        const by = clamp(r2(dx), orig.clip ? -orig.seek : -600, orig.dur - MIN_SHOT);
        run([{ op: 'set_shot', shot: item.id, set: { duration: r2(orig.dur - by), ...(orig.clip ? { seek: r2(orig.seek + by) } : {}) } }]);
      }
      else if (item.kind === 'shot') {
        const tp = timeAt(m), T = tlRef.current, s = shotAt(T, tp);
        if (!s || s.id === item.id) { target = null; setDrop(null); return; }
        const before = tp < s.start + s.dur / 2;
        target = before ? { before: s.id } : { after: s.id };
        setDrop((before ? s.start : s.start + s.dur) * pxRef.current);
      } else {
        const head = mode === 'head' && Math.min(orig.start + orig.dur - 0.5, Math.max(0, item.kind === 'cue' ? orig.start - orig.seek : 0, snap(orig.start + dx)));
        const set = mode === 'head' ? { ...anchor(tlRef.current, head), duration: r2(orig.start + orig.dur - head), ...(item.kind === 'cue' ? { seek: r2(orig.seek + head - orig.start) } : {}) } : mode === 'trim' ? { duration: Math.max(0.5, Math.round((snap(orig.start + orig.dur + dx) - orig.start) * 100) / 100) } : anchor(tlRef.current, Math.max(0, snap(orig.start + dx)));
        run([{ op: item.kind === 'cue' ? 'set_cue' : 'set_title', id: item.id, set }]);
      }
    };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      setDrop(null);
      if (item.kind === 'shot' && mode === 'move' && target) run([{ op: 'move_shot', shot: item.id, ...target }]);
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
    select({ kind: item.kind, id: item.id });
  };
  // Drag a line of dialogue in time, within its shot or onto another one.
  const dragLine = (ev, l) => {
    if (ev.button !== 0) return;
    ev.stopPropagation(); select({ kind: 'line', id: l.shot, line: l.line });
    const x0 = ev.clientX; let to = null;
    const mv = (m) => { if (to == null && Math.abs(m.clientX - x0) < 4) return; to = clamp(snap(l.start + (m.clientX - x0) / pxRef.current), 0, Math.max(0, tlRef.current.total - 0.1)); setGhost({ key: l.shot + l.line, start: to }); };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setGhost(null);
      const s = to != null && shotAt(tlRef.current, to); if (!s) return;
      run([{ op: 'move_line', shot: l.shot, line: l.line, to: s.id, at: to - s.start }]);
      select({ kind: 'line', id: s.id, line: s.id === l.shot ? l.line : (s.f.dialogue || []).length });
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const isSel = (kind, id, line) => sel?.kind === kind && sel.id === id && (line == null || sel.line === line);
  const setMix = (k, patch) => run([{ op: 'set_mix', set: { [k]: patch } }]);
  // Zoom around a point on screen (the pointer, or the playhead), so it stays put.
  const hold = useRef(null);
  const zoom = useCallback((f, x) => { const sc = scroll.current, p = pxRef.current; if (x == null) { x = clock.t * p - sc.scrollLeft; if (x < 0 || x > sc.clientWidth) x = sc.clientWidth / 2; } hold.current = { t: (sc.scrollLeft + x) / p, x }; setPx(clamp(p * f, 4, 400)); }, [clock]);
  useLayoutEffect(() => { const h = hold.current; hold.current = null; if (h) scroll.current.scrollLeft = h.t * P - h.x; }, [P]);
  useEffect(() => {
    const sc = scroll.current, on = (ev) => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); zoom(ev.deltaY < 0 ? 1.15 : 1 / 1.15, ev.clientX - sc.getBoundingClientRect().left); };
    sc.addEventListener('wheel', on, { passive: false }); return () => sc.removeEventListener('wheel', on);
  }, [zoom]);
  const over = tl.lines.filter((l) => l.over).length;

  return (
    <div className="tlx">
      <div className="tlx-bar">
        <button className="btn ghost sm icon" onClick={() => setPlaying(!playing)} title="Play (Space)">{playing ? <Pause size={15} /> : <Play size={15} />}</button>
        <span className="mono-tc" ref={tcRef}>{tc(clock.t, fps)}</span>
        <span className="tlx-sep" />
        <button className="btn ghost sm" onClick={tools.splitAt} title={sel?.kind === 'cue' ? 'Split sound at playhead (S)' : 'Split at playhead (S)'}><Scissors size={14} />Split</button>
        <button className="btn ghost sm icon" onClick={tools.dup} disabled={sel?.kind !== 'shot'} title="Duplicate (Ctrl D)"><Copy size={14} /></button>
        <button className="btn ghost sm icon" onClick={tools.del} disabled={!sel} title="Delete (Del)"><Trash2 size={14} /></button>
        <span className="tlx-sep" />
        <button className="btn ghost sm" onClick={tools.addShot}><Plus size={14} />Shot</button>
        <button className="btn ghost sm" onClick={() => tools.addTitle('title')}><Type size={14} />Title</button>
        <button className="btn ghost sm" onClick={() => tools.addCue('music')}><Music size={14} />Music</button>
        <button className="btn ghost sm" onClick={() => tools.addCue('ambience')}><Wind size={14} />Ambience</button>
        <button className="btn ghost sm" onClick={() => tools.addCue('sfx')}><AudioLines size={14} />SFX</button>
        <span className="sp" />
        {over > 0 && <button className="btn ghost sm" onClick={() => run([{ op: 'fit_lines' }])} title="Lengthen shots until their dialogue fits"><Mic size={14} />Fit dialogue ({over})</button>}
        <span className="small mute">{tl.shots.length} shots · {mmss(tl.total)}</span>
        <button className="btn ghost sm icon" onClick={() => zoom(1 / 1.4)} title="Zoom out"><ZoomOut size={15} /></button>
        <input type="range" min="4" max="400" value={P} onChange={(ev) => setPx(+ev.target.value)} className="tlx-zoom" />
        <button className="btn ghost sm icon" onClick={() => zoom(1.4)} title="Zoom in"><ZoomIn size={15} /></button>
        <button className="btn ghost sm" onClick={fit}>Fit</button>
      </div>
      <div className="tlx-body">
        <div className="tlx-heads">
          <div className="tlx-rh" />
          <div className="tlx-sh" />
          {ROWS.map((r) => { const m = mix[r.k]; return (
            <div key={r.k} className={'tlx-h' + (m?.mute ? ' muted' : '')} style={{ height: r.h }}>
              <r.icon size={13} /><span className="sp">{r.label}</span>
              {r.mix && <>
                <input type="range" min="0" max="1.5" step="0.05" value={m.vol} onChange={(ev) => setMix(r.k, { vol: +ev.target.value })} title={`Volume ${Math.round(m.vol * 100)}%`} />
                <button className="btn ghost sm icon" onClick={() => setMix(r.k, { mute: !m.mute })} title={m.mute ? 'Unmute' : 'Mute'}>{m.mute ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>
              </>}
            </div>
          ); })}
        </div>
        <div className="tlx-scroll" ref={scroll}>
          <div className="tlx-content" style={{ width }}>
            <div className="tlx-ruler" onPointerDown={scrub}>
              {Array.from({ length: Math.ceil((tl.total + 8) / step) + 1 }, (_, i) => <span key={i} style={{ left: i * step * P }}>{mmss(i * step)}</span>)}
            </div>
            <div className="tlx-scenes">
              {tl.scenes.map((s) => <div key={s.index + ':' + s.start} className={'tlx-scene' + (sel?.kind === 'scene' && sel.scene === s.index ? ' sel' : '')} style={{ left: s.start * P, width: (s.end - s.start) * P - 2 }} onClick={() => select({ kind: 'scene', scene: s.index })} title={s.scene?.summary}>{s.index + 1} · {s.scene?.summary || 'Scene'}</div>)}
            </div>
            <div className="tlx-lane" style={{ height: ROWS[0].h }} onPointerDown={scrub}>
              {tl.shots.map((s) => (
                <div key={s.id} className={'tlx-clip pic' + (isSel('shot', s.id) ? ' sel' : '') + (s.f.key ? ' key' : '')} style={{ left: s.start * P, width: Math.max(3, s.dur * P - 2) }}
                  onPointerDown={(ev) => drag(ev, shotItem(s), 'move')} onDoubleClick={() => clock.set(s.start)}>
                  <Thumb f={s.f} />
                  <span className="lbl">{s.scene + 1}.{+s.path.split('.f')[1] + 1} {s.f.shot || ''}</span>
                  {s.f.video && <Film size={11} className="badge" />}{s.f.key && <Star size={11} className="badge l" />}
                  {s.f.transition && s.f.transition !== 'cut' && <span className="trans" style={{ width: Math.max(8, Math.min(s.dur, +s.f.tdur || 0.5) * P) }} title={TRANSITIONS.find((x) => x[0] === s.f.transition)?.[1]} />}
                  <i className="trim l" onPointerDown={(ev) => drag(ev, shotItem(s), 'head')} />
                  <i className="trim" onPointerDown={(ev) => drag(ev, shotItem(s), 'trim')} />
                </div>
              ))}
              {drop != null && <div className="tlx-drop" style={{ left: drop - 1 }} />}
            </div>
            <div className="tlx-lane" style={{ height: ROWS[1].h }} onPointerDown={scrub}>
              {tl.shots.filter((s) => s.f.video).map((s) => <ClipSound key={s.id} s={s} P={P} sel={isSel('shot', s.id)} onSelect={(ev) => { ev.stopPropagation(); select({ kind: 'shot', id: s.id }); }} />)}
            </div>
            <div className="tlx-lane" style={{ height: ROWS[2].h }} onPointerDown={scrub}>
              {tl.titles.map((x) => <Clip key={x.id} cls={'title ' + x.style} item={{ kind: 'title', ...x }} P={P} sel={isSel('title', x.id)} drag={drag}>{x.text || TITLE_STYLES.find((s) => s[0] === x.style)?.[1]}</Clip>)}
            </div>
            <div className="tlx-lane" style={{ height: ROWS[3].h }} onPointerDown={scrub}>
              {tl.lines.map((l) => { const shot = tl.shots.find((s) => s.path === l.path); const col = speakerColor(cfg, l.d.speaker, ents, l.d.color); return (
                <div key={l.path + '.' + l.line} className={'tlx-clip vo' + (l.d.audio ? ' done' : '') + (l.over ? ' over' : '') + (isSel('line', shot?.id, l.line) ? ' sel' : '')} style={{ left: (ghost?.key === l.shot + l.line ? ghost.start : l.start) * P, width: Math.max(4, l.dur * P - 2), '--c': col }}
                  onPointerDown={(ev) => dragLine(ev, l)} onDoubleClick={() => clock.set(l.start)} title={l.d.text}>
                  <b>{ents[l.d.speaker]?.name || ''}</b> {l.d.text}
                </div>); })}
            </div>
            {['music', 'ambience', 'sfx'].map((k, i) => (
              <div key={k} className="tlx-lane" style={{ height: ROWS[4 + i].h }} onPointerDown={scrub}>
                {tl.cues.filter((c) => (c.kind || 'sfx') === k).map((c) => <Clip key={c.id} cls={'cue ' + k + (c.audio ? ' done' : '')} item={{ kind: 'cue', ...c }} P={P} sel={isSel('cue', c.id)} drag={drag} wave={c.audio}>{c.label || c.prompt || k}</Clip>)}
              </div>
            ))}
            <div className="tlx-head" ref={head}><i /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

const r2 = (x) => Math.round(x * 100) / 100;
const shotItem = (s) => ({ kind: 'shot', id: s.id, start: s.start, dur: s.dur, seek: s.f.seek, clip: !!s.f.video });

function Thumb({ f }) {
  const poster = usePoster(f.image ? null : f.video, f.seek), src = f.image ? assetUrl(f.image) : poster;
  return src ? <img src={src} alt="" draggable={false} /> : <div className="ph-art">{f.action}</div>;
}
// Waveform of the part of a sound that plays.
function Wave({ sound, from = 0, dur, loop, vol = 1 }) {
  const cv = useRef();
  useEffect(() => {
    const c = cv.current; if (!c || !sound?.peaks) return;
    const n = Math.max(1, Math.min(1600, Math.round(dur * 40))), len = sound.peaks.length, x = c.getContext('2d');
    c.width = n; c.height = 40; x.fillStyle = getComputedStyle(c).color;
    for (let i = 0; i < n; i++) { let k = Math.floor(((from + (i / n) * dur) / sound.dur) * len); if (loop) k %= len; const h = Math.max(1, Math.min(1, (sound.peaks[k] || 0) * vol) * 38); if (k < len) x.fillRect(i, (40 - h) / 2, 1, h); }
  }, [sound, from, dur, loop, vol]);
  return <canvas ref={cv} className="wave" />;
}
function ClipSound({ s, P, sel, onSelect }) {
  const f = s.f, sound = useSound(f.video);
  if (sound?.none) return null;
  return (
    <div className={'tlx-clip snd' + (sel ? ' sel' : '') + (f.mute ? ' off' : '')} style={{ left: s.start * P, width: Math.max(3, s.dur * P - 2) }} onPointerDown={onSelect} title={f.mute ? 'Muted' : `Volume ${Math.round((f.volume ?? 1) * 100)}%`}>
      {sound?.peaks && <Wave sound={sound} from={+f.seek || 0} dur={s.dur} vol={f.volume ?? 1} />}
      {f.mute && <VolumeX size={12} className="badge" />}
    </div>
  );
}

function Clip({ cls, item, P, sel, drag, wave, children }) {
  const it = { kind: item.kind, id: item.id, start: item.start, dur: item.dur, seek: item.seek };
  const sound = useSound(wave);
  return (
    <div className={'tlx-clip ' + cls + (sel ? ' sel' : '')} style={{ left: item.start * P, width: Math.max(6, item.dur * P - 2) }} onPointerDown={(ev) => drag(ev, it, 'move')} title={typeof children === 'string' ? children : ''}>
      {sound?.peaks && <Wave sound={sound} from={+item.seek || 0} dur={item.dur} loop={item.kind === 'cue' && cls.includes('ambience')} vol={item.volume ?? 0.8} />}
      <span className="ell">{children}</span>
      <i className="trim l" onPointerDown={(ev) => drag(ev, it, 'head')} />
      <i className="trim" onPointerDown={(ev) => drag(ev, it, 'trim')} />
    </div>
  );
}

// ---------- Interactive script ----------
function CutScript({ e, tl, t, cfg, sel, select, run, stale, onRebuild }) {
  const { ents, byType } = useStudio();
  const [view, setView] = useState('cut');
  const live = useRef();
  const cur = shotAt(tl, t);
  const curLine = tl.lines.find((l) => t >= l.start && t < l.start + l.dur);
  useEffect(() => { live.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [cur?.id]);
  const chars = byType.character || [];
  let lastScene = -1;
  return (
    <div className="cs">
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="seg sm">
          <button className={view === 'cut' ? 'on' : ''} onClick={() => setView('cut')}>Cut</button>
          <button className={view === 'source' ? 'on' : ''} onClick={() => setView('source')}>Screenplay</button>
        </div>
        <span className="sp" />
        {view === 'cut' && <button className="btn ghost sm icon" title="Copy script" onClick={() => navigator.clipboard.writeText(cutText(e, ents))}><Copy size={14} /></button>}
      </div>
      {stale && <StaleBanner e={e} medium="anime" onRebuild={onRebuild} />}
      {view === 'source' ? (
        (e.data.script?.scenes || []).length ? <pre className="cs-src">{scriptText(e.data.script, (x) => ents[x]?.name)}</pre> : <p className="dim small">No screenplay yet.</p>
      ) : tl.shots.map((s) => {
        const f = s.f, header = s.scene !== lastScene; lastScene = s.scene;
        const scene = e.data.scenes[s.scene];
        const on = cur?.id === s.id;
        return (
          <div key={s.id}>
            {header && <div className={'cs-scene' + (sel?.kind === 'scene' && sel.scene === s.scene ? ' sel' : '')} onClick={() => select({ kind: 'scene', scene: s.scene }, s.start)}>
              <span>{s.scene + 1}</span>
              <input className="inp bare" value={scene.summary || ''} placeholder="Scene" onClick={(ev) => ev.stopPropagation()} onChange={(ev) => run([{ op: 'set_scene', scene: s.scene, set: { summary: ev.target.value } }])} />
              <small>{[ents[scene.location]?.name, scene.time].filter(Boolean).join(' · ')}</small>
            </div>}
            <div ref={on ? live : null} className={'cs-shot' + (on ? ' on' : '') + (sel?.id === s.id ? ' sel' : '')}>
              <button className="cs-tc" onClick={() => select({ kind: 'shot', id: s.id }, s.start)}>{mmss(s.start)}</button>
              <div className="sp col" style={{ gap: 2, minWidth: 0 }}>
                <div className="cs-meta">{[f.shot, f.angle, f.move].filter(Boolean).join(' · ') || 'Shot'} <span className="mute">{s.dur}s</span></div>
                <SmartText className="ta bare cs-action" value={f.action || ''} placeholder="Action" onFocus={() => select({ kind: 'shot', id: s.id })} onChange={(v) => run([{ op: 'set_shot', shot: s.id, set: { action: v } }])} />
                {(f.dialogue || []).map((d, k) => { const ln = tl.lines.find((l) => l.path === s.path && l.line === k); const col = speakerColor(cfg, d.speaker, ents, d.color); return (
                  <div key={d.id || k} className={'cs-line' + (curLine && curLine.path === s.path && curLine.line === k ? ' live' : '') + (sel?.kind === 'line' && sel.id === s.id && sel.line === k ? ' sel' : '')}>
                    <select className="cs-spk" style={{ color: col }} value={d.speaker || ''} onChange={(ev) => run([{ op: 'set_line', shot: s.id, line: k, set: { speaker: ev.target.value } }])} onFocus={() => select({ kind: 'line', id: s.id, line: k })}>
                      <option value="">—</option>{chars.map((c) => <option key={c.id} value={c.id}>{c.name.toUpperCase()}</option>)}
                    </select>
                    {d.direction && <span className="cs-dir">({d.direction})</span>}
                    <SmartText className="ta bare cs-text" value={d.text || ''} placeholder="Line" onFocus={() => select({ kind: 'line', id: s.id, line: k }, ln?.start)} onChange={(v) => run([{ op: 'set_line', shot: s.id, line: k, set: { text: v } }])} />
                    <button className="btn ghost sm icon cs-x" onClick={() => run([{ op: 'delete_line', shot: s.id, line: k }])} title="Remove line"><X size={12} /></button>
                  </div>); })}
                <button className="cs-add" onClick={() => run([{ op: 'add_line', shot: s.id, set: { speaker: f.cast?.[0]?.id || '' } }])}><Plus size={12} />Line</button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
function cutText(e, ents) {
  const out = [`EPISODE ${e.data.number}: ${e.name.toUpperCase()}`, ''];
  (e.data.scenes || []).forEach((s, i) => {
    out.push(`${i + 1}. ${(ents[s.location]?.name || 'LOCATION').toUpperCase()}${s.time ? ' — ' + s.time.toUpperCase() : ''}`, s.summary || '', '');
    s.shots.forEach((f) => { out.push(`  [${[f.shot, f.angle, f.move].filter(Boolean).join(', ')} · ${f.duration || 3}s] ${f.action || ''}`); (f.dialogue || []).forEach((d) => out.push(`      ${(ents[d.speaker]?.name || '').toUpperCase()}${d.direction ? ` (${d.direction})` : ''}: ${d.text}`)); });
    out.push('');
  });
  return out.join('\n');
}

// ---------- Shot bin ----------
function BinArt({ f }) {
  const poster = usePoster(f.image ? null : f.video, f.seek), src = f.image ? assetUrl(f.image) : poster;
  return src ? <img src={src} alt="" /> : <span><Clapperboard size={16} /></span>;
}
function ShotBin({ e, tl, t, sel, select, run }) {
  const { sid, toast } = useStudio();
  const inp = useRef();
  const cur = shotAt(tl, t);
  const imp = async (files) => {
    let after = sel?.kind === 'shot' ? sel.id : tl.shots.at(-1)?.id;
    for (const f of files) {
      try {
        const a = await api.upload(sid, f);
        const isVid = f.type.startsWith('video'), isAud = f.type.startsWith('audio');
        const len = isVid ? await probe(a.id) : isAud ? (await soundInfo(a.id))?.dur : 3;
        if (isAud && !len) throw new Error(`Couldn't read ${f.name}`);
        const dur = Math.round((len || 3) * 100) / 100;
        if (isAud) { const id = run([{ op: 'add_cue', set: { kind: dur > 8 ? 'music' : 'sfx', label: f.name.replace(/\.\w+$/, ''), audio: a.id, ...anchor(tl, t), duration: dur, volume: dur > 8 ? 0.6 : 0.9 } }]); select({ kind: 'cue', id }); continue; }
        const id = run([after ? { op: 'add_shot', after, set: { [isVid ? 'video' : 'image']: a.id, duration: dur, action: f.name.replace(/\.\w+$/, '') } } : { op: 'add_scene', set: { summary: 'Imported' } }]);
        if (!after && id) run([{ op: 'set_shot', shot: id, set: { [isVid ? 'video' : 'image']: a.id, duration: dur } }]);
        after = id || after;
      } catch (err) { toast(err.message, 'error'); }
    }
  };
  let last = -1;
  return (
    <div onDragOver={(ev) => ev.preventDefault()} onDrop={(ev) => { ev.preventDefault(); imp([...ev.dataTransfer.files].filter((f) => /^(image|video|audio)\//.test(f.type))); }}>
      <input ref={inp} type="file" accept="image/*,video/*,audio/*" multiple hidden onChange={(ev) => { imp([...ev.target.files]); ev.target.value = ''; }} />
      <button className="btn sm" style={{ width: '100%', justifyContent: 'center', marginBottom: 12 }} onClick={() => inp.current.click()}><Upload size={14} />Import media</button>
      <div className="bin">
        {tl.shots.map((s) => { const h = s.scene !== last; last = s.scene; return [
          h && <div key={'h' + s.scene} className="bin-h">{s.scene + 1}. {e.data.scenes[s.scene].summary || 'Scene'}</div>,
          <div key={s.id} className={'bin-it' + (sel?.id === s.id ? ' sel' : '') + (cur?.id === s.id ? ' on' : '')} onClick={() => select({ kind: 'shot', id: s.id }, s.start)}>
            <BinArt f={s.f} />
            <small>{s.dur}s</small>
          </div>,
        ]; })}
      </div>
    </div>
  );
}

// ---------- Captions ----------
function CaptionsPanel({ e, tl, cfg, cues, run }) {
  const { ents } = useStudio();
  const set = (patch) => run([{ op: 'set_captions', set: patch }]);
  const speakers = [...new Set(tl.lines.map((l) => l.d.speaker).filter(Boolean))].map((id) => ents[id]).filter(Boolean);
  const seg = (opts, k) => <div className="seg sm wrap">{opts.map(([v, l]) => <button key={v} className={cfg[k] === v ? 'on' : ''} onClick={() => set({ [k]: v })}>{l}</button>)}</div>;
  const name = safeName(`${e.name}`);
  return (
    <div className="col cap" style={{ gap: 14 }}>
      <label className="row tog"><b className="sp">On-screen captions</b><input type="checkbox" checked={cfg.on} onChange={(ev) => set({ on: ev.target.checked })} /></label>
      <div><label className="f">Color</label>{seg(CAPTION_MODES, 'mode')}</div>
      {cfg.mode === 'mono' && <div className="row"><input type="color" value={cfg.color} onChange={(ev) => set({ color: ev.target.value })} /><span className="small dim">{cfg.color}</span></div>}
      {cfg.mode !== 'mono' && speakers.length > 0 && <div className="col" style={{ gap: 6 }}>
        {speakers.map((c) => { const col = speakerColor(cfg, c.id, ents); const custom = !!cfg.colors[c.id]; return (
          <div key={c.id} className="row cap-spk">
            <input type="color" value={col} onChange={(ev) => set({ colors: { [c.id]: ev.target.value } })} />
            <span className="sp" style={{ color: col, fontWeight: 700 }}>{c.name}</span>
            {custom && <button className="btn ghost sm" onClick={() => set({ colors: { ...cfg.colors, [c.id]: undefined } })}>{cfg.mode === 'smart' ? 'Smart' : 'Reset'}</button>}
          </div>); })}
      </div>}
      <div><label className="f">Name prefix</label>{seg(CAPTION_PREFIX, 'prefix')}</div>
      <div><label className="f">Style</label>{seg(CAPTION_STYLES, 'style')}</div>
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div><label className="f">Font</label><select className="sel" value={cfg.font} onChange={(ev) => set({ font: ev.target.value })}><option value="sans">Inter</option><option value="serif">Fraunces</option><option value="heavy">Heavy</option><option value="mono">Mono</option></select></div>
        <div><label className="f">Position</label><select className="sel" value={cfg.position} onChange={(ev) => set({ position: ev.target.value })}>{CAPTION_POS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label className="f">Words per caption</label><select className="sel" value={cfg.words} onChange={(ev) => set({ words: +ev.target.value })}><option value={0}>Full line</option>{[1, 2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
        <div><label className="f">Size {Math.round(cfg.size * 100)}%</label><input type="range" min="0.6" max="1.8" step="0.05" value={cfg.size} onChange={(ev) => set({ size: +ev.target.value })} style={{ width: '100%' }} /></div>
      </div>
      <label className="row tog small"><span className="sp">Uppercase</span><input type="checkbox" checked={cfg.upper} onChange={(ev) => set({ upper: ev.target.checked })} /></label>
      <div className="row">
        <button className="btn sm" disabled={!cues.length} onClick={() => download(new Blob([toSrt(cues)], { type: 'text/plain' }), `${name}.srt`)}><Subtitles size={14} />SRT</button>
        <button className="btn sm" disabled={!cues.length} onClick={() => download(new Blob([toVtt(cues)], { type: 'text/vtt' }), `${name}.vtt`)}><Subtitles size={14} />VTT</button>
        <span className="sp" /><span className="small mute">{cues.length} captions</span>
      </div>
    </div>
  );
}

// ---------- Inspector ----------
function Inspector({ e, tl, sel, setSel, run, clock, cfg, setAi, onDelete }) {
  const { ents, byType, update } = useStudio();
  if (sel?.kind === 'cue' && tl.cues.some((c) => c.id === sel.id)) return <div className="ed-cue"><CueInspector e={e} id={sel.id} tl={tl} onClose={() => setSel(null)} /></div>;
  if (sel?.kind === 'title') {
    const x = tl.titles.find((y) => y.id === sel.id); if (!x) return null;
    const set = (s) => run([{ op: 'set_title', id: x.id, set: s }]);
    return (
      <div className="col" style={{ gap: 12 }}>
        <div className="row"><b className="sp">Title</b><span className="small mute">{tc(x.start)}</span><button className="btn ghost sm icon danger" onClick={() => { run([{ op: 'delete_title', id: x.id }]); setSel(null); }}><Trash2 size={13} /></button></div>
        <div className="seg sm wrap">{TITLE_STYLES.map(([v, l]) => <button key={v} className={x.style === v ? 'on' : ''} onClick={() => set({ style: v })}>{l}</button>)}</div>
        <div><label className="f">Text</label><SmartText value={x.text || ''} onChange={(v) => set({ text: v })} autoFocus /></div>
        {x.style !== 'caption' && <div><label className="f">Subtitle</label><input className="inp" value={x.sub || ''} onChange={(ev) => set({ sub: ev.target.value })} /></div>}
        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div><label className="f">Seconds</label><input className="inp" type="number" min="0.5" step="0.5" value={x.duration ?? 3} onChange={(ev) => set({ duration: +ev.target.value })} /></div>
          <div><label className="f">Start</label><button className="btn sm" style={{ width: '100%' }} onClick={() => set(anchor(tl, clock.t))}>At playhead</button></div>
        </div>
      </div>
    );
  }
  if (sel?.kind === 'scene' && e.data.scenes[sel.scene]) {
    const s = e.data.scenes[sel.scene], set = (p) => run([{ op: 'set_scene', scene: sel.scene, set: p }]);
    return (
      <div className="col" style={{ gap: 12 }}>
        <div className="row"><b className="sp">Scene {sel.scene + 1}</b><button className="btn sm ai-btn" onClick={() => setAi({ scope: sel.scene })}><Wand2 size={13} />Redo</button><button className="btn ghost sm icon danger" onClick={() => { run([{ op: 'delete_scene', scene: sel.scene }]); setSel(null); }}><Trash2 size={13} /></button></div>
        <div><label className="f">Summary</label><SmartText value={s.summary || ''} onChange={(v) => set({ summary: v })} /></div>
        <div><label className="f">Location</label><RefField type="location" value={s.location} onChange={(v) => set({ location: v })} /></div>
        <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div><label className="f">Time</label><input className="inp" value={s.time || ''} onChange={(ev) => set({ time: ev.target.value })} placeholder="Night" /></div>
          <div><label className="f">Mood</label><input className="inp" value={s.mood || ''} onChange={(ev) => set({ mood: ev.target.value })} placeholder="Ominous" /></div>
        </div>
      </div>
    );
  }
  const shot = (sel?.kind === 'shot' || sel?.kind === 'line') && tl.shots.find((s) => s.id === sel.id);
  if (shot) {
    const f = shot.f, set = (p) => run([{ op: 'set_shot', shot: f.id, set: p }]);
    const line = sel.kind === 'line' && f.dialogue?.[sel.line];
    return (
      <div className="col" style={{ gap: 14 }}>
        <div className="row"><b className="sp">Shot {shot.scene + 1}.{+shot.path.split('.f')[1] + 1}</b><span className="small mute">{tc(shot.start)}</span>
          <button className="btn ghost sm icon" title="Duplicate" onClick={() => { const id = run([{ op: 'duplicate_shot', shot: f.id }]); setSel({ kind: 'shot', id }); }}><Copy size={13} /></button>
          <button className="btn ghost sm icon danger" title="Delete" onClick={() => { run([{ op: 'delete_shot', shot: f.id }]); setSel(null); }}><Trash2 size={13} /></button></div>
        {line && <LineCard f={f} k={sel.line} line={line} cfg={cfg} run={run} />}
        <div className="grid2" style={{ gridTemplateColumns: '1fr 90px', gap: 10 }}>
          <div><label className="f">Transition in</label><select className="sel" value={f.transition || 'cut'} onChange={(ev) => set({ transition: ev.target.value })}>{TRANSITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label className="f">Length</label><input className="inp" type="number" min="0.1" max="3" step="0.1" disabled={(f.transition || 'cut') === 'cut'} value={f.tdur ?? 0.5} onChange={(ev) => set({ tdur: +ev.target.value })} /></div>
        </div>
        <div>
          <label className="f">Reframe</label>
          <div className="reframe">
            <span>X</span><input type="range" min="0" max="1" step="0.01" value={f.focus?.x ?? 0.5} onChange={(ev) => set({ focus: { ...(f.focus || {}), x: +ev.target.value } })} />
            <span>Y</span><input type="range" min="0" max="1" step="0.01" value={f.focus?.y ?? 0.5} onChange={(ev) => set({ focus: { ...(f.focus || {}), y: +ev.target.value } })} />
            <span>Zoom</span><input type="range" min="1" max="2.5" step="0.01" value={f.zoom ?? 1} onChange={(ev) => set({ zoom: +ev.target.value })} />
          </div>
          {(f.focus || f.zoom) && <button className="btn ghost sm" onClick={() => set({ focus: undefined, zoom: undefined })}>Reset</button>}
        </div>
        {f.video && <ClipCard f={f} set={set} />}
        {tl.lines.some((l) => l.shot === f.id && l.over) && <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => run([{ op: 'fit_lines', shot: f.id }])}><Mic size={13} />Fit shot to dialogue</button>}
        <FrameInspector e={e} path={shot.path} frame={f} scene={e.data.scenes[shot.scene]} medium="anime" onVoice={(id, audio) => run([{ op: 'set_line', id, set: { audio } }])} onChange={(nf) => run([{ op: 'set_shot', shot: f.id, set: nf }])} />
      </div>
    );
  }
  // Episode
  const chs = byType.chapter || [];
  const voiced = tl.lines.filter((l) => l.d.audio).length;
  const setData = (p) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...p } }));
  return (
    <div className="col" style={{ gap: 14 }}>
      <b>Episode</b>
      <div className="ed-stats">
        <div><b>{mmss(tl.total)}</b><span>Runtime</span></div>
        <div><b>{tl.shots.length}</b><span>Shots</span></div>
        <div><b>{tl.shots.filter((s) => s.f.image || s.f.video).length}</b><span>With art</span></div>
        <div><b>{voiced}/{tl.lines.length}</b><span>Voiced</span></div>
      </div>
      <div><label className="f">Premise</label><SmartText className="ta lg" value={e.data.synopsis || ''} onChange={(v) => setData({ synopsis: v })} placeholder="What happens in this episode?" /></div>
      <div><label className="f">Adapts</label><div className="row wrap">{chs.map((c) => { const on = (e.data.adapts || []).includes(c.id); return <span key={c.id} className={'chip click' + (on ? ' vi' : '')} onClick={() => setData({ adapts: on ? e.data.adapts.filter((x) => x !== c.id) : [...(e.data.adapts || []), c.id] })}>Ch {c.data.number}</span>; })}{!chs.length && <span className="small mute">Anime original</span>}</div></div>
      <button className="btn ai-btn" onClick={() => setAi(tl.shots.length ? { revise: true } : {})}><Wand2 size={14} />{tl.shots.length ? 'Revise cut with AI' : 'Cut with AI'}</button>
      <button className="btn ghost sm danger" style={{ alignSelf: 'flex-start' }} onClick={onDelete}><Trash2 size={13} />Delete episode</button>
    </div>
  );
}

// The clip on a shot: where it starts, how loud its own sound is.
function ClipCard({ f, set }) {
  const sound = useSound(f.video), [busy, go] = useAsync();
  const whole = () => go(async () => { const d = await probe(f.video); if (d) set({ duration: Math.max(MIN_SHOT, r2(d - (+f.seek || 0))) }); });
  return (
    <div className="card pad col" style={{ gap: 10 }}>
      <div className="row"><b className="sp">Clip</b><button className="btn ghost sm" disabled={busy} onClick={whole}>Use full length</button><button className="btn ghost sm icon danger" title="Remove clip" onClick={() => set({ video: undefined, seek: undefined })}><Trash2 size={13} /></button></div>
      <div className="grid2" style={{ gridTemplateColumns: '90px 1fr', gap: 10 }}>
        <div><label className="f">Starts at (s)</label><input className="inp" type="number" min="0" step="0.1" value={f.seek || 0} onChange={(ev) => set({ seek: Math.max(0, +ev.target.value) })} /></div>
        <div><label className="f">Clip audio {sound?.none ? '' : f.mute ? 'muted' : `${Math.round((f.volume ?? 1) * 100)}%`}</label>
          {sound?.none ? <span className="small mute">No sound in this clip</span> : <div className="row"><input type="range" min="0" max="1.5" step="0.05" value={f.volume ?? 1} disabled={!!f.mute} onChange={(ev) => set({ volume: +ev.target.value })} style={{ flex: 1, minWidth: 0 }} /><button className="btn ghost sm icon" onClick={() => set({ mute: !f.mute })} title={f.mute ? 'Unmute' : 'Mute'}>{f.mute ? <VolumeX size={13} /> : <Volume2 size={13} />}</button></div>}
        </div>
      </div>
    </div>
  );
}

function LineCard({ f, k, line, cfg, run }) {
  const jobs = useJobs();
  const { ents, byType, sid, toast } = useStudio();
  const voiceOn = useConnected('voice');
  const [busy, go] = useAsync();
  const set = (p) => run([{ op: 'set_line', shot: f.id, line: k, set: p }]);
  const col = speakerColor(cfg, line.speaker, ents, line.color);
  return (
    <div className="card pad line-card" style={{ '--c': col }}>
      <div className="row"><select className="sel" value={line.speaker || ''} onChange={(ev) => set({ speaker: ev.target.value })} style={{ color: col, fontWeight: 700 }}><option value="">Speaker</option>{(byType.character || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input type="color" value={col} onChange={(ev) => set({ color: ev.target.value })} title="Caption color" />
        {line.color && <button className="btn ghost sm" onClick={() => set({ color: undefined })}>Auto</button>}</div>
      <SmartText value={line.text || ''} onChange={(v) => set({ text: v })} placeholder="Line" autoFocus />
      <div className="row">
        <input className="inp" value={line.direction || ''} onChange={(ev) => set({ direction: ev.target.value })} placeholder="Delivery" />
        {line.audio && <button className="btn sm icon" onClick={() => new Audio(assetUrl(line.audio)).play()} title="Play"><Play size={13} /></button>}
        {voiceOn && line.text && <button className="btn sm ai-btn icon" disabled={busy} title="Generate voice" onClick={() => go(async () => { const a = await jobs.run('voice', { text: line.text, character: line.speaker, direction: line.direction }); run([{ op: 'set_line', ...(line.id ? { id: line.id } : { shot: f.id, line: k }), set: { audio: a.id } }]); new Audio(assetUrl(a.id)).play(); })}>{busy ? <Spinner /> : <Mic size={13} />}</button>}
      </div>
      <label className="row small" style={{ gap: 8 }}><input type="checkbox" checked={!!line.hide} onChange={(ev) => set({ hide: ev.target.checked })} />Hide caption</label>
    </div>
  );
}

// ---------- Export ----------
function ExportDialog({ e, tl, cues, cfg, out, mix, t, onClose }) {
  const { sid, toast, ents } = useStudio();
  const [pick, setPick] = useState(() => new Set([out.preset]));
  const [fps, setFps] = useState(out.fps || 30);
  const [burn, setBurn] = useState(cfg.on);
  const [extras, setExtras] = useState(new Set(['srt']));
  const [jobs, setJobs] = useState(null); // [{ id, label, state, p, path, url }]
  const ctrl = useRef();
  const groups = PRESETS.reduce((a, p) => ((a[p.group] ||= []).push(p), a), {});
  const left = planJobs(e).filter((j) => !j.done && j.kind === 'image').length;
  const tog = (set, setter, k) => { const n = new Set(set); n.has(k) ? n.delete(k) : n.add(k); setter(n); };
  const base = safeName(`${String(e.data.number || '').padStart(2, '0')} ${e.name}`);
  const save = async (blob, name) => {
    try { const r = await fetch(`/api/series/${sid}/renders?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob }); if (!r.ok) throw new Error((await r.json()).error); return (await r.json()).path; }
    catch { download(blob, name); return null; }
  };
  const start = async () => {
    const list = [
      ...PRESETS.filter((p) => pick.has(p.id)).map((p) => ({ id: p.id, label: `${p.group} ${p.label}`, kind: 'video', p })),
      ...(extras.has('srt') ? [{ id: 'srt', label: 'Captions (SRT)', kind: 'srt' }] : []),
      ...(extras.has('vtt') ? [{ id: 'vtt', label: 'Captions (VTT)', kind: 'vtt' }] : []),
      ...(extras.has('thumb') ? [{ id: 'thumb', label: 'Thumbnail', kind: 'thumb' }] : []),
      ...(extras.has('script') ? [{ id: 'script', label: 'Script', kind: 'script' }] : []),
      ...(extras.has('cues') ? [{ id: 'cues', label: 'Cue sheet', kind: 'cues' }] : []),
    ];
    const state = list.map((j) => ({ ...j, state: 'wait', p: 0 }));
    setJobs(state);
    const upd = (i, patch) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...patch } : j)));
    const ac = new AbortController(); ctrl.current = ac;
    const mainPreset = presetOf(out.preset);
    for (let i = 0; i < list.length; i++) {
      if (ac.signal.aborted) { upd(i, { state: 'skip' }); continue; }
      const j = list[i]; upd(i, { state: 'run' });
      try {
        let blob, name;
        if (j.kind === 'video') {
          name = `${base} - ${j.p.group} ${j.p.label}.mp4`;
          const post = async (q, body) => { const r = await fetch(`/api/series/${sid}/renders?${q}`, { method: 'POST', body }); const d = await r.json(); if (!r.ok) throw new Error(d.error); return d; };
          const { file } = await post(`open=1&name=${encodeURIComponent(name)}`);
          try {
            const { missing } = await exportVideo({ tl, cues, cfg: { ...cfg, on: burn }, preset: j.p, fps, mix, signal: ac.signal, onProgress: (p) => upd(i, { p }), sink: (data, at) => post(`file=${file}&at=${at}`, data) });
            const { path } = await post(`file=${file}&end=1`);
            upd(i, { state: 'done', p: 1, path, name, note: missing ? `${missing} sound${missing === 1 ? '' : 's'} couldn't be read` : '' });
          } catch (err) { post(`file=${file}&drop=1`).catch(() => {}); throw err; }
          continue;
        } else if (j.kind === 'srt') { blob = new Blob([toSrt(cues)], { type: 'text/plain' }); name = `${base}.srt`; }
        else if (j.kind === 'vtt') { blob = new Blob([toVtt(cues)], { type: 'text/vtt' }); name = `${base}.vtt`; }
        else if (j.kind === 'thumb') { blob = await exportStill({ tl, cues, cfg, preset: mainPreset, t }); name = `${base} - thumbnail.png`; }
        else if (j.kind === 'script') { blob = new Blob([cutText(e, ents)], { type: 'text/plain' }); name = `${base} - script.txt`; }
        else { blob = new Blob([[['Type', 'Name', 'Start', 'Length', 'Prompt'], ...tl.cues.map((c) => [c.kind, c.label, mmss(c.start), c.dur, (c.prompt || '').replace(/\s+/g, ' ')])].map((r) => r.join('\t')).join('\n')], { type: 'text/tab-separated-values' }); name = `${base} - cue sheet.tsv`; }
        const path = await save(blob, name);
        upd(i, { state: 'done', p: 1, path, url: URL.createObjectURL(blob), name });
      } catch (err) {
        if (err.name === 'AbortError') upd(i, { state: 'skip' });
        else { upd(i, { state: 'error', error: err.message }); toast(err.message, 'error'); }
      }
    }
  };
  const running = jobs?.some((j) => j.state === 'run' || j.state === 'wait');
  const firstPath = jobs?.find((j) => j.path)?.path;
  return (
    <Modal wide title="Export" icon={<Download size={18} className="ai" />} onClose={() => { ctrl.current?.abort(); onClose(); }}
      footer={jobs ? <>
        {firstPath && <button className="btn ghost" onClick={() => api.post('/reveal', { path: firstPath })}><FolderOpen size={15} />Show in folder</button>}
        <span className="sp" />
        {running ? <button className="btn" onClick={() => ctrl.current?.abort()}><Square size={14} />Stop</button> : <button className="btn" onClick={() => setJobs(null)}>Back</button>}
      </> : <><span className="small mute sp">{pick.size} video{pick.size === 1 ? '' : 's'} · {mmss(tl.total)}{left ? ` · ${left} shots without art` : ''}</span><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={!pick.size && !extras.size} onClick={start}><Download size={15} />Export</button></>}>
      {!jobs ? (
        <div className="col" style={{ gap: 16 }}>
          <div className="xp-grid">
            {Object.entries(groups).map(([g, ps]) => (
              <div key={g} className="xp-group"><b>{g}</b>
                <div className="xp-row">{ps.map((p) => (
                  <button key={p.id} className={'xp' + (pick.has(p.id) ? ' on' : '')} onClick={() => tog(pick, setPick, p.id)}>
                    <i style={{ aspectRatio: `${p.w} / ${p.h}`, [p.w >= p.h ? 'width' : 'height']: 26 }} />
                    <span><b>{p.label}</b><small>{p.w}×{p.h}</small></span>
                    {pick.has(p.id) && <Check size={13} className="ck" />}
                  </button>))}</div>
              </div>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 18 }}>
            <label className="row small" style={{ gap: 6 }}>Frame rate <select className="sel sm" value={fps} onChange={(ev) => setFps(+ev.target.value)}>{FPS.map((f) => <option key={f} value={f}>{f} fps</option>)}</select></label>
            <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={burn} onChange={(ev) => setBurn(ev.target.checked)} />Burn in captions</label>
          </div>
          <div className="row wrap">
            {[['srt', 'SRT'], ['vtt', 'VTT'], ['thumb', 'Thumbnail'], ['script', 'Script'], ['cues', 'Cue sheet']].map(([k, l]) => <span key={k} className={'chip click' + (extras.has(k) ? ' vi' : '')} onClick={() => tog(extras, setExtras, k)}>{extras.has(k) && <Check size={11} />}{l}</span>)}
          </div>
        </div>
      ) : (
        <div className="col" style={{ gap: 8 }}>
          {jobs.map((j) => (
            <div key={j.id} className={'xp-job ' + j.state}>
              <span className="sp"><b>{j.label}</b>{(j.error || j.note) && <small className="bad"> {j.error || j.note}</small>}</span>
              {j.state === 'run' && j.kind === 'video' && <><div className="bar" style={{ width: 160 }}><i style={{ width: `${j.p * 100}%` }} /></div><span className="small mute">{Math.round(j.p * 100)}%</span></>}
              {j.state === 'run' && j.kind !== 'video' && <Spinner />}
              {j.state === 'done' && <><Check size={15} className="ok" />{j.url && <a className="btn ghost sm" href={j.url} download={j.name}><Download size={13} /></a>}</>}
              {j.state === 'wait' && <span className="small mute">Queued</span>}
              {j.state === 'skip' && <span className="small mute">Stopped</span>}
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
