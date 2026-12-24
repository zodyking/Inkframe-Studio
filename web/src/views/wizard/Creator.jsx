// The guided character creator: a few questions, one page to agree on, then the character is written and drawn while
// you watch. Leaving keeps the talk; the plain form is one click away on the Characters page.
import './wizard.css';
import './creator.css';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Dices, ImagePlus, RefreshCw, Shirt, UserPlus, Wand2, X } from 'lucide-react';
import { SAID, SHEET_PARTS, WANTS, creatorProgress, saidCues } from '@shared/creator.js';
import { fieldOf } from '@shared/schema.js';
import { undecided } from '@shared/uniforms.js';
import { api, assetUrl } from '../../lib/api.js';
import { play } from '../../lib/foley.js';
import { useGuide } from '../../lib/guide.js';
import { useJobs } from '../../lib/jobs.jsx';
import { useConnected, useStudio } from '../../lib/store.jsx';
import { Brain } from '../../ui/Brain.jsx';
import { Living, spoken } from '../../ui/living/Living.jsx';
import { DressModal } from '../Dress.jsx';
import { hue } from '../Library.jsx';
import { Choices, Composer, Orb, Strings, TINT, Words, money } from './Talk.jsx';
import Portrait from './Portrait.jsx';
import Top from './Top.jsx';
import { useCreator } from './useCreator.js';

const labelOf = (id) => WANTS.find((n) => n.id === id)?.label;

function Sheet({ s, w, off }) {
  const p = s.sheet, [name, setName] = useState(p.name), [age, setAge] = useState(p.age), [price, setPrice] = useState(null), draws = useConnected('image');
  useEffect(() => { setName(p.name); setAge(p.age); }, [p.name, p.age]);
  useEffect(() => { api.get('/sheet-price').then(setPrice).catch(() => {}); }, []);
  const Tag = ({ id, children }) => <span className="cs-tag">{children}<button disabled={off} aria-label={`Leave out ${id}`} title="Leave out" onClick={() => w.edit({ drop: id })}><X size={13} /></button></span>;
  const Pick = ({ k }) => <select className="cs-pick" aria-label={fieldOf('character', k).label} disabled={off} value={p[k]} onChange={(e) => w.edit({ [k]: e.target.value })}>{!p[k] && <option value="" />}{fieldOf('character', k).opts.map((o) => <option key={o}>{o}</option>)}</select>;
  return <section className="wz-plan cs-one" style={{ '--t': TINT[p.role] || '#aeb6b7' }}>
    <input className="wz-title" value={name} disabled={off} aria-label="Name" onChange={(e) => setName(e.target.value)} onBlur={() => (name.trim() && name !== p.name ? w.edit({ name }) : setName(p.name))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    {p.names.length > 0 && <div className="cs-names">or {p.names.map((n) => <button key={n} disabled={off} onClick={() => { play('pop'); w.edit({ name: n }); }}>{n}</button>)}</div>}
    <div className="cs-facts"><Pick k="role" /><Pick k="gender" /><label>Age<input value={age} disabled={off} onChange={(e) => setAge(e.target.value)} onBlur={() => age !== p.age && w.edit({ age })} /></label></div>
    <p className="wz-log">{p.concept}</p>
    <dl className="cs-parts">{SHEET_PARTS.filter(([k]) => p[k]).map(([k, l], i) => <div key={k} style={{ '--i': i }}><dt>{l}</dt><dd>{p[k]}</dd></div>)}</dl>
    {(p.relations.length > 0 || p.affiliation || p.origin) && <div className="cs-tags">{p.relations.map((r) => <Tag key={r.target} id={r.target}>{r.is} of <b>{r.target}</b></Tag>)}{p.affiliation && <Tag id="affiliation"><b>{p.affiliation}</b>{p.rank}</Tag>}{p.origin && <Tag id="origin">from <b>{p.origin}</b></Tag>}</div>}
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
  const lead = now && s.turns[at - 1]?.kind === 'note' ? s.turns[at - 1] : null, past = waiting ? s.turns : s.turns.slice(0, at - (lead ? 1 : 0)), answers = s.turns.filter((t) => t.who === 'me').length, off = !!busy || loading;
  useLayoutEffect(() => {
    const el = scroll.current.querySelector('.wz-now'), low = scroll.current.scrollHeight - scroll.current.clientHeight;
    scroll.current.scrollTo({ top: el ? Math.min(low, el.offsetTop - 40) : low, behavior: past.length > 1 ? 'smooth' : 'auto' });
  }, [s.turns.length, waiting, problem, told]);
  // A photo of somebody, or a drawing, shows how they look: chosen, dropped or pasted at any time before the page is made.
  const photo = async (f) => { if (!PIC.includes(f?.type)) return toast('Use a PNG, JPEG or WebP picture', 'error'); setLoading(true); try { await w.edit({ photo: (await api.upload(sid, f)).id }); play('pop'); } catch (e) { toast(e.message, 'error'); } setLoading(false); };
  const can = !s.enough && !off, drop = can && { onDragOver: (e) => { e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (e) => { e.preventDefault(); setOver(false); photo(e.dataTransfer.files[0]); }, onPaste: (e) => { const f = e.clipboardData.files[0]; if (f) { e.preventDefault(); photo(f); } } };
  return <div className={'wz-talk' + (now?.kind === 'sheet' ? ' planning' : '') + (over ? ' cs-over' : '')} {...drop}>
    <div className="wz-log-s" ref={scroll}><div className="wz-col">
      {past.map((t) => <div key={t.id} className={`wz-past ${t.who}`}>{t.reply && <small>{t.reply}</small>}<Living as="p" said={t.who === 'ai' || !`${t.id}`.startsWith('me-')} quick text={t.text} /></div>)}
      {waiting ? <div className="wz-think" role="status">{busy || !problem ? <><Orb guide={guide} busy onClick={() => {}} /><Strings /><b>{due || busy === 'sheet' || (s.enough && busy) ? 'Getting to know them' : 'Thinking'}</b></> : <><b>{problem.message}</b><button className="btn dark" onClick={w.retry}><RefreshCw size={15} />Try again</button></>}</div>
        : <div className="wz-now" key={now.id}>
          <div className="wz-q"><Orb guide={guide} onClick={again} /><Words text={now.text} cues={lead ? { ...now.cues, reply: lead.cues?.text } : now.cues} above={now.reply || lead?.text} between={now.decides && <span className="wz-need">{labelOf(now.decides)}</span>} guide={guide} onDone={() => setTold(now.id)} /></div>
          {now.kind === 'ask' && told === now.id && <Choices list={now.choices || []} disabled={off} onPick={w.say} />}
          {now.kind === 'sheet' && <Sheet s={s} w={w} off={off} />}
          {problem && <p className="wz-bad" role="alert">{problem.message}</p>}
        </div>}
    </div></div>
    <Composer busy={off} focus={now?.id} ready={!!s.photo && now?.kind === 'ask' && now.decides === 'look'} placeholder={now?.kind === 'sheet' ? 'Change anything' : answers ? 'Your answer' : 'They are'}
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
