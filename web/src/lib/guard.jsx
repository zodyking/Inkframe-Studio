// The app's own unlock screen. The server decides what needs the PIN and checks it; this asks for it, makes a new one,
// and hands over to Windows only for a forgotten PIN or, when switched on, a face or fingerprint.
import '../ui/guard.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, LockOpen, KeyRound, LogIn, RotateCw, Fingerprint, Delete } from 'lucide-react';
import { api } from './api.js';
import { useStudio } from './store.jsx';
import { Confirm } from '../ui/kit.jsx';

let paint = () => {}, asking = false, clear, turn = 0;
const show = (s) => { clearTimeout(clear); paint(s && { ...s, n: ++turn }); };
const stop = () => Object.assign(new Error('Cancelled'), { cancelled: true });
// Shows a step and waits for what the person does. '' means they turned away.
const step = (s) => new Promise((pick) => show({ ...s, pick }));
const unlocked = (s) => { show({ ...s, view: 'done' }); clear = setTimeout(() => paint(null), 480); };

// kind: what the server is protecting. send(way): makes the request. sure: the app already asked "Delete?".
export async function guarded(kind, name, send, sure) {
  const first = sure ? 'sure' : undefined, s = { kind, name };
  let mine = false, way = first, typed = false;
  try {
    for (;;) {
      try { const r = await send(way); if (typed) { unlocked(s); typed = 'done'; } return r; } catch (e) {
        const why = e.data?.code === 'guard' && e.data.why;
        if (!why) throw e;
        if (asking && !mine) throw stop();
        mine = asking = true; typed = false;
        way = await next(s, why, e.data.guard, first);
        typed = !!way && way !== 'sure';
      }
    }
  } finally { if (mine) { asking = false; if (typed !== 'done') show(null); } }
}

async function next(s, why, info, first, plain) {
  if (why === 'none') { if (!await step({ ...s, view: 'sure' })) throw stop(); return 'sure'; }
  if (why === 'new') {
    const pin = await step({ ...s, view: 'new', plain });
    if (!pin) throw stop();
    if (pin === 'later') { await api.post('/guard/later'); return first; }
    await api.put('/guard/pin', { pin }); return `pin:${pin}`;
  }
  const got = await step({ ...s, view: 'pin', why, info });
  if (!got) throw stop();
  if (got === 'forgot') return await forgot(s) ? next(s, 'new', info, first, true) : first;
  if (got === 'windows') { show({ ...s, view: 'windows' }); return got; }
  return `pin:${got}`;
}

// Windows vouches for the person, then the old PIN is gone and the next step makes a new one. Turning away leads back to the PIN.
async function forgot(s) {
  for (let way = 'hello'; way;) {
    show({ ...s, view: 'windows' });
    try { await api.post('/guard/forgot', {}, way); return true; } catch (e) {
      if (e.data?.code !== 'guard') throw e;
      way = await step({ ...s, view: 'forgot', why: e.data.why });
    }
  }
}

// A new PIN from Settings, after the old one when there is one.
export async function newPin(has) {
  const s = { kind: 'change', name: has ? 'Change PIN' : 'Create PIN' };
  const { pass } = has ? await guarded('change', s.name, (way) => api.post('/guard/change', {}, way)) : {};
  if (asking) throw stop();
  asking = true;
  try {
    const pin = await step({ ...s, view: 'new', plain: true });
    if (!pin) throw stop();
    const g = await api.put('/guard/pin', { pin, pass }); unlocked(s); return g;
  } catch (e) { show(null); throw e; } finally { asking = false; }
}

// Edit pages stay unlocked while they are in use, and lock again after a quarter of an hour without a touch.
const IDLE = 15 * 60e3; let touched = 0;
export function useEditLock() {
  const { settings } = useStudio(), g = settings?.guard, on = !!(g?.can && g.edit);
  const now = () => (!g || on) && Date.now() - touched > IDLE;
  return {
    on, now, known: !!g,
    open: async (name) => {
      if (!now()) return true;
      try { await guarded('edit', name || 'page', (way) => api.post('/guard/edit', { name }, way)); touched = Date.now(); return true; } catch { return false; }
    },
    watch: (lock) => {
      if (!on) return;
      const touch = () => { if (!now()) touched = Date.now(); }, t = setInterval(() => now() && lock(), 15e3);
      touch(); addEventListener('pointerdown', touch, true); addEventListener('keydown', touch, true);
      return () => { clearInterval(t); removeEventListener('pointerdown', touch, true); removeEventListener('keydown', touch, true); };
    },
  };
}

const TITLE = { open: (n) => n, edit: (n) => `Edit ${n}`, remove: (n) => `Delete ${n}`, restore: (n) => `Restore ${n}`, backup: (n) => `Back up ${n}`, keys: (n) => `Change ${n}`, change: (n) => n };
const WHY = { wrong: 'That was not right', cancel: 'Reset your PIN', unable: 'Windows could not check', busy: 'Windows is already asking' };
const BRUSH = 'M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z';

export function GuardHost() {
  const [s, set] = useState(null), box = useRef();
  useEffect(() => { paint = set; return () => { paint = () => {}; }; }, []);
  const up = !!s && s.view !== 'sure';
  // The keyboard belongs to this screen while it is up, and goes back where it was after.
  useLayoutEffect(() => {
    if (!up) return;
    const was = document.activeElement; box.current?.focus({ preventScroll: true });
    return () => was?.isConnected && was.focus?.();
  }, [up]);
  if (!s) return null;
  if (s.view === 'sure') return <Confirm title={`Delete ${s.name}?`} body="This can't be undone." onOk={() => s.pick('sure')} onClose={() => s.pick('')} />;
  const title = TITLE[s.kind](s.name), back = s.kind === 'open' ? 'Back to all series' : 'Cancel';
  const tab = (e) => {
    if (e.key !== 'Tab') return;
    const all = [...box.current.querySelectorAll('button:not(:disabled)')], a = document.activeElement;
    if (!all.length) return e.preventDefault();
    if (e.shiftKey ? a === all[0] || a === box.current : a === all.at(-1)) { e.preventDefault(); all.at(e.shiftKey ? -1 : 0).focus(); }
  };
  return createPortal(
    <div ref={box} tabIndex={-1} className={`gd gd-${s.kind} gd-${s.view}`} role="dialog" aria-modal="true" aria-label={title} onKeyDown={tab}>
      {s.kind === 'open' && <svg className="gd-ink" viewBox="14 16 35 35" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d={BRUSH} /></svg>}
      <div className="gd-c">
        <span className="gd-i"><svg viewBox="8 8 48 48" aria-hidden="true"><path d="M14 26V14h16M50 38v12H34" /></svg>{s.view === 'done' ? <LockOpen size={26} /> : <Lock size={26} />}</span>
        {s.view === 'forgot' ? <Windows key={s.n} s={s} /> : s.view === 'windows' ? <><h2>{title}</h2><p>Confirm with Windows</p></> : <Pad s={s} title={title} back={back} />}
      </div>
    </div>, document.body);
}

function Windows({ s }) {
  return <>
    <h2>{WHY[s.why] || WHY.unable}</h2><p>Confirm it's you with Windows</p>
    <div className="gd-w">
      <button className="btn pri" autoFocus onClick={() => s.pick('hello')}><RotateCw size={15} />Try again</button>
      <button className="btn" onClick={() => s.pick('password')}><KeyRound size={15} />Use Windows password</button>
      <button className="btn" onClick={() => s.pick('signin')}><LogIn size={15} />Lock Windows and sign in</button>
      <button className="btn ghost" onClick={() => s.pick('')}>Back</button>
    </div>
  </>;
}

// Dots and a keypad, for the PIN there is or a new one typed twice. Stays in place between tries.
function Pad({ s, title, back }) {
  const fresh = s.view === 'new', done = s.view === 'done';
  const [v, setV] = useState(''), [size, setSize] = useState(4), [once, setOnce] = useState(''), [bad, setBad] = useState(0), [left, setLeft] = useState(0);
  const sent = useRef(false), len = fresh ? size : s.info?.len || v.length || 4;
  useLayoutEffect(() => {
    if (done) return;
    sent.current = false; setV(''); setOnce('');
    if (s.why === 'wrong' || (s.why === 'wait' && s.info?.wait)) setBad((x) => x + 1);
    const end = Date.now() + (s.info?.wait || 0) * 1000, tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick(); if (!s.info?.wait) return;
    const t = setInterval(tick, 250); return () => clearInterval(t);
  }, [s.n]);
  const off = done || left > 0;
  const pick = (x) => { if (sent.current) return; sent.current = true; s.pick(x); };
  const type = (d) => {
    if (off || sent.current || v.length >= len) return;
    const now = v + d; setV(now);
    if (now.length < len) return;
    // The last dot is seen filling before anything happens.
    if (!fresh) { sent.current = true; setTimeout(() => s.pick(now), 120); return; }
    sent.current = true;
    setTimeout(() => {
      if (once === now) return s.pick(now);
      sent.current = false; setV(''); setOnce(once ? '' : now); if (once) setBad((x) => x + 1);
    }, 160);
  };
  const back1 = () => !sent.current && setV((x) => x.slice(0, -1));
  const keys = useRef(); keys.current = (e) => {
    if (document.documentElement.dataset.launch || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) { if (!e.repeat) type(e.key); } else if (e.key === 'Backspace') back1(); else if (e.key === 'Escape') pick(''); else return;
    e.preventDefault(); e.stopPropagation();
  };
  useEffect(() => { const f = (e) => keys.current(e); addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true); }, []);
  const said = done ? 'Unlocked' : left ? `Try again in ${left > 90 ? `${Math.ceil(left / 60)} min` : `${left} s`}`
    : fresh ? (once ? 'Enter it again' : bad ? 'They did not match. Start again' : 'Create your PIN')
    : s.why === 'wrong' ? 'Wrong PIN' : WHY[s.why] || 'Enter your PIN';
  return <>
    <h2>{title}</h2><p role="status" className={!done && (left || (bad && !once && !v)) ? 'no' : ''}>{said}</p>
    <div key={bad} className={'gd-dots' + (bad ? ' shake' : '')} role="img" aria-label={`${v.length} of ${len} digits`}>{Array.from({ length: len }, (_, i) => <i key={i} className={done || i < v.length ? 'on' : ''} />)}</div>
    <div className="gd-k">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <button key={d} disabled={off} onClick={() => type(String(d))}>{d}</button>)}
      {!fresh && s.info?.hello ? <button className="alt" title="Face or fingerprint" aria-label="Face or fingerprint" onClick={() => pick('windows')}><Fingerprint size={24} /></button> : <span />}
      <button disabled={off} onClick={() => type('0')}>0</button>
      <button className="alt" disabled={off || !v} aria-label="Delete digit" onClick={back1}><Delete size={22} /></button>
    </div>
    <div className="gd-f">
      {fresh ? <button onClick={() => { setSize(size === 4 ? 6 : 4); setV(''); setOnce(''); }}>{size === 4 ? 'Use 6 digits' : 'Use 4 digits'}</button> : <button disabled={done} onClick={() => pick('forgot')}>Forgot PIN?</button>}
      {fresh && !s.plain && <button onClick={() => pick('later')}>Not now</button>}
      <button disabled={done} onClick={() => pick('')}>{back}</button>
    </div>
  </>;
}
