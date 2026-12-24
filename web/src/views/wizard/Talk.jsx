// The conversation: what was said, the question of the moment, and the answer.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, BookOpen, Clapperboard, Dices, ImagePlus, RefreshCw, Wand2, X } from 'lucide-react';
import { IDEAS, LENGTHS, headcount, needOf, letterOf } from '@shared/wizard.js';
import { PRESETS } from '@shared/style.js';
import { cuesOf } from '@shared/wizard.js';
import { AutoText } from '../../ui/kit.jsx';
import { Brain } from '../../ui/Brain.jsx';
import { api, assetUrl } from '../../lib/api.js';
import { play } from '../../lib/foley.js';
import { Living } from '../../ui/living/Living.jsx';
import { burst } from '../../ui/living/sparks.js';
import { useStudio } from '../../lib/store.jsx';
import { Router } from './Ends.jsx';

export const TINT = { Protagonist: '#ffd23f', Deuteragonist: '#f29e38', Antagonist: '#c93d25', Rival: '#1f66cc', Mentor: '#187f49', Ally: '#2aa198' };
export const money = (n) => (n < 0.01 ? 'under $0.01' : `about $${n.toFixed(2)}`);

// The narrator's mind, moving with its voice.
export function Orb({ guide, onClick, busy }) {
  const ref = useRef();
  useEffect(() => {
    if (!guide.key) { ref.current?.style.setProperty('--v', 0); return; }
    let f; const step = () => { ref.current?.style.setProperty('--v', guide.level().toFixed(3)); f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [guide.key, guide]);
  const poke = (e) => { if (busy) { play('string', Math.floor(Math.random() * 8)); burst('ink', e.currentTarget.getBoundingClientRect()); } onClick(e); };
  return <button ref={ref} className={'wz-orb' + (guide.key ? ' on' : '') + (busy ? ' racing' : '')} onClick={poke} title={guide.key ? 'Stop' : 'Say it again'} aria-label={guide.key ? 'Stop the narrator' : 'Say it again'}>
    <Brain busy={busy} /></button>;
}
// One line of the narrator. above: what is said right before it, smaller; between: something that lands with the line.
export const Words = ({ text, cues = {}, above, between, guide, as = 'h1', said, onDone }) => <Living as="div" guide={guide} said={said} onDone={onDone} parts={[above && { text: above, cues: cues.reply || cuesOf(above), className: 'wz-reply' }, between && { node: between }, { text, cues: cues.text || cuesOf(text), as, className: 'wz-line' + (text.length > 110 ? ' long' : '') }]} />;

// Something to play with while the AI thinks: strokes that sound like strings.
export const Strings = () => <span className="wz-strings" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((n) => { const hit = (e) => { play('string', n); burst('ink', e.currentTarget.getBoundingClientRect(), 0.4); e.currentTarget.animate([{ transform: 'rotate(24deg) scale(1.7, 1.25)' }, { transform: 'rotate(8deg) scale(.7, 1.1)' }, { transform: 'rotate(24deg)' }], { duration: 420, easing: 'ease-out' }); }; return <i key={n} style={{ '--n': n }} onPointerEnter={hit} onPointerDown={hit} />; })}</span>;

// ready: there is something to send besides the words. above: shown on top of the box.
// picks: the choices taken so far, which go out together with anything written.
export function Composer({ placeholder, onSend, busy, children, focus, ready, above, picks }) {
  const [v, setV] = useState(''), ref = useRef(), on = picks?.on || [], has = !!v.trim() || !!ready || !!on.length;
  useEffect(() => { if (!busy) ref.current?.querySelector('textarea')?.focus({ preventScroll: true }); }, [busy, focus, on.length]);
  const send = () => { if (!has || busy) return; play('send'); burst('ink', ref.current.querySelector('.wz-send').getBoundingClientRect(), 0.8); onSend([...on, v.trim()].filter(Boolean).join('\n')); setV(''); };
  return <div className="wz-say" ref={ref}>{above}
    <div className="wz-box">{on.length > 0 && <span className="wz-took">{on.map((c) => <button key={c} title={c} aria-label={`Leave out ${letterOf(picks.list.indexOf(c))}`} disabled={busy} onClick={() => picks.toggle(c)}>{letterOf(picks.list.indexOf(c))}</button>)}</span>}<AutoText className="ta" value={v} onChange={setV} placeholder={on.length ? 'Add to it, or just send' : placeholder} aria-label={placeholder} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !e.defaultPrevented) { e.preventDefault(); send(); } }} />
      <button className={'wz-send' + (on.length ? ' go' : '')} disabled={!has || busy} onClick={send} aria-label="Send"><ArrowUp size={20} strokeWidth={2.6} /></button></div>
    {children && <div className="wz-say-b">{children}</div>}
  </div>;
}

// The newest line stays in view, also when the window changes size, and a question longer than the window is read from its top.
export function useFollow(scroll, smooth, deps) {
  const go = (behavior) => { const box = scroll.current, el = box?.querySelector('.wz-now'), low = box ? box.scrollHeight - box.clientHeight : 0; box?.scrollTo({ top: el ? Math.min(low, el.offsetTop - 40) : low, behavior }); };
  useLayoutEffect(() => go(smooth ? 'smooth' : 'auto'), deps);
  useEffect(() => { let first = true; const o = new ResizeObserver(() => { if (!first) go('auto'); first = false; }); o.observe(scroll.current); return () => o.disconnect(); }, []);
}
// The choices of one question (id) that are taken, in the order they are shown.
export function usePicks(id, list = []) {
  const [p, set] = useState({ id, on: [] }), on = p.id === id ? list.filter((c) => p.on.includes(c)) : [];
  return { list, on, toggle: (c) => set({ id, on: on.includes(c) ? on.filter((x) => x !== c) : [...on, c] }) };
}
export function Choices({ picks, disabled }) {
  return <div className="wz-choices">{picks.list.map((c, i) => <button key={c} style={{ '--i': i }} disabled={disabled} aria-pressed={picks.on.includes(c)} onClick={(e) => { play('pop'); if (!picks.on.includes(c)) burst('hop', e.currentTarget.getBoundingClientRect(), 0.8); picks.toggle(c); }}><b className="wz-abc">{letterOf(i)}</b><Living as="span" said text={c} /></button>)}</div>;
}

// ---------- Art style and medium ----------
const ART = ['image/png', 'image/jpeg', 'image/webp'];
const LINE = { clean: 1.6, painted: 0.8, cel90: 2.6, grit: 3, pastel: 0.9, action: 3.4, water: 1, pop: 3 };
function Swatch({ p }) {
  const [a, b, c, d] = p.swatch, w = LINE[p.id] || 2, wob = ['grit', 'water', 'painted'].includes(p.id);
  return <svg viewBox="0 0 160 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>{wob && <filter id={`wzl-${p.id}`}><feTurbulence baseFrequency=".035" numOctaves="2" seed="4" /><feDisplacementMap in="SourceGraphic" scale={p.id === 'water' ? 9 : 6} /></filter>}</defs>
    <rect width="160" height="96" fill={a} /><g filter={wob ? `url(#wzl-${p.id})` : undefined} stroke={d} strokeWidth={w} strokeLinejoin="round">
      <circle cx="112" cy="36" r="19" fill={b} /><path d="M-8 72l34-30 24 20 30-34 34 38 20-14 36 24v36H-8z" fill={c} /><path d="M-8 84c40-12 120-12 176 0v24H-8z" fill={d} stroke="none" />
      <path d="M46 40c-6 0-9 4-9 9 0 4 2 7 4 8-7 2-11 8-11 18v14h32V75c0-10-4-16-11-18 2-1 4-4 4-8 0-5-3-9-9-9z" fill={p.id === 'grit' || p.id === 'cel90' ? d : b} stroke={d} /></g></svg>;
}
export const Looks = ({ onPick, onFiles, disabled }) => <div className="wz-looks"><label className="wz-drop"><ImagePlus strokeWidth={2.4} />Upload sample art<input type="file" accept={ART.join()} multiple hidden disabled={disabled} onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} /></label>{PRESETS.map((p, i) => <button key={p.id} style={{ '--i': i }} disabled={disabled} onClick={() => onPick(p.id, p.name)}><Swatch p={p} /><b>{p.name}</b></button>)}</div>;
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
    {plan.recurring?.length > 0 && <div className="wz-codex">{plan.recurring.map((c) => <span key={c.name} title={[c.concept, c.thread].filter(Boolean).join(' ')}><b>{c.name}</b>{c.enters > 1 ? `from ${UNIT[type][0].toLowerCase()} ${c.enters}` : c.role.toLowerCase()}<Drop part="recurring" name={c.name} /></span>)}</div>}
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
  const [chosen, setChosen] = useState(false), [told, setTold] = useState('');
  useEffect(() => { if (!busy) setChosen(false); }, [busy]);
  useFollow(scroll, past.length > 1, [s.turns.length, waiting, problem, told]);
  const pick = async (k, v, l, a) => { setChosen(true); await w.pick(k, v, l, a); setChosen(false); }, off = !!busy || chosen;
  const open = now?.kind === 'ask', look = now?.kind === 'look';
  // Sample art for the look: chosen, dropped anywhere on the talk, or pasted.
  const { sid, toast } = useStudio(), [pics, setPics] = useState([]), picks = usePicks(now?.id, open ? (now.choices?.length ? now.choices : ideas) : []), [over, setOver] = useState(false);
  const files = async (list) => {
    const good = list.filter((f) => ART.includes(f.type)).slice(0, 4 - pics.length); if (!good.length) return toast(pics.length >= 4 ? 'Four pictures are enough' : 'Use a PNG, JPEG or WebP picture', 'error');
    try { for (const f of good) { const a = await api.upload(sid, f); setPics((l) => [...l, a.id].slice(0, 4)); play('pop'); } } catch (e) { toast(e.message, 'error'); }
  };
  const drop = look && !off && { onDragOver: (e) => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (e) => { e.preventDefault(); setOver(false); files([...e.dataTransfer.files]); }, onPaste: (e) => { const l = [...e.clipboardData.files]; if (l.length) { e.preventDefault(); files(l); } } };
  return <div className={'wz-talk' + (now?.kind === 'plan' ? ' planning' : '') + (over ? ' over' : '')} {...drop}>
    <div className="wz-log-s" ref={scroll}><div className="wz-col">
      {past.map((t) => <div key={t.id} className={`wz-past ${t.who}`}>{t.reply && <small>{t.reply}</small>}{t.who === 'me' && `${t.id}`.startsWith('me-') ? <Living as="p" quick text={t.text} /> : <Living as="p" said text={t.text} />}{t.pics && <span className="wz-pics">{t.pics.map((id) => <img key={id} src={assetUrl(id)} alt="" />)}</span>}</div>)}
      {waiting ? <div className="wz-think" role="status">{busy ? <><Orb guide={guide} busy onClick={() => {}} /><Strings /><b>{busy === 'blueprint' ? 'Planning your first story' : busy === 'style' ? 'Studying the look' : 'Thinking'}</b></> : <><b>{problem?.message || 'That answer did not get through'}</b><button className="btn dark" onClick={w.retry}><RefreshCw size={15} />Try again</button></>}</div>
        : <div className="wz-now" key={now.id}>
          <div className="wz-q"><Orb guide={guide} onClick={again} /><Words text={now.text} cues={lead ? { ...now.cues, reply: s.turns[lastAi - 1].cues?.text } : now.cues} above={reply} between={now.decides && <span className="wz-need">{needOf(now.decides)?.label}</span>} guide={guide} onDone={() => setTold(now.id)} /></div>
          {open && told === now.id && <Choices picks={picks} disabled={off} />}
          {now.kind === 'look' && <Looks disabled={off} onFiles={files} onPick={(v, l) => pick('look', v, l)} />}
          {now.kind === 'medium' && <Media disabled={off} onPick={(v, l) => pick('medium', v, l)} />}
          {now.kind === 'plan' && <Plan s={s} edit={w.edit} build={w.start} busy={off} connect={connect} />}
          {problem && <p className="wz-bad" role="alert">{problem.message}</p>}
        </div>}
    </div></div>
    {now?.kind !== 'medium' && <Composer picks={picks} busy={off} focus={now?.id} ready={look && pics.length > 0} above={look && pics.length > 0 && <div className="wz-samples">{pics.map((id) => <span key={id}><img src={assetUrl(id)} alt="Sample art" /><button aria-label="Remove" onClick={() => setPics(pics.filter((x) => x !== id))}><X size={14} /></button></span>)}</div>} placeholder={look ? (pics.length ? 'Say more about the look, or just send' : 'Or describe the look you want') : now?.kind === 'plan' ? 'Change anything' : asked ? 'Your answer' : 'My series is about'}
      onSend={(t) => (look ? pick('look', t, undefined, pics) : now?.kind === 'plan' ? w.change(t) : w.say(t, picks.list))}>
      {(open || (waiting && !s.enough)) && <><button className="btn ghost" disabled={off} onClick={w.decide}><Dices size={16} />You decide</button>{asked >= 3 && <button className="btn ghost" disabled={off} onClick={w.enough}><Wand2 size={16} />That's enough, plan it</button>}</>}
    </Composer>}
  </div>;
}
