// A new series starts as a conversation. The AI asks until it knows enough, shows what the first episode or chapter
// needs, then builds it: world, codex, story, characters, script, storyboard and pictures.
import './wizard.css';
import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Volume2, VolumeX } from 'lucide-react';
import { UNNAMED } from '@shared/wizard.js';
import { useStudio, useConnected } from '../../lib/store.jsx';
import { useGuide } from '../../lib/guide.js';
import { useSounds } from '../../lib/foley.js';
import { spoken } from '../../ui/living/Living.jsx';
import { ThemeToggle } from '../../ui/kit.jsx';
import { hue } from '../Library.jsx';
import { useSetup } from './useSetup.js';
import { Hello, Ready, tale } from './Ends.jsx';
import Talk from './Talk.jsx';
import Making from './Making.jsx';
import Page from './Page.jsx';
import Bar from './Bar.jsx';

const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Wizard() {
  const { series, byType, nav, saveSeries, settings } = useStudio(), guide = useGuide(), w = useSetup(), { s } = w, ai = useConnected('text'), [sounds, setSounds] = useSounds(), images = useConnected('image');
  const [begun, setBegun] = useState(false), [accepted, setAccepted] = useState(false), [cut, setCut] = useState(false), [shown, setShown] = useState('');
  const started = !!s && s.turns.length > 1;
  const want = !s ? '' : s.build ? (s.build.state === 'done' || (accepted && s.build.state === 'partly') ? 'ready' : 'build') : started || begun ? 'talk' : 'hello';
  // A brush stroke wipes from one part to the next.
  useEffect(() => {
    if (!want || want === shown) return;
    if (!shown || quiet) return setShown(want);
    setCut(true); const a = setTimeout(() => setShown(want), 320), b = setTimeout(() => setCut(false), 760); return () => { clearTimeout(a); clearTimeout(b); setCut(false); };
  }, [want]);

  // Whatever is on screen is said once: recorded lines always, the AI's own words when the narrator is set up.
  const turn = s?.turns.findLast((t) => t.who === 'ai'), quietly = w.busy || !turn;
  const line = shown === 'hello' ? ['hello'] : shown === 'ready' ? ['ready', tale(s).text, true] : shown === 'build' ? (s.build.state === 'waiting' ? ['question', turn.text] : ['build']) : shown === 'talk' && !quietly ? (turn.line ? [turn.line] : ['', spoken(turn.reply, turn.text)]) : null;
  const key = !line ? '' : `${shown}:${shown === 'talk' || line[0] === 'question' ? turn.id : ''}`, said = useRef('');
  const speak = () => line && (line[0] ? guide.say(line[0], line[1], undefined, line[2]) : guide.read(line[1]));
  useEffect(() => { if (!key || said.current === key) return; const first = !said.current; said.current = key; if (guide.auto && !(first && shown === 'build')) speak(); }, [key]);
  useEffect(() => { guide.warm?.(); for (const id of ['hello', 'premise', 'look', 'medium', 'plan', 'build', 'question', 'ready']) guide.ready(id); }, []);
  const again = () => (guide.key ? guide.stop() : speak());

  const finish = () => { guide.stop(); saveSeries({ data: { wizard: { done: true } } }); };
  const leave = () => { guide.stop(); nav('home'); };
  const skip = () => { finish(); nav('story', 'premise'); };
  if (!shown) return <div className="wz">{w.problem && <p className="wz-bad">{w.problem.message}</p>}</div>;
  const full = shown === 'hello' || shown === 'ready', p = { w, guide, again };
  return (
    <div className={`wz s-${shown}${w.busy ? ' thinking' : ''}`}>
      <header className="wz-h">
        <img src="/logo.svg" width="28" alt="" /><b className="ell">{series.name !== UNNAMED ? series.name : s.plan?.title || 'New series'}</b><span className="sp" />
        <button className="btn ghost" aria-pressed={guide.auto} onClick={() => { const on = !guide.auto; guide.setAuto(on); if (on) speak(); else guide.stop(); }}>{guide.auto ? <Volume2 size={17} /> : <VolumeX size={17} />}{guide.auto ? 'Voice on' : 'Voice off'}</button>
        <button className="btn ghost" aria-pressed={sounds} onClick={() => setSounds(!sounds)}>{sounds ? <Bell size={16} /> : <BellOff size={16} />}{sounds ? 'Effects on' : 'Effects off'}</button>
        <ThemeToggle />
        {shown !== 'ready' && <button className="btn ghost" onClick={shown === 'hello' ? skip : leave}>{shown === 'hello' ? 'Skip setup' : 'Finish later'}</button>}
      </header>
      {shown === 'hello' ? <Hello guide={guide} ai={ai} begin={() => setBegun(true)} /> : shown === 'ready' ? <Ready guide={guide} again={again} s={s} finish={finish} />
        : <main data-stage="" className={`wz-m c${hue(series.id)}`}>
          {shown === 'build' ? <Making {...p} byType={byType} series={series} leave={leave} accept={() => setAccepted(true)} nav={nav} /> : <Talk {...p} connect={!!settings?.providers.openrouter && !settings.providers.openrouter.connected} />}
          <Page s={s} byType={byType} series={series} active={!s.plan && turn?.kind === 'ask' ? turn.topic : ''} />
        </main>}
      {!full && <Bar s={s} live={w.live} busy={!!w.busy} pictures={s.build ? s.build.pictures : s.price ? s.price.pictures : images} />}
      {cut && <div className="wz-cut" aria-hidden="true"><i /><i /></div>}
    </div>
  );
}
