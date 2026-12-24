// The guided character creator: a few questions, one page to agree on, then the character is written and drawn while
// you watch. Leaving keeps the talk; the plain form is one click away on the Characters page.
import './wizard.css';
import './creator.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Dices, ImagePlus, RefreshCw, Shirt, UserPlus, Wand2, X } from 'lucide-react';
import { LOOKS, SAID, SHEET_PARTS, WANTS, creatorProgress, saidCues, standIn, uniformsAt } from '@shared/creator.js';
import { allTraits } from '@shared/kin.js';
import { scaleOf, statsFor } from '@shared/stats.js';
import { fieldOf } from '@shared/schema.js';
import { stagesOf } from '@shared/gifts.js';
import { undecided } from '@shared/uniforms.js';
import { api, assetUrl } from '../../lib/api.js';
import { play } from '../../lib/foley.js';
import { useGuide } from '../../lib/guide.js';
import { useJobs } from '../../lib/jobs.jsx';
import { useConnected, useStudio } from '../../lib/store.jsx';
import { Brain } from '../../ui/Brain.jsx';
import { Living, spoken } from '../../ui/living/Living.jsx';
import { Radar } from '../../ui/Radar.jsx';
import { DressModal } from '../Dress.jsx';
import { hue } from '../Library.jsx';
import { Choices, Composer, useFollow, usePicks, Orb, Strings, TINT, Words, money } from './Talk.jsx';
import Portrait from './Portrait.jsx';
import Top from './Top.jsx';
import { useCreator } from './useCreator.js';

const labelOf = (id) => WANTS.find((n) => n.id === id)?.label;

const LOOK_WORDS = Object.fromEntries(LOOKS.map((k) => [k, fieldOf('character', k).label]));
// A line of the page that can be typed over. What the clan fixes comes back by itself.
function Line({ value, label, off, onSave, area, placeholder }) {
  const [v, setV] = useState(value), last = useRef(value), T = area ? 'textarea' : 'input'; last.current = value;
  useEffect(() => setV(value), [value]);
  const save = () => { if (v.trim() === value) return; onSave(v.trim()).then(() => setV(last.current)); };
  return <T className="cs-type" rows={area ? 2 : undefined} value={v} disabled={off} aria-label={label} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && e.currentTarget.blur()} />;
}

function Sheet({ s, w, off }) {
  const { ents, series } = useStudio(), p = s.sheet, [name, setName] = useState(p.name), [age, setAge] = useState(p.age), [price, setPrice] = useState(null), draws = useConnected('image');
  useEffect(() => { setName(p.name); setAge(p.age); }, [p.name, p.age]);
  useEffect(() => { api.get('/sheet-price').then(setPrice).catch(() => {}); }, []);
  const me = useMemo(() => standIn(p, ents), [p, ents]), traits = allTraits(me, ents).filter((t) => !t.off), uniforms = uniformsAt(p, ents), stats = statsFor(me, ents);
  const [held, setHeld] = useState(null), sent = useRef(); useEffect(() => setHeld(null), [p.stats]);
  // Dragging a corner is saved once it rests.
  const rate = (id, v) => { const next = { ...held, [id]: v }; setHeld(next); clearTimeout(sent.current); sent.current = setTimeout(() => w.edit({ stats: next }), 500); };
  const Tag = ({ id, onDrop, children }) => <span className="cs-tag">{children}<button disabled={off} aria-label={`Leave out ${id}`} title="Leave out" onClick={onDrop || (() => w.edit({ drop: id }))}><X size={13} /></button></span>;
  const Pick = ({ k }) => <select className="cs-pick" aria-label={fieldOf('character', k).label} disabled={off} value={p[k]} onChange={(e) => w.edit({ [k]: e.target.value })}>{!p[k] && <option value="" />}{fieldOf('character', k).opts.map((o) => <option key={o}>{o}</option>)}</select>;
  const Drop = ({ id, name: n }) => <button className="cs-off" disabled={off} aria-label={`Leave out ${n}`} title="Leave out" onClick={() => w.edit({ drop: id })}><X size={14} /></button>;
  return <section className="wz-plan cs-one" style={{ '--t': TINT[p.role] || '#aeb6b7' }}>
    <input className="wz-title" value={name} disabled={off} aria-label="Name" onChange={(e) => setName(e.target.value)} onBlur={() => (name.trim() && name !== p.name ? w.edit({ name }) : setName(p.name))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    {p.names.length > 0 && <div className="cs-names">or {p.names.map((n) => <button key={n} disabled={off} onClick={() => { play('pop'); w.edit({ name: n }); }}>{n}</button>)}</div>}
    <div className="cs-facts"><Pick k="role" /><Pick k="gender" /><label>Age<input value={age} disabled={off} onChange={(e) => setAge(e.target.value)} onBlur={() => age !== p.age && w.edit({ age })} /></label></div>
    <p className="wz-log">{p.concept}</p>
    {(p.relations.length > 0 || p.affiliation || p.origin) && <div className="cs-tags">{p.relations.map((r) => <Tag key={r.target} id={r.target}>{r.is} of <b>{r.target}</b></Tag>)}{p.affiliation && <Tag id="affiliation"><b>{p.affiliation}</b>{p.rank}</Tag>}{p.origin && <Tag id="origin">from <b>{p.origin}</b></Tag>}</div>}
    <dl className="cs-parts">{['want', 'flaw', 'past'].filter((k) => p[k]).map((k) => <div key={k}><dt>{SHEET_PARTS.find(([x]) => x === k)[1]}</dt><dd>{p[k]}</dd></div>)}</dl>

    <h3>Looks</h3>
    {traits.length > 0 && <div className="cs-tags">{traits.map((t) => <Tag key={t.id || t.part} id={t.part} onDrop={() => w.edit({ off: t.id })}>{t.colors.map((c) => <i key={c.hex} className="cs-dot" style={{ background: c.hex }} />)}{t.part} <b>{t.from.name}</b></Tag>)}</div>}
    <div className="cs-looks">{LOOKS.map((k) => <label key={k}><span>{LOOK_WORDS[k]}</span><Line value={p[k]} label={LOOK_WORDS[k]} off={off} onSave={(v) => w.edit({ set: { [k]: v } })} /></label>)}
      <label className="wide"><span>You notice</span><Line area value={p.look} label="You notice" off={off} onSave={(v) => w.edit({ set: { look: v } })} /></label>
      <div className={'wide cs-wear' + (uniforms.length && !p.uniform ? ' open' : '')}><span>Wears</span>
        {uniforms.length > 0 && <div className="cs-tags" role="group" aria-label="Wears">{[...uniforms.map((u) => [u.id, u.name]), ['own', 'Their own clothes']].map(([id, l]) => <button key={id} className="cs-opt" aria-pressed={p.uniform === id} disabled={off} onClick={() => { play('pop'); w.edit({ uniform: id }); }}>{l}</button>)}</div>}
        {(!uniforms.length || p.uniform) && <Line area value={p.wear} label="Clothes" placeholder={p.uniform && p.uniform !== 'own' ? 'What is different about theirs' : 'Their clothes'} off={off} onSave={(v) => w.edit({ wear: v })} />}</div></div>

    <h3>Fighting style</h3>
    <Line area value={p.way} label="Fighting style" off={off} onSave={(v) => w.edit({ set: { way: v } })} />
    {p.gifts.map((x) => { const g = ents[x.power], stages = stagesOf(g), put = (patch) => { play('pop'); w.edit({ gift: { power: x.power, ...patch } }); }; return g && <div key={x.power} className="cs-gift"><h3>{x.name}</h3>
      <div className="cs-tags" role="group" aria-label={x.name}>{[['dormant', 'Not awakened'], ['awake', 'Awakened'], ['none', 'Never']].map(([id, l]) => <button key={id} className="cs-opt" aria-pressed={x.state === id} disabled={off} onClick={() => put({ state: id })}>{l}</button>)}</div>
      {x.state === 'awake' && stages.length > 0 && <div className="cs-tags" role="group" aria-label="Stage">{stages.map((y) => <button key={y.name} className="cs-opt" aria-pressed={x.stage === y.name} disabled={off} onClick={() => put({ stage: x.stage === y.name ? '' : y.name })}>{y.name}</button>)}</div>}
      {x.state === 'awake' && <Line value={x.how} label="What awakened it" placeholder="What awakened it" off={off} onSave={(v) => w.edit({ gift: { power: x.power, how: v } })} />}</div>; })}
    {p.abilities.length > 0 && <><h3>Abilities</h3><ul className="cs-cards">{p.abilities.map((x) => <li key={x.name}><b>{x.name}</b>{x.type && <small>{x.type}</small>}<p>{x.description}</p>{x.limits && <em>{x.limits}</em>}<Drop id={`ability:${x.name}`} name={x.name} /></li>)}</ul></>}
    {p.gear.length > 0 && <><h3>Weapons & tools</h3><ul className="cs-cards">{p.gear.map((x) => <li key={x.name}><b>{x.name}</b><small>{x.kind}</small><p>{x.summary}</p><Drop id={`gear:${x.name}`} name={x.name} /></li>)}</ul></>}
    {stats.length > 0 && <><h3>Stats</h3><div className="cs-stats"><Radar label="Stats" values scale={scaleOf(series)} onChange={off ? undefined : rate} axes={stats.map((x) => ({ id: x.id, name: x.name, hint: x.data.meaning, value: held?.[x.id] ?? p.stats[x.id] ?? null }))} /></div></>}
    <div className="wz-go"><span className="wz-cost">{!draws ? <b>Text only</b> : <span><b>Character sheet</b>{price?.each > 0 && `, ${money(price.each)}`}</span>}</span>
      <button className="btn lg pri wz-build" disabled={off} onClick={w.make}><Wand2 size={18} />Bring them to life</button></div>
  </section>;
}

// Written and drawn, watched live, up to the moment they stand there.
function Alive({ w, guide, again, e, drawn }) {
  const { s, job, live, problem } = w, { nav, ents } = useStudio(), { sheetNotes } = useJobs(), [dress, setDress] = useState(false);
  const [feed, setFeed] = useState([]), note = (live && job.note) || '', n = useRef(0);
  useEffect(() => { if (note) setFeed((f) => (f[0]?.note === note ? f : [{ note, id: ++n.current }, ...f].slice(0, 5))); }, [note]);
  const going = live || w.busy === 'make', ask = !going && e && (e.data.outfitAsk || undecided(e, ents));
  const wrong = problem?.message || (!going && (job?.state === 'cancelled' ? 'Stopped. What was written is saved.' : job?.error || job?.result?.error || sheetNotes[s.made] || ''));
  return <div className="wz-talk wz-making"><div className="wz-log-s"><div className="wz-col"><div className="wz-now" key={going ? 'on' : 'met'}>
    <div className="wz-q"><Orb guide={guide} busy={going} onClick={again} /><Words text={going ? SAID['c-making'] : SAID['c-met']} cues={{ text: saidCues(going ? 'c-making' : 'c-met') }} guide={guide} /></div>
    {going ? <ul className="wz-feed" aria-live="polite">{feed.map((f, i) => <li key={f.id} style={{ '--i': i }}>{f.note}</li>)}</ul>
      : <><div className="cs-met"><h2>{e?.name || s.sheet.name}</h2>{e?.data.epithet && <b>{e.data.epithet}</b>}<p>{e?.data.summary || s.sheet.concept}</p></div>
        {wrong && <p className="wz-bad cs-in" role="alert">{wrong}</p>}
        <div className="row wrap wz-acts">
          {ask && <button className="btn lg pri" onClick={() => setDress(true)}><Shirt size={17} />Choose their outfit</button>}
          <button className={'btn lg' + (ask ? '' : ' pri')} onClick={() => nav('characters', s.made)}>Open their page<ArrowRight size={17} /></button>
          {wrong && !ask && !drawn && <button className="btn lg" onClick={w.rewrite}><RefreshCw size={16} />Try again</button>}
          <button className="btn lg" onClick={w.again}><UserPlus size={17} />Make another</button></div></>}
  </div></div></div>
    {going && <div className="wz-say wz-say-b"><button className="btn" onClick={() => nav('characters', s.made)}>Open their page</button></div>}
    {dress && e && <DressModal people={[e]} onClose={() => setDress(false)} />}
  </div>;
}

const PIC = ['image/png', 'image/jpeg', 'image/webp'];
function Talk({ w, guide, again }) {
  const { s, busy, problem } = w, { sid, toast } = useStudio(), scroll = useRef(), file = useRef(), [told, setTold] = useState(''), [over, setOver] = useState(false), [loading, setLoading] = useState(false);
  const at = s.turns.findLastIndex((t) => t.who === 'ai'), due = s.enough && !s.sheet, waiting = !!busy || due || s.turns.at(-1).who === 'me', now = waiting ? null : s.turns[at];
  const lead = now && s.turns[at - 1]?.kind === 'note' ? s.turns[at - 1] : null, past = waiting ? s.turns : s.turns.slice(0, at - (lead ? 1 : 0)), answers = s.turns.filter((t) => t.who === 'me').length, off = !!busy || loading, picks = usePicks(now?.id, now?.kind === 'ask' ? now.choices : []);
  useFollow(scroll, past.length > 1, [s.turns.length, waiting, problem, told]);
  // A photo of somebody, or a drawing, shows how they look: chosen, dropped or pasted at any time before the page is made.
  const photo = async (f) => { if (!PIC.includes(f?.type)) return toast('Use a PNG, JPEG or WebP picture', 'error'); setLoading(true); try { await w.edit({ photo: (await api.upload(sid, f)).id }); play('pop'); } catch (e) { toast(e.message, 'error'); } setLoading(false); };
  const can = !s.enough && !off, drop = can && { onDragOver: (e) => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (e) => { e.preventDefault(); setOver(false); photo(e.dataTransfer.files[0]); }, onPaste: (e) => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); photo(f); } } };
  return <div className={'wz-talk' + (now?.kind === 'sheet' ? ' planning' : '') + (over ? ' cs-over' : '')} {...drop}>
    <div className="wz-log-s" ref={scroll}><div className="wz-col">
      {past.map((t) => <div key={t.id} className={`wz-past ${t.who}`}>{t.reply && <small>{t.reply}</small>}<Living as="p" said={t.who === 'ai' || !`${t.id}`.startsWith('me-')} quick text={t.text} /></div>)}
      {waiting ? <div className="wz-think" role="status">{busy || !problem ? <><Orb guide={guide} busy onClick={() => {}} /><Strings /><b>{due || busy === 'sheet' || (s.enough && busy) ? 'Getting to know them' : 'Thinking'}</b></> : <><b>{problem.message}</b><button className="btn dark" onClick={w.retry}><RefreshCw size={15} />Try again</button></>}</div>
        : <div className="wz-now" key={now.id}>
          <div className="wz-q"><Orb guide={guide} onClick={again} /><Words text={now.text} cues={lead ? { ...now.cues, reply: lead.cues?.text } : now.cues} above={now.reply || lead?.text} between={now.decides && <span className="wz-need">{labelOf(now.decides)}</span>} guide={guide} onDone={() => setTold(now.id)} /></div>
          {now.kind === 'ask' && told === now.id && <Choices picks={picks} disabled={off} />}
          {now.kind === 'sheet' && <Sheet s={s} w={w} off={off} />}
          {problem && <p className="wz-bad" role="alert">{problem.message}</p>}
        </div>}
    </div></div>
    <Composer picks={picks} busy={off} focus={now?.id} ready={!!s.photo && now?.kind === 'ask' && now.decides === 'look'} placeholder={now?.kind === 'sheet' ? 'Change anything' : answers ? 'Your answer' : 'They are'}
      above={s.photo && !s.enough && <div className="wz-samples"><span><img src={assetUrl(s.photo)} alt="How they look" /><button aria-label="Remove" disabled={off} onClick={() => w.edit({ photo: '' })}><X size={14} /></button></span></div>}
      onSend={(t) => (now?.kind === 'sheet' ? w.change(t) : w.say(t))}>
      {!s.enough && <><button className="btn ghost" disabled={off} onClick={w.decide}><Dices size={16} />You decide</button>
        {!s.photo && <button className="btn ghost" disabled={off} onClick={() => file.current.click()}><ImagePlus size={16} />Add a photo</button>}
        {answers >= 1 && <button className="btn ghost" disabled={off} onClick={w.enough}><Wand2 size={16} />That's enough, show me</button>}
        <input ref={file} type="file" accept={PIC.join()} hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) photo(f); }} /></>}
    </Composer>
  </div>;
}

export default function Creator() {
  const { sid, nav, ents } = useStudio(), guide = useGuide(), w = useCreator(), { s } = w, e = s?.made ? ents[s.made] : null, making = !!s?.made, going = making && (w.live || w.busy === 'make');
  const turn = s?.turns.findLast((t) => t.who === 'ai'), lead = s && s.turns.at(-2)?.kind === 'note' ? s.turns.at(-2).text : '';
  // Whatever is on screen is said once.
  const line = !s ? null : making ? (going ? ['c-making'] : ['c-met']) : w.busy || (s.enough && !s.sheet) || s.turns.at(-1).who === 'me' ? null : turn.line ? [turn.line] : ['', spoken(turn.reply || lead, turn.text)];
  const key = !line ? '' : making ? line[0] : turn.id, said = useRef('');
  const speak = () => line && (line[0] ? guide.say(line[0], '', SAID[line[0]]) : guide.read(line[1]));
  // Coming back to somebody already made is quiet.
  const seen = useRef(false); if (s && !making) seen.current = true; if (going) seen.current = true;
  useEffect(() => { if (!key || said.current === key) return; said.current = key; if (guide.auto && seen.current) speak(); }, [key]);
  useEffect(() => { guide.warm?.(); for (const id of Object.keys(SAID)) guide.ready(id); }, []);
  const p = creatorProgress(s, w.part), done = WANTS.filter((n) => s?.settled?.[n.id]).length;
  if (!s) return <div className="wz">{w.problem && <p className="wz-bad">{w.problem.message}</p>}</div>;
  const again = () => (guide.key ? guide.stop() : speak()), views = e?.data.views || [], drawn = views.find((v) => v?.asset && v.slot === 'Front') || views.find((v) => v?.asset && !['Sheet', 'Expressions'].includes(v.slot));
  return <div className={'wz cs-page' + (w.busy || going ? ' thinking' : '')}>
    <Top title={e?.name || s.sheet?.name || 'New character'} guide={guide} speak={speak}><button className="btn ghost" onClick={() => { guide.stop(); nav('characters'); }}>{making ? 'Close' : 'Finish later'}</button></Top>
    <main data-stage="" className={`wz-m c${hue(sid)}`}>
      {making ? <Alive w={w} guide={guide} again={again} e={e} drawn={drawn} /> : <Talk w={w} guide={guide} again={again} />}
      <Portrait s={s} active={turn?.kind === 'ask' && !w.busy ? turn.decides || turn.topic : ''} front={drawn?.asset} going={going} />
    </main>
    <footer className="wzb"><span className="wzb-brain"><Brain fill={p} busy={!!w.busy || going} /></span>
      <b className="wzb-n" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} aria-label="Character">{Math.round(p * 100)}<small>%</small></b>
      <ol>{[['talk', 'Talk', s.enough || making, `${done} of ${WANTS.length}`], ['sheet', 'Look them over', making], ['write', 'Written and drawn', making && !going]].map(([id, l, ok, n], i, all) => <li key={id} className={ok ? 'done' : !i || all[i - 1][2] ? 'on' : ''}>{ok && <Check size={14} strokeWidth={3.4} />}{l}{n && !ok && ` ${n}`}</li>)}</ol></footer>
  </div>;
}
