import { useEffect, useState } from 'react';
import { Sparkles, ChevronsUpDown, Search, PanelLeftClose, PanelLeftOpen, ChevronRight, Check, LayoutGrid, Plus } from 'lucide-react';
import { StudioProvider, useStudio } from './lib/store.jsx';
import { api } from './lib/api.js';
import { Toasts, ThemeToggle, Menu, useMenu, Boundary } from './ui/kit.jsx';
import { TypeIcon } from './ui/icons.jsx';
import { TYPES } from '@shared/schema.js';
import Assistant from './ui/Assistant.jsx';
import Tasks from './ui/Tasks.jsx';
import { JobsProvider } from './lib/jobs.jsx';
import Palette from './ui/Palette.jsx';
import Home, { Library, Assets } from './views/Home.jsx';
import Collection from './views/Collection.jsx';
import Record, { RecoverRecord } from './views/Record.jsx';
import World from './views/World.jsx';
import Manga from './views/Manga.jsx';
import Anime from './views/Anime.jsx';
import { animeMode } from './views/Editor.jsx';
import Voice from './views/Voice.jsx';
import Settings from './views/Settings.jsx';

const NAV = [
  ['Story', [['home', 'home', 'Overview'], ['characters', 'character', 'Characters'], ['world', 'world', 'World'], ['codex', 'codex', 'Codex']]],
  ['Production', [['manga', 'chapter', 'Manga'], ['anime', 'episode', 'Anime'], ['voice', 'voice', 'Voice'], ['assets', 'assets', 'Library']]],
];
const LABEL = Object.fromEntries([...NAV.flatMap(([, items]) => items.map(([v, , l]) => [v, l])), ['settings', 'Settings']]);
const COUNT = { characters: ['character'], world: ['location'], codex: ['faction', 'item', 'lore'], manga: ['chapter'], anime: ['episode'] };

function SeriesSwitcher({ series }) {
  const m = useMenu();
  const [list, setList] = useState([]);
  const open = (e) => { m.open(e); api.get('/series').then(setList).catch(() => {}); };
  const go = (h) => { m.close(); location.hash = h; };
  return <>
    <button className="series-pill" onClick={open} title={series.name}><span className="sw-ini">{series.name[0]}</span><span className="lbl">{series.name}</span><ChevronsUpDown size={14} className="mute lbl" /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={240}>
      {list.map((s) => <button key={s.id} onClick={() => go(`/s/${s.id}/home`)}><span className="sw-ini sm">{s.name[0]}</span><span className="sp">{s.name}</span>{s.id === series.id && <Check size={14} />}</button>)}
      <div className="menu-sep" />
      <button onClick={() => go('')}><LayoutGrid size={15} />All series</button>
      <button onClick={async () => { const s = await api.post('/series', { name: 'Untitled series' }); go(`/s/${s.id}/home`); }}><Plus size={15} />New series</button>
    </Menu>}
  </>;
}

function Crumbs() {
  const { route, nav, series, ents } = useStudio();
  const { view, id } = route;
  const rec = id && ents[id];
  const parts = [[series.name, () => nav('home')]];
  if (view !== 'home') parts.push([LABEL[view] || view, id ? () => nav(view) : null]);
  if (rec) parts.push([rec.name, null]);
  return <div className="crumbs">{parts.map(([l, go], i) => <span key={i} className="row" style={{ gap: 6, minWidth: 0 }}>{i > 0 && <ChevronRight size={14} className="mute" />}{go ? <button onClick={go}>{l}</button> : <b>{l}</b>}</span>)}</div>;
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
  if (!route.sid) return <><Library /><Toasts /></>;
  if (!series) return <div className="lib" />;
  const { view, id } = route;
  const rec = id && ents[id];
  let body;
  if (view === 'characters') body = id ? <Record key={id} id={id} /> : <Collection types={['character']} />;
  else if (view === 'codex') body = id ? <Record key={id} id={id} /> : <Collection types={['faction', 'item', 'lore']} title="Codex" />;
  else if (view === 'world') body = id && rec ? <Record key={id} id={id} /> : <World />;
  else if (view === 'manga') body = <Manga id={id} />;
  else if (view === 'anime') body = <Anime id={id} />;
  else if (view === 'voice') body = <Voice />;
  else if (view === 'assets') body = <Assets />;
  else if (view === 'settings') body = <Settings />;
  else body = <Home />;
  const full = (view === 'manga' || view === 'anime') && id;
  const editing = view === 'anime' && rec && animeMode(rec, route.sub) === 'edit';
  const compact = mini || full || narrow;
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
        {NAV.map(([h, items]) => <div key={h} className="nav-g"><div className="nav-h">{h}</div>{items.map(([v, icon, label]) => (
          <button key={v} className={'nav' + (view === v ? ' on' : '')} onClick={() => nav(v)} title={label}><TypeIcon type={icon} /><span className="lbl">{label}</span>{COUNT[v] && <span className="n">{COUNT[v].reduce((a, t) => a + (byType[t]?.length || 0), 0) || ''}</span>}</button>
        ))}</div>)}
        <div className="grow" />
        <div className="rail-f">
          <button className={'nav' + (view === 'settings' ? ' on' : '')} onClick={() => nav('settings')} title="Settings"><TypeIcon type="settings" /><span className="lbl">Settings<small className="ver">v{__VERSION__}</small></span></button>
          <ThemeToggle />
        </div>
      </nav>
      <main className="main">
        <header className="topbar">
          <Crumbs />
          <span className="sp" />
          <Tasks />
          <button className={'btn sm asst-tg' + (assistant ? ' on' : '')} onClick={() => setAssistant(!assistant)} title={`${editing ? 'Director' : 'Assistant'} (Ctrl J)`}><Sparkles size={15} />{editing ? 'Director' : 'Assistant'}</button>
        </header>
        <div className={'body' + (full ? ' fixed' : '')}><Boundary key={`${view}/${id || ''}`} resetKey={rec?.updated} extra={rec && TYPES[rec.type] ? <RecoverRecord id={id} /> : null}>{body}</Boundary></div>
      </main>
      {assistant && !editing && <Boundary><Assistant /></Boundary>}
      {palette && <Palette onClose={() => setPalette(false)} />}
      <Toasts />
    </div>
  );
}

export default function App() { return <StudioProvider><JobsProvider><Shell /></JobsProvider></StudioProvider>; }
