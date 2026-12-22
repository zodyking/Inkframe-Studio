// Opening animation: the logo inks itself in, then its brush stroke cuts the screen open onto the project picker.
import './launch.css';
import { useEffect, useState } from 'react';

const root = document.documentElement;
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
const HOLD = quiet ? 1500 : 2900, CUT = quiet ? 300 : 900, LONGEST = 8000;

function Face() {
  return (
    <div className="lx-face">
      <div className="lx-rays" />
      <div className="lx-mid">
        <svg className="lx-logo" viewBox="8 8 48 48">
          <defs><clipPath id="lx-wipe" clipPathUnits="userSpaceOnUse"><rect className="lx-wipe" x="-4" y="20" width="72" height="24" transform="rotate(-42 32 32)" /></clipPath></defs>
          <path className="lx-corner" pathLength="1" d="M14 26V14h16" /><path className="lx-corner two" pathLength="1" d="M50 38v12H34" />
          <g clipPath="url(#lx-wipe)"><path className="lx-stroke" d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></g>
        </svg>
        <div className="lx-name">{['Inkframe', 'Studio'].map((w, k) => <span key={w}>{[...w].map((c, i) => <i key={i} style={{ '--i': k * 8 + i }}>{c}</i>)}</span>)}</div>
        <div className="lx-by">Created by Zody King</div>
      </div>
    </div>
  );
}

export default function Launch() {
  const [step, setStep] = useState(() => (root.dataset.launch ? 'play' : null));
  useEffect(() => {
    if (step !== 'play') return;
    sessionStorage.setItem('ink.launched', '1');
    // Leave once the animation has played and the picker behind it has its covers. A click or key skips the animation.
    let played = false, ready = !!location.hash.split('/')[2];
    const cut = () => setStep('cut');
    const check = () => played && ready && cut();
    const onReady = () => { ready = true; check(); };
    const skip = () => { played = true; check(); };
    const t = setTimeout(skip, HOLD), max = setTimeout(cut, LONGEST);
    addEventListener('ink:library', onReady); addEventListener('pointerdown', skip); addEventListener('keydown', skip);
    return () => { clearTimeout(t); clearTimeout(max); removeEventListener('ink:library', onReady); removeEventListener('pointerdown', skip); removeEventListener('keydown', skip); };
  }, [step]);
  useEffect(() => {
    if (step !== 'cut') return;
    // The picker's own entrance waits for this moment, so it plays while the halves part.
    const go = setTimeout(() => delete root.dataset.launch, quiet ? 0 : 260);
    const end = setTimeout(() => setStep(null), CUT + 60);
    return () => { clearTimeout(go); clearTimeout(end); delete root.dataset.launch; };
  }, [step]);
  if (!step) return null;
  return (
    <div className={'lx ' + step}>
      <div className="lx-half a"><Face /></div>
      <div className="lx-half b" aria-hidden="true"><Face /></div>
      <div className="lx-slash" />
    </div>
  );
}
