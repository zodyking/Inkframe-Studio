import { useState } from 'react';
import './checks.css';
import { ArrowRight, ChevronDown, CircleDashed, EyeOff, RefreshCw, Route, ShieldCheck, Sparkles, TriangleAlert, Unlink, Wrench } from 'lucide-react';
import { BROKEN, GROUPS } from '@shared/audit.js';
import { labelOf, spoken } from '@shared/ripple.js';
import { editName } from '@shared/breaks.js';
import { TYPES } from '@shared/schema.js';
import { useStudio } from '../lib/store.jsx';
import { useChecks } from '../lib/checks.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { spotlight } from '../lib/spot.js';
import { api, assetUrl } from '../lib/api.js';
import { JobBar } from '../ui/Tasks.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';

const ICON = { wrong: TriangleAlert, missing: CircleDashed, plot: Route, change: Unlink };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const cents = (c) => (c < 0.01 ? 'under $0.01' : `$${c.toFixed(2)}`);

// One flag with what can be done about it. bare: on the record's own page, where its picture says nothing new.
function Flag({ f, bare, off }) {
  const { nav, ents, sid, toast } = useStudio();
  const { fix, ignore, ai, mend } = useChecks(), jobs = useJobs();
  const e = ents[f.about], Icon = ICON[f.group], pic = !bare && e && portraitOf(e), live = f.fill && jobs.find('profile', f.about);
  const fill = () => api.post(`/series/${sid}/jobs`, { kind: 'profile', args: { id: e.id, concept: e.data.concept || '' } }).catch((x) => toast(x.message, 'error'));
  const show = () => { nav(f.go.view, f.go.id, f.go.sub); if (f.at) { mend(f); spotlight(f.at.quote); } };
  return (
    <li className={`flag g-${f.group} w${f.weight}`}>
      {!bare && <span className="flag-pic">{pic ? <img src={assetUrl(pic)} alt="" /> : e ? <TypeIcon type={e.type} size={18} /> : <Icon size={18} />}</span>}
      <Icon className="flag-i" size={16} />
      <div className="flag-t">{f.where && <small>{f.where}</small>}<b>{f.text}</b>{f.detail && <span>{f.detail}</span>}
        {f.at && (f.fix ? <p className="flag-fix"><del>{f.fix.from}</del> <ins>{f.fix.to}</ins></p> : f.at.quote && <p className="flag-fix"><q>{f.at.quote}</q></p>)}</div>
      <div className="flag-a">
        {off ? <button className="btn sm" onClick={() => ignore(f, true)}>Restore</button> : <>
          {live ? <JobBar job={live} /> : f.fill && ai && <button className="btn sm ai-btn" onClick={fill}><Sparkles size={14} />Fill blanks</button>}
          {f.fix && <button className="btn sm" onClick={() => fix(f)}><Wrench size={14} />{f.fix.label}</button>}
          <button className="btn sm" onClick={show}>Open<ArrowRight size={14} /></button>
          <button className="btn sm icon ghost" onClick={() => ignore(f)} title={f.change ? 'Keep as written' : 'Ignore'} aria-label={f.change ? 'Keep as written' : 'Ignore'}><EyeOff size={15} /></button>
        </>}
      </div>
    </li>
  );
}

// One edit and every place it broke.
function Edit({ c }) {
  const { ents } = useStudio(), { fix, keep } = useChecks(), [all, setAll] = useState(false), [more, setMore] = useState(false);
  const e = ents[c.about], pic = e && portraitOf(e), ready = c.places.filter((f) => f.fix), diff = more ? c.diff : c.diff.slice(0, 3), shown = all ? c.places : c.places.slice(0, 8);
  const name = editName(c, ents), n = c.places.length, m = c.look.length, [look, setLook] = useState(false);
  const words = (l) => { const x = more ? l : l.slice(0, 2); return x.map((s) => spoken(s, ents)).join(' ') + (l.length > x.length ? ' …' : ''); };
  return (
    <section className={'edit g-change' + (n ? '' : ' soft')}>
      <header>
        <span className="flag-pic">{pic ? <img src={assetUrl(pic)} alt="" /> : <TypeIcon type={e?.type || 'story'} size={18} />}</span>
        <div className="edit-t"><h2>{c.isNew ? `You added ${name}` : `You changed ${name}`}</h2><span>{n ? `Breaks ${n} place${n > 1 ? 's' : ''}` : `${m} place${m > 1 ? 's' : ''} to look at`}{c.left > 0 ? `, ${c.left} less likely ones not read` : ''}</span></div>
        {ready.length > 1 && <button className="btn pri" onClick={() => fix(ready)}><Wrench size={15} />Fix {ready.length === c.places.length ? 'all' : ''} {ready.length}</button>}
        <button className="btn" onClick={() => keep([...c.places, ...c.look])}><EyeOff size={15} />Keep as written</button>
      </header>
      <dl className="edit-d">{diff.map((d) => <div key={d.k}><dt>{labelOf(e?.type || 'series', d.k)}</dt><dd>{d.was.length > 0 && <del>{words(d.was)}</del>} {d.now.length > 0 && <ins>{words(d.now)}</ins>}</dd></div>)}
        {(c.diff.length > 3 || c.diff.some((d) => d.was.length > 2 || d.now.length > 2)) && <button className="btn sm ghost" onClick={() => setMore(!more)}>{more ? 'Less' : 'Whole change'}</button>}</dl>
      {n > 0 && <ul className="flags">{shown.map((f) => <Flag key={f.id} f={f} />)}</ul>}
      {c.places.length > shown.length && <button className="btn sm chk-more" onClick={() => setAll(true)}>Show all {c.places.length}</button>}
      {m > 0 && <div className="edit-m">{n > 0 && <button className="btn ghost sm" aria-expanded={look} onClick={() => setLook(!look)}><ChevronDown size={15} style={{ transform: look ? 'none' : 'rotate(-90deg)' }} />{m} more to look at</button>}
        {(look || !n) && <ul className="flags">{c.look.slice(0, 20).map((f) => <Flag key={f.id} f={f} />)}</ul>}</div>}
    </section>
  );
}

const FEW = 30;
export default function Checks() {
  const { nav } = useStudio(), C = useChecks();
  const [tab, setTab] = useState('all'), [all, setAll] = useState(false), [old, setOld] = useState(false);
  const count = (g) => C.open.filter((f) => f.group === g).length;
  const list = C.open.filter((f) => f.group !== 'change' && (tab === 'all' || f.group === tab)), shown = all ? list : list.slice(0, FEW);
  const broken = count('change'), cards = tab === 'all' || tab === 'change' ? C.edits : [], tiles = broken ? [BROKEN, ...GROUPS] : GROUPS;
  const pick = (t) => { setTab(t); setAll(false); };
  return (
    <div className="page checks">
      <div className="page-h"><h1>Checks</h1><span className="sp" />
        {C.ai && <label className="chk-auto"><input type="checkbox" checked={C.auto} onChange={(e) => C.setAuto(e.target.checked)} />Check as I work</label>}
        {C.job ? <JobBar job={C.job} /> : C.ai ? <button className={'btn' + (C.due ? ' pri' : '')} onClick={() => C.check(C.due ? {} : { all: true })}><RefreshCw size={15} />{C.due ? `Check ${C.due} change${C.due === 1 ? '' : 's'}` : 'Check everything again'}</button>
          : <button className="btn" onClick={() => nav('settings')}><Sparkles size={15} />Connect AI</button>}
      </div>
      <div className={'chk-sum' + (broken ? ' four' : '')}>
        {tiles.map((g) => { const Icon = ICON[g.id], n = count(g.id); return <button key={g.id} className={`chk-n g-${g.id}` + (tab === g.id ? ' on' : '')} aria-pressed={tab === g.id} onClick={() => pick(tab === g.id ? 'all' : g.id)}><Icon size={20} /><b>{n}</b><span>{g.label}</span></button>; })}
      </div>
      <div className="chk-bar small mute">{C.error ? <span className="err">{C.error}</span> : C.at ? <span>AI checked {ago(C.at)}{C.cost ? ` for ${cents(C.cost)}` : ''}</span> : null}</div>
      {cards.map((c) => <Edit key={c.about} c={c} />)}
      {shown.length ? <ul className="flags">{shown.map((f) => <Flag key={f.id} f={f} />)}</ul>
        : !cards.length && <div className="empty"><div className="ico"><ShieldCheck size={30} /></div><h3>{tab === 'all' ? 'Nothing to fix' : 'All clear here'}</h3></div>}
      {list.length > shown.length && <button className="btn chk-more" onClick={() => setAll(true)}>Show all {list.length}</button>}
      {C.ignored.length > 0 && <section className="chk-old"><button className="btn ghost sm" aria-expanded={old} onClick={() => setOld(!old)}><ChevronDown size={15} style={{ transform: old ? 'none' : 'rotate(-90deg)' }} />{C.ignored.length} ignored</button>
        {old && <ul className="flags">{C.ignored.map((f) => <Flag key={f.id} f={f} off />)}</ul>}</section>}
    </div>
  );
}

// On a record's own page. A character's blanks already have their own strip there.
export function RecordChecks({ e }) {
  const { of, edits } = useChecks(), { nav } = useStudio(), list = of(e.id).filter((f) => !(e.type === 'character' && f.group === 'missing')), mine = edits.find((c) => c.about === e.id && c.places.length);
  return TYPES[e.type] && (list.length > 0 || mine) ? <>{mine && <EditStrip c={mine} text={mine.isNew ? `Adding ${e.name} breaks` : 'Your edit here breaks'} go={() => nav('checks')} />}{list.length > 0 && <ul className="flags on-rec">{list.map((f) => <Flag key={f.id} f={f} bare />)}</ul>}</> : null;
}

const EditStrip = ({ c, text, go }) => <button className="chk-strip hot" onClick={go}><Unlink size={17} /><b>{text} {c.places.length} place{c.places.length > 1 ? 's' : ''}</b><span>{c.places.map((f) => f.where).slice(0, 3).join(' · ')}</span><ArrowRight size={15} /></button>;

// On the home page: what edits broke first, else how much there is and the most pressing one.
export function ChecksStrip() {
  const { nav } = useStudio(), { open, edits } = useChecks(), hot = edits.filter((c) => c.places.length), top = open.filter((f) => f.group !== 'missing')[0];
  if (!open.length) return null;
  if (hot.length) return <EditStrip c={{ places: hot.flatMap((c) => c.places) }} text={hot.length > 1 ? 'Your edits break' : 'Your last edit breaks'} go={() => nav('checks')} />;
  return <button className="chk-strip" onClick={() => nav('checks')}><TriangleAlert size={17} /><b>{open.length} to check</b>{top && <span>{top.text}</span>}<ArrowRight size={15} /></button>;
}
