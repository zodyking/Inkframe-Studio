// A new series, one question at a time. The narrator asks, and what is answered goes straight into the series,
// so leaving at any point loses nothing.
import './wizard.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Square, Volume2, VolumeX } from 'lucide-react';
import { LINES, STEPS, UNNAMED, stepAt } from '@shared/wizard.js';
import { useStudio, useConnected } from '../../lib/store.jsx';
import { useJobs } from '../../lib/jobs.jsx';
import { useGuide } from '../../lib/guide.js';
import { Spinner, ThemeToggle } from '../../ui/kit.jsx';
import { Hello, Idea, Title, Look, World, Cast, Story, Ready } from './Steps.jsx';

const VIEW = { hello: Hello, idea: Idea, title: Title, look: Look, world: World, cast: Cast, story: Story, ready: Ready };
const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;

// The wizard's own notes on the series. Written through one ref, so two changes in a row never lose the first.
function useNotes() {
  const { series, saveSeries } = useStudio();
  const [w, setW] = useState(series.data.wizard || {}), ref = useRef(w);
  const note = useCallback((p) => { ref.current = { ...ref.current, ...(typeof p === 'function' ? p(ref.current) : p) }; setW(ref.current); saveSeries({ data: { wizard: ref.current } }); }, [saveSeries]);
  return [w, note, ref];
}

// The brush stroke of the logo, moving with the voice.
function Orb({ guide, onClick }) {
  const ref = useRef();
  useEffect(() => {
    if (!guide.key) { ref.current?.style.setProperty('--v', 0); return; }
    let f; const step = () => { ref.current?.style.setProperty('--v', guide.level().toFixed(3)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [guide.key, guide]);
  return <button ref={ref} className={'wz-orb' + (guide.key ? ' on' : '')} onClick={onClick} title={guide.key ? 'Stop' : 'Say it again'} aria-label={guide.key ? 'Stop the narrator' : 'Say it again'}>
    <svg viewBox="10 10 44 44" aria-hidden="true"><path className="mark-s" d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></svg></button>;
}

// What the narrator is saying, word by word as it is said.
function Line({ guide, id }) {
  const ref = useRef(), parts = useMemo(() => { let n = 0; const all = LINES[id].split(' '); return all.map((t) => { const at = n / LINES[id].length; n += t.length + 1; return { t, at }; }); }, [id]);
  const on = guide.key === id;
  useEffect(() => {
    const spans = [...ref.current.children]; if (!on) { spans.forEach((s) => s.classList.remove('wait')); return; }
    let f; const step = () => { const p = guide.at(); spans.forEach((s, i) => s.classList.toggle('wait', parts[i].at > p + 0.02)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [on, id, guide, parts]);
  return <h1 className="wz-line" ref={ref} aria-label={LINES[id]}>{parts.map((p, i) => <span key={i} aria-hidden="true">{p.t} </span>)}</h1>;
}

export default function Wizard() {
  const st = useStudio(), { series, nav, toast, settings } = st, jobs = useJobs(), guide = useGuide(), ai = useConnected('text');
  const [w, note, notes] = useNotes();
  const [step, setStep] = useState(() => STEPS[stepAt(w.step || 'hello')].id), [cut, setCut] = useState(0), [line, setLine] = useState(step), [busy, setBusy] = useState('');
  const [task, setTask] = useState(null); // the AI task being waited for, so it can be stopped
  const next = useRef(), far = stepAt(w.far || 'hello'), at = stepAt(step), main = useRef();
  // Each step says how Continue works: { go, label, empty, wait }.
  const [act, setAct] = useState({});
  const lineOf = (id) => (id === 'title' && notes.current.pitch?.titles ? 'title-ai' : id);

  useEffect(() => { guide.warm?.(); for (const s of STEPS.slice(at, at + 2)) guide.ready(lineOf(s.id)); }, [step]);
  // Speak each new line. A step can bring its own, such as when the world has been drawn.
  const tell = useCallback((id, extra) => { setLine(id); if (guide.auto) guide.say(id, extra); }, [guide.auto, guide.say]);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; tell(lineOf(step)); } }, []);

  const show = (id) => {
    if (cut || id === step) return;
    guide.stop();
    const swap = () => { setStep(id); setAct({}); note((n) => ({ step: id, far: STEPS[Math.max(stepAt(id), stepAt(n.far || 'hello'))].id })); main.current?.scrollTo(0, 0); tell(lineOf(id)); };
    if (quiet) return swap();
    setCut((c) => c + 1); setTimeout(swap, 300); setTimeout(() => setCut(0), 720);
  };
  // Working: Continue waits for go() and stays on the step when it fails.
  const run = async (label, fn) => {
    if (busy) return false;
    setBusy(label);
    try { await fn(); return true; } catch (e) { if (!e.cancelled) toast(e.message, 'error', e.status === 412 ? { label: 'Settings', run: () => nav('settings') } : undefined); return false; } finally { setBusy(''); setTask(null); }
  };
  const ask = (kind, args) => jobs.run(kind, args, undefined, (j) => setTask(j.id), true);
  const forward = async () => { if (busy || cut) return; if (act.go && !(await run(act.wait || 'Saving', act.go))) return; show(STEPS[at + 1].id); };
  // Moving about by the panels saves the step too, but never starts AI work.
  const jump = async (id) => { if (busy || cut || id === step) return; if (act.save && !(await run('Saving', act.save))) return; show(id); };
  const leave = async () => { if (busy) return; if (step === 'hello') { guide.stop(); note({ done: true }); nav('story', 'premise'); return; } if (act.save && !(await run('Saving', act.save))) return; guide.stop(); nav('home'); };
  const finish = () => { guide.stop(); note({ step: undefined, far: undefined, pitch: undefined, plan: undefined, cast: undefined, done: true }); };
  next.current = forward;
  useEffect(() => { const k = (e) => { if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing) return; const t = e.target, typing = t.matches?.('textarea,select,button,a,[contenteditable=true]'); if (!typing || (t.matches('textarea') && (e.ctrlKey || e.metaKey))) { e.preventDefault(); if (stepAt(step) < STEPS.length - 1) next.current(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [step]);

  const View = VIEW[step], p = { st, ask, series, w, note, notes, jobs, ai, settings, guide, tell, busy, run, setAct, forward, finish };
  const full = step === 'hello' || step === 'ready';
  return (
    <div className={`wz s-${step}`}>
      <header className="wz-h">
        <img src="/logo.svg" width="28" alt="" /><b className="ell">{series.name !== UNNAMED ? series.name : 'New series'}</b><span className="sp" />
        <button className="btn ghost" aria-pressed={guide.auto} onClick={() => { const on = !guide.auto; guide.setAuto(on); if (on) guide.say(line); else guide.stop(); }}>{guide.auto ? <Volume2 size={17} /> : <VolumeX size={17} />}{guide.auto ? 'Voice on' : 'Voice off'}</button>
        <ThemeToggle />
        {step !== 'ready' && <button className="btn ghost" onClick={leave}>{step === 'hello' ? 'Skip setup' : 'Finish later'}</button>}
      </header>
      <div className="wz-m" ref={main}>
        {!full && <div className="wz-say"><Orb guide={guide} onClick={() => (guide.key ? guide.stop() : guide.say(line))} /><Line guide={guide} id={line} /></div>}
        <View key={step} {...p} say={full && <><Orb guide={guide} onClick={() => (guide.key ? guide.stop() : guide.say(line))} /><Line guide={guide} id={line} /></>} />
      </div>
      {!full && <footer className="wz-f">
        {busy && task ? <button className="btn ghost lg" onClick={() => jobs.cancel(task)}><Square size={15} />Stop</button> : <button className="btn ghost lg" onClick={() => jump(STEPS[at - 1].id)} disabled={!!busy}><ArrowLeft size={17} />Back</button>}
        <ol className="wz-p">{STEPS.slice(1, -1).map((s, i) => { const n = i + 1, been = n <= far; return <li key={s.id} className={n === at ? 'on' : n < at || been ? 'been' : ''}><button disabled={!been && n !== at} onClick={() => jump(s.id)} aria-current={n === at ? 'step' : undefined}><i>{n < far && n !== at ? <Check size={13} strokeWidth={3} /> : n}</i><span>{s.label}</span></button></li>; })}</ol>
        <button className={'btn lg wz-go ' + (act.empty ? '' : 'pri')} onClick={forward} disabled={!!busy || act.off}>{busy ? <><Spinner />{busy}</> : <>{act.empty ? 'Skip' : act.label || 'Continue'}<ArrowRight size={17} /></>}</button>
      </footer>}
      {cut > 0 && <div className="wz-cut" aria-hidden="true"><i /><i /></div>}
    </div>
  );
}
