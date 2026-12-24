// The build, watched live: what is being made now, what is done, and the questions it stops for.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, RefreshCw } from 'lucide-react';
import { LINES, phasesOf } from '@shared/wizard.js';
import { frames } from '@shared/director.js';
import { Choices, Composer, usePicks, Orb, Words } from './Talk.jsx';

const many = (n, one, more = `${one}s`) => (n ? `${n} ${n === 1 ? one : more}` : '');
export default function Making({ w, guide, again, byType, series, leave, accept, nav }) {
  const { s, job, busy, problem } = w, b = s.build, n = (t) => (byType[t] || []).length, going = b.state === 'running' || !!busy, ask = b.state === 'waiting' && !busy && s.turns.findLast((t) => t.kind === 'question');
  const unit = [...(byType.chapter || []), ...(byType.episode || [])].find((e) => e.id === b.made?.unit), ready = Object.keys(b.made?.ready || {}).length, shots = unit ? frames(unit) : [];
  const picks = usePicks(ask?.id, ask?.choices);
  const count = {
    world: many(n('location'), 'place'), codex: many(['faction', 'power', 'item', 'creature', 'lore'].reduce((a, t) => a + n(t), 0), 'entry', 'entries'), story: series.data.story ? many((series.data.arcs || []).length, 'arc') : '',
    cast: n('character') ? (b.done.cast ? many(n('character'), 'character') : `${ready} of ${n('character')}`) : '', script: many(unit?.data.script?.scenes?.length, 'scene'), board: many(shots.length, unit?.type === 'chapter' ? 'panel' : 'shot'), art: shots.length && b.pictures ? `${shots.filter((x) => x.f.image).length} of ${shots.length}` : '',
  };
  const list = phasesOf(b), at = list.find((p) => p.id === b.phase) || list.find((p) => !b.done[p.id]);
  // The last few things finished, newest on top.
  const [feed, setFeed] = useState([]), note = job?.note || '', id = useRef(0);
  useEffect(() => { if (note) setFeed((f) => (f[0]?.note === note ? f : [{ note, id: ++id.current }, ...f].slice(0, 5))); }, [note]);
  const left = useMemo(() => list.filter((p) => !b.done[p.id]).map((p) => p.label.toLowerCase()), [b]);
  return <div className="wz-talk wz-making"><div className="wz-log-s"><div className="wz-col">
    {ask ? <div className="wz-now" key={ask.id}><div className="wz-q"><Orb guide={guide} onClick={again} /><Words text={ask.text} cues={ask.cues} above={LINES.question} guide={guide} /></div><Choices picks={picks} /></div>
      : going ? <div className="wz-now" key={at?.id}>
        <div className="wz-q"><Orb guide={guide} busy onClick={again} /><div><Words text={{ world: 'Raising your world', codex: 'Writing the codex', story: 'Telling the whole story', cast: 'Bringing your people to life', script: 'Writing the script', board: unit?.type === 'chapter' ? 'Laying out the pages' : 'Planning every shot', art: 'Drawing it all' }[at?.id] || 'Getting ready'} guide={guide} /></div></div>
        <ul className="wz-feed" aria-live="polite">{feed.map((f, i) => <li key={f.id} style={{ '--i': i }}>{f.note}</li>)}</ul></div>
        : <div className="wz-now" key={b.state}><div className="wz-q"><Orb guide={guide} onClick={again} /><div><Words text={b.state === 'partly' ? `Almost everything is done. Something is missing in ${left.join(' and ')}.` : b.state === 'failed' ? 'I had to stop.' : 'Paused. Everything so far is saved.'} guide={guide} />{(b.error || problem) && <p className="wz-bad" role="alert">{problem?.message || b.error}</p>}</div></div>
          <div className="row wrap wz-acts"><button className="btn lg pri" onClick={w.start}>{b.state === 'paused' ? <Play size={17} /> : <RefreshCw size={16} />}{b.state === 'paused' ? 'Carry on' : 'Try again'}</button>{b.state === 'partly' && <button className="btn lg" onClick={accept}>Go on without it</button>}{b.state === 'failed' && <button className="btn lg" onClick={() => nav('settings')}>Settings</button>}</div></div>}
    {!ask && <ol className="wz-parts">{list.map((p, i) => <li key={p.id} className={b.done[p.id] ? 'done' : p === at && going ? 'on' : ''} style={{ '--i': i }}><i>{b.done[p.id] ? <Check size={15} strokeWidth={3.2} /> : i + 1}</i><b>{p.label}</b><span key={count[p.id]}>{count[p.id]}</span></li>)}</ol>}
  </div></div>
    {ask ? <Composer picks={picks} focus={ask.id} placeholder="Your answer" onSend={w.answer} /> : going && <div className="wz-say wz-say-b"><button className="btn" onClick={leave}>Use the app meanwhile</button><button className="btn ghost" disabled={!job} onClick={w.pause}><Pause size={15} />Pause</button></div>}
  </div>;
}
