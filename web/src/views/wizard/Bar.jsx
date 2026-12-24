// The whole project as one brush stroke, from the first question to the last picture.
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { PHASES, progressOf } from '@shared/wizard.js';

const TALK = 22, INK = 'M6 21C38 7 118 10 238 8S618 3 798 8s158-3 194 3c-7 7 1 12-10 18-150 7-340 3-520 7S118 35 58 34 3 31 6 21z';
export default function Bar({ s, live, pictures }) {
  // Never slides back: an estimate can run ahead of what is saved.
  const top = useRef(0), p = top.current = Math.max(s.build ? top.current : 0, progressOf(s, live)), [shown, setShown] = useState(Math.round(p * 100));
  useEffect(() => { const to = Math.round(p * 100); if (shown === to) return; const t = setTimeout(() => setShown((x) => x + Math.sign(to - x) * Math.max(1, Math.round(Math.abs(to - x) / 8))), 40); return () => clearTimeout(t); }, [p, shown]);
  const list = PHASES.filter((x) => !x.pictures || pictures), all = list.reduce((a, x) => a + x.share, 0), b = s.build;
  let at = TALK; const marks = [{ id: 'talk', label: 'Interview', at: 0, done: !!s.plan, on: !s.plan }, ...list.map((x) => { const m = { ...x, at, done: !!b?.done?.[x.id], on: b?.phase === x.id && b.state !== 'done' }; at += (x.share / all) * (100 - TALK); return m; })];
  const done = marks.filter((m) => m.done).length;
  return <footer className={'wzb' + (b?.state === 'running' ? ' going' : '')}>
    <div className="wzb-t" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-label="Project">
      <svg viewBox="0 0 1000 42" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="wzb-c"><rect className="wzb-w" width="1000" height="42" style={{ transform: `scaleX(${Math.max(0.012, p)})` }} /></clipPath></defs><path d={INK} className="wzb-bed" /><g clipPath="url(#wzb-c)"><path d={INK} className="wzb-ink" /><path d="M20 17C200 11 520 12 960 13" className="wzb-shine" /></g></svg>
      <span className="wzb-tip" style={{ left: `${Math.max(1.2, p * 100)}%` }}><i key={done} className="wzb-drops" /><svg viewBox="10 10 44 44"><path d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></svg></span>
      <ol>{marks.map((m) => <li key={m.id} className={m.done ? 'done' : m.on ? 'on' : ''} style={{ left: `${m.at}%` }}>{m.done && <Check size={13} strokeWidth={3.4} />}{m.label}</li>)}</ol>
    </div>
    <b className="wzb-n">{shown}<small>%</small></b>
  </footer>;
}
