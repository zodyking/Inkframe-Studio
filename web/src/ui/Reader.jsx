// Read aloud on the page: the button that starts it, and the bar that follows along.
import './reader.css';
import { useEffect, useRef } from 'react';
import { Volume2, Square, Play, Pause, SkipBack, SkipForward, X, Mic, TextCursor, FileText } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { RATES, level, useAloud } from '../lib/aloud.js';
import { atCursor, chosen, collect, rangeOf, usePage } from '../lib/readable.js';
import { loadNarrator, useNarrator } from '../lib/narrator.js';
import { Menu, Spinner, useMenu } from './kit.jsx';
import { JobBar } from './Tasks.jsx';

const HL = globalThis.CSS?.highlights && globalThis.Highlight ? CSS.highlights : null;
let boxed = null, scrolled = 0;
addEventListener('wheel', () => { scrolled = Date.now(); }, { passive: true });
function follow(blocks, p) {
  HL?.delete('aloud'); boxed?.removeAttribute('data-read'); boxed = null; if (!p) return;
  const b = blocks[p.block]; let at = b.el;
  if (b.el) { if (!b.el.isConnected) return; boxed = b.el; b.el.setAttribute('data-read', ''); }
  else { const r = rangeOf(b, p.from, p.to); if (!r) return; HL?.set('aloud', new Highlight(r)); at = r; }
  // The page keeps up with the voice, unless someone is scrolling it themselves.
  const box = at.getBoundingClientRect(), host = b.el || at.startContainer.parentElement;
  if (Date.now() - scrolled > 4000 && (box.top < 110 || box.bottom > innerHeight - 130)) host.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function useReadPage() {
  const a = useAloud();
  return (page, from = 0, all = collect(page.node)) => { const list = from ? all.slice(from) : chosen(all, page.node); return a.speak(list, { key: page.node, title: page.title.current, onPiece: (p) => follow(list, p) }); };
}

// Top bar: reads the open page, or only what is selected on it.
export function ReadPage() {
  const page = usePage(), a = useAloud(), read = useReadPage(), m = useMenu(), t = useRef(), { toast } = useStudio();
  useEffect(() => { if (page) a.expect(); }, [page]);
  if (!page) return null;
  const on = a.key === page.node && a.phase !== 'idle', at = () => atCursor(collect(page.node), page.node);
  const go = (from) => { m.close(); read(page, from).then((r) => r === 'done' && !collect(page.node).length && toast('Nothing to read here yet', 'info')); };
  return <>
    <button className={'btn sm read-tg' + (on ? ' on' : '')} title={on ? 'Stop reading' : 'Read aloud'} onMouseDown={(e) => e.preventDefault()} onPointerEnter={() => { t.current = setTimeout(a.warm, 250); }} onPointerLeave={() => clearTimeout(t.current)}
      onClick={(e) => (clearTimeout(t.current), on ? a.stop() : getSelection()?.isCollapsed !== false && at() > 0 ? m.open(e) : go(0))}>{on ? <Square size={14} /> : <Volume2 size={15} />}<span className="lbl">{on ? 'Stop' : 'Read aloud'}</span></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={200}>
      <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(at())}><TextCursor size={15} />From the cursor</button>
      <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(0)}><FileText size={15} />From the start</button></Menu>}
  </>;
}

// A small one for any piece of text. of: a ref to read from the page instead.
export function ReadButton({ text, of, title, id, label, className = 'btn ghost sm icon' }) {
  const a = useAloud(), on = a.key === id && a.phase !== 'idle';
  const go = () => { if (on) return a.stop(); if (!of) return a.speak(text, { key: id, title }); const list = chosen(collect(of.current), of.current); a.speak(list, { key: id, title, onPiece: (p) => follow(list, p) }); };
  return <button type="button" className={className} title={on ? 'Stop reading' : 'Read aloud'} aria-label={on ? 'Stop reading' : 'Read aloud'} onClick={go}>{on ? <Square size={13} /> : <Volume2 size={14} />}{label && (on ? 'Stop' : label)}</button>;
}

function Meter({ busy }) {
  const box = useRef();
  useEffect(() => {
    if (busy || matchMedia('(prefers-reduced-motion: reduce)').matches) return; let raf, l = 0;
    const f = (t) => { l += (level() - l) * 0.3; [...(box.current?.children || [])].forEach((x, i) => { x.style.transform = `scaleY(${0.16 + Math.min(0.84, l * (0.65 + 0.35 * Math.sin(t / 90 + i * 1.7)))})`; }); raf = requestAnimationFrame(f); };
    raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf);
  }, [busy]);
  return busy ? <span className="rd-m"><Spinner /></span> : <span className="rd-m" ref={box} aria-hidden="true"><i /><i /><i /><i /></span>;
}

export function ReaderBar() {
  const a = useAloud(), jobs = useJobs(), nar = useNarrator(), { sid, toast } = useStudio(), was = useRef(sid);
  useEffect(() => { if (was.current !== sid) { was.current = sid; a.stop(); } }, [sid]);
  if (!a.bar) return null;
  const busy = a.phase === 'loading', idle = a.phase === 'idle', job = Object.values(jobs.jobs).find((j) => j.kind === 'voicebox' && LIVE(j)), offer = a.setup && nar?.supported && !nar.ready;
  const setUp = async () => { try { await jobs.run('voicebox', {}); toast('The narrator is ready', 'ok'); } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } loadNarrator(); };
  const rate = () => a.setRate(RATES[(RATES.indexOf(a.rate) + 1) % RATES.length]);
  return (
    <section className={'reader' + (a.error ? ' bad' : '')} aria-label="Read aloud">
      <div className="rd-p"><i style={{ width: `${idle ? 0 : ((a.i + (a.phase === 'playing' ? 0.5 : 0)) / a.n) * 100}%` }} /></div>
      <Meter busy={busy} />
      <div className="rd-t"><b>{a.title || 'Read aloud'}</b><small>{a.error || (busy && !a.i ? 'Starting the narrator' : a.text)}</small></div>
      {!idle && <>
        <button className="btn ghost sm icon" title="Back" aria-label="Back a paragraph" onClick={() => a.skip(-1)}><SkipBack size={15} /></button>
        <button className="btn pri icon rd-go" title={a.phase === 'paused' ? 'Play' : 'Pause'} aria-label={a.phase === 'paused' ? 'Play' : 'Pause'} onClick={a.phase === 'paused' ? a.resume : a.pause}>{a.phase === 'paused' ? <Play size={16} /> : <Pause size={16} />}</button>
        <button className="btn ghost sm icon" title="Forward" aria-label="Forward a paragraph" onClick={() => a.skip(1)}><SkipForward size={15} /></button>
        <button className="btn ghost sm rd-x" title="Speed" aria-label={`Speed ${a.rate}`} onClick={rate}>{a.rate}×</button></>}
      {a.slow && a.voice === 'narrator' && !idle && <button className={'btn sm' + (a.exact ? ' on' : '')} aria-pressed={a.exact} title={a.exact ? 'Your own narrator voice, slower to start' : 'A fast voice close to your narrator'} onClick={() => a.setExact(!a.exact)}>{a.exact ? 'Exact voice' : 'Quick voice'}</button>}
      {job ? <span className="row rd-job"><small>{job.note || 'Setting up'}</small><JobBar job={job} style={{ width: 70 }} /></span> : offer && <button className="btn sm" onClick={setUp}><Mic size={14} />Set up narrator · {Math.round(nar.size / 1e6)} MB</button>}
      <button className="btn ghost sm icon" title="Close" aria-label="Close" onClick={a.stop}><X size={15} /></button>
    </section>
  );
}
