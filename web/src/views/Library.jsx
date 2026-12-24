// Project picker: the series in focus takes the stage, the rest stand below as volumes.
import { doorOf } from '@shared/wizard.js';
import { firstTime, untouched } from '@shared/welcome.js';
import './library.css';
import { useEffect, useRef, useState } from 'react';
import { Plus, Upload, ArrowRight } from 'lucide-react';
import { useStudio } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { Spinner, ThemeToggle } from '../ui/kit.jsx';
import Footer from '../ui/Footer.jsx';
import { UpdateButton } from '../ui/Update.jsx';
import { BookTitle } from '../ui/TitleArt.jsx';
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

function Stage({ color, art, only, children }) {
  const ref = useRef();
  // The cast shifts slightly against the lines behind as the pointer moves.
  const move = (e) => { const r = ref.current.getBoundingClientRect(); ref.current.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); };
  return (
    <section ref={ref} className={`lib-stage c${color}${only ? ' only' : ''}`} onPointerMove={move} onPointerLeave={() => ref.current.style.setProperty('--px', 0)}>
      <div className="stage-in" key={art.key}><div className="rays" /><div className="stage-art">{art.node}</div><div className="stage-t">{children}</div></div>
    </section>
  );
}

export default function Library() {
  const { toast, route, settings } = useStudio();
  const [list, setList] = useState(null), [first, setFirst] = useState(null);
  const [at, setAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const file = useRef(), wait = useRef();
  useEffect(() => {
    api.get('/series').then(setList).catch((e) => { setList([]); toast(e.message, 'error'); });
    return () => clearTimeout(wait.current);
  }, []);
  // Only someone with nothing but the demo may be new here, so only they wait for the connections to be known.
  useEffect(() => { if (list && first === null && (settings || !untouched(list))) setFirst(firstTime(list, settings)); }, [list, settings, first]);
  const welcome = first || route.view === 'welcome', shown = !!list && (first !== null || welcome);
  // Tell the launch screen the covers are painted, so it opens onto a finished page.
  useEffect(() => { if (shown) Promise.allSettled([...document.querySelectorAll('.lib img')].map((i) => i.decode())).then(() => dispatchEvent(new Event('ink:library'))); }, [shown]);
  const open = (s, view = doorOf(s)) => (location.hash = `/s/${s.id}/${view}`);
  const run = async (fn) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); } };
  const add = () => run(async () => open(await api.post('/series', { name: 'Untitled series', data: { wizard: {} } }), 'start'));
  const sample = () => run(async () => open(await api.post('/series', { sample: true }), 'home'));
  const imp = (f) => run(async () => open(await api.post('/import', JSON.parse(await f.text())), 'home'));
  // Passing over a volume on the way elsewhere should not change the stage.
  const look = (s, ms) => { clearTimeout(wait.current); wait.current = setTimeout(() => setAt(s.id), ms); };
  const now = list?.find((s) => s.id === at) || list?.[0];
  if (list && welcome) return <Welcome list={list} leave={(to) => { setFirst(false); location.hash = to; if (!to) api.get('/series').then(setList).catch(() => {}); }} />;
  return (
    <div className="lib">
      <header className="lib-h"><img src="/logo.svg" width="32" alt="" /><b>Inkframe Studio</b><div className="sp" /><UpdateButton />
        <button className="btn ghost" onClick={() => file.current.click()}><Upload size={15} />Import backup</button><ThemeToggle /></header>
      <input ref={file} type="file" accept=".inkframe,application/json" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) imp(f); }} />
      {!shown ? <div className="lib-b"><Spinner /></div> : !now ? (
        <div className="lib-b"><Stage only color={0} art={{ key: 'first', node: <Mark /> }}>
          <h1>Make your first series</h1>
          <div className="row wrap"><button className="btn lg dark" onClick={add}><Plus size={18} />New series</button><button className="btn lg plain" onClick={sample}>Open the sample</button></div>
        </Stage></div>
      ) : (
        <div className="lib-b">
          <Stage color={hue(now.id)} art={{ key: now.id, node: now.cast.length ? <Troupe ids={now.cast} /> : <Mark /> }}>
            <h1 className={now.name.length > 24 ? 'long' : ''}>{now.name}</h1>
            {now.data.logline && <p>{now.data.logline}</p>}
            <button className="btn lg dark" onClick={() => open(now)}>{doorOf(now) === 'start' ? 'Set up' : 'Continue'}<ArrowRight size={17} /></button>
            <small>{[edited(now.updated), made(now)].filter(Boolean).join(' · ')}</small>
          </Stage>
          <div className="page-h shelf-h"><h2>Your series</h2><span className="sp" /><button className="btn pri" onClick={add}><Plus size={16} />New series</button></div>
          <div className="shelf">
            {list.map((s, i) => <button key={s.id} className={`vol c${hue(s.id)}${s === now ? ' on' : ''}`} style={{ '--i': Math.min(i, 10) }} title={s.name} onClick={() => open(s)} onPointerEnter={() => look(s, 140)} onPointerLeave={() => clearTimeout(wait.current)} onFocus={(e) => e.target.matches(':focus-visible') && look(s, 0)}>
              <span className="book"><span className="book-f"><BookTitle series={s} />{s.cast.length ? <Troupe ids={s.cast.slice(0, 3)} /> : <Mark />}</span></span></button>)}
            {!list.some((s) => s.name === 'Tidebound') && <button className="vol blank" style={{ '--i': Math.min(list.length, 10) }} onClick={sample}><span className="book"><span className="book-f"><b>Tidebound</b><span className="blank-p"><Plus size={26} />Add the sample</span></span></span></button>}
          </div>
        </div>
      )}
      {shown && <Footer />}
    </div>
  );
}
