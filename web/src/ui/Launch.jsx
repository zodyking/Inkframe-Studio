// Opening animation: the logo inks itself in, then loops until a click or key.
// The brush stroke cuts the screen open onto the project picker.
import './launch.css';
import { useEffect, useRef, useState } from 'react';
import { launchSound } from '../lib/chime.js';

const root = document.documentElement;
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PLAYS = quiet ? 300 : 2700, CUT = quiet ? 300 : 900, LONGEST = 8000, RINGS = 3500;
export const BRUSH = 'M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z';
// Brush strokes that fly past while waiting: [offset from the middle in vw, size in vmin, seconds to cross, head start, yellow]
const FLY = [[-46, 26, 3.6, 0], [-34, 12, 2.4, 1.1, 1], [-22, 40, 5.2, 2.6], [-11, 9, 2.1, 0.4], [6, 18, 3.1, 1.9], [17, 34, 4.6, 0.8], [27, 10, 2.3, 1.5, 1], [38, 22, 3.4, 2.7], [50, 14, 2.7, 0.2]];

function Face() {
  return (
    <div className="lx-face">
      <div className="lx-turn"><div className="lx-rays" /></div>
      <div className="lx-fly">{FLY.map(([x, size, sec, head, hi], i) => <svg key={i} className={hi ? 'hi' : ''} viewBox="12 13 39 39" style={{ '--x': `${x}vw`, '--s': `${size}vmin`, '--t': `${sec}s`, '--h': `${-head}s` }}><path d={BRUSH} /></svg>)}</div>
      <div className="lx-mid">
        <svg className="lx-logo" viewBox="8 8 48 48">
          <defs><clipPath id="lx-wipe" clipPathUnits="userSpaceOnUse"><rect className="lx-wipe" x="-4" y="20" width="72" height="24" transform="rotate(-42 32 32)" /></clipPath><clipPath id="lx-brush"><path d={BRUSH} /></clipPath></defs>
          <path className="lx-corner" pathLength="1" d="M14 26V14h16" /><path className="lx-corner two" pathLength="1" d="M50 38v12H34" />
          <g clipPath="url(#lx-wipe)"><path className="lx-stroke" d={BRUSH} /></g>
          <g clipPath="url(#lx-brush)"><rect className="lx-gleam" x="-14" y="20" width="9" height="24" /></g>
        </svg>
        <div className="lx-name">{['Inkframe', 'Studio'].map((w, k) => <span key={w}>{[...w].map((c, i) => <i key={i} style={{ '--i': k * 8 + i }}>{c}</i>)}</span>)}</div>
        <div className="lx-by">Created by Zody King</div>
      </div>
      <div className="lx-go"><span>Click anywhere to continue</span></div>
    </div>
  );
}

export default function Launch() {
  const [step, setStep] = useState(() => (root.dataset.launch ? 'play' : null));
  const [looping, setLooping] = useState(false);
  const sound = useRef(null);
  useEffect(() => {
    if (step !== 'play') return;
    sessionStorage.setItem('ink.launched', '1');
    sound.current = launchSound();
    // A click or key opens the picker, at any point in the animation, as soon as its covers are in.
    let asked = false, ready = !!location.hash.split('/')[2], max;
    const cut = () => setStep('cut');
    const check = () => asked && ready && cut();
    const onReady = () => { ready = true; check(); };
    const go = () => { if (asked) return; asked = true; max = setTimeout(cut, LONGEST); check(); };
    const onKey = (e) => { if (e.repeat || ['Alt', 'Control', 'Shift', 'Meta', 'F11'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return; e.preventDefault(); go(); };
    const t = setTimeout(() => setLooping(true), PLAYS);
    addEventListener('ink:library', onReady); addEventListener('pointerdown', go); addEventListener('keydown', onKey);
    return () => { clearTimeout(t); clearTimeout(max); removeEventListener('ink:library', onReady); removeEventListener('pointerdown', go); removeEventListener('keydown', onKey); };
  }, [step]);
  useEffect(() => {
    if (step !== 'cut') return;
    sound.current.cut();
    setTimeout(sound.current.close, RINGS);
    // The picker's own entrance waits for this moment, so it plays while the halves part.
    const go = setTimeout(() => delete root.dataset.launch, quiet ? 0 : 260);
    const end = setTimeout(() => setStep(null), CUT + 60);
    return () => { clearTimeout(go); clearTimeout(end); delete root.dataset.launch; };
  }, [step]);
  if (!step) return null;
  return (
    <div className={`lx ${step}${looping ? ' loop' : ''}`}>
      <div className="lx-half a"><Face /></div>
      <div className="lx-half b" aria-hidden="true"><Face /></div>
      <div className="lx-slash" />
    </div>
  );
}
