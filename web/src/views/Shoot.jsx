// Shoot: make the episode. One button runs it from script to clips in the background; below it, every scene
// with what it still needs, what that costs, and anything that would not match on screen.
import { useMemo } from 'react';
import { Clapperboard, Check, Square, Sparkles, Film, AlertTriangle, MapPin, Image as ImageIcon, Recycle, VolumeX, Move } from 'lucide-react';
import { planJobs, clipLines } from '@shared/director.js';
import { formatOf } from '@shared/schema.js';
import { planOf, usd } from '@shared/budget.js';
import { settle, peopleIn, plateOf, checkCut } from '@shared/continuity.js';
import { savings, economize } from '@shared/thrift.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, progressOf, useTick } from '../lib/jobs.jsx';
import { useCut, lastShot } from '../lib/cut.js';
import { assetUrl } from '../lib/api.js';
import { SetCanvas, useDark } from '../ui/Set.jsx';
import { Spinner } from '../ui/kit.jsx';
import { StepBar } from '../ui/Flow.jsx';
import { DirectorCard } from './Pipeline.jsx';
import { useEstimate } from './Plan.jsx';
import { Checks } from './Shot.jsx';
import './editor.css';
import './direct.css';

const PHASES = ['Script', 'Storyboard', 'Sound cues', 'Pictures', 'Clips', 'Sound'];
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export default function Shoot({ e }) {
  const { ents, nav, saved, toast } = useStudio(), { run: cut } = useCut(e), q = useJobs(), { dark } = useDark(), est = useEstimate(e);
  const canImg = useConnected('image'), canVid = useConnected('video');
  const jobs = useMemo(() => planJobs(e), [e]), issues = useMemo(() => checkCut(e, ents), [e, ents]);
  const live = q.find('episode', e.id), busy = live || q.find('direct', e.id), scenes = e.data.scenes || [];
  const open = (id) => { lastShot.set(e.id, id); nav('anime', e.id, 'board'); };
  const start = async (kind, args) => { try { await saved(e.id); q.run(kind, { id: e.id, ...args }).then((r) => toast(r.stopped || (r.failed ? `${r.ok} done, ${r.failed} left to retry. ${r.error || ''}` : 'Done'), r.stopped || r.failed ? 'warn' : 'ok')).catch((err) => !err.cancelled && toast(err.message, 'error')); } catch (err) { toast(err.message, 'error'); } };
  const part = (si, kinds) => jobs.filter((j) => !j.done && kinds.includes(j.kind) && +j.path?.slice(1).split('.')[0] === si).map((j) => j.id);
  return (
    <div className="prod sh">
      <StepBar e={e} stage="production" go={(s) => nav(s.view, e.id, s.sub)} />
      <div className="prod-body">
        <AutoCard e={e} jobs={jobs} est={est} live={live} busy={busy} start={start} />
        {scenes.length > 0 && <details className="fold"><summary>Quality, models and single steps</summary><DirectorCard e={e} medium="anime" bare /></details>}
        {issues.length > 0 && <section className="cont">
          <Checks e={e} issues={issues} run={cut} open={open} busy={busy} est={est} />
        </section>}
        {scenes.map((s, si) => { const pics = part(si, ['set', 'image']), clips = part(si, ['video']), plate = plateOf(e, s), cost = est?.scenes?.[`s${si}`]; return (
          <section key={s.id || si} className="sh-scene">
            <div className="row wrap"><h3>{si + 1}. {s.summary || ents[s.location]?.name || 'Scene'}</h3><span className="small mute">{[ents[s.location]?.name, s.time, s.light].filter(Boolean).join(' · ')}</span><span className="sp" />
              {pics.length > 0 && canImg && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => start('direct', { only: pics })}><Sparkles size={13} />Draw {pics.length}{cost?.image ? ` · ${usd(cost.image)}` : ''}</button>}
              {!pics.length && clips.length > 0 && canVid && <button className="btn sm ai-btn" disabled={!!busy} onClick={() => start('direct', { only: clips })}><Film size={13} />Animate {clips.length}{cost?.video ? ` · ${usd(cost.video)}` : ''}</button>}</div>
            <div className="sh-shots">
              {s.location && <div className="sh-card set"><span className="shot-pic">{plate ? <img src={assetUrl(plate)} alt="" /> : <MapPin size={20} />}{busy?.current === `set:s${si}` && <span className="busy"><Spinner /></span>}</span><span className="shot-t"><b>Set</b><span className="ell">{ents[s.location]?.name}</span></span></div>}
              {(s.shots || []).map((f, fi) => { const whole = settle(e, s, f), at = `s${si}.f${fi}`, on = [`img:${at}`, `vid:${at}`].includes(busy?.current) || q.find('image', e.id, { frameId: f.id }) || q.find('video', e.id, { frameId: f.id }), bad = issues.some((x) => x.id === f.id); return (
                <button key={f.id} className="sh-card" onClick={() => open(f.id)}>
                  <span className="shot-pic">{f.image ? <img src={assetUrl(f.image)} alt="" loading="lazy" /> : <SetCanvas model={{ f: whole, people: peopleIn(ents, whole), ents, plate, plain: true, dark }} />}
                    {on && <span className="busy"><Spinner /></span>}{f.video && <Film size={12} className="b" />}{bad && <span className="w"><AlertTriangle size={11} /></span>}</span>
                  <span className="shot-t"><b>{fi + 1}</b><span className="ell">{f.action || f.shot}</span>{f.bank && <Recycle size={12} aria-label="Reused drawing" />}{f.off && <VolumeX size={12} aria-label="Speaks off camera" />}</span>
                </button>); })}
            </div>
          </section>); })}
      </div>
    </div>
  );
}

function AutoCard({ e, jobs, est, live, busy, start }) {
  const q = useJobs(), { nav, update } = useStudio(), canText = useConnected('text'), canImg = useConnected('image'), canVid = useConnected('video');
  useTick(!!live);
  const fmt = formatOf('anime', e.data.format), shots = (e.data.scenes || []).flatMap((s) => s.shots || []), left = jobs.filter((j) => !j.done), pics = left.filter((j) => ['set', 'image'].includes(j.kind)), kinds = (...k) => jobs.filter((j) => k.includes(j.kind));
  const all = (l) => l.length > 0 && l.every((j) => j.done), script = (e.data.script?.scenes || []).length > 0;
  const state = [script || shots.length > 0, shots.length > 0, (e.data.cues || []).length > 0, shots.length > 0 && all(kinds('set', 'image')), shots.length > 0 && (!kinds('video').length || all(kinds('video'))), shots.length > 0 && (e.data.cues || []).length > 0 && kinds('voice', 'music', 'sfx').every((j) => j.done)];
  const count = [null, shots.length || null, (e.data.cues || []).length || null, ...[['set', 'image'], ['video'], ['voice', 'music', 'sfx']].map((k) => { const l = kinds(...k); return l.length ? `${l.filter((j) => j.done).length}/${l.length}` : null; })];
  const shown = PHASES.map((p, i) => ({ p, i })).filter(({ i }) => !(fmt.picture === 'image' && i === 4));
  // What the savings would still change on shots written or added by hand.
  const thrifty = useMemo(() => { const n = economize(e.data.scenes, { format: e.data.format, speech: planOf(e).speech }); return JSON.stringify(n) === JSON.stringify(e.data.scenes || []) ? null : n; }, [e]);
  const s = savings(e), plan = planOf(e), done = shots.length > 0 && !left.length;
  const cost = shots.length ? (est?.known && est.total > 0 ? ` · ${usd(est.total)}` : '') : est?.guess ? ` · about ${usd(est.guess)}` : '';
  const picCost = shots.length && est ? (est.kinds.image?.cost || 0) + (est.kinds.set?.cost || 0) : 0;
  const talks = shots.filter((f) => clipLines(e, f, { retake: true }).length).length;
  return (
    <section className="auto">
      <div className="row wrap"><h2 className="sp">{done ? 'Everything is made' : live ? 'Making the episode' : shots.length ? 'Finish the episode' : 'Make the episode'}</h2>
        {est?.spent > 0 && <span className="chip">{usd(est.spent)} spent</span>}{plan.limit > 0 && <span className="chip">{usd(plan.limit)} limit</span>}</div>
      <ol className="auto-ph">{shown.map(({ p, i }) => <li key={p} className={live && live.phase === i ? 'now' : state[i] ? 'ok' : ''}><span className="n">{live && live.phase === i ? <Spinner /> : state[i] ? <Check size={14} strokeWidth={3} /> : null}</span>{p}{count[i] != null && <small>{count[i]}</small>}</li>)}</ol>
      {live ? <div className="row"><div className="bar big sp"><i style={{ width: `${Math.max(2, progressOf(live) * 100)}%` }} /></div><span className="small">{live.state === 'queued' ? 'Waiting' : live.total ? `${live.done}/${live.total}` : live.note}</span><button className="btn sm" onClick={() => q.cancel(live.id)}><Square size={13} />Stop</button></div>
        : <div className="row wrap">
          {!done && (canImg || !shots.length) && <button className="btn pri big" disabled={!!busy || !canText || !canImg || (fmt.picture !== 'image' && !canVid)} onClick={() => start('episode', {})}><Clapperboard size={17} />{shots.length ? 'Finish episode' : 'Make episode'}{cost}</button>}
          {!done && pics.length > 0 && canImg && <button className="btn big" disabled={!!busy} onClick={() => start('episode', { until: 'frames' })}><ImageIcon size={16} />Pictures only{picCost ? ` · ${usd(picCost)}` : ''}</button>}
          {!shots.length && <button className="btn big" disabled={!!busy || !canText} onClick={() => start('episode', { until: 'shots' })}>Storyboard only</button>}
          {!shots.length && !script && <button className="btn big" onClick={() => nav('story', e.id, 'script')}>Open script</button>}
          {(!canText || !canImg || (fmt.picture !== 'image' && !canVid)) && !done && <button className="btn" onClick={() => nav('settings')}>{canText ? 'Connect OpenRouter' : 'Connect AI'}</button>}
        </div>}
      <div className="auto-save">
        <label className="row small"><input type="checkbox" disabled={!!busy} checked={plan.thrift} onChange={(ev) => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, plan: { ...(cur.data.plan || {}), thrift: ev.target.checked } } }))} />Studio savings</label>
        {shots.length > 0 && <>
          <span title="Shots that use a drawing already made"><Recycle size={14} />{plural(s.reused, 'reused drawing')}</span>
          <span title="Drawings brought to life by the camera"><Move size={14} />{plural(s.held, 'camera-only shot')}</span>
          {plan.thrift && thrifty && <button className="btn sm" disabled={!!busy} onClick={() => update(e.id, (cur) => ({ ...cur, data: { ...cur.data, scenes: thrifty } }))}>Apply to these shots</button>}
          {talks > 0 && <span className="mute">{plural(talks, 'speaking clip')}</span>}</>}
      </div>
    </section>
  );
}
