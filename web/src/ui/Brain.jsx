// The mind of the app: it beats, lights up when it speaks, and fills as the work gets done.
import './brain.css';
import { useId } from 'react';

const HALF = 'M32 9.5C28.6 4.2 19.6 4.8 17.4 11 11 10.6 6.8 16.8 8.8 22.4 3.4 26 3.6 34.6 8.6 38.4 7.4 45.8 13.4 51.8 19.8 50.6 22.4 57 30 57.4 32 52.6Z';
const FOLDS = ['M31.5 20.5c-5.4.4-8.2-2.4-7.8-6.6', 'M17.4 11c-.6 4 1.6 6.8 5.2 7.2', 'M8.8 22.4c4.6-1.6 9 .6 9.6 5.2', 'M31.5 32.6c-4.4.2-5.4-4.2-9.6-3.6-4 .6-5.4 5-2.6 7.6', 'M8.6 38.4c3 1.4 6.4.4 7.4-2.6', 'M19.8 50.6c-1.4-4.2.8-7.4 5-7.2', 'M31.5 43.6c-3 .2-5-1.2-5.4-4'];
// fill: 0 to 1, how much of it is lit. busy: thinking hard. --v on it or around it: how loud the voice is.
export function Brain({ fill = 1, busy, className = '' }) {
  const id = useId();
  return <svg className={`brain${busy ? ' racing' : ''} ${className}`} viewBox="0 0 64 62" aria-hidden="true">
    <defs><clipPath id={id}><rect className="brain-lvl" x="0" y="0" width="64" height="62" style={{ transform: `translateY(${(56 - 51 * Math.max(0, Math.min(1, fill))).toFixed(1)}px)` }} /></clipPath></defs>
    {[0, 1].map((side) => <g key={side} className={'brain-half' + (side ? ' r' : '')}><g transform={side ? 'matrix(-1 0 0 1 64 0)' : undefined}>
      <path className="brain-bed" d={HALF} /><path className="brain-lit" d={HALF} clipPath={`url(#${id})`} />
      {FOLDS.map((d, i) => <path key={i} className="brain-fold" d={d} />)}{FOLDS.map((d, i) => <path key={i} className="brain-spark" d={d} pathLength="1" style={{ '--i': (i * 3 + side * 2) % 7 }} />)}
      <path className="brain-edge" d={HALF} /></g></g>)}
  </svg>;
}
