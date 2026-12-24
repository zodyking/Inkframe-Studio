// The first launch: the narrator wakes up in a dark workspace and needs two plugs, ChatGPT and OpenRouter.
// Nothing here is required. Every plug can wait, and the whole thing can be skipped.
import './welcome.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ExternalLink, KeyRound, Plug, Volume2, VolumeX } from 'lucide-react';
import { INTRO, PLUGS, SAMPLE, WELCOME, lastLine } from '@shared/welcome.js';
import { useStudio } from '../../lib/store.jsx';
import { api } from '../../lib/api.js';
import { useGuide } from '../../lib/guide.js';
import { Spinner } from '../../ui/kit.jsx';
import { Living } from '../../ui/living/Living.jsx';
import Stage from './Stage.jsx';
import { useSounds } from '../../lib/foley.js';
import { sound } from './sounds.js';

const MOOD = { 'w-writing': 'sad', 'w-worse': 'worry', 'w-plugs': 'happy', 'w-brain-on': 'wow', 'w-hands-on': 'wow', 'w-fail': 'worry', 'w-later': 'sad', 'w-done': 'happy' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export default function Welcome({ list, leave }) {
  const { settings, loadSettings, toast } = useStudio(), guide = useGuide(), [sounds, setSounds] = useSounds(), on = sounds && guide.auto;
  // Launched: the curtain is still closing on the logo until the attribute goes.
  const [ready, setReady] = useState(() => !document.documentElement.dataset.launch);
  useEffect(() => { if (ready) return; const o = new MutationObserver(() => { if (!document.documentElement.dataset.launch) setReady(true); }); o.observe(document.documentElement, { attributes: true }); return () => o.disconnect(); }, [ready]);
  const offered = useMemo(() => PLUGS.filter((p) => p.provider !== 'chatgpt' || settings?.chatgpt?.status !== 'unavailable'), [settings?.chatgpt?.status]);
  // part: intro, plug or end. n: which line or plug. act: ask, wait, on, fail or later.
  const [at, setAt] = useState({ part: 'intro', n: 0 }), [live, setLive] = useState({}), [problem, setProblem] = useState(''), [entry, setEntry] = useState(null), [busy, setBusy] = useState(false), [told, setTold] = useState(0);
  const plug = at.part === 'plug' ? offered[at.n] : null, line = at.part === 'intro' ? INTRO[at.n] : plug ? { ask: plug.line, wait: plug.wait, on: plug.on, fail: 'w-fail', later: 'w-later' }[at.act] : lastLine(offered.map((p) => live[p.id]));
  const auto = at.part === 'intro' || ['on', 'later'].includes(at.act), run = useRef(0);
  const next = () => { setProblem(''); setAt((a) => (a.part === 'intro' && a.n + 1 < INTRO.length ? { part: 'intro', n: a.n + 1 } : a.part === 'intro' ? { part: 'plug', n: 0, act: 'ask' } : a.n + 1 < offered.length ? { part: 'plug', n: a.n + 1, act: 'ask' } : { part: 'end' })); };

  useEffect(() => { for (const id of Object.keys(WELCOME)) guide.ready(id); }, []);
  useEffect(() => { if (line === 'w-worse') sound('torch'); }, [line]);
  const say = () => guide.say(line, '', WELCOME[line]);
  useEffect(() => { if (!ready) return; const t = setTimeout(() => { if (on) say(); }, at.part === 'intro' && !at.n ? 900 : 120); return () => clearTimeout(t); }, [line, ready]);
  // Lines that need no answer lead to the next one, a breath after the last word.
  useEffect(() => { if (!auto || told !== line || guide.key) return; const t = setTimeout(next, 750); return () => clearTimeout(t); }, [told, line, auto, guide.key]);
  useEffect(() => { if (!auto) return; const k = (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && !e.target.closest?.('button, input, a')) { e.preventDefault(); next(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [auto, offered]);

  // Plugging in is the click: the plug lands first, then the browser opens.
  const connect = async (p, key) => {
    const mine = ++run.current; setProblem(''); setEntry(null);
    const linked = settings?.providers[p.provider]?.connected && !key;
    if (linked) setAt((a) => ({ ...a, act: 'plugged' })); else setAt((a) => ({ ...a, act: key ? 'plugged' : 'wait' }));
    try {
      await wait(1100); if (run.current !== mine) return;
      if (key) { await api.put(`/providers/${p.provider}`, { key }); await api.post(`/providers/${p.provider}/test`).catch(async (e) => { await api.put(`/providers/${p.provider}`, { key: '' }); throw e; }); }
      else if (!linked) await api.post(`/${p.provider}/signin`);
      if (run.current !== mine) return;
      loadSettings(); setLive((l) => ({ ...l, [p.id]: true })); setAt((a) => ({ ...a, act: 'on' })); sound(p.id === 'brain' ? 'wake' : 'flood');
    } catch (e) { if (run.current !== mine) return; setProblem(e.message); setAt((a) => ({ ...a, act: 'fail' })); }
  };
  const cancel = (p) => { run.current++; api.post(`/${p.provider}/cancel`).catch(() => {}); setAt((a) => ({ ...a, act: 'fail' })); };
  const later = () => { setEntry(null); setProblem(''); setAt((a) => ({ ...a, act: 'later' })); };
  useEffect(() => () => { if (run.current) { run.current++; for (const p of PLUGS) api.post(`/${p.provider}/cancel`).catch(() => {}); } }, []);

  const done = async (go) => {
    if (busy) return; setBusy(true); guide.stop();
    try { const to = await go?.(); await api.put('/settings', { prefs: { ...settings?.prefs, welcomed: true } }); await loadSettings(); leave(to || ''); } catch (e) { toast(e.message, 'error'); setBusy(false); }
  };
  const start = () => done(async () => `/s/${(await api.post('/series', { name: 'Untitled series', data: { wizard: {} } })).id}/start`);
  const demo = () => done(async () => `/s/${(list?.find((s) => s.name === SAMPLE) || (await api.post('/series', { sample: true }))).id}/home`);
  const flip = () => { const v = !on; setSounds(v); guide.setAuto(v); if (v) say(); else guide.stop(); };

  const light = live.hands ? 'on' : live.brain ? 'glow' : at.part === 'end' ? 'glow' : at.part === 'intro' && (at.n < 2 || !ready) ? 'dark' : 'torch';
  const plugs = Object.fromEntries(PLUGS.map((p, i) => [p.id, live[p.id] ? 'live' : !offered.includes(p) ? 'up' : at.part === 'intro' ? (at.n === 3 ? 'hang' : 'up') : plug === p ? (['wait', 'plugged', 'on'].includes(at.act) ? 'in' : at.act === 'later' ? 'hang' : 'ask') : 'hang']));
  const asks = plug && ['ask', 'fail'].includes(at.act), text = line ? WELCOME[line] : '';
  return <div className={`wlc l-${light}${live.brain ? ' brain' : ''}${live.hands ? ' hands' : ''}${ready ? ' ready' : ''} at-${at.part}`} data-stage="">
    <Stage guide={guide} plugs={plugs} light={light} mood={MOOD[line]} awake={ready} onPlug={(id) => connect(PLUGS.find((p) => p.id === id))} />
    <header className="wl-h"><img src="/logo.svg" width="28" alt="" /><b>Inkframe Studio</b><span className="sp" />
      <button className="btn ghost" aria-pressed={on} onClick={flip}>{on ? <Volume2 size={17} /> : <VolumeX size={17} />}{on ? 'Sound on' : 'Sound off'}</button>
      {at.part !== 'end' && <button className="btn ghost" disabled={busy} onClick={() => done()}>Skip</button>}</header>
    <main className="wl-say">
      {ready && text && <Living key={line} text={text} guide={guide} as="h1" className={'wl-line' + (text.length > 80 ? ' long' : '')} onDone={() => setTold(line)} />}
      {ready && auto && <button key={`n${line}`} className="btn ghost wl-next" onClick={next}>Next<ArrowRight size={16} /></button>}
      {plug && at.act === 'plugged' && <p className="wl-wait"><Spinner />Connecting</p>}
      {plug && at.act === 'wait' && <div className="wl-acts"><p className="wl-wait"><Spinner />Finish in your browser</p><button className="btn ghost" onClick={() => cancel(plug)}>Cancel</button></div>}
      {plug && at.act === 'on' && <p className="wl-wait wl-ok"><Check size={20} strokeWidth={3} />{plug.name} connected</p>}
      {asks && <div className="wl-acts" key={plug.id}>
        {problem && <p className="wl-bad" role="alert">{problem}</p>}
        {entry === null ? <><button className="btn lg pri wl-go" onClick={() => connect(plug)}><Plug size={19} />Plug in {plug.name}</button>
          {plug.provider === 'openrouter' && <button className="btn lg wl-alt" onClick={() => setEntry('')}><KeyRound size={17} />I have a key</button>}
          <button className="btn ghost lg" onClick={later}>Not now</button><small>{plug.note}</small></>
          : <form className="wl-key" onSubmit={(e) => { e.preventDefault(); if (entry.trim()) connect(plug, entry.trim()); }}><input className="inp" type="password" autoFocus value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="OpenRouter key" aria-label="OpenRouter key" autoComplete="off" />
            {entry ? <button className="btn lg pri">Plug it in</button> : <a className="btn lg wl-alt" href={settings?.providers.openrouter.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={14} /></a>}<button type="button" className="btn ghost lg" onClick={() => setEntry(null)}>Back</button></form>}
      </div>}
      {at.part === 'end' && <div className="wl-acts"><button className="btn lg wl-go" autoFocus disabled={busy} onClick={start}>Make my first series<ArrowRight size={19} /></button><button className="btn lg wl-alt" disabled={busy} onClick={demo}>Explore the demo</button>{!!list?.length && <button className="btn ghost lg" disabled={busy} onClick={() => done()}>My series</button>}</div>}
    </main>
  </div>;
}
