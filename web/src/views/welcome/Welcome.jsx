// The first launch: the narrator wakes up in a dark workspace and needs a plug, ChatGPT or OpenRouter. It explains both
// in cartoons on its own screen, lets the person choose one or both, asks about an account, and opens the sign-in or
// sign-up page on that screen too. Nothing here is required. Every plug can wait, and the whole thing can be skipped.
import './welcome.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronsRight, CreditCard, ExternalLink, KeyRound, Plug, UserPlus, Volume2, VolumeX } from 'lucide-react';
import { INTRO, PLUGS, SAMPLE, SHOWS, WAYS, WELCOME, lastLine, refused } from '@shared/welcome.js';
import { useStudio } from '../../lib/store.jsx';
import { api } from '../../lib/api.js';
import { firstRun } from '../../lib/firstrun.js';
import { useGuide } from '../../lib/guide.js';
import { Spinner } from '../../ui/kit.jsx';
import { Living } from '../../ui/living/Living.jsx';
import Stage from './Stage.jsx';
import Tv, { inside } from './Tv.jsx';
import Ways from './Ways.jsx';
import { useSounds } from '../../lib/foley.js';
import { sound } from './sounds.js';

const MOOD = { 'w-dark': 'worry', 'w-cord': 'happy', 'w-writing': 'sad', 'w-worse': 'worry', 'w-plugs': 'happy', 'w-brain-on': 'wow', 'w-hands-on': 'wow', 'w-paint': 'sad', 'w-paid': 'wow', 'w-google': 'worry', 'w-fail': 'worry', 'w-later': 'sad', 'w-done': 'happy', 'w-both': 'happy', 'w-pick': 'happy', 'w-gpt-only': 'happy', 'w-or-only': 'happy' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

export default function Welcome({ list, leave }) {
  const { settings, loadSettings, toast } = useStudio(), guide = useGuide(), [sounds, setSounds] = useSounds(), on = sounds && guide.auto;
  // Launched: the curtain is still closing on the logo until the attribute goes.
  const [ready, setReady] = useState(() => !document.documentElement.dataset.launch);
  useEffect(() => { if (ready) return; const o = new MutationObserver(() => { if (!document.documentElement.dataset.launch) setReady(true); }); o.observe(document.documentElement, { attributes: true }); return () => o.disconnect(); }, [ready]);
  const offered = useMemo(() => PLUGS.filter((p) => p.provider !== 'chatgpt' || settings?.chatgpt?.status !== 'unavailable'), [settings?.chatgpt?.status]);
  // part: intro, pick, plug or end. n: which line, or which of the chosen plugs (going). act: ask, plugged, wait, on, paint,
  // pay, paid, fail or later. has: whether there is an account, out: the page is in the browser instead of on the screen.
  const [at, setAt] = useState({ part: 'intro', n: 0 }), [live, setLive] = useState({}), [problem, setProblem] = useState(''), [entry, setEntry] = useState(null), [busy, setBusy] = useState(false), [told, setTold] = useState(0), [url, setUrl] = useState(''), [broke, setBroke] = useState(false), [going, setGoing] = useState(offered);
  const working = (p) => !!live[p.id] || (!firstRun && !!settings?.providers[p.provider]?.connected);
  const plug = at.part === 'plug' ? going[at.n] : null, out = !inside || at.out, page = !out && ['wait', 'pay'].includes(at.act), stuck = page && refused(url);
  const line = at.part === 'intro' ? INTRO[at.n] : plug ? (stuck ? 'w-google' : { ask: plug.line, wait: out ? plug.wait : at.has ? plug.yes : plug.no, plugged: '', on: plug.on, paint: 'w-paint', pay: 'w-paint', paid: 'w-paid', fail: 'w-fail', later: 'w-later' }[at.act]) : at.part === 'pick' ? 'w-pick' : lastLine(Object.fromEntries(PLUGS.map((p) => [p.id, working(p)])));
  const pull = line === 'w-cord', pick = at.part === 'pick', show = SHOWS.includes(line), auto = (at.part === 'intro' && !pull) || ['on', 'later', 'paid'].includes(at.act), run = useRef(0);
  const plugAt = (n) => (n < going.length ? { part: 'plug', n, act: 'ask' } : { part: 'end' });
  const next = () => { setProblem(''); setUrl(''); setAt((a) => (a.part === 'intro' ? (a.n + 1 < INTRO.length ? { part: 'intro', n: a.n + 1 } : { part: 'pick' }) : a.act === 'on' && broke ? { ...a, act: 'paint' } : plugAt(a.n + 1))); };
  const known = () => setAt({ part: 'pick' });
  const choose = (ids) => { setProblem(''); setGoing(offered.filter((p) => ids.includes(p.id))); setAt({ part: 'plug', n: 0, act: 'ask' }); };
  const lamp = () => { sound('torch'); next(); };

  useEffect(() => { for (const id of Object.keys(WELCOME)) guide.ready(id); }, []);
  const say = () => guide.say(line, '', WELCOME[line]);
  useEffect(() => { if (!ready || !line) return; const t = setTimeout(() => { if (on) say(); }, at.part === 'intro' && !at.n ? 900 : 120); return () => clearTimeout(t); }, [line, ready]);
  // Lines that need no answer lead to the next one, a breath after the last word.
  useEffect(() => { if (!auto || told !== line || guide.key) return; const t = setTimeout(next, 750); return () => clearTimeout(t); }, [told, line, auto, guide.key, broke]);
  useEffect(() => { if (!auto && !pull) return; const k = (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && !e.target.closest?.('button, input, a')) { e.preventDefault(); if (pull) lamp(); else next(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [auto, pull, going, broke]);

  // What the sign-in page inside the app is up to.
  useEffect(() => { const f = ({ detail: d }) => { if (d.what === 'failed') moveOut(); else if (/^https:/.test(d.url)) setUrl(d.url); }; addEventListener('ink-browser', f); return () => removeEventListener('ink-browser', f); }, []);
  const moveOut = () => { api.post('/browser/out').catch((e) => toast(e.message, 'error')); setUrl(''); setAt((a) => ({ ...a, out: true })); };

  // Plugging in is the click: the plug lands first, then the page opens. Dragging the plug in means yes, there is an account.
  const plugIn = (p) => { setLive((l) => ({ ...l, [p.id]: true })); setAt((a) => ({ ...a, act: 'on' })); sound(p.id === 'brain' ? 'wake' : 'flood'); };
  const connect = async (p, key, has = true) => {
    const mine = ++run.current; setProblem(''); setEntry(null);
    const linked = settings?.providers[p.provider]?.connected && !key;
    setAt((a) => ({ ...a, act: 'plugged', has, out: false })); setUrl('');
    // Played again: it is connected already, so nothing opens and what was typed goes nowhere.
    if (firstRun) { await wait(2400); if (run.current === mine) plugIn(p); return; }
    try {
      await wait(1100); if (run.current !== mine) return;
      if (!linked && !key) setAt((a) => ({ ...a, act: 'wait' }));
      if (key) { await api.put(`/providers/${p.provider}`, { key }); await api.post(`/providers/${p.provider}/test`).catch(async (e) => { await api.put(`/providers/${p.provider}`, { key: '' }); throw e; }); }
      else if (!linked) await api.post(`/${p.provider}/signin`, { inside });
      if (run.current !== mine) return;
      loadSettings(); plugIn(p);
      if (p.provider === 'openrouter') api.get('/wallet?fresh=1').then((w) => setBroke(!!w.empty)).catch(() => {});
    } catch (e) { if (run.current !== mine) return; setProblem(e.message); setAt((a) => ({ ...a, act: 'fail' })); }
  };
  const cancel = (p) => { run.current++; api.post(`/${p.provider}/cancel`).catch(() => {}); setAt((a) => ({ ...a, act: 'fail' })); };
  const topUp = async () => { try { setUrl(''); setAt((a) => ({ ...a, act: 'pay', out: false })); await api.post('/openrouter/credits', { inside }); } catch (e) { toast(e.message, 'error'); } };
  // The card shows up as filled on its own.
  useEffect(() => {
    if (at.act !== 'pay') return;
    let gone; const t = setInterval(() => { if (!document.hidden) api.get('/wallet?fresh=1').then((w) => { if (gone || w.empty || w.error || !w.connected) return; setBroke(false); sound('score'); setAt((a) => ({ ...a, act: 'paid' })); }).catch(() => {}); }, 5000);
    return () => { gone = true; clearInterval(t); };
  }, [at.act]);
  const later = () => { setEntry(null); setProblem(''); setAt((a) => ({ ...a, act: 'later' })); };
  useEffect(() => () => { if (run.current) { run.current++; if (!firstRun) for (const p of PLUGS) api.post(`/${p.provider}/cancel`).catch(() => {}); } }, []);

  const done = async (go) => {
    if (busy) return; setBusy(true); guide.stop();
    try { const to = await go?.(); if (!firstRun) { await api.put('/settings', { prefs: { ...settings?.prefs, welcomed: true } }); await loadSettings(); } leave(to || ''); } catch (e) { toast(e.message, 'error'); setBusy(false); }
  };
  const start = () => done(async () => `/s/${(await api.post('/series', { name: 'Untitled series', data: { wizard: {} } })).id}/start`);
  const demo = () => done(async () => `/s/${(list?.find((s) => s.name === SAMPLE) || (await api.post('/series', { sample: true }))).id}/home`);
  const flip = () => { const v = !on; setSounds(v); guide.setAuto(v); if (v) say(); else guide.stop(); };

  const light = live.hands ? 'on' : live.brain ? 'glow' : at.part === 'end' ? 'glow' : at.part === 'intro' && (at.n < 2 || !ready) ? 'dark' : 'torch';
  const plugs = Object.fromEntries(PLUGS.map((p, i) => [p.id, live[p.id] ? 'live' : !offered.includes(p) ? 'up' : at.part === 'intro' ? (at.n >= INTRO.indexOf('w-plugs') ? 'hang' : 'up') : plug === p ? (['wait', 'plugged'].includes(at.act) ? 'in' : at.act === 'later' ? 'hang' : 'ask') : 'hang']));
  const spare = at.part === 'end' && offered.some(working) && offered.find((p) => !working(p));
  const asks = plug && ['ask', 'fail'].includes(at.act), linked = plug && !firstRun && settings?.providers[plug.provider]?.connected, text = line ? WELCOME[line] : '';
  return <div className={`wlc l-${light}${live.brain ? ' has-brain' : ''}${live.hands ? ' has-hands' : ''}${ready ? ' ready' : ''}${show || page || pick ? ' has-tv' : ''}${pull ? ' has-cord' : ''} at-${at.part}`} data-stage="">
    <Stage guide={guide} plugs={plugs} light={light} mood={MOOD[line]} awake={ready} cord={ready && pull} onCord={lamp} onPlug={(id) => connect(PLUGS.find((p) => p.id === id))} />
    {pick && <Tv guide={guide}><Ways ways={WAYS.filter((w) => w.plugs.every((id) => offered.some((p) => p.id === id)))} onPick={choose} /></Tv>}
    {(show || page) && <Tv guide={guide} show={show ? line : ''} page={page} url={url} stuck={stuck} onOut={moveOut} onClose={() => (at.act === 'pay' ? next() : cancel(plug))} />}
    <header className="wl-h"><img src="/logo.svg" width="28" alt="" /><b>Inkframe Studio</b>
      <button className="btn ghost" aria-pressed={on} onClick={flip}>{on ? <Volume2 size={17} /> : <VolumeX size={17} />}{on ? 'Sound on' : 'Sound off'}</button>
      {at.part !== 'end' && <button className="btn ghost" disabled={busy} onClick={() => done()}>Skip</button>}</header>
    <main className="wl-say">
      {ready && text && <Living key={line} text={text} guide={guide} as="h1" className={'wl-line' + (text.length > 80 ? ' long' : '')} onDone={() => setTold(line)} />}
      {ready && auto && <div key={`n${line}`} className="wl-on"><button className="btn ghost wl-next" onClick={next}>Next<ArrowRight size={16} /></button>
        {show && <button className="btn ghost wl-known" onClick={known}>I know this<ChevronsRight size={16} /></button>}</div>}
      {ready && pull && <div className="wl-acts"><button className="btn ghost lg" onClick={lamp}>Pull the string</button></div>}
      {plug && at.act === 'plugged' && <p className="wl-wait"><Spinner />Connecting</p>}
      {plug && at.act === 'wait' && <div className="wl-acts"><p className="wl-wait"><Spinner />{out ? 'Finish in your browser' : 'Finish on my screen'}</p><button className="btn ghost" onClick={() => cancel(plug)}>Cancel</button></div>}
      {plug && at.act === 'paint' && <div className="wl-acts"><button className="btn lg pri wl-go" onClick={topUp}><CreditCard size={19} />Add credit</button><button className="btn ghost lg" onClick={() => { setBroke(false); setAt(plugAt(at.n + 1)); }}>Later</button></div>}
      {plug && at.act === 'pay' && <div className="wl-acts"><p className="wl-wait"><Spinner />{out ? 'Finish in your browser' : 'Finish on my screen'}</p><button className="btn ghost" onClick={next}>Done</button></div>}
      {plug && at.act === 'on' && <p className="wl-wait wl-ok"><Check size={20} strokeWidth={3} />{plug.name} connected</p>}
      {asks && <div className="wl-acts" key={plug.id}>
        {problem && <p className="wl-bad" role="alert">{problem}</p>}
        {entry === null ? <>{linked ? <button className="btn lg pri wl-go" onClick={() => connect(plug)}><Plug size={19} />Plug in {plug.name}</button>
          : <><button className="btn lg pri wl-go" onClick={() => connect(plug)}><Plug size={19} />Yes, plug it in</button><button className="btn lg wl-alt" onClick={() => connect(plug, '', false)}><UserPlus size={18} />No, make me one</button></>}
          {plug.provider === 'openrouter' && <button className="btn lg ghost" onClick={() => setEntry('')}><KeyRound size={17} />I have a key</button>}
          <button className="btn ghost lg" onClick={later}>Not now</button><small>{plug.note}</small></>
          : <form className="wl-key" onSubmit={(e) => { e.preventDefault(); if (entry.trim()) connect(plug, entry.trim()); }}><input className="inp" type="password" autoFocus value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="OpenRouter key" aria-label="OpenRouter key" autoComplete="off" />
            {entry ? <button className="btn lg pri">Plug it in</button> : <a className="btn lg wl-alt" href={firstRun ? undefined : settings?.providers.openrouter.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={14} /></a>}<button type="button" className="btn ghost lg" onClick={() => setEntry(null)}>Back</button></form>}
      </div>}
      {at.part === 'end' && <div className="wl-acts"><button className="btn lg wl-go" autoFocus disabled={busy} onClick={start}>Make my first series<ArrowRight size={19} /></button><button className="btn lg wl-alt" disabled={busy} onClick={demo}>Explore the demo</button>{spare && <button className="btn ghost lg" disabled={busy} onClick={() => choose([spare.id])}><Plug size={17} />Add {spare.name} too</button>}{!!list?.length && <button className="btn ghost lg" disabled={busy} onClick={() => done()}>My series</button>}</div>}
    </main>
  </div>;
}
