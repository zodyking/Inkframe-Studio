// A new series starts as a conversation. The AI asks until it knows enough, shows what the first episode or chapter
// needs, then builds it: world, codex, story, characters, script, storyboard and pictures.
import './wizard.css';
import { useEffect, useRef, useState } from 'react';
import { UNNAMED } from '@shared/wizard.js';
import { useStudio, useConnected } from '../../lib/store.jsx';
import { useGuide } from '../../lib/guide.js';
import { spoken } from '../../ui/living/Living.jsx';
import { guarded } from '../../lib/guard.jsx';
import { api } from '../../lib/api.js';
import { Confirm } from '../../ui/kit.jsx';
import { hue } from '../Library.jsx';
import { useSetup } from './useSetup.js';
import { Hello, Ready, tale } from './Ends.jsx';
import Talk from './Talk.jsx';
import Making from './Making.jsx';
import Page from './Page.jsx';
import Bar from './Bar.jsx';
import Top from './Top.jsx';

const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Wizard() {
  const { series, byType, nav, saveSeries, settings, toast } = useStudio(), guide = useGuide(), w = useSetup(), { s } = w, ai = useConnected('text'), images = useConnected('image');
  const [begun, setBegun] = useState(false), [accepted, setAccepted] = useState(false), [cut, setCut] = useState(false), [shown, setShown] = useState(''), [sure, setSure] = useState(false);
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
  // Ends the setup and takes everything it made with it, pictures and running tasks included.
  const named = series.name !== UNNAMED ? series.name : s?.plan?.title || 'this series';
  const discard = async () => { guide.stop(); try { await guarded('remove', named, (way) => api.del(`/series/${series.id}`, way), true); location.hash = ''; } catch (e) { if (!e.cancelled) toast(e.message, 'error'); } };
  if (!shown) return <div className="wz">{w.problem && <p className="wz-bad">{w.problem.message}</p>}</div>;
  const full = shown === 'hello' || shown === 'ready', p = { w, guide, again };
  return (
    <div className={`wz s-${shown}${w.busy ? ' thinking' : ''}`}>
      <Top title={series.name !== UNNAMED ? series.name : s.plan?.title || 'New series'} guide={guide} speak={speak}>
        {shown !== 'ready' && <><button className="btn ghost" onClick={() => setSure(true)}>Cancel</button><button className="btn ghost" onClick={shown === 'hello' ? skip : leave}>{shown === 'hello' ? 'Skip setup' : 'Finish later'}</button></>}
      </Top>
      {shown === 'hello' ? <Hello guide={guide} ai={ai} begin={() => setBegun(true)} /> : shown === 'ready' ? <Ready guide={guide} again={again} s={s} finish={finish} />
        : <main data-stage="" className={`wz-m c${hue(series.id)}`}>
          {shown === 'build' ? <Making {...p} byType={byType} series={series} leave={leave} accept={() => setAccepted(true)} nav={nav} /> : <Talk {...p} connect={!!settings?.providers.openrouter && !settings.providers.openrouter.connected} />}
          <Page s={s} byType={byType} series={series} active={!s.plan && turn?.kind === 'ask' ? turn.topic : ''} />
        </main>}
      {!full && <Bar s={s} live={w.live} busy={!!w.busy} pictures={s.build ? s.build.pictures : s.price ? s.price.pictures : images} />}
      {sure && <Confirm title={`Delete ${named}?`} body="The setup ends, and everything made so far goes for good." no="Keep going" ok="Delete everything" onOk={discard} onClose={() => setSure(false)} />}
      {cut && <div className="wz-cut" aria-hidden="true"><i /><i /></div>}
    </div>
  );
}
