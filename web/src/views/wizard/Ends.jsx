// The first and the last page of the wizard.
import { useState } from 'react';
import { ArrowRight, BookOpen, Clapperboard, Compass, ExternalLink, LogIn, Users, Wand2 } from 'lucide-react';
import { LINES, UNNAMED, recapOf } from '@shared/wizard.js';
import { cutout } from '@shared/workflow.js';
import { useConnected, useStudio } from '../../lib/store.jsx';
import { api } from '../../lib/api.js';
import { useNarrator } from '../../lib/narrator.js';
import { Spinner, useAsync } from '../../ui/kit.jsx';
import { BookTitle, useTitleArt } from '../../ui/TitleArt.jsx';
import { Mark, Troupe, hue } from '../Library.jsx';
import { Setup } from '../voice/Takes.jsx';
import { Orb, Words } from './Talk.jsx';

export function Router({ label = 'Use OpenRouter', then }) {
  const st = useStudio(), p = st.settings?.providers.openrouter, [open, setOpen] = useState(false), [key, setKey] = useState(''), [busy, run] = useAsync();
  const save = () => run(async () => { await api.put('/providers/openrouter', { key }); await api.post('/providers/openrouter/test').catch(async (e) => { await api.put('/providers/openrouter', { key: '' }); throw e; }); setKey(''); await st.loadSettings(); then?.(); }, 'OpenRouter connected');
  const signIn = () => run(async () => { await api.post('/openrouter/signin'); await st.loadSettings(); then?.(); }, 'OpenRouter connected');
  if (!p) return null;
  return open ? <span className="wz-key"><input className="inp" type="password" autoFocus value={key} onChange={(e) => setKey(e.target.value)} placeholder="OpenRouter key" aria-label="OpenRouter key" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (key) save(); } }} />{key ? <button className="btn" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Connect'}</button> : <a className="btn" href={p.key} target="_blank" rel="noreferrer">Get key<ExternalLink size={13} /></a>}</span> : <><button className="btn" disabled={busy} onClick={signIn}>{busy && <Spinner />}{label}</button><button className="btn ghost" disabled={busy} onClick={() => setOpen(true)}>I have a key</button></>;
}

export function Hello({ guide, begin, ai }) {
  const st = useStudio(), { settings, series } = st, voice = useNarrator(), [busy, run] = useAsync();
  const signIn = () => run(async () => { await api.post('/chatgpt/signin'); await st.loadSettings(); }, 'Signed in to ChatGPT'), gpt = settings?.providers.chatgpt && settings.chatgpt?.status !== 'unavailable', speak = voice?.supported && !voice.ready;
  return <div className={`wz-hello c${hue(series.id)}`}>
    <div className="rays" /><Mark />
    <div className="wz-hello-t" data-stage=""><Orb guide={guide} onClick={() => (guide.key ? guide.stop() : guide.say('hello'))} /><Words text={LINES.hello} guide={guide} />
      {ai && <button className="btn lg dark wz-start" autoFocus onClick={begin}>Let's begin<ArrowRight size={18} /></button>}
      {settings && (!ai || speak) && <div className="wz-kit">
        {!ai && <div><b>Your AI</b><span className="row wrap">{gpt && <button className="btn" disabled={busy} onClick={signIn}>{busy ? <Spinner /> : <LogIn size={15} />}Sign in with ChatGPT</button>}<Router /></span></div>}
        {speak && <div><b>Your narrator</b><Setup state={voice} /></div>}
      </div>}
    </div>
  </div>;
}

// The finished story as the narrator tells it.
export const tale = (s) => s.build?.recap || { text: recapOf(s.plan), cues: [] };
export function Ready({ guide, again, s, finish }) {
  const { series, byType, nav } = useStudio(), n = (t) => (byType[t] || []).length, type = s.picks.medium, id = s.build.made.unit, cast = (byType.character || []).map(cutout).filter(Boolean).slice(0, 3), name = series.name === UNNAMED ? '' : series.name;
  const made = [[n('character'), 'character'], [n('location'), 'place'], [['faction', 'power', 'item', 'creature', 'lore'].reduce((a, t) => a + n(t), 0), 'codex entry', 'codex entries']].filter(([k]) => k).map(([k, l, m]) => [k, k === 1 ? l : m || `${l}s`]);
  const title = useTitleArt(), can = useConnected('image');
  const go = (...to) => { finish(); nav(...to); };
  return <div className={`wz-ready c${hue(series.id)}`}>
    <div className="rays" /><div className="wz-confetti" aria-hidden="true">{Array.from({ length: 26 }, (_, i) => <i key={i} style={{ '--i': i, '--x': (i * 37) % 100, '--r': (i * 73) % 360 }} />)}</div>
    <div className="wz-ready-v"><div className={`vol wz-vol big c${hue(series.id)}`}><span className="book"><span className="book-f"><BookTitle series={series} name={name || 'Your series'} />{cast.length ? <Troupe ids={cast} /> : <Mark />}<small>{(series.data.genre || []).slice(0, 2).join(' · ')}</small><em>1</em></span></span></div>{can && name && <button className="btn wz-redraw" disabled={!!title.busy} onClick={title.draw}>{title.busy ? <Spinner /> : <Wand2 size={15} />}{title.busy ? 'Drawing title' : title.art ? 'Redraw title' : 'Draw title'}</button>}</div>
    <div className="wz-ready-t"><h2>{name || 'Your series'}</h2>
      <dl>{made.map(([k, l]) => <div key={l}><dt>{k}</dt><dd>{l}</dd></div>)}</dl>
      <div className="wz-ready-s" data-stage=""><Orb guide={guide} onClick={again} /><Words as="p" text={tale(s).text} cues={{ text: tale(s).cues }} above={LINES.ready} guide={guide} /></div>
      <div className="wz-doors"><button className="first" onClick={() => go(type === 'chapter' ? 'manga' : 'anime', id)}>{type === 'chapter' ? <BookOpen size={24} /> : <Clapperboard size={24} />}<b>{type === 'chapter' ? 'Chapter 1' : 'Episode 1'}</b></button><button onClick={() => go('characters')}><Users size={24} /><b>Characters</b></button><button onClick={() => go('world')}><Compass size={24} /><b>World</b></button></div></div>
  </div>;
}
