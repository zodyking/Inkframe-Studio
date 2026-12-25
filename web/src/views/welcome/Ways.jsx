// The three ways to set the studio up, side by side on the narrator's screen.
import { ArrowRight, Brain, Brush, Check } from 'lucide-react';

export default function Ways({ ways, onPick }) {
  return <div className="wl-ways">{ways.map((w) => <button key={w.id} className={`wl-way is-${w.id}`} aria-label={`Start with ${w.id === 'both' ? 'both' : w.name}`} onClick={() => onPick(w.plugs)}>
    <span className="wl-way-p">{w.plugs.map((id) => <i key={id} className={`is-${id}`}>{id === 'brain' ? <Brain /> : <Brush />}</i>)}</span>
    <b>{w.name}</b>
    {w.gets.map((x) => <span key={x} className="wl-way-g"><Check strokeWidth={3.5} />{x}</span>)}
    <small>{w.cost}</small><span className="wl-way-go">Choose<ArrowRight /></span>
  </button>)}</div>;
}
