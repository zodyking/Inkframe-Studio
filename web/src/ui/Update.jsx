// New versions of the app: one click downloads, swaps the exe and restarts. Work in progress is waited for, never cut off.
import './update.css';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpCircle, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useFirstRun } from '../lib/firstrun.js';
import { useStudio } from '../lib/store.jsx';
import { Confirm, Modal, Spinner } from './kit.jsx';

const Ctx = createContext(null);
const count = (n, one) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []);
const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);
const working = (h) => [...count(h.tasks, 'task'), ...count(h.exports, 'export')];
const isHeld = (h) => h.tasks || h.exports || h.drafts;

export function UpdateProvider({ children }) {
  const { toast, saveAll } = useStudio();
  const [u, setU] = useState(null), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const showNews = useCallback(() => setReading(true), []);
  // going: the click that started this is still being carried out, so the restart needs no second one.
  const going = useRef(false), at = useRef(false);
  const load = useCallback(() => api.get('/update').then(setU).catch(() => {}), []);

  const active = u && ['downloading', 'ready', 'restarting'].includes(u.state);
  // Coming back to the window is a good moment to look for a new version.
  const look = useCallback(() => api.post('/update/look').then(setU).catch(() => {}), []);
  useEffect(() => { load(); look(); addEventListener('focus', look); return () => removeEventListener('focus', look); }, [load, look]);
  useEffect(() => { const t = setInterval(load, active ? 1000 : 20e3); return () => clearInterval(t); }, [active, load]);

  const restart = useCallback(async (force) => {
    if (at.current) return; at.current = true;
    try {
      document.activeElement?.blur?.(); // fields that save when left
      await new Promise((ok) => setTimeout(ok, 60));
      await saveAll();
      const r = await api.post('/update/restart', { force });
      if (r.restarting) { going.current = false; setU((x) => ({ ...x, state: 'restarting' })); } else setU((x) => ({ ...x, holding: r.holding }));
    } catch (e) { going.current = false; toast(e.message, 'error'); load(); } finally { at.current = false; }
  }, [load, saveAll, toast]);

  const go = async () => {
    if (u.state === 'ready') return isHeld(u.holding) ? setAsk(true) : restart(false);
    if (u.state !== 'idle') return;
    going.current = true; setBusy(true);
    try { setU(await api.post('/update/install')); } catch (e) { going.current = false; toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const check = async () => { setBusy(true); try { setU(await api.post('/update/check')); } catch { await load(); } finally { setBusy(false); } };

  useEffect(() => {
    if (!u || !going.current) return;
    if (u.state === 'idle') { going.current = false; if (u.error) toast(u.error, 'error'); }
    // Once it had to wait, restarting is a second click: nobody is thrown out of what they went on with.
    if (u.state === 'ready') { if (isHeld(u.holding)) going.current = false; else restart(false); }
  }, [u, restart, toast]);

  // Said once, after the launch screen is out of the way.
  useEffect(() => {
    if (!u?.updated && !u?.failed) return;
    const t = setInterval(() => {
      if (document.documentElement.dataset.launch) return;
      clearInterval(t); api.post('/update/seen').catch(() => {});
      if (u.failed) toast(`Version ${u.failed} did not start, so ${u.version} is back`, 'error'); else toast(`Updated to ${u.updated}`, 'ok', { label: 'What’s new', run: showNews });
    }, 400);
    return () => clearInterval(t);
  }, [u?.updated, u?.failed]);

  return <Ctx.Provider value={{ u, go, check, look, busy, showNews }}>
    {children}
    {reading && <Modal title="What’s new" wide onClose={() => setReading(false)}><News /></Modal>}
    {ask && <Confirm title="Restart now?" ok="Restart" onClose={() => setAsk(false)} onOk={() => restart(true)}
      body={[working(u.holding).length && `${and(working(u.holding))} will stop.`, u.holding.drafts && `${count(u.holding.drafts, 'unread draft')[0]} will be lost.`].filter(Boolean).join(' ')} />}
    {u?.state === 'restarting' && createPortal(<div className="up-over" role="status"><img src="/logo.svg" width="72" alt="" /><h2>Updating Inkframe Studio</h2><Spinner /></div>, document.body)}
  </Ctx.Provider>;
}

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const ago = (t) => (Date.now() - t < 60e3 ? 'just now' : `${new Date(t).toDateString() === new Date().toDateString() ? 'at' : `${day.format(t)} at`} ${time.format(t)}`);

const pct = (u) => Math.floor((100 * u.done) / (u.latest?.size || 1));
function words(u) {
  if (u.state === 'downloading') return `Updating ${pct(u)}%`;
  if (u.state === 'restarting') return 'Restarting';
  if (u.state === 'ready') return working(u.holding).length ? `Update waits for ${and(working(u.holding))}` : 'Restart to update';
  return 'Update';
}

// In the top bar, only while there is something to install.
export function UpdateButton() {
  const { u, go, busy } = useContext(Ctx);
  if (!u?.can || !u.latest || (u.state === 'idle' && u.latest.version === u.bad)) return null;
  return <button className="btn sm hi up-tg" onClick={go} disabled={busy || u.state === 'downloading'} title={`Version ${u.latest.version}`}>
    <ArrowUpCircle size={15} />{words(u)}{u.state === 'downloading' && <i style={{ width: `${pct(u)}%` }} />}
  </button>;
}

export const useNews = () => useContext(Ctx).showNews;

const long = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' });
const Version = ({ v, title }) => <section className="nw">
  <h3>{title || `Version ${v.version}`}{v.date > 0 && <small>{long.format(v.date)}</small>}</h3>
  <ul>{v.notes.map((n) => <li key={n.title}><b>{n.title}</b>{n.text && <p>{n.text}</p>}</li>)}</ul>
</section>;

// What the waiting update brings, then what this version brought.
export function News() {
  const { u, look } = useContext(Ctx);
  const [n, setN] = useState(null), [more, setMore] = useState(false);
  useEffect(() => { look(); }, [look]);
  useEffect(() => { api.get('/update/news').then(setN).catch(() => setN((x) => x || { next: [], earlier: [] })); }, [u?.checked, u?.latest?.version]);
  if (!n) return <Spinner />;
  const { next, current, earlier } = n;
  return <div className="nws">
    {next.length > 0 && <div className="nw-next">{next.map((v) => <Version key={v.version} v={v} title={`New in ${v.version}`} />)}</div>}
    {current ? <Version v={current} title={`What’s new in ${current.version}`} /> : !next.length && <p className="dim">{u?.problem ? 'Connect to the internet to see what’s new.' : 'Nothing to show for this version yet.'}</p>}
    {earlier.length > 0 && (more ? earlier.map((v) => <Version key={v.version} v={v} />) : <button className="btn ghost sm nw-more" onClick={() => setMore(true)}>Earlier versions</button>)}
  </div>;
}

export function UpdateCard() {
  const { u, go, check, busy } = useContext(Ctx), { toast } = useStudio(), { tap, left } = useFirstRun(toast);
  if (!u) return <Spinner />;
  const line = !u.can ? 'Available in the Windows app' : u.latest ? `Version ${u.latest.version} is available` : u.problem ? '' : u.checked ? 'Up to date' : 'Checking';
  const when = u.can && u.checked ? `Last ${u.problem ? 'successful check' : 'checked'} ${ago(u.checked)}` : '';
  return <div className="sec"><div className="card row up-card">
    <img src="/logo.svg" width="44" alt="" draggable={false} onClick={tap} />{left > 0 && createPortal(<div key={left} className="up-count" role="status">{left}</div>, document.body)}
    <div className="sp"><b>{`Inkframe Studio ${u.version}`}</b><div className="small dim">{[line, when].filter(Boolean).join(' · ')}</div>
      {u.can && u.problem && <div className="small up-bad" role="alert">Couldn’t check for updates. {u.problem}</div>}</div>
    {u.can && <button className="btn ghost" onClick={check} disabled={busy || u.state !== 'idle'}><RefreshCw size={15} />Check now</button>}
    {u.can && u.latest && <button className="btn pri" onClick={go} disabled={busy || u.state === 'downloading'}>{words(u)}</button>}
  </div><News /></div>;
}
