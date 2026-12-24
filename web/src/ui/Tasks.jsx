import { X, ListChecks, Check, AlertCircle, Clock } from 'lucide-react';
import { useJobs, progressOf, useTick, LIVE } from '../lib/jobs.jsx';
import { Menu, useMenu } from './kit.jsx';
import { useStudio } from '../lib/store.jsx';
import { money } from '@shared/spend.js';

const STATE = { queued: 'Waiting', running: 'Working', done: 'Done', error: 'Failed', cancelled: 'Cancelled' };

// Top-bar task tray: every queued and running AI task with its own progress bar.
export default function Tasks() {
  const { jobs, cancel, clear, review } = useJobs();
  const { sid } = useStudio();
  const m = useMenu();
  const list = Object.values(jobs).filter((j) => !sid || j.sid === sid).sort((a, b) => (LIVE(b) - LIVE(a)) || b.created - a.created);
  const live = list.filter(LIVE), ready = list.filter((j) => j.keep && j.state === 'done' && j.sid === sid && !JSON.parse(j.key).auto);
  useTick(live.length > 0);
  if (!list.length) return null;
  const overall = live.length ? live.reduce((a, j) => a + progressOf(j), 0) / live.length : 1;
  return (
    <>
      <button className={'btn sm tasks-tg' + (live.length ? ' on' : '')} onClick={m.open} title="Tasks">
        <ListChecks size={15} />{live.length ? `${live.length} running` : ready.length ? `${ready.length} to review` : 'Tasks'}
        {live.length > 0 && <i className="tasks-bar" style={{ width: `${overall * 100}%` }} />}
      </button>
      {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={340}>
        <div className="tasks">
          {list.slice(0, 30).map((j) => {
            const p = progressOf(j);
            return (
              <div key={j.id} className={'task ' + j.state}>
                <div className="row">
                  {j.state === 'done' ? <Check size={14} className="ok" /> : j.state === 'error' ? <AlertCircle size={14} className="err" /> : j.state === 'queued' ? <Clock size={14} className="mute" /> : null}
                  <b className="sp ell">{j.label}</b>
                  {j.cost > 0 && <span className="small task-c" title="Cost so far">{money(j.cost)}</span>}
                  <span className="small mute">{j.total ? `${j.done}/${j.total}` : ready.includes(j) ? '' : STATE[j.state]}</span>
                  {ready.includes(j) && <button className="btn sm pri" onClick={() => { m.close(); review(j.id); }}>Review</button>}
                  {LIVE(j) && <button className="icon-btn" title="Cancel" onClick={() => cancel(j.id)}><X size={13} /></button>}
                </div>
                {LIVE(j) && <div className="bar"><i style={{ width: `${Math.max(3, p * 100)}%` }} className={j.state === 'queued' ? 'idle' : ''} /></div>}
                {(j.error || (LIVE(j) && j.note)) && <div className={'small ell ' + (j.error || j.phase == null ? 'err' : 'mute')} title={j.error || j.note}>{j.error || j.note}</div>}
              </div>
            );
          })}
          {list.length > live.length + ready.length && <button className="btn sm ghost" onClick={clear}>Clear finished</button>}
        </div>
      </Menu>}
    </>
  );
}

// Inline progress for one task, for buttons and art slots.
export function JobBar({ job, style }) {
  useTick(!!job);
  if (!job) return null;
  return <div className="gen-bar" style={{ width: 120, ...style }} title={job.state === 'queued' ? 'Waiting' : 'Working'}><i style={{ width: `${Math.max(3, progressOf(job) * 100)}%`, opacity: job.state === 'queued' ? 0.35 : 1 }} /></div>;
}
