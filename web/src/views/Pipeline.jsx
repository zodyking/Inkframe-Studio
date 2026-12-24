// Production pipeline shared by manga chapters and anime episodes:
// stage bar, director (production) and screening. Writing lives on the Story page.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, AlertTriangle, Sparkles, Wand2, Trash2, Clapperboard, Image as ImageIcon, Film, Mic, Music, AudioLines, Square, MapPin, Upload, Copy, ExternalLink, Timer, BookOpen, BookOpenText, Printer } from 'lucide-react';
import { STAGES, formatOf } from '@shared/schema.js';
import { stageState, builtFrom, planJobs, jobSummary, timeline, overruns, fitDurations, scriptText, sunoText, frames } from '@shared/director.js';
import { orderOf } from '@shared/pages.js';
import { MangaPage, OrderPicker } from '../ui/MangaPage.jsx';
import { useStudio, useConnected } from '../lib/store.jsx';
import { soundInfo } from '../lib/sound.js';
import { api, assetUrl } from '../lib/api.js';
import { AutoText, Spinner, useAsync } from '../ui/kit.jsx';
import { currentStep } from '@shared/workflow.js';
import './production.css';
import { useJobs, progressOf, useTick } from '../lib/jobs.jsx';
import { usd } from '@shared/budget.js';
import { PlanBar, useEstimate, price } from './Plan.jsx';

const uid = () => Math.random().toString(36).slice(2, 12);
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Step on screen: from the address, else the one to work on now.
export function useStage(e) {
  const { route } = useStudio();
  const stage = route.sub === 'summary' || STAGES.some((s) => s.id === route.sub) ? route.sub : currentStep(e).id;
  return [stage, stageState(e)];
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

// ---------- Production (director) ----------
export const KIND = { set: ['Sets', MapPin], image: ['Art', ImageIcon], video: ['Animation', Film], voice: ['Narrator', Mic], music: ['Music', Music], sfx: ['Sound FX', AudioLines] };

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
  const live = q.find('direct', e.id) || q.find('episode', e.id);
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
    ['image', `Draw ${medium === 'manga' ? 'panels' : 'stills'}`, ImageIcon], ['video', 'Animate', Film], ['sound', 'Narrator and sound', Mic],
  ].map(([k, label, Icon]) => { const ks = { sound: ['voice', 'music', 'sfx'], image: ['set', 'image'] }[k] || [k], list = missing.filter((j) => ks.includes(j.kind)); const costs = ks.map((x) => est?.kinds[x]).filter(Boolean); return { k, label, Icon, list, cost: est && costs.every((c) => c.cost != null) ? costs.reduce((a, c) => a + c.cost, 0) : null }; }).filter((x) => x.list.length);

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
              {est?.kinds[k] && <span className="cost">{k === 'voice' ? 'Free' : est.kinds[k].cost == null ? 'Price unknown' : `${usd(est.kinds[k].cost)} left`}{est.kinds[k].reused ? ` · ${est.kinds[k].reused} reused` : ''}{est.kinds[k].talking ? ` · ${est.kinds[k].talking} speaking` : ''}</span>}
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
  const { nav, series } = useStudio();
  return (
    <div className="pgrid">
      {(e.data.pages || []).map((p, i) => (
        <div key={p.id} className="pg" onClick={() => nav('manga', e.id, 'board')}>
          <div className="pg-in"><MangaPage page={p} order={orderOf(series, e)} state={(j) => run?.state[`img:p${i}.f${j}`]} /></div>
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
  const gen = () => run(async () => { const a = await jobs.run('sound', { kind: c.kind, prompt: c.prompt, seconds: c.duration, label: c.label }); set({ audio: a.id, seek: undefined, takes: [...(c.takes || []), a.id] }); new Audio(assetUrl(a.id)).play(); });
  const suno = () => { navigator.clipboard.writeText(sunoText(c)); toast('Prompt copied for Suno'); window.open('https://suno.com/create', '_blank'); };
  return (
    <div className="cue-insp card pad">
      <div className="row"><b className="sp">{c.kind === 'music' ? 'Music cue' : c.kind === 'ambience' ? 'Ambience' : 'Sound effect'}</b><button className="btn ghost sm icon danger" onClick={() => { update(e.id, (cur) => ({ ...cur, data: { ...cur.data, cues: cur.data.cues.filter((x) => x.id !== id) } })); onClose(); }}><Trash2 size={13} /></button><button className="btn ghost sm" onClick={onClose}>Done</button></div>
      <div className="grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginTop: 10 }}>
        <div style={{ gridColumn: '1/3' }}><label className="f">Name</label><input className="inp" value={c.label || ''} onChange={(ev) => set({ label: ev.target.value })} /></div>
        <div><label className="f">Type</label><select className="sel" value={c.kind} onChange={(ev) => set({ kind: ev.target.value })}><option value="music">Music</option><option value="ambience">Ambience</option><option value="sfx">SFX</option></select></div>
        <div><label className="f">Volume</label><input type="range" min="0" max="1" step="0.05" value={c.volume ?? 0.8} onChange={(ev) => set({ volume: +ev.target.value })} style={{ width: '100%' }} /></div>
        <div style={{ gridColumn: '1/3' }}><label className="f">Starts on</label><select className="sel" value={c.at || ''} onChange={(ev) => set({ at: ev.target.value })}>{shots.map((s) => <option key={s.id} value={s.id}>Scene {s.scene + 1} · shot {+s.path.split('.f')[1] + 1} · {fmtT(s.start)}</option>)}</select></div>
        <div><label className="f">Offset (s)</label><input className="inp" type="number" step="0.25" value={c.offset || 0} onChange={(ev) => set({ offset: +ev.target.value })} /></div>
        <div><label className="f">Length (s)</label><input className="inp" type="number" min="0.5" step="0.5" value={c.duration || 0} onChange={(ev) => set({ duration: +ev.target.value })} /></div>
        <div style={{ gridColumn: '1/-1' }}><label className="f">Prompt</label><AutoText value={c.prompt} onChange={(v) => set({ prompt: v, audio: c.audio })} placeholder={c.kind === 'music' ? 'Melancholic piano and strings, 70 bpm, builds to a swell' : 'Glass shard chime, close, short reverb'} /></div>
        {c.kind === 'music' && <div style={{ gridColumn: '1/-1' }}><label className="f">Lyrics</label><AutoText value={c.lyrics} onChange={(v) => set({ lyrics: v })} placeholder="Instrumental" /></div>}
      </div>
      <input ref={inp} type="file" accept="audio/*" hidden onChange={async (ev) => { const f = ev.target.files[0]; if (!f) return; const a = await api.upload(sid, f); const len = (await soundInfo(a.id))?.dur; if (!len) toast(`Couldn't read ${f.name}`, 'error'); else set({ audio: a.id, seek: undefined, duration: Math.round(len * 100) / 100, takes: [...(c.takes || []), a.id] }); ev.target.value = ''; }} />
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
export function DeliveryStage({ e, onPrint, onRead }) {
  const { ents, series, toast } = useStudio();
  const left = planJobs(e).filter((j) => !j.done).length;
  return (
    <div className="prod-body">
      <div className="director">
        <div className="row"><h3 className="sp">Publish</h3><OrderPicker sm />{left > 0 && <span className="pill edited">{left} items not produced</span>}</div>
        <div className="deliver">
          <button className="tile" disabled={!e.data.pages?.length} onClick={onRead}><BookOpenText size={22} /><b>Read</b><span>Turn the pages</span></button>
          <button className="tile" disabled={!e.data.pages?.length} onClick={() => onPrint()}><Printer size={22} /><b>Print / PDF</b><span>B5 pages with lettering</span></button>
          {orderOf(series, e) !== 'scroll' && <button className="tile" disabled={!e.data.pages?.length} onClick={() => onPrint(true)}><BookOpen size={22} /><b>Spreads / PDF</b><span>Two pages side by side</span></button>}
          <button className="tile" onClick={() => { navigator.clipboard.writeText(scriptText(e.data.script, (x) => ents[x]?.name)); toast('Script copied'); }}><Copy size={22} /><b>Script</b><span>Plain text</span></button>
        </div>
      </div>
    </div>
  );
}

export { frames };
