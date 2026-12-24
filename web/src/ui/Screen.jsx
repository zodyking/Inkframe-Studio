// Leaving full screen: a bar that waits above the top edge. F11 switches, holding Esc leaves.
import './screen.css';
import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Minus, X } from 'lucide-react';
import { closeApp, inApp, minimize, setFull, toggleFull, useFull } from '../lib/screen.js';

const REST = 160, LINGER = 450, HELLO = 3200, HOLD = 800;

export function ScreenToggle() {
  const full = useFull(), label = full ? 'Exit full screen' : 'Full screen', Icon = full ? Minimize : Maximize;
  return <button className="btn ghost icon" onClick={toggleFull} title={`${label} (F11)`} aria-label={label}><Icon size={17} /></button>;
}

export function ScreenBar() {
  const full = useFull(), [show, setShow] = useState(false), [held, setHeld] = useState(false);
  const bar = useRef();
  useEffect(() => {
    const k = (e) => { if (e.key === 'F11' && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) toggleFull(); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  useEffect(() => {
    if (!full) return;
    let t, on = false, hello, esc;
    const turn = (v, ms) => { if (v === on) return; on = v; clearTimeout(t); t = setTimeout(() => setShow(v), ms); };
    // Shown once on the way in, after the launch screen, so its place is known.
    const wait = setInterval(() => {
      if (document.documentElement.dataset.launch) return;
      clearInterval(wait); setShow(true); on = true; hello = setTimeout(() => { if (!bar.current?.matches(':hover, :focus-within')) turn(false, 0); }, HELLO);
    }, 300);
    const move = (e) => {
      if (e.clientY <= 2) turn(true, REST);
      else if (e.clientY > (bar.current?.offsetHeight || 0) + 24) turn(false, on ? LINGER : 0);
      else if (bar.current?.contains(e.target)) { on = false; turn(true, 0); }
    };
    // Esc keeps its usual job in menus and dialogs: only holding it leaves full screen.
    const drop = () => { clearTimeout(esc); esc = null; setHeld(false); };
    const down = (e) => { if (e.key !== 'Escape' || esc) return; esc = setTimeout(() => { setHeld(true); esc = setTimeout(() => setFull(false), HOLD); }, 220); };
    const up = (e) => { if (e.key === 'Escape') drop(); };
    addEventListener('pointermove', move); addEventListener('keydown', down, true); addEventListener('keyup', up, true); addEventListener('blur', drop);
    return () => {
      clearInterval(wait); clearTimeout(hello); clearTimeout(t); drop(); setShow(false);
      removeEventListener('pointermove', move); removeEventListener('keydown', down, true); removeEventListener('keyup', up, true); removeEventListener('blur', drop);
    };
  }, [full]);
  if (!full) return null;
  const open = show || held;
  return <div ref={bar} className={`scr${open ? ' open' : ''}${held ? ' held' : ''}`} style={{ '--hold': `${HOLD}ms` }} inert={!open} role="toolbar" aria-label="Window" onPointerDown={(e) => e.stopPropagation()}>
    {inApp && <button className="scr-b" onClick={minimize} title="Minimize" aria-label="Minimize"><Minus size={17} /></button>}
    <button className="scr-x" onClick={() => setFull(false)}><Minimize size={16} />Exit full screen<kbd>{held ? 'Esc' : 'F11'}</kbd></button>
    {inApp && <button className="scr-b close" onClick={closeApp} title="Close" aria-label="Close"><X size={17} /></button>}
  </div>;
}
