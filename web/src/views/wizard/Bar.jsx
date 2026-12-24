// The whole project as one brain filling up, from the first question to the last picture.
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { PHASES, progressOf } from '@shared/wizard.js';
import { play } from '../../lib/foley.js';
import { Brain } from '../../ui/Brain.jsx';
import { burst } from '../../ui/living/sparks.js';

export default function Bar({ s, live, pictures, busy }) {
  // Never slides back: an estimate can run ahead of what is saved.
  const top = useRef(0), p = top.current = Math.max(s.build ? top.current : 0, progressOf(s, live)), [shown, setShown] = useState(Math.round(p * 100)), brain = useRef();
  useEffect(() => { const to = Math.round(p * 100); if (shown === to) return; const t = setTimeout(() => setShown((x) => x + Math.sign(to - x) * Math.max(1, Math.round(Math.abs(to - x) / 8))), 40); return () => clearTimeout(t); }, [p, shown]);
  const b = s.build, marks = [{ id: 'talk', label: 'Interview', done: !!s.plan, on: !s.plan }, ...PHASES.filter((x) => !x.pictures || pictures).map((x) => ({ ...x, done: !!b?.done?.[x.id], on: b?.phase === x.id && b.state !== 'done' }))];
  // A part that is finished goes off like an idea.
  const done = marks.filter((m) => m.done).length, before = useRef(done);
  const spark = () => { play('zap'); burst('glow', brain.current.getBoundingClientRect(), 1.6); };
  useEffect(() => { if (done > before.current) spark(); before.current = done; }, [done]);
  return <footer className="wzb">
    <button ref={brain} className="wzb-brain" onClick={spark} tabIndex={-1} aria-hidden="true"><Brain fill={p} busy={busy || b?.state === 'running'} /></button>
    <b className="wzb-n" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-label="Project">{shown}<small>%</small></b>
    <ol>{marks.map((m) => <li key={m.id} className={m.done ? 'done' : m.on ? 'on' : ''}>{m.done && <Check size={14} strokeWidth={3.4} />}{m.label}</li>)}</ol>
  </footer>;
}
