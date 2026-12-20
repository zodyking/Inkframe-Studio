import { useEffect, useState } from 'react';
import { Sparkles, ChevronsUpDown, Search } from 'lucide-react';
import { StudioProvider, useStudio } from './lib/store.jsx';
import { Toasts, ThemeToggle } from './ui/kit.jsx';
import { TypeIcon } from './ui/icons.jsx';
import Assistant from './ui/Assistant.jsx';
import Palette from './ui/Palette.jsx';
import Home, { Library, Assets } from './views/Home.jsx';
import Collection from './views/Collection.jsx';
import Record from './views/Record.jsx';
import World from './views/World.jsx';
import Manga from './views/Manga.jsx';
import Anime from './views/Anime.jsx';
import Voice from './views/Voice.jsx';
import Settings from './views/Settings.jsx';

const NAV = [
  ['Studio', [['home', 'home', 'Overview'], ['characters', 'character', 'Characters'], ['world', 'world', 'World'], ['codex', 'codex', 'Codex']]],
  ['Production', [['manga', 'chapter', 'Manga'], ['anime', 'episode', 'Anime'], ['voice', 'voice', 'Voice'], ['assets', 'assets', 'Library']]],
];
const COUNT = { characters: ['character'], world: ['location'], codex: ['faction', 'item', 'lore'], manga: ['chapter'], anime: ['episode'] };

function Shell() {
  const { route, nav, series, byType, assistant, setAssistant, ents } = useStudio();
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); setPalette((p) => !p); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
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
  return (
    <div className={'app' + (full ? ' compact' : '')}>
      <nav className="rail">
        <div className="brand" onClick={() => nav('library')}><img src="/logo.svg" alt="" /><b>Inkframe Studio</b></div>
        <div className="series-pill" onClick={() => nav('library')} title="Switch series"><span>{series.name}</span><ChevronsUpDown size={14} className="mute" /></div>
        <button className="nav" onClick={() => setPalette(true)}><Search size={16} /><span className="lbl">Search</span><span className="n"><kbd>Ctrl K</kbd></span></button>
        {NAV.map(([h, items]) => <div key={h}><div className="nav-h">{h}</div>{items.map(([v, icon, label]) => (
          <button key={v} className={'nav' + (view === v ? ' on' : '')} onClick={() => nav(v)}><TypeIcon type={icon} /><span className="lbl">{label}</span>{COUNT[v] && <span className="n">{COUNT[v].reduce((a, t) => a + (byType[t]?.length || 0), 0) || ''}</span>}</button>
        ))}</div>)}
        <div className="grow" />
        {!assistant && <button className="nav" onClick={() => setAssistant(true)}><Sparkles size={16} className="ai" /><span className="lbl">Assistant</span></button>}
        <ThemeToggle nav />
        <button className={'nav' + (view === 'settings' ? ' on' : '')} onClick={() => nav('settings')}><TypeIcon type="settings" /><span className="lbl">Settings</span></button>
      </nav>
      <main className="main" style={full ? { overflow: 'hidden' } : null}>{body}</main>
      {assistant ? <Assistant /> : <div />}
      {palette && <Palette onClose={() => setPalette(false)} />}
      <Toasts />
    </div>
  );
}

export default function App() { return <StudioProvider><Shell /></StudioProvider>; }
