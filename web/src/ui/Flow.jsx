// Workflow pieces shared by the sidebar, home page, lists and step bars. Steps come from shared/workflow.js.
import './flow.css';
import { Check, ArrowRight, AlertTriangle, Pencil, Lock, RotateCcw } from 'lucide-react';
import { FORMATS, formatOf } from '@shared/schema.js';
import { unitSteps, barSteps, currentStep, nextFor, isFinished, unitWord, cutout } from '@shared/workflow.js';
import { plain as unmark } from '@shared/rich.js';
import { approve } from '@shared/director.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { progressOf, useExporting } from '../lib/exporting.js';

const ICON = { approved: Check, edited: Pencil, stale: AlertTriangle, locked: Lock };
export const STATUS_LABEL = { todo: 'To do', draft: 'In progress', approved: 'Done', edited: 'Changed', stale: 'Out of date', locked: 'Locked' };

// Progress mark: empty ring, partly filled ring, or a check.
export function Ring({ value = 0, done, size = 16 }) {
  if (done) return <span className="ring done" style={{ width: size, height: size }}><Check size={size * 0.68} strokeWidth={3.5} /></span>;
  const r = 6.5, c = 2 * Math.PI * r;
  return <svg className="ring" width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r={r} />{value > 0 && <circle className="v" cx="8" cy="8" r={r} strokeDasharray={`${c * Math.min(1, value)} ${c}`} transform="rotate(-90 8 8)" />}</svg>;
}

// Where a chapter or episode stands, at a glance.
export function Track({ e }) {
  const cur = currentStep(e).id, over = isFinished(e);
  return <ol className="trk">{unitSteps(e).map((s) => <li key={s.id} className={(s.status === 'approved' ? 'done' : ['stale', 'edited'].includes(s.status) ? 'warn' : '') + (s.id === cur && !over ? ' now' : '')} title={STATUS_LABEL[s.status]}><i />{s.label}</li>)}</ol>;
}

// One chapter or episode in a list: cover, title, steps, next action.
export function WorkRow({ e, cover, meta }) {
  const { nav } = useStudio();
  const n = nextFor(e), done = isFinished(e);
  const open = () => nav(n.view, e.id, n.sub);
  return (
    <div className="wrow" onClick={open}>
      <div className={'wrow-pic ' + e.type}>{cover}</div>
      <div className="wrow-t"><span>{unitWord(e)} {e.data.number}{meta ? ` · ${meta}` : ''}</span><b>{e.name}</b>{e.data.synopsis && <p>{unmark(e.data.synopsis)}</p>}</div>
      <Track e={e} />
      <button className="btn wrow-go" onClick={(ev) => { ev.stopPropagation(); open(); }}>{done ? <><Check size={15} className="okc" />Finished</> : <>{n.label}<ArrowRight size={15} /></>}</button>
    </div>
  );
}

// Step bar on top of a chapter or episode. `stage` is the step on screen; the button on the right always moves the work forward.
// plain: without the format picker, for the writing steps.
export function StepBar({ e, stage, go, children, plain }) {
  const { update, toast } = useStudio();
  const medium = e.type === 'chapter' ? 'manga' : 'anime';
  const run = useExporting(), steps = barSteps(e), i = steps.findIndex((s) => s.id === stage), cur = steps[i], after = steps[i + 1];
  const fmt = formatOf(medium, e.data.format);
  const setData = (fn) => update(e.id, (x) => ({ ...x, data: { ...x.data, ...fn(x) } }));
  const signOff = (stage === 'script' || (stage === 'board' && medium === 'manga')) && ['draft', 'edited'].includes(cur?.status);
  const empty = ['summary', 'script', 'board'].includes(stage) && cur?.status === 'todo';
  const done = isFinished(e);
  const forward = () => { if (signOff) setData((x) => ({ stages: approve(x, stage) })); go(after); };
  const finish = () => { setData(() => ({ status: done ? 'Script' : 'Done' })); toast(done ? 'Reopened' : `${unitWord(e)} ${e.data.number ?? ''} finished`, 'ok'); };
  return (
    <div className="ph">
      <ol className="steps">
        {steps.map((s, k) => { const Icon = ICON[s.status]; return (
          <li key={s.id} className={s.status + (s.id === stage ? ' on' : '')}>
            <button disabled={!s.open} onClick={() => go(s)} title={STATUS_LABEL[s.status]} aria-current={s.id === stage ? 'step' : undefined}><span className="n">{Icon ? <Icon size={13} strokeWidth={2.75} /> : k + 1}</span>{s.label}{s.id === 'export' && run?.eid === e.id && !run.ended && ` ${Math.floor(progressOf(run) * 100)}%`}</button>
          </li>); })}
      </ol>
      <span className="sp" />
      {children}
      {!plain && <select className="sel fmt" value={fmt.id} onChange={(ev) => setData(() => ({ format: ev.target.value }))} title={fmt.note} aria-label="Format">
        {FORMATS[medium].map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
      </select>}
      {after ? !empty && <button className={'btn' + (cur?.status === 'approved' || signOff || stage === 'delivery' ? ' pri' : '')} disabled={!after.open} onClick={forward}>{signOff && <Check size={15} />}{signOff ? `Approve, go to ${after.label.toLowerCase()}` : `Next: ${after.label}`}{!signOff && <ArrowRight size={15} />}</button>
        : <>{<button className="btn" onClick={finish}>{done ? <RotateCcw size={14} /> : <Check size={15} />}{done ? 'Reopen' : 'Mark finished'}</button>}</>}
    </div>
  );
}

// Cast standing side by side, cut out from their reference sheets.
export function LineUp({ ids }) { return ids.length ? <div className="lineup" aria-hidden="true">{ids.map((id) => <img key={id} src={assetUrl(id)} alt="" />)}</div> : null; }
export const castArt = (chars, n = 3) => (chars || []).map(cutout).filter(Boolean).slice(0, n);
