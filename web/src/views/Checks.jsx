import { useState } from 'react';
import './checks.css';
import { ArrowRight, ChevronDown, CircleDashed, EyeOff, RefreshCw, Route, ShieldCheck, Sparkles, TriangleAlert, Wrench } from 'lucide-react';
import { GROUPS } from '@shared/audit.js';
import { TYPES } from '@shared/schema.js';
import { useStudio } from '../lib/store.jsx';
import { useChecks } from '../lib/checks.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { api, assetUrl } from '../lib/api.js';
import { JobBar } from '../ui/Tasks.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';

const ICON = { wrong: TriangleAlert, missing: CircleDashed, plot: Route };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
const cents = (c) => (c < 0.01 ? 'under $0.01' : `$${c.toFixed(2)}`);

// One flag with what can be done about it. bare: on the record's own page, where its picture says nothing new.
function Flag({ f, bare, off }) {
  const { nav, ents, sid, toast } = useStudio();
  const { fix, ignore, ai } = useChecks(), jobs = useJobs();
  const e = ents[f.about], Icon = ICON[f.group], pic = !bare && e && portraitOf(e), live = f.fill && jobs.find('profile', f.about);
  const fill = () => api.post(`/series/${sid}/jobs`, { kind: 'profile', args: { id: e.id, concept: e.data.concept || '' } }).catch((x) => toast(x.message, 'error'));
  return (
    <li className={`flag g-${f.group} w${f.weight}`}>
      {!bare && <span className="flag-pic">{pic ? <img src={assetUrl(pic)} alt="" /> : e ? <TypeIcon type={e.type} size={18} /> : <Icon size={18} />}</span>}
      <Icon className="flag-i" size={16} />
      <div className="flag-t"><b>{f.text}</b>{f.detail && <span>{f.detail}</span>}</div>
      <div className="flag-a">
        {off ? <button className="btn sm" onClick={() => ignore(f, true)}>Restore</button> : <>
          {live ? <JobBar job={live} /> : f.fill && ai && <button className="btn sm ai-btn" onClick={fill}><Sparkles size={14} />Fill blanks</button>}
          {f.fix && <button className="btn sm" onClick={() => fix(f)}><Wrench size={14} />{f.fix.label}</button>}
          <button className="btn sm" onClick={() => nav(f.go.view, f.go.id, f.go.sub)}>Open<ArrowRight size={14} /></button>
          <button className="btn sm icon ghost" onClick={() => ignore(f)} title="Ignore" aria-label="Ignore"><EyeOff size={15} /></button>
        </>}
      </div>
    </li>
  );
}

const FEW = 30;
export default function Checks() {
  const { nav } = useStudio(), C = useChecks();
  const [tab, setTab] = useState('all'), [all, setAll] = useState(false), [old, setOld] = useState(false);
  const count = (g) => C.open.filter((f) => f.group === g).length;
  const list = C.open.filter((f) => tab === 'all' || f.group === tab), shown = all ? list : list.slice(0, FEW);
  const pick = (t) => { setTab(t); setAll(false); };
  return (
    <div className="page checks">
      <div className="page-h"><h1>Checks</h1><span className="sp" />
        {C.ai && <label className="chk-auto"><input type="checkbox" checked={C.auto} onChange={(e) => C.setAuto(e.target.checked)} />Check as I work</label>}
        {C.job ? <JobBar job={C.job} /> : C.ai ? <button className={'btn' + (C.due ? ' pri' : '')} onClick={() => C.check(C.due ? {} : { all: true })}><RefreshCw size={15} />{C.due ? `Check ${C.due} change${C.due === 1 ? '' : 's'}` : 'Check everything again'}</button>
          : <button className="btn" onClick={() => nav('settings')}><Sparkles size={15} />Connect AI</button>}
      </div>
      <div className="chk-sum">
        {GROUPS.map((g) => { const Icon = ICON[g.id], n = count(g.id); return <button key={g.id} className={`chk-n g-${g.id}` + (tab === g.id ? ' on' : '')} aria-pressed={tab === g.id} onClick={() => pick(tab === g.id ? 'all' : g.id)}><Icon size={20} /><b>{n}</b><span>{g.label}</span></button>; })}
      </div>
      <div className="chk-bar small mute">{C.error ? <span className="err">{C.error}</span> : C.at ? <span>AI checked {ago(C.at)}{C.cost ? ` for ${cents(C.cost)}` : ''}</span> : null}</div>
      {shown.length ? <ul className="flags">{shown.map((f) => <Flag key={f.id} f={f} />)}</ul>
        : <div className="empty"><div className="ico"><ShieldCheck size={30} /></div><h3>{tab === 'all' ? 'Nothing to fix' : 'All clear here'}</h3></div>}
      {list.length > shown.length && <button className="btn chk-more" onClick={() => setAll(true)}>Show all {list.length}</button>}
      {C.ignored.length > 0 && <section className="chk-old"><button className="btn ghost sm" aria-expanded={old} onClick={() => setOld(!old)}><ChevronDown size={15} style={{ transform: old ? 'none' : 'rotate(-90deg)' }} />{C.ignored.length} ignored</button>
        {old && <ul className="flags">{C.ignored.map((f) => <Flag key={f.id} f={f} off />)}</ul>}</section>}
    </div>
  );
}

// On a record's own page. A character's blanks already have their own strip there.
export function RecordChecks({ e }) {
  const list = useChecks().of(e.id).filter((f) => !(e.type === 'character' && f.group === 'missing'));
  return TYPES[e.type] && list.length > 0 ? <ul className="flags on-rec">{list.map((f) => <Flag key={f.id} f={f} bare />)}</ul> : null;
}

// On the home page: how much there is, and the most pressing one.
export function ChecksStrip() {
  const { nav } = useStudio(), { open } = useChecks(), top = open.filter((f) => f.group !== 'missing')[0];
  if (!open.length) return null;
  return <button className="chk-strip" onClick={() => nav('checks')}><TriangleAlert size={17} /><b>{open.length} to check</b>{top && <span>{top.text}</span>}<ArrowRight size={15} /></button>;
}
