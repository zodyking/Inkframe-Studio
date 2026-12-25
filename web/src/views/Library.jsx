// Project picker, one screen tall: the series in focus fills it, all of them stand on the shelf below.
import { doorOf } from '@shared/wizard.js';
import { SAMPLE, firstTime, untouched } from '@shared/welcome.js';
import './library.css';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Download, Plus, Upload } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { allSeries, firstRun, toWelcome, useFirstRun, welcomed } from '../lib/firstrun.js';
import { Spinner, ThemeToggle } from '../ui/kit.jsx';
import { BackUp, Import, Trouble, readBackup } from '../ui/Backup.jsx';
import Footer from '../ui/Footer.jsx';
import { UpdateButton } from '../ui/Update.jsx';
import { ScreenToggle } from '../ui/Screen.jsx';
import { BRUSH } from '../ui/Launch.jsx';
import { titleOf } from '@shared/title.js';
import { coverOf } from '@shared/cover.js';
import { BookFace, CoverScene } from '../ui/TitleArt.jsx';
import Welcome from './welcome/Welcome.jsx';

// Each series keeps one cover color.
export const hue = (id) => [...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 4;
const made = (s) => ['character', 'chapter', 'episode'].filter((t) => s.counts[t]).map((t) => `${s.counts[t]} ${t}${s.counts[t] === 1 ? '' : 's'}`).join(', ');
const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
function edited(t) {
  const min = (new Date(t) - Date.now()) / 60000;
  if (min > -1) return 'Edited just now';
  const [n, unit] = min > -60 ? [min, 'minute'] : min > -1440 ? [min / 60, 'hour'] : min > -43200 ? [min / 1440, 'day'] : min > -525600 ? [min / 43200, 'month'] : [min / 525600, 'year'];
  return `Edited ${rel.format(Math.ceil(n), unit)}`;
}

export function Mark() {
  return <svg className="mark" viewBox="10 10 44 44" aria-hidden="true"><path className="mark-c" d="M14 26V14h16M50 38v12H34" /><path className="mark-s" d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></svg>;
}

// Cast nearest the middle stand in front, the others step back.
export function Troupe({ ids }) {
  const mid = (ids.length - 1) / 2;
  return <div className="troupe" aria-hidden="true">{ids.map((id, i) => <span key={id} style={{ '--d': Math.abs(i - mid), '--i': i, zIndex: 9 - Math.round(Math.abs(i - mid) * 2) }}><img src={assetUrl(id)} alt="" /></span>)}</div>;
}

// Strokes of the logo's brush crossing the page: [from the left in %, size in vh, seconds to cross, head start]
const STROKES = [[4, 16, 19, 3], [17, 34, 27, 15], [33, 11, 15, 8], [47, 24, 23, 20], [63, 42, 31, 6], [79, 14, 17, 12], [92, 28, 25, 1]];
// Letters land one by one, in scripts whose letters can stand apart.
const APART = /^[\p{Script=Latin}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{N}\p{P}]{1,16}$/u;
function Title({ name }) {
  let n = 0;
  return <h1 className={name.length > 40 ? 'longer' : name.length > 18 ? 'long' : ''} aria-label={name}>{name.split(/\s+/).filter(Boolean).map((w, k) => <span key={k} aria-hidden="true">{(APART.test(w) ? [...w] : [w]).map((c, i) => <i key={i} style={{ '--n': Math.min(n++, 24) }}>{c}</i>)}</span>)}</h1>;
}

const SWEEP = 900;
// show: { key, color, art, body }. A new one sweeps in over the last like a brush stroke, then the last is dropped.
function Stage({ show, only }) {
  const [last, setLast] = useState(null), now = useRef(show);
  if (now.current.key !== show.key) { setLast(now.current); now.current = show; } else now.current = show;
  useEffect(() => { if (!last) return; const t = setTimeout(() => setLast(null), SWEEP); return () => clearTimeout(t); }, [last]);
  return (
    <main className={`lib-stage${only ? ' only' : ''}`}>
      {[last?.key !== show.key && last, show].filter(Boolean).map((s) => <section key={s.key} className={`lib-scene c${s.color}${s.cover ? ' drawn' : ''}${s === show ? '' : ' last'}${last && s === show ? ' sweep' : ''}`} inert={s !== show}>
        {s.cover ? <CoverScene id={s.cover} /> : <><div className="rays-at"><div className="rays" /></div>
        <div className="lib-dots" />
        <div className="lib-strokes" aria-hidden="true">{STROKES.map(([x, size, t, h], i) => <svg key={i} viewBox="12 13 39 39" style={{ left: `${x}%`, '--s': `${size}vh`, '--t': `${t}s`, '--h': `${-h}s` }}><path d={BRUSH} /></svg>)}</div>
        <div className="stage-art">{s.art}</div></>}
        <div className="stage-t">{s.body}</div>
      </section>)}
    </main>
  );
}

// Every series as a volume. Longer shelves slide sideways: wheel, arrows, or the buttons at the ends.
function Shelf({ children, at }) {
  const ref = useRef(), [more, setMore] = useState([false, false]);
  const measure = () => { const e = ref.current; setMore([e.scrollLeft > 4, e.scrollLeft < e.scrollWidth - e.clientWidth - 4]); };
  useEffect(() => { const o = new ResizeObserver(measure); o.observe(ref.current); return () => o.disconnect(); }, []);
  useEffect(measure, [children.length]);
  const slide = (d) => ref.current.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  useEffect(() => {
    const k = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, [role=dialog], .menu')) return;
      const vols = [...ref.current.querySelectorAll('.vol')], i = vols.indexOf(document.activeElement), d = e.key === 'ArrowRight' ? 1 : -1;
      e.preventDefault(); vols[Math.max(0, Math.min(vols.length - 1, (i < 0 ? at : i) + d))]?.focus({ focusVisible: true });
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [at]);
  return <div className="shelf-w">
    {more[0] && <button className="shelf-go" onClick={() => slide(-1)} aria-label="Earlier series"><ChevronLeft size={20} /></button>}
    <div ref={ref} className={`shelf${more[0] ? ' l' : ''}${more[1] ? ' r' : ''}`} role="group" aria-label="Your series" onScroll={measure} onWheel={(e) => { if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) ref.current.scrollLeft += e.deltaY; }}>{children}</div>
    {more[1] && <button className="shelf-go fwd" onClick={() => slide(1)} aria-label="More series"><ChevronRight size={20} /></button>}
  </div>;
}

export default function Library() {
  const { toast, route, settings } = useStudio();
  const [list, setList] = useState(null), [first, setFirst] = useState(null);
  const [at, setAt] = useState(null);
  const [busy, setBusy] = useState(false), [found, setFound] = useState(null), [saving, setSaving] = useState(false), [trouble, setTrouble] = useState([]);
  const file = useRef(), wait = useRef(), root = useRef();
  const tap = useFirstRun(toast);
  useEffect(() => {
    allSeries().then(setList).catch((e) => { setList([]); toast(e.message, 'error'); }).then(() => api.get('/library')).then((r) => setTrouble(firstRun ? [] : r.trouble)).catch(() => {});
    return () => clearTimeout(wait.current);
  }, []);
  // Only someone with nothing but the demo may be new here, so only they wait for the connections to be known.
  useEffect(() => { if (list && first === null && (settings || !untouched(list))) setFirst(toWelcome() || firstTime(list, settings)); }, [list, settings, first]);
  const welcome = first || route.view === 'welcome', shown = !!list && (first !== null || welcome);
  // Tell the launch screen the covers are painted, so it opens onto a finished page.
  useEffect(() => { if (shown) Promise.allSettled([...document.querySelectorAll('.lib img')].map((i) => i.decode())).then(() => dispatchEvent(new Event('ink:library'))); }, [shown]);
  const open = (s, view = doorOf(s)) => (location.hash = `/s/${s.id}/${view}`);
  const run = async (fn) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const add = () => run(async () => open(await api.post('/series', { name: 'Untitled series', data: { wizard: {} } }), 'start'));
  const sample = () => run(async () => open(await api.post('/series', { sample: true }), 'home'));
  const imp = (f) => run(async () => setFound(await readBackup(f)));
  const came = async (ids) => { const l = await allSeries(), s = l.find((x) => x.id === ids[0]); setFound(null); setList(l); if (ids.length === 1 && s) open(s, 'home'); else { setAt(ids[0]); toast(`${ids.length} series imported`, 'ok'); } };
  // Passing over a volume on the way elsewhere should not change the stage.
  const look = (s, ms) => { clearTimeout(wait.current); wait.current = setTimeout(() => setAt(s.id), ms); };
  const now = list?.find((s) => s.id === at) || list?.[0];
  if (list && welcome) return <Welcome list={list} leave={(to) => { if (firstRun) welcomed(); setFirst(false); location.hash = to; if (!to) allSeries().then(setList).catch(() => {}); }} />;
  // The page shifts slightly in depth as the pointer moves.
  const move = (e) => { const st = root.current.style; st.setProperty('--px', (e.clientX / innerWidth - 0.5).toFixed(3)); st.setProperty('--py', (e.clientY / innerHeight - 0.5).toFixed(3)); };
  const show = now ? { key: now.id, color: hue(now.id), cover: coverOf(now)?.asset, art: now.cast.length ? <Troupe ids={now.cast} /> : <Mark />, body: <>
    {titleOf(now) ? <h1 className="stage-logo"><img src={assetUrl(titleOf(now))} alt={now.name} draggable={false} /></h1> : <Title name={now.name} />}
    {now.data.logline && <p>{now.data.logline}</p>}
    <button className="btn lg dark" onClick={() => open(now)}>{doorOf(now) === 'start' ? 'Set up' : 'Continue'}<ArrowRight size={18} /></button>
    <small>{[edited(now.updated), made(now)].filter(Boolean).join(' · ')}</small>
  </> } : { key: 'first', color: 0, art: <Mark />, body: <>
    <Title name="Make your first series" />
    <div className="row wrap"><button className="btn lg dark" onClick={add}><Plus size={18} />New series</button><button className="btn lg plain" onClick={sample}>Open the sample</button></div>
  </> };
  return (
    <div ref={root} className={`lib home${shown && !now ? ' home-empty' : ''}`} onPointerMove={move}>
      {shown ? <Stage show={show} only={!now} /> : <div className="lib-wait"><Spinner /></div>}
      <header className={`lib-h${shown ? ` c${show.color}${show.cover ? ' drawn' : ''}` : ''}`}><span className="lib-logo" onClick={tap}><img src="/logo.svg" width="32" alt="" draggable={false} /><b>Inkframe Studio</b></span><div className="sp" /><UpdateButton />
        {!!list?.length && <button className="btn ghost" onClick={() => setSaving(true)}><Download size={15} />Back up</button>}<button className="btn ghost" disabled={busy} onClick={() => file.current.click()}>{busy ? <Spinner /> : <Upload size={15} />}Import</button><ScreenToggle /><ThemeToggle /></header>
      <input ref={file} type="file" accept=".inkframe,.vault,application/json" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) imp(f); }} />
      {shown && trouble.length > 0 && <Trouble list={trouble} />}
      {saving && <BackUp list={list} onClose={() => setSaving(false)} />}
      {found && <Import found={found} onDone={came} onClose={() => setFound(null)} />}
      {shown && now && <div className="lib-low">
        <Shelf at={list.indexOf(now)}>
          {list.map((s, i) => <button key={s.id} className={`vol c${hue(s.id)}${s === now ? ' on' : ''}`} style={{ '--i': Math.min(i, 10) }} title={s.name} onClick={() => open(s)} onPointerEnter={() => look(s, 160)} onPointerLeave={() => clearTimeout(wait.current)} onFocus={(e) => e.target.matches(':focus-visible') && look(s, 0)}>
            <span className="book"><BookFace series={s}>{s.cast.length ? <Troupe ids={s.cast.slice(0, 3)} /> : <Mark />}</BookFace></span></button>)}
          {!list.some((s) => s.name === SAMPLE) && <button key="sample" className="vol blank" style={{ '--i': Math.min(list.length, 10) }} onClick={sample}><span className="book"><span className="book-f"><b>{SAMPLE}</b><span className="blank-p"><Plus size={26} />Add the sample</span></span></span></button>}
        </Shelf>
        <button className="vol vol-new" style={{ '--i': Math.min(list.length + 1, 11) }} onClick={add}><span className="book"><span className="book-f"><span className="blank-p"><Plus size={30} />New series</span></span></span></button>
      </div>}
      {shown && <Footer slim />}
    </div>
  );
}
