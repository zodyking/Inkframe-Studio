import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Sparkles, ChevronsUpDown, Search, PanelLeftClose, PanelLeftOpen, ChevronRight, Check, LayoutGrid, Plus } from 'lucide-react';
import { StudioProvider, useStudio } from './lib/store.jsx';
import { api } from './lib/api.js';
import { allSeries } from './lib/firstrun.js';
import { Toasts, ThemeToggle, Menu, useMenu, Boundary } from './ui/kit.jsx';
import { TypeIcon } from './ui/icons.jsx';
import { TYPES, CODEX } from '@shared/schema.js';
import Assistant from './ui/Assistant.jsx';
import Tasks from './ui/Tasks.jsx';
import { ReaderBar, ReadPage } from './ui/Reader.jsx';
import { Ring } from './ui/Flow.jsx';
import { seriesSteps } from '@shared/workflow.js';
import { JobsProvider } from './lib/jobs.jsx';
import DraftHost from './views/Drafts.jsx';
import Palette from './ui/Palette.jsx';
import Footer from './ui/Footer.jsx';
import Home, { Assets } from './views/Home.jsx';
import Library from './views/Library.jsx';
import Launch from './ui/Launch.jsx';
import { ScreenBar, ScreenToggle } from './ui/Screen.jsx';
import { GuardHost } from './lib/guard.jsx';
import { UpdateProvider, UpdateButton } from './ui/Update.jsx';
import { Story, StoryCrumbs } from './views/Story.jsx';
import Collection from './views/Collection.jsx';
import Record, { RecoverRecord } from './views/Record.jsx';
import World from './views/World.jsx';
import Manga from './views/Manga.jsx';
import Anime from './views/Anime.jsx';
import { animeMode, hasDirector } from './views/Episode.jsx';
import Voice from './views/voice/Voice.jsx';
import Settings from './views/Settings.jsx';
import Checks from './views/Checks.jsx';
import Spending from './views/Spending.jsx';
import { WalletProvider } from './lib/wallet.jsx';
import { WalletChip } from './ui/Wallet.jsx';
import { ChecksProvider, useChecks } from './lib/checks.jsx';
import { doorOf } from '@shared/wizard.js';
import Wizard from './views/wizard/Wizard.jsx';
import Creator from './views/wizard/Creator.jsx';

const NAV = [
  ['Plan', [['story', 'story', 'Story'], ['characters', 'character', 'Characters'], ['world', 'world', 'World'], ['codex', 'codex', 'Codex']]],
  ['Make', [['manga', 'chapter', 'Manga'], ['anime', 'episode', 'Anime'], ['voice', 'voice', 'Voices']]],
];
const LABEL = { home: 'Home', assets: 'Media', settings: 'Settings', checks: 'Checks', spending: 'Spending', ...Object.fromEntries(NAV.flatMap(([, items]) => items.map(([v, , l]) => [v, l]))) };

function SeriesSwitcher({ series }) {
  const m = useMenu();
  const [list, setList] = useState([]);
  const open = (e) => { m.open(e); allSeries().then(setList).catch(() => {}); };
  const go = (h) => { m.close(); location.hash = h; };
  return <>
    <button className="series-pill" onClick={open} title={series.name}><span className="sw-ini">{series.name[0]}</span><span className="lbl">{series.name}</span><ChevronsUpDown size={14} className="mute lbl" /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={240}>
      {list.map((s) => <button key={s.id} onClick={() => go(`/s/${s.id}/${doorOf(s)}`)}><span className="sw-ini sm">{s.name[0]}</span><span className="sp">{s.name}</span>{s.id === series.id && <Check size={14} />}</button>)}
      <div className="menu-sep" />
      <button onClick={() => go('')}><LayoutGrid size={15} />All series</button>
      <button onClick={async () => { const s = await api.post('/series', { name: 'Untitled series', data: { wizard: {} } }); go(`/s/${s.id}/start`); }}><Plus size={15} />New series</button>
    </Menu>}
  </>;
}

// Inside a chapter or episode the last crumb is its title, editable in place.
function Crumbs({ full }) {
  const { route, nav, ents, update } = useStudio();
  const { view, id } = route;
  const rec = id && ents[id];
  if (view === 'home' || !rec) return null;
  const unit = `${rec.type === 'chapter' ? 'Chapter' : 'Episode'} ${rec.data.number}`;
  return <div className="crumbs">
    <button onClick={() => nav(view)}>{LABEL[view] || view}</button><ChevronRight size={14} className="mute" />
    {full ? <>{rec.name !== unit && <span className="crumb-n">{unit}</span>}<input className="crumb-name" value={rec.name} onChange={(e) => update(id, { name: e.target.value })} aria-label="Title" /></> : <b>{rec.name}</b>}
  </div>;
}

// Each page keeps its own place: a new one starts at the top, going back returns to where it was.
function usePlace(key) {
  const ref = useRef(), at = useRef(new Map());
  useLayoutEffect(() => {
    const b = ref.current; if (!b) return;
    b.scrollTop = at.current.get(key) || 0;
    const f = () => at.current.set(key, b.scrollTop);
    b.addEventListener('scroll', f, { passive: true }); return () => b.removeEventListener('scroll', f);
  }, [key]);
  return ref;
}

// What needs a decision: places an edit broke, in red, or else mistakes and story holes. Blanks are only counted on the page.
function ChecksNav({ on, go }) {
  const { open } = useChecks(), broken = open.filter((f) => f.group === 'change').length, n = broken || open.filter((f) => f.group !== 'missing').length;
  return <button className={'nav' + (on ? ' on' : '')} onClick={go} title={broken ? `Checks: ${broken} broken by edits` : n ? `Checks: ${n} to look at` : 'Checks'}><TypeIcon type="checks" size={17} /><span className="lbl">Checks</span>{n > 0 && <span className={'n chk-badge' + (broken ? ' hot' : '')}>{n > 99 ? '99+' : n}</span>}</button>;
}

function Shell() {
  const { route, nav, series, byType, assistant, setAssistant, ents } = useStudio();
  const [palette, setPalette] = useState(false);
  const [mini, setMini] = useState(() => localStorage.getItem('ink.rail') === 'mini');
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 1100px)').matches);
  useEffect(() => localStorage.setItem('ink.rail', mini ? 'mini' : 'full'), [mini]);
  useEffect(() => { const q = matchMedia('(max-width: 1100px)'), f = () => setNarrow(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  useEffect(() => {
    const k = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === 'k') { e.preventDefault(); setPalette((p) => !p); }
      if (e.key === 'j') { e.preventDefault(); setAssistant((a) => !a); }
      if (e.key === 'b') { e.preventDefault(); setMini((x) => !x); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [setAssistant]);
  const place = usePlace(series && `${route.sid}/${route.view}/${route.id || ''}`);
  if (!route.sid) return <><Library /><Toasts /></>;
  if (!series) return <div className="lib" />;
  const { view, id } = route;
  if (view === 'start') return <><Boundary><Wizard key={route.sid} /></Boundary><Boundary><DraftHost key={route.sid + '-w'} /></Boundary><Toasts /></>;
  if (view === 'create') return <><Boundary><Creator key={route.sid} /></Boundary><Boundary><DraftHost key={route.sid + '-c'} /></Boundary><Toasts /></>;
  const rec = id && ents[id];
  let body;
  if (view === 'characters') body = id ? <Record key={id} id={id} /> : <Collection types={['character']} />;
  else if (view === 'codex') body = id ? <Record key={id} id={id} /> : <Collection types={CODEX} title="Codex" />;
  else if (view === 'world') body = id && rec ? <Record key={id} id={id} /> : <World />;
  else if (view === 'manga') body = <Manga id={id} />;
  else if (view === 'anime') body = <Anime id={id} />;
  else if (view === 'story') body = <Story />;
  else if (view === 'voice') body = <Voice id={id} />;
  else if (view === 'assets') body = <Assets />;
  else if (view === 'checks') body = <Checks />;
  else if (view === 'spending') body = <Spending />;
  else if (view === 'settings') body = <Settings />;
  else body = <Home />;
  const full = (view === 'manga' || view === 'anime') && id;
  const fixed = full || view === 'story' || view === 'voice' || (view === 'world' && !rec); // fills the window and scrolls inside
  const editing = view === 'anime' && rec && hasDirector(animeMode(rec, route.sub));
  const compact = mini || full || narrow;
  const steps = Object.fromEntries(seriesSteps(series, byType).map((s) => [s.id, s]));
  const item = (v, icon, label, step) => <button key={v} className={'nav' + (view === v ? ' on' : '')} onClick={() => nav(v)} title={step ? `${label}: ${step.note}` : label}><TypeIcon type={icon} size={17} /><span className="lbl">{label}</span>{step && !(step.optional && step.status === 'todo') && <span className="n"><Ring value={step.progress} done={step.status === 'done'} /></span>}</button>;
  return (
    <div className={'app' + (compact ? ' compact' : '') + (assistant && !editing ? ' with-asst' : '')}>
      <nav className="rail">
        <div className="brand">
          <img src="/logo.svg" alt="" onClick={() => nav('library')} />
          <b onClick={() => nav('library')}>Inkframe Studio</b>
          {!full && <button className="btn ghost icon sm rail-tg" onClick={() => setMini(!mini)} title={mini ? 'Expand sidebar (Ctrl B)' : 'Collapse sidebar (Ctrl B)'} aria-label="Toggle sidebar">{mini ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}</button>}
        </div>
        <SeriesSwitcher series={series} />
        <button className="nav" onClick={() => setPalette(true)} title="Search (Ctrl K)"><Search size={16} /><span className="lbl">Search</span><span className="n"><kbd>Ctrl K</kbd></span></button>
        {item('home', 'home', 'Home')}
        {NAV.map(([h, items]) => <div key={h} className="nav-g"><div className="nav-h">{h}</div>{items.map(([v, icon, label]) => item(v, icon, label, steps[v]))}</div>)}
        <div className="grow" />
        <ChecksNav on={view === 'checks'} go={() => nav('checks')} />
        {item('assets', 'assets', 'Media')}
        {item('spending', 'spending', 'Spending')}
        <div className="rail-f">
          <button className={'nav' + (view === 'settings' ? ' on' : '')} onClick={() => nav('settings')} title="Settings"><TypeIcon type="settings" /><span className="lbl">Settings<small className="ver">v{__VERSION__}</small></span></button>
          <ScreenToggle />
          <ThemeToggle />
        </div>
      </nav>
      <main className="main">
        <header className="topbar">
          {view === 'story' ? <StoryCrumbs /> : <Crumbs full={full} />}
          <span className="sp" />
          <UpdateButton />
          <WalletChip />
          <Tasks />
          <ReadPage />
          <button className={'btn sm asst-tg' + (assistant ? ' on' : '')} onClick={() => setAssistant(!assistant)} title={`${editing ? 'Director' : 'Assistant'} (Ctrl J)`}><Sparkles size={15} /><span className="lbl">{editing ? 'Director' : 'Assistant'}</span></button>
        </header>
        <div ref={place} className={'body' + (fixed ? ' fixed' : '')}><Boundary key={view === 'story' || view === 'voice' ? view : `${view}/${id || ''}`} resetKey={rec?.updated} extra={rec && TYPES[rec.type] ? <RecoverRecord id={id} /> : null}>{body}</Boundary>{!fixed && <Footer />}</div>
        {fixed && !full && <Footer slim />}
      </main>
      {assistant && !editing && <Boundary><Assistant /></Boundary>}
      <Boundary><DraftHost key={route.sid} /></Boundary>
      <Boundary><ReaderBar /></Boundary>
      {palette && <Palette onClose={() => setPalette(false)} />}
      <Toasts />
    </div>
  );
}

export default function App() { return <><StudioProvider><JobsProvider><WalletProvider><UpdateProvider><ChecksProvider><Shell /></ChecksProvider></UpdateProvider></WalletProvider></JobsProvider></StudioProvider><GuardHost /><Launch /><ScreenBar /></>; }
