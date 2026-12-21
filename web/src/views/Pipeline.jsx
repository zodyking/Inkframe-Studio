// Production pipeline shared by manga chapters and anime episodes:
// stage bar, script editor, AI revise bar, director (production) and screening.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Check, Lock, Pencil, AlertTriangle, Sparkles, Wand2, Plus, Trash2, ArrowUp, ArrowDown, Clapperboard, Image as ImageIcon, Film, Mic, Music, AudioLines, Play, Pause, Square, Upload, Copy, ExternalLink, Timer, Star } from 'lucide-react';
import { STAGES, FORMATS, formatOf, BEAT_KINDS, PAGE_LAYOUTS } from '@shared/schema.js';
import { stageState, approve, builtFrom, planJobs, jobSummary, timeline, overruns, fitDurations, scriptText, sunoText, frames } from '@shared/director.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { RefField } from '../ui/fields.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import './production.css';
import { useJobs, progressOf, useTick } from '../lib/jobs.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import { usd } from '@shared/budget.js';
import { PlanBar, useEstimate, price } from './Plan.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const STATUS_ICON = { approved: Check, edited: Pencil, stale: AlertTriangle, locked: Lock };
const STATUS_LABEL = { todo: 'To do', draft: 'Draft', approved: 'Approved', edited: 'Edited', stale: 'Out of date', locked: 'Locked' };

// Current stage from the route, else the first stage that still needs work.
export function useStage(e) {
  const { route, nav } = useStudio();
  const state = stageState(e);
  const skipScript = state.script.status === 'todo' && state.board.status !== 'todo';
  const fallback = STAGES.find((s) => state[s.id].open && state[s.id].status !== 'approved' && !(s.id === 'script' && skipScript))?.id || 'board';
  const stage = STAGES.some((s) => s.id === route.sub) ? route.sub : fallback;
  return [stage, (s) => nav(route.view, e.id, s), state];
}

export function PipelineHeader({ e, medium, stage, setStage, state, back }) {
  const { update } = useStudio();
  const setData = (patch) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, ...patch } }));
  const fmt = formatOf(medium, e.data.format);
  return (
    <div className="ph">
      <button className="btn ghost sm" onClick={back}><ChevronLeft size={14} />{medium === 'manga' ? 'Chapters' : 'Episodes'}</button>
      <div className="ph-title">
        <span className="small mute">{medium === 'manga' ? 'Chapter' : 'Episode'} {e.data.number}</span>
        <input className="inp bare" value={e.name} onChange={(ev) => update(e.id, { name: ev.target.value })} />
      </div>
      <div className="steps">
        {STAGES.map((s, i) => {
          const st = state[s.id]; const Icon = STATUS_ICON[st.status];
          return (
            <button key={s.id} className={`step ${st.status}${stage === s.id ? ' on' : ''}`} disabled={!st.open} onClick={() => setStage(s.id)} title={STATUS_LABEL[st.status]}>
              <span className="n">{Icon ? <Icon size={12} /> : i + 1}</span><span>{s.label}</span>
            </button>
          );
        })}
      </div>
      <select className="sel fmt" value={fmt.id} onChange={(ev) => setData({ format: ev.target.value })} title={fmt.note}>
        {FORMATS[medium].map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>
    </div>
  );
}

// Banner when a stage was built from an older version of the previous one.
export function StaleBanner({ e, medium, onRebuild }) {
  const { update } = useStudio();
  return (
    <div className="banner warn">
      <AlertTriangle size={15} /><span className="sp">Script changed since this storyboard was made.</span>
      <button className="btn sm" onClick={() => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, stages: builtFrom(cur) } }))}>Keep as is</button>
      <button className="btn sm ai-btn" onClick={onRebuild}><Wand2 size={13} />Update from script</button>
    </div>
  );
}

// ---------- AI draft / revise ----------
// kind: script | pages | scenes. Shows the result for review before applying.
export function AiDraft({ e, kind, scope, revise, initial = '', onApply, onClose }) {
  const jobs = useJobs();
  const { sid, ents } = useStudio();
  const on = useConnected('text');
  const [note, setNote] = useState(initial);
  const [busy, run] = useAsync();
  const [res, setRes] = useState(null);
  const unit = kind === 'script' ? 'scene' : kind === 'pages' ? 'page' : 'scene';
  const title = Number.isInteger(scope) ? `Redo ${unit} ${scope + 1}` : revise ? 'Revise with AI' : kind === 'script' ? 'Write script' : 'Storyboard from script';
  const go = () => run(async () => { const r = await jobs.run('draft', { id: e.id, kind, instruction: note, revise, scope }); setRes(kind === 'script' ? r.patch.script.scenes : r.patch[kind]); });
  const name = (id) => ents[id]?.name;
  const live = busy ? jobs.find('draft', e.id) : null;
  return (
    <Modal wide title={title} icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={res ? <><button className="btn ghost" onClick={() => setRes(null)}>Back</button><button className="btn pri" onClick={() => { onApply(res); onClose(); }}><Check size={15} />Apply</button></>
        : <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !on} onClick={go}>{busy ? <Spinner /> : <Sparkles size={15} />}{revise || Number.isInteger(scope) ? 'Revise' : 'Draft'}</button></>}>
      {!on && <p className="dim">Connect a text model in Settings.</p>}
      {live && <div className="row" style={{ marginBottom: 10 }}><JobBar job={live} style={{ flex: 1, width: 'auto' }} /><span className="small mute">{live.note || (live.total > 1 ? `Part ${Math.min(live.done + 1, live.total)} of ${live.total}` : 'Writing')}</span></div>}
      {!res ? <SmartText className="ta lg" value={note} onChange={setNote} autoFocus placeholder={(kind === 'script' ? (revise ? 'What should change?' : 'Direction — length, structure, the ending you want') : 'Direction — pacing, page turns, shots to linger on') + '  ·  / to insert'} />
        : <div className="col">{res.map((x, i) => kind === 'script'
          ? <div key={x.id} className="item" style={{ padding: 12 }}><b>{(Number.isInteger(scope) ? scope : i) + 1}. {x.heading || name(x.location) || 'Scene'}</b> <span className="mute small">{x.time}</span><div className="small dim">{x.summary}</div>
            {x.beats.slice(0, 40).map((b) => <div key={b.id} className="small" style={{ marginTop: 4 }}>{b.kind === 'line' || b.kind === 'thought' ? <><b>{name(b.speaker) || '?'}</b>{b.direction && <span className="mute"> ({b.direction})</span>}: {b.text}</> : <><span className="mute">[{b.kind}]</span> {b.text}</>}</div>)}</div>
          : kind === 'pages'
            ? <div key={x.id} className="item" style={{ padding: 12 }}><b>Page {(Number.isInteger(scope) ? scope : i) + 1}</b> <span className="chip">{x.layout}</span>{x.panels.map((f, j) => <div key={f.id} className="small" style={{ marginTop: 5 }}><span className="mute">{j + 1}. {f.shot}</span> {f.action}{(f.dialogue || []).map((d) => <span key={d.id} className="dim"> — {name(d.speaker) || d.kind}: “{d.text}”</span>)}</div>)}</div>
            : <div key={x.id} className="item" style={{ padding: 12 }}><b>{(Number.isInteger(scope) ? scope : i) + 1}. {x.summary}</b> <span className="mute small">{name(x.location)} {x.time}</span>{x.shots.map((f) => <div key={f.id} className="small" style={{ marginTop: 5 }}><span className="mute">{f.shot} · {f.move} · {f.duration}s{f.key ? ' · key' : ''}</span> {f.action}{(f.dialogue || []).map((d) => <span key={d.id} className="dim"> — {name(d.speaker)}: “{d.text}”</span>)}</div>)}</div>)}</div>}
    </Modal>
  );
}

// Apply an AI result to a list field, whole or at one index.
export const mergeDraft = (cur, res, scope) => (Number.isInteger(scope) ? cur.map((x, i) => (i === scope ? res[0] || x : x)) : res);

// ---------- Script stage ----------
export function ScriptStage({ e, medium, state, onNext, next = 'Storyboard' }) {
  const { update, ents, toast } = useStudio();
  const [si, setSi] = useState(0);
  const [ai, setAi] = useState(null);
  const scenes = e.data.script?.scenes || [];
  const scene = scenes[Math.min(si, scenes.length - 1)];
  const setData = (fn) => update(e.id, (cur) => ({ ...cur, data: fn(cur.data) }));
  const setScenes = (fn) => setData((d) => ({ ...d, script: { ...(d.script || {}), scenes: fn(d.script?.scenes || []) } }));
  const setScene = (patch) => setScenes((ss) => ss.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  const setBeat = (k, patch) => setScene({ beats: scene.beats.map((b, j) => (j === k ? { ...b, ...patch } : b)) });
  const addScene = () => { setScenes((ss) => [...ss, { id: uid(), heading: '', summary: '', beats: [{ id: uid(), kind: 'action', text: '' }] }]); setSi(scenes.length); };
  const moveScene = (d) => setScenes((ss) => { const n = [...ss], j = si + d; if (j < 0 || j >= n.length) return ss; [n[si], n[j]] = [n[j], n[si]]; setSi(j); return n; });
  const chars = Object.values(ents).filter((x) => x.type === 'character');
  const words = scenes.reduce((a, s) => a + s.beats.reduce((b, x) => b + String(x.text || '').split(/\s+/).filter(Boolean).length, 0), 0);
  const st = state.script.status;
  const lock = () => { setData((d) => ({ ...d, stages: approve({ ...e, data: d }, 'script') })); toast('Script approved'); onNext(); };
  const target = medium === 'manga' ? ['targetPages', 'pages', 18] : ['targetMinutes', 'min', 22];

  return (
    <div className="split">
      <div className="side">
        <div className="row" style={{ marginBottom: 8 }}><b className="sp small">Scenes</b><button className="btn sm icon" onClick={addScene} title="Add scene"><Plus size={14} /></button></div>
        <div className="tree">{scenes.map((s, i) => <div key={s.id} className={'node' + (i === si ? ' on' : '')} onClick={() => setSi(i)}><span className="mute small">{i + 1}</span><span className="sp ell">{s.heading || ents[s.location]?.name || s.summary || 'Scene'}</span><span className="mute small">{s.beats.length}</span></div>)}</div>
        {scenes.length > 0 && <div className="small mute" style={{ marginTop: 12 }}>{scenes.length} scenes · {words} words</div>}
      </div>

      <div className="stage" style={{ alignItems: 'stretch' }}>
        <div className="doc">
          <label className="f">Premise</label>
          <SmartText className="ta lg" value={e.data.synopsis} onChange={(v) => setData((d) => ({ ...d, synopsis: v }))} placeholder={medium === 'manga' ? 'What happens in this chapter?' : 'What happens in this episode?'} />
          <div className="row wrap" style={{ marginTop: 10 }}>
            <label className="small mute row" style={{ gap: 6 }}>Length <input className="inp" type="number" min="1" style={{ width: 70 }} value={e.data[target[0]] ?? target[2]} onChange={(ev) => setData((d) => ({ ...d, [target[0]]: +ev.target.value }))} /> {target[1]}</label>
            <span className="sp" />
            {scenes.length > 0 && <button className="btn sm" onClick={() => setAi({ revise: true })}><Wand2 size={14} />Revise with AI</button>}
            <button className={'btn sm ' + (scenes.length ? '' : 'pri')} onClick={() => setAi({})}><Sparkles size={14} />{scenes.length ? 'Rewrite' : 'Write script with AI'}</button>
            {scenes.length > 0 && <button className="btn sm" onClick={() => { navigator.clipboard.writeText(scriptText(e.data.script, (x) => ents[x]?.name)); toast('Script copied'); }}><Copy size={14} /></button>}
          </div>
        </div>

        {!scene ? <div className="empty"><h3>No script yet</h3><p>Write it yourself or let AI draft it from the premise.</p><div className="row" style={{ justifyContent: 'center' }}><button className="btn" onClick={addScene}><Plus size={15} />Add scene</button><button className="btn pri" onClick={() => setAi({})}><Sparkles size={15} />Write script</button></div></div> : (
          <div className="doc screenplay">
            <div className="row">
              <input className="inp bare slug" value={scene.heading || ''} onChange={(ev) => setScene({ heading: ev.target.value })} placeholder={`Scene ${si + 1}`} />
              <button className="btn sm ghost icon" onClick={() => moveScene(-1)} title="Move up"><ArrowUp size={14} /></button>
              <button className="btn sm ghost icon" onClick={() => moveScene(1)} title="Move down"><ArrowDown size={14} /></button>
              <button className="btn sm ai-btn" onClick={() => setAi({ scope: si })}><Wand2 size={13} />Redo scene</button>
              <button className="btn sm ghost icon danger" onClick={() => { setScenes((ss) => ss.filter((_, i) => i !== si)); setSi(Math.max(0, si - 1)); }} title="Delete scene"><Trash2 size={14} /></button>
            </div>
            <div className="fluid" style={{ margin: '8px 0 14px' }}>
              <div><label className="f">Location</label><RefField type="location" value={scene.location} onChange={(v) => setScene({ location: v })} /></div>
              <div><label className="f">Time</label><input className="inp" value={scene.time || ''} onChange={(ev) => setScene({ time: ev.target.value })} placeholder="Night" /></div>
              <div style={{ gridColumn: '1/-1' }}><label className="f">Summary</label><SmartText value={scene.summary || ''} onChange={(v) => setScene({ summary: v })} /></div>
            </div>
            {scene.beats.map((b, k) => (
              <div key={b.id} className={'beat ' + b.kind}>
                <select className="sel kind" value={b.kind} onChange={(ev) => setBeat(k, { kind: ev.target.value })}>{BEAT_KINDS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select>
                <div className="sp col" style={{ gap: 4 }}>
                  {(b.kind === 'line' || b.kind === 'thought') && <div className="row">
                    <select className="sel spk" value={b.speaker || ''} onChange={(ev) => setBeat(k, { speaker: ev.target.value })}><option value="">Speaker</option>{chars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                    <input className="inp dir" value={b.direction || ''} onChange={(ev) => setBeat(k, { direction: ev.target.value })} placeholder="Delivery" />
                  </div>}
                  <SmartText className="ta bare" value={b.text} onChange={(v) => setBeat(k, { text: v })} placeholder={b.kind === 'line' ? 'Line' : 'Description'}
                    onKeyDown={(ev) => { if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); const nb = { id: uid(), kind: b.kind === 'line' ? 'action' : 'line', text: '' }; setScene({ beats: [...scene.beats.slice(0, k + 1), nb, ...scene.beats.slice(k + 1)] }); } }} />
                </div>
                <button className="btn ghost sm icon" onClick={() => setScene({ beats: scene.beats.filter((_, j) => j !== k) })}><Trash2 size={13} /></button>
              </div>
            ))}
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => setScene({ beats: [...scene.beats, { id: uid(), kind: 'action', text: '' }] })}><Plus size={14} />Action</button>
              <button className="btn sm" onClick={() => setScene({ beats: [...scene.beats, { id: uid(), kind: 'line', speaker: '', text: '' }] })}><Plus size={14} />Line</button>
            </div>
          </div>
        )}
      </div>

      <div className="insp">
        <ApproveCard status={st} label="script" onApprove={lock} disabled={!scenes.length} next={next} />
      </div>
      {ai && <AiDraft e={e} kind="script" {...ai} onClose={() => setAi(null)} onApply={(res) => { setScenes((cur) => mergeDraft(cur, res, ai.scope)); if (!Number.isInteger(ai.scope)) setSi(0); }} />}
    </div>
  );
}

export function ApproveCard({ status, label, onApprove, disabled, next, extra }) {
  return (
    <div className="card pad approve">
      <div className="row"><b className="sp">{label[0].toUpperCase() + label.slice(1)}</b><span className={'pill ' + status}>{STATUS_LABEL[status]}</span></div>
      {extra}
      <button className="btn pri" disabled={disabled} onClick={onApprove} style={{ width: '100%', justifyContent: 'center', marginTop: 12 }}>
        <Check size={15} />{status === 'approved' ? `Continue to ${next}` : status === 'edited' ? 'Approve changes' : `Approve ${label}`}
      </button>
    </div>
  );
}

// ---------- Production (director) ----------
export const KIND = { image: ['Art', ImageIcon], video: ['Animation', Film], voice: ['Voice', Mic], music: ['Music', Music], sfx: ['Sound FX', AudioLines] };

export function ProductionStage({ e, medium }) {
  const [run, setRun] = useState(null);
  return (
    <div className="prod-body">
      <DirectorCard e={e} medium={medium} onRun={setRun} />
      <PageGrid e={e} run={run} />
    </div>
  );
}

// Director: plans and produces every missing piece of media for a chapter or episode.
export function DirectorCard({ e, medium, onRun, bare }) {
  const { update, toast, nav } = useStudio();
  const jobs = useMemo(() => planJobs(e), [e]);
  const sum = jobSummary(jobs);
  const fmt = formatOf(medium, e.data.format);
  // Production runs in the background task queue; this card just follows it.
  const q = useJobs();
  const live = q.find('direct', e.id);
  useTick(!!live);
  const run = live ? { state: live.current ? { [live.current]: 'running' } : {}, total: live.total, done: live.done, failed: live.failed } : null;
  useEffect(() => { onRun?.(run); }, [live?.done, live?.current, !!live]);
  const [spotting, spot] = useAsync();
  const textOn = useConnected('text');
  const tl = useMemo(() => (medium === 'anime' ? timeline(e) : null), [e, medium]);
  const over = tl ? overruns(tl) : [];

  const direct = (only) => q.run('direct', { id: e.id, only }).then(
    (r) => toast(r.stopped || `${r.ok} done${r.failed ? `, ${r.failed} failed` : ''}${r.skipped ? `, ${r.skipped} skipped` : ''}`, r.failed || r.stopped ? 'warn' : 'ok'),
    (err) => { if (!err.cancelled) toast(err.message, 'error', { label: 'Settings', run: () => nav('settings') }); });
  const doSpot = () => spot(async () => {
    const r = await q.run('spot', { id: e.id });
    const key = new Set(r.key);
    update(e.id, (cur) => ({ ...cur, data: { ...cur.data, cues: [...(cur.data.cues || []).filter((c) => c.audio), ...r.cues], scenes: key.size ? cur.data.scenes.map((s, si) => ({ ...s, shots: s.shots.map((f, fi) => ({ ...f, key: key.has(`s${si}.f${fi}`) })) })) : cur.data.scenes } }));
  }, 'Music and sound placed');
  const missing = jobs.filter((j) => !j.done);
  const est = useEstimate(e);
  // One step at a time: look at the stills before paying for clips.
  const steps = [
    ['image', `Draw ${medium === 'manga' ? 'panels' : 'stills'}`, ImageIcon], ['video', 'Animate', Film], ['sound', 'Voices and sound', Mic],
  ].map(([k, label, Icon]) => { const list = missing.filter((j) => (k === 'sound' ? ['voice', 'music', 'sfx'].includes(j.kind) : j.kind === k)); const ks = k === 'sound' ? ['voice', 'music', 'sfx'] : [k]; const costs = ks.map((x) => est?.kinds[x]).filter(Boolean); return { k, label, Icon, list, cost: est && costs.every((c) => c.cost != null) ? costs.reduce((a, c) => a + c.cost, 0) : null }; }).filter((x) => x.list.length);

  return (
      <div className={'director' + (bare ? ' bare' : '')}>
        <div className="row wrap">
          <Clapperboard size={18} className="ai" /><h3 className="sp">Director</h3>
          <span className="chip">{fmt.label}</span>
          {medium === 'anime' && <span className="chip"><Timer size={11} />{fmtT(tl.total)}</span>}
          {est?.spent > 0 && <span className="chip">{usd(est.spent)} spent</span>}
        </div>
        <div className="kinds">
          {Object.entries(KIND).filter(([k]) => sum[k]).map(([k, [label, Icon]]) => (
            <div key={k} className="kind">
              <Icon size={16} /><span className="sp">{label}</span><b>{sum[k].done}/{sum[k].total}</b>
              <div className="bar"><i style={{ width: `${(sum[k].done / sum[k].total) * 100}%` }} /></div>
              {est?.kinds[k] && <span className="cost">{est.kinds[k].cost == null ? 'Price unknown' : `${usd(est.kinds[k].cost)} left`}{est.kinds[k].reused ? ` · ${est.kinds[k].reused} reused` : ''}</span>}
            </div>
          ))}
          {!jobs.length && <span className="dim">Storyboard is empty.</span>}
        </div>
        {jobs.length > 0 && <PlanBar e={e} medium={medium} est={est} disabled={!!live} />}
        <div className="row wrap">
          {run ? <>
            <div className="bar big sp"><i style={{ width: `${Math.max(3, progressOf(live) * 100)}%` }} /></div>
            <span className="small">{run.done}/{run.total}{run.failed ? ` · ${run.failed} failed` : ''}</span>
            <button className="btn sm" onClick={() => q.cancel(live.id)}><Square size={13} />Stop</button>
          </> : <>
            {medium === 'anime' && fmt.audio && <button className="btn sm" disabled={spotting || !textOn} onClick={doSpot}>{spotting ? <Spinner /> : <Music size={14} />}{e.data.cues?.length ? 'Re-spot music & SFX' : 'Spot music & SFX'}</button>}
            {medium === 'anime' && over.length > 0 && <button className="btn sm" onClick={() => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, scenes: fitDurations(cur.data.scenes) } }))}><Timer size={14} />Fit {over.length} shots to dialogue</button>}
            <span className="sp" />
            {steps.length > 1 && <button className="btn sm ghost" onClick={() => direct()}>Produce everything{est?.known ? ` · ${usd(est.total)}` : ''}</button>}
          </>}
        </div>
        {!run && <div className="psteps">
          {steps.map((x, i) => <button key={x.k} className={'btn' + (i ? '' : ' pri')} onClick={() => direct(x.list.map((j) => j.id))}><x.Icon size={15} />{x.label}{price(x)}</button>)}
          {!steps.length && <button className="btn" disabled><Check size={15} />All produced</button>}
        </div>}
      </div>
  );
}

function PageGrid({ e, run }) {
  const { nav } = useStudio();
  return (
    <div className="pgrid">
      {(e.data.pages || []).map((p, i) => (
        <div key={p.id} className="pg" onClick={() => nav('manga', e.id, 'board')}>
          <div className="pg-in">{(PAGE_LAYOUTS[p.layout] || PAGE_LAYOUTS['4']).map((r, j) => {
            const f = p.panels[j]; if (!f) return null;
            const st = run?.state[`img:p${i}.f${j}`];
            return <div key={f.id} className={'pcell' + (st ? ' ' + st : '')} style={{ left: `calc(${r[0] * 100}% + 2px)`, top: `calc(${r[1] * 100}% + 2px)`, width: `calc(${r[2] * 100}% - 4px)`, height: `calc(${r[3] * 100}% - 4px)` }}>{f.image ? <img src={assetUrl(f.image)} alt="" /> : st === 'running' ? <Spinner /> : null}</div>;
          })}</div>
          <span className="small mute">Page {i + 1}</span>
        </div>
      ))}
    </div>
  );
}

export function CueInspector({ e, id, tl, onClose }) {
  const jobs = useJobs();
  const { update, sid, toast } = useStudio();
  const c = e.data.cues.find((x) => x.id === id);
  const can = useConnected(c.kind === 'music' ? 'music' : 'sfx');
  const [busy, run] = useAsync();
  const inp = useRef();
  const set = (patch) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, cues: cur.data.cues.map((x) => (x.id === id ? { ...x, ...patch } : x)) } }));
  const shots = tl.shots;
  const gen = () => run(async () => { const a = await jobs.run('sound', { kind: c.kind, prompt: c.prompt, seconds: c.duration, label: c.label }); set({ audio: a.id, takes: [...(c.takes || []), a.id] }); new Audio(assetUrl(a.id)).play(); });
  const suno = () => { navigator.clipboard.writeText(sunoText(c)); toast('Prompt copied for Suno'); window.open('https://suno.com/create', '_blank'); };
  return (
    <div className="cue-insp card pad">
      <div className="row"><b className="sp">{c.kind === 'music' ? 'Music cue' : c.kind === 'ambience' ? 'Ambience' : 'Sound effect'}</b><button className="btn ghost sm icon danger" onClick={() => { update(e.id, (cur) => ({ ...cur, data: { ...cur.data, cues: cur.data.cues.filter((x) => x.id !== id) } })); onClose(); }}><Trash2 size={13} /></button><button className="btn ghost sm" onClick={onClose}>Done</button></div>
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginTop: 10 }}>
        <div style={{ gridColumn: '1/3' }}><label className="f">Name</label><input className="inp" value={c.label || ''} onChange={(ev) => set({ label: ev.target.value })} /></div>
        <div><label className="f">Type</label><select className="sel" value={c.kind} onChange={(ev) => set({ kind: ev.target.value, audio: undefined })}><option value="music">Music</option><option value="ambience">Ambience</option><option value="sfx">SFX</option></select></div>
        <div><label className="f">Volume</label><input type="range" min="0" max="1" step="0.05" value={c.volume ?? 0.8} onChange={(ev) => set({ volume: +ev.target.value })} style={{ width: '100%' }} /></div>
        <div style={{ gridColumn: '1/3' }}><label className="f">Starts on</label><select className="sel" value={c.at || ''} onChange={(ev) => set({ at: ev.target.value })}>{shots.map((s) => <option key={s.id} value={s.id}>Scene {s.scene + 1} · shot {+s.path.split('.f')[1] + 1} · {fmtT(s.start)}</option>)}</select></div>
        <div><label className="f">Offset (s)</label><input className="inp" type="number" step="0.25" value={c.offset || 0} onChange={(ev) => set({ offset: +ev.target.value })} /></div>
        <div><label className="f">Length (s)</label><input className="inp" type="number" min="0.5" step="0.5" value={c.duration || 0} onChange={(ev) => set({ duration: +ev.target.value })} /></div>
        <div style={{ gridColumn: '1/-1' }}><label className="f">Prompt</label><AutoText value={c.prompt} onChange={(v) => set({ prompt: v, audio: c.audio })} placeholder={c.kind === 'music' ? 'Melancholic piano and strings, 70 bpm, builds to a swell' : 'Glass shard chime, close, short reverb'} /></div>
        {c.kind === 'music' && <div style={{ gridColumn: '1/-1' }}><label className="f">Lyrics</label><AutoText value={c.lyrics} onChange={(v) => set({ lyrics: v })} placeholder="Instrumental" /></div>}
      </div>
      <input ref={inp} type="file" accept="audio/*" hidden onChange={async (ev) => { const f = ev.target.files[0]; if (!f) return; const a = await api.upload(sid, f); set({ audio: a.id, takes: [...(c.takes || []), a.id] }); ev.target.value = ''; }} />
      <div className="row wrap" style={{ marginTop: 12 }}>
        {c.audio && <audio src={assetUrl(c.audio)} controls style={{ height: 32, flex: 1, minWidth: 200 }} />}
        <span className="sp" />
        {c.kind === 'music' && <button className="btn sm" onClick={suno} title="Copy the prompt and open Suno"><ExternalLink size={13} />Suno</button>}
        <button className="btn sm" onClick={() => inp.current.click()}><Upload size={13} />Import</button>
        {can && <button className="btn sm ai-btn" disabled={busy || !c.prompt} onClick={gen}>{busy ? <Spinner /> : <Sparkles size={13} />}{c.audio ? 'New take' : 'Generate'}</button>}
      </div>
      {c.takes?.length > 1 && <div className="row wrap" style={{ marginTop: 8 }}>{c.takes.map((t, i) => <span key={t} className={'chip click' + (c.audio === t ? ' vi' : '')} onClick={() => set({ audio: t })}>Take {i + 1}</span>)}</div>}
    </div>
  );
}

// ---------- Delivery ----------
export function DeliveryStage({ e, onPrint }) {
  const { ents, toast } = useStudio();
  const left = planJobs(e).filter((j) => !j.done).length;
  return (
    <div className="prod-body">
      <div className="director">
        <div className="row"><h3 className="sp">Delivery</h3>{left > 0 && <span className="pill edited">{left} items not produced</span>}</div>
        <div className="deliver">
          <button className="tile" onClick={onPrint}><ImageIcon size={22} /><b>Print / PDF</b><span>B5 pages with lettering</span></button>
          <button className="tile" onClick={() => { navigator.clipboard.writeText(scriptText(e.data.script, (x) => ents[x]?.name)); toast('Script copied'); }}><Copy size={22} /><b>Script</b><span>Plain text</span></button>
        </div>
      </div>
    </div>
  );
}

export { frames };
