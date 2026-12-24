// The conversation: what was said, the question of the moment, and the answer.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, BookOpen, Clapperboard, Dices, RefreshCw, Wand2, X } from 'lucide-react';
import { IDEAS, LENGTHS, headcount, needOf } from '@shared/wizard.js';
import { PRESETS } from '@shared/style.js';
import { AutoText } from '../../ui/kit.jsx';
import { Router } from './Ends.jsx';

export const TINT = { Protagonist: '#ffd23f', Deuteragonist: '#f29e38', Antagonist: '#c93d25', Rival: '#1f66cc', Mentor: '#187f49', Ally: '#2aa198' };
const money = (n) => (n < 0.01 ? 'under $0.01' : `about $${n.toFixed(2)}`);

// The brush stroke of the logo, moving with the voice.
export function Orb({ guide, onClick, busy }) {
  const ref = useRef();
  useEffect(() => {
    if (!guide.key) { ref.current?.style.setProperty('--v', 0); return; }
    let f; const step = () => { ref.current?.style.setProperty('--v', guide.level().toFixed(3)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [guide.key, guide]);
  return <button ref={ref} className={'wz-orb' + (guide.key ? ' on' : '') + (busy ? ' busy' : '')} onClick={onClick} title={guide.key ? 'Stop' : 'Say it again'} aria-label={guide.key ? 'Stop the narrator' : 'Say it again'}>
    <svg viewBox="10 10 44 44" aria-hidden="true"><path className="mark-s" d="M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z" /></svg></button>;
}
// Words land one after another, and follow the voice while it reads them.
export function Words({ text, guide, id, as: As = 'h1' }) {
  const ref = useRef(), parts = useMemo(() => { let n = 0; return text.split(' ').map((t) => { const at = n / text.length; n += t.length + 1; return { t, at }; }); }, [text]), on = !!id && guide.key === id;
  useEffect(() => {
    const spans = [...ref.current.children]; if (!on) { spans.forEach((x) => x.classList.remove('wait')); return; }
    let f; const step = () => { const p = guide.at(); spans.forEach((x, i) => x.classList.toggle('wait', parts[i].at > p + 0.02)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [on, guide, parts]);
  return <As className={'wz-line' + (text.length > 110 ? ' long' : '')} ref={ref} aria-label={text}>{parts.map((p, i) => <span key={i} aria-hidden="true" style={{ '--i': i }}>{p.t} </span>)}</As>;
}

export function Composer({ placeholder, onSend, busy, children, focus }) {
  const [v, setV] = useState(''), ref = useRef(), has = !!v.trim();
  useEffect(() => { if (!busy) ref.current?.querySelector('textarea')?.focus({ preventScroll: true }); }, [busy, focus]);
  const send = () => { if (!has || busy) return; onSend(v.trim()); setV(''); };
  return <div className="wz-say" ref={ref}>
    <div className="wz-box"><AutoText className="ta" value={v} onChange={setV} placeholder={placeholder} aria-label={placeholder} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !e.defaultPrevented) { e.preventDefault(); send(); } }} />
      <button className="wz-send" disabled={!has || busy} onClick={send} aria-label="Send"><ArrowUp size={20} strokeWidth={2.6} /></button></div>
    {children && <div className="wz-say-b">{children}</div>}
  </div>;
}

export function Choices({ list, onPick, disabled }) {
  return <div className="wz-choices">{list.map((c, i) => <button key={c} style={{ '--i': i }} disabled={disabled} onClick={() => onPick(c)}>{c}</button>)}</div>;
}

// ---------- Art style and medium ----------
const LINE = { clean: 1.6, painted: 0.8, cel90: 2.6, grit: 3, pastel: 0.9, action: 3.4, water: 1, pop: 3 };
function Swatch({ p }) {
  const [a, b, c, d] = p.swatch, w = LINE[p.id] || 2, wob = ['grit', 'water', 'painted'].includes(p.id);
  return <svg viewBox="0 0 160 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>{wob && <filter id={`wzl-${p.id}`}><feTurbulence baseFrequency=".035" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale={p.id === 'water' ? 9 : 6} /></filter>}</defs>
    <rect width="160" height="96" fill={a} /><g filter={wob ? `url(#wzl-${p.id})` : undefined} stroke={d} strokeWidth={w} strokeLinejoin="round">
      <circle cx="112" cy="36" r="19" fill={b} /><path d="M-8 72l34-30 24 20 30-34 34 38 20-14 36 24v36H-8z" fill={c} /><path d="M-8 84c40-12 120-12 176 0v24H-8z" fill={d} stroke="none" />
      <path d="M46 40c-6 0-9 4-9 9 0 4 2 7 4 8-7 2-11 8-11 18v14h32V75c0-10-4-16-11-18 2-1 4-4 4-8 0-5-3-9-9-9z" fill={p.id === 'grit' || p.id === 'cel90' ? d : b} stroke={d} /></g></svg>;
}
export const Looks = ({ onPick, disabled }) => <div className="wz-looks">{PRESETS.map((p, i) => <button key={p.id} style={{ '--i': i }} disabled={disabled} onClick={() => onPick(p.id, p.name)}><Swatch p={p} /><b>{p.name}</b></button>)}</div>;
export const Media = ({ onPick, disabled }) => <div className="wz-media">
  <button disabled={disabled} onClick={() => onPick('chapter', 'Manga')}><svg viewBox="0 0 120 150" aria-hidden="true"><path d="M6 6h108v44L6 62zM6 72l58-6v44H6zM74 65l40-4v49H74zM6 120h108v24H6z" /></svg><span><BookOpen size={20} /><b>Manga</b>Chapter 1</span></button>
  <button disabled={disabled} onClick={() => onPick('episode', 'Anime')}><svg viewBox="0 0 200 112" aria-hidden="true"><path d="M6 6h188v100H6z" /><path className="go" d="M84 34l40 22-40 22z" /></svg><span><Clapperboard size={20} /><b>Anime</b>Episode 1</span></button>
</div>;

// ---------- The plan ----------
const UNIT = { episode: ['Episode', 'min'], chapter: ['Chapter', 'pages'] };
export function Plan({ s, edit, build, busy, connect }) {
  const { plan } = s, type = s.picks.medium, [title, setTitle] = useState(plan.title), price = s.price, codex = [['groups', plan.groups], ['powers', plan.powers], ['items', plan.items], ['creatures', plan.creatures], ['lore', plan.lore]].flatMap(([part, l]) => l.map((x) => ({ part, name: x.name, note: x.summary, kind: x.kind || x.category })));
  useEffect(() => setTitle(plan.title), [plan.title]);
  const Drop = ({ part, name }) => <button className="wz-x" disabled={busy} aria-label={`Leave out ${name}`} title="Leave out" onClick={() => edit({ drop: { part, name } })}><X size={13} /></button>;
  return <section className="wz-plan">
    <input className="wz-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== plan.title && edit({ title })} aria-label="Series title" />
    <p className="wz-log">{plan.logline}</p>
    <h3>Characters <span>{headcount(plan).map(([r, n]) => <i key={r} style={{ '--t': TINT[r] || '#8f9a9a' }}>{n} {r.toLowerCase()}</i>)}</span></h3>
    <div className="wz-cast">{plan.cast.map((c, i) => <article key={c.name} style={{ '--t': TINT[c.role] || '#8f9a9a', '--i': i }}><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 14c-13 0-21 9-21 22 0 8 3 15 8 20l-1 8c-14 3-25 9-28 22v14h84V86c-3-13-14-19-28-22l-1-8c5-5 8-12 8-20 0-13-8-22-21-22z" /></svg><div><b>{c.name}</b><small>{[c.role, c.age].filter(Boolean).join(', ')}</small><p>{c.concept}</p></div>{plan.cast.length > 1 && <Drop part="cast" name={c.name} />}</article>)}</div>
    {plan.extras.length > 0 && <p className="wz-extras">{plan.extras.join(', ')}</p>}
    <h3>{plan.world.name}</h3>
    <div className="wz-lands">{plan.nations.map((n) => <div key={n.name} style={{ '--t': n.color }}><b>{n.name}</b><small>{n.places.map((p) => p.name).join(', ')}</small></div>)}</div>
    {codex.length > 0 && <div className="wz-codex">{codex.map((x) => <span key={x.part + x.name} title={x.note}><b>{x.name}</b>{x.kind}<Drop part={x.part} name={x.name} /></span>)}</div>}
    <h3>{UNIT[type][0]} 1: {plan.first.title}</h3>
    <ol className="wz-moments">{plan.first.moments.map((m) => <li key={m}>{m}</li>)}</ol>
    <div className="wz-go">
      <div className="seg" role="group" aria-label="Length">{LENGTHS[type].map((n) => <button key={n} className={s.size === n ? 'on' : ''} aria-pressed={s.size === n} disabled={busy} onClick={() => edit({ size: n })}>{n} {UNIT[type][1]}</button>)}</div>
      <span className="wz-cost">{price?.pictures ? <span><b>{price.count} pictures</b>{price.cost != null && `, ${money(price.cost)}`}</span> : <><b>Text only</b>{connect && <Router label="Connect OpenRouter for pictures" />}</>}</span>
      <button className="btn lg pri wz-build" disabled={busy} onClick={build}><Wand2 size={18} />Build it</button>
    </div>
  </section>;
}

// ---------- All of it ----------
export default function Talk({ w, guide, again, connect }) {
  const { s, busy, problem } = w, scroll = useRef();
  const lastAi = s.turns.findLastIndex((t) => t.who === 'ai'), waiting = !!busy || s.turns.at(-1).who === 'me', now = waiting ? null : s.turns[lastAi];
  const lead = now && s.turns[lastAi - 1]?.kind === 'note' ? 1 : 0, past = waiting ? s.turns : s.turns.slice(0, lastAi - lead), reply = now && (now.reply || (lead ? s.turns[lastAi - 1].text : ''));
  const asked = s.turns.filter((t) => t.who === 'me').length, ideas = useMemo(() => [...IDEAS].sort(() => Math.random() - 0.5).slice(0, 3), []);
  const [chosen, setChosen] = useState(false);
  useEffect(() => { if (!busy) setChosen(false); }, [busy]);
  // The newest line stays in view, and a question longer than the window is read from its top.
  useLayoutEffect(() => {
    const el = scroll.current.querySelector('.wz-now'), low = scroll.current.scrollHeight - scroll.current.clientHeight;
    scroll.current.scrollTo({ top: el ? Math.min(low, el.offsetTop - 40) : low, behavior: past.length > 1 ? 'smooth' : 'auto' });
  }, [s.turns.length, waiting, problem]);
  const pick = async (k, v, l) => { setChosen(true); await w.pick(k, v, l); setChosen(false); }, off = !!busy || chosen;
  const open = now?.kind === 'ask';
  return <div className={'wz-talk' + (now?.kind === 'plan' ? ' planning' : '')}>
    <div className="wz-log-s" ref={scroll}><div className="wz-col">
      {past.map((t) => <div key={t.id} className={`wz-past ${t.who}`}>{t.reply && <small>{t.reply}</small>}<p>{t.text}</p></div>)}
      {waiting ? <div className="wz-think" role="status">{busy ? <><Orb guide={guide} busy onClick={() => {}} /><span><i /><i /><i /></span><b>{busy === 'blueprint' ? 'Planning your first story' : 'Thinking'}</b></> : <><b>{problem?.message || 'That answer did not get through'}</b><button className="btn dark" onClick={w.retry}><RefreshCw size={15} />Try again</button></>}</div>
        : <div className="wz-now" key={now.id}>
          <div className="wz-q"><Orb guide={guide} onClick={again} /><div>{reply && <p className="wz-reply">{reply}</p>}{now.decides && <span className="wz-need">{needOf(now.decides)?.label}</span>}<Words text={now.text} guide={guide} id={now.line && `${now.line}`} /></div></div>
          {open && <Choices list={now.choices?.length ? now.choices : ideas} disabled={off} onPick={w.say} />}
          {now.kind === 'look' && <Looks disabled={off} onPick={(v, l) => pick('look', v, l)} />}
          {now.kind === 'medium' && <Media disabled={off} onPick={(v, l) => pick('medium', v, l)} />}
          {now.kind === 'plan' && <Plan s={s} edit={w.edit} build={w.start} busy={off} connect={connect} />}
          {problem && <p className="wz-bad" role="alert">{problem.message}</p>}
        </div>}
    </div></div>
    {now?.kind !== 'medium' && <Composer busy={off} focus={now?.id} placeholder={now?.kind === 'look' ? 'Or describe your own style' : now?.kind === 'plan' ? 'Change anything' : asked ? 'Your answer' : 'My series is about'}
      onSend={(t) => (now?.kind === 'look' ? pick('look', t, t) : now?.kind === 'plan' ? w.change(t) : w.say(t))}>
      {(open || (waiting && !s.enough)) && <><button className="btn ghost" disabled={off} onClick={w.decide}><Dices size={16} />You decide</button>{asked >= 3 && <button className="btn ghost" disabled={off} onClick={w.enough}><Wand2 size={16} />That's enough, plan it</button>}</>}
    </Composer>}
  </div>;
}
