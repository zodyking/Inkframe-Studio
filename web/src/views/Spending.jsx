import { useEffect, useRef, useState } from 'react';
import { AudioLines, Clapperboard, ExternalLink, Image, PenLine, Plug, ReceiptText, RefreshCw, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { firstRun } from '../lib/firstrun.js';
import { useStudio } from '../lib/store.jsx';
import { SPENT, useRunning, useWallet } from '../lib/wallet.jsx';
import { Bottle, RESET, TOP_UP, levelOf } from '../ui/Wallet.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { Spinner } from '../ui/kit.jsx';
import { KINDS, RANGES, count, lasts, money } from '@shared/spend.js';
import { TYPES } from '@shared/schema.js';
import './spending.css';

const ICON = { text: PenLine, image: Image, video: Clapperboard, audio: AudioLines };
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? '' : 's'}`;
const labelOf = (t) => TYPES[t]?.label || { chapter: 'Chapter', episode: 'Episode', arc: 'Arc', story: 'Story', note: 'Note' }[t];
const VIEW = { character: 'characters', world: 'world', location: 'world', chapter: 'manga', episode: 'anime', story: 'story', arc: 'story', note: 'story' };

// What is left, as ink.
function Hero() {
  const { wallet: w, load } = useWallet(), { nav } = useStudio(), [busy, setBusy] = useState(false), left = useRunning(w?.left);
  if (!w) return <section className="sp-stage purse" />;
  if (!w.connected) return <section className="sp-stage purse"><div className="pu-t"><h2>No credit connected</h2><button className="btn hi dark" onClick={() => nav('settings', 'conn')}><Plug size={16} />Connect OpenRouter</button></div><div className="pu-b"><Bottle level={0} label="Empty" /></div></section>;
  const again = async () => { setBusy(true); await load(true); setBusy(false); };
  const note = w.error || (w.empty ? 'Nothing more can be made until you top up' : [lasts(w.days), w.capped && `Key limit ${money(w.capped.limit)}${RESET[w.capped.reset] ? ` ${RESET[w.capped.reset]}` : ''}`].filter(Boolean).join(' · '));
  const used = [['Today', w.key?.today], ['This week', w.key?.week], ['This month', w.key?.month]];
  return (
    <section className={'sp-stage purse' + (w.low || w.empty ? ' low' : '')} aria-label="OpenRouter credit">
      <div className="pu-t">
        <span>{w.capped ? 'Left on this key' : 'OpenRouter credit'}</span>
        <strong>{w.left == null ? 'Hidden' : money(Math.max(0, left ?? 0))}</strong>
        {note && <p>{note}</p>}
        <div className="row"><a className="btn hi dark" href={TOP_UP} target="_blank" rel="noreferrer">Add credit<ExternalLink size={14} /></a><button className="btn clear icon" onClick={again} disabled={busy} title="Refresh" aria-label="Refresh"><RefreshCw size={16} className={busy ? 'turning' : ''} /></button></div>
      </div>
      <div className="pu-b"><Bottle level={levelOf(w)} label={`${Math.round(levelOf(w) * 100)}% left since the last top-up`} /></div>
      {w.key && <dl className="pu-k">{used.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{money(v)}</dd></div>)}</dl>}
    </section>
  );
}

// A round top for the axis and three lines under it.
function scaleOf(max) {
  if (!(max > 0)) return [1];
  const raw = max / 3, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].find((x) => x * p >= raw) * p;
  return Array.from({ length: Math.ceil(max / step - 1e-9) }, (_, i) => step * (i + 1));
}
const nameOf = (range, b, long) => { const d = new Date(b.from); return range === 'today' ? d.toLocaleTimeString([], { hour: 'numeric' }) : range === 'year' ? d.toLocaleDateString([], long ? { month: 'long', year: 'numeric' } : { month: 'short' }) : d.toLocaleDateString([], long ? { weekday: 'long', month: 'long', day: 'numeric' } : range === 'week' ? { weekday: 'short' } : { month: 'short', day: 'numeric' }); };

function Chart({ range, bars, kind, at, pick }) {
  const [over, setOver] = useState(null), kinds = KINDS.filter((k) => !kind || k.id === kind), sum = (b) => kinds.reduce((a, k) => a + b[k.id], 0);
  const lines = scaleOf(Math.max(...bars.map(sum))), top = lines.at(-1), every = bars.length > 12 ? Math.ceil(bars.length / 8) : 1;
  const b = over != null && bars[over], spot = over != null ? ((over + .5) / bars.length) * 100 : 0;
  return (
    <div className={'spd-chart' + (at ? ' picked' : '')}>
      <div className="spd-axis" aria-hidden="true">{lines.map((v) => <i key={v} style={{ bottom: `${(v / top) * 100}%` }}><span>{money(v)}</span></i>)}<i className="zero" style={{ bottom: 0 }}><span>$0</span></i></div>
      <div className="spd-cols" onPointerLeave={() => setOver(null)}>
        {bars.map((x, i) => { const n = sum(x), on = at === x.from; return (
          <button key={x.from} className={on ? 'on' : ''} disabled={!n} aria-pressed={on} aria-label={`${nameOf(range, x, true)}: ${money(n)}`} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onBlur={() => setOver(null)} onClick={() => pick(on ? null : x)}>
            <span className="spd-stack" style={{ height: `${(n / top) * 100}%` }}>{kinds.map((k) => x[k.id] > 0 && <i key={k.id} className={`k-${k.id}`} style={{ flexGrow: x[k.id] }} />)}</span>
          </button>); })}
        {b && <div className="spd-tip" style={spot > 60 ? { right: `${100 - spot + 2}%` } : { left: `${spot + 2}%` }}><small>{nameOf(range, b, true)}</small><b>{money(sum(b))}</b>{kinds.filter((k) => b[k.id] > 0).map((k) => <div key={k.id}><i className={`k-${k.id}`} /><b>{money(b[k.id])}</b><span>{k.label}</span></div>)}</div>}
      </div>
      <div className="spd-x" aria-hidden="true">{bars.map((x, i) => <span key={x.from}>{(bars.length - 1 - i) % every === 0 ? nameOf(range, x) : ''}</span>)}</div>
    </div>
  );
}

const BY = [['work', 'Made'], ['task', 'Task'], ['model', 'Model']], FEW = 8;
function Where({ by, open }) {
  const [tab, setTab] = useState('work'), [all, setAll] = useState(false), list = by[tab], most = list[0]?.cost || 0;
  return (
    <section className="spd-where">
      <div className="sec-h"><h3>Where it went</h3><span className="sp" /><div className="seg">{BY.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setAll(false); }}>{l}</button>)}</div></div>
      <ol>{(all ? list : list.slice(0, FEW)).map((x) => { const Icon = ICON[x.kind], Tag = x.id ? 'button' : 'div'; return (
        <li key={x.key}><Tag className="spd-row" onClick={x.id ? () => open(x) : undefined} title={`${count(x.tin)} tokens in, ${count(x.tout)} out`}>
          {x.type ? <TypeIcon type={x.type} size={17} /> : Icon ? <Icon size={17} /> : <ReceiptText size={17} />}
          <span className="spd-n"><b>{x.name}</b><small>{[labelOf(x.type), x.note, plural(x.calls, 'request')].filter(Boolean).join(' · ')}</small><i><u style={{ width: `${most ? (x.cost / most) * 100 : 0}%` }} /></i></span>
          <em>{x.cost ? money(x.cost) : 'Free'}</em>
        </Tag></li>); })}</ol>
      {list.length > FEW && <button className="btn sm ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}
    </section>
  );
}

const when = (t) => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], same ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
function Receipts({ list, more, loadMore, open }) {
  return (
    <section className="spd-rec">
      <div className="sec-h"><h3>Receipts</h3></div>
      <ol>{list.map((x) => { const Icon = ICON[x.kind], Tag = x.id ? 'button' : 'div'; return (
        <li key={x.key}><Tag className="spd-row" onClick={x.id ? () => open(x) : undefined}>
          <Icon size={17} className={`t-${x.kind}`} />
          <span className="spd-n"><b>{x.name}</b><small>{[when(x.at), x.note, x.models.slice(0, 2).join(', ') + (x.models.length > 2 ? ` +${x.models.length - 2}` : ''), x.tin + x.tout > 0 && `${count(x.tin + x.tout)} tokens`].filter(Boolean).join(' · ')}</small></span>
          <em>{x.plan ? 'ChatGPT plan' : x.cost ? money(x.cost) : 'Free'}</em>
        </Tag></li>); })}</ol>
      {more > 0 && <button className="btn sm ghost" onClick={loadMore}>Show more</button>}
    </section>
  );
}

export default function Spending() {
  const { sid, series, nav } = useStudio();
  const [range, setRange] = useState('month'), [mine, setMine] = useState(!!firstRun), [kind, setKind] = useState(''), [col, setCol] = useState(null), [limit, setLimit] = useState(20);
  const [d, setD] = useState(null), [wait, setWait] = useState(true), [error, setError] = useState(''), seq = useRef(0);
  const q = new URLSearchParams({ range, limit, ...(mine ? { sid } : {}), ...(kind ? { kind } : {}), ...(col ? { from: col.from, to: col.to } : {}) }).toString();
  useEffect(() => {
    const load = () => { const n = ++seq.current; return api.get(`/spending?${q}`).then((r) => { if (n === seq.current) { setD(r); setError(''); setWait(false); } }).catch((e) => { if (n === seq.current) { setError(e.message); setWait(false); } }); };
    setWait(true); load(); let t;
    const f = () => { clearTimeout(t); t = setTimeout(load, 1200); };
    addEventListener(SPENT, f); return () => { clearTimeout(t); removeEventListener(SPENT, f); };
  }, [q]);
  const open = (x) => { if (x.sid && x.sid !== sid) location.hash = `/s/${x.sid}/${VIEW[x.type] || 'codex'}/${x.id}`; else nav(VIEW[x.type] || 'codex', x.id); };
  const change = d?.before != null && !col && !kind ? d.spent - d.before : null, busy = d && (d.total.calls > 0 || d.spent > 0);
  return (
    <div className="page spending">
      <div className="page-h"><h1>Spending</h1></div>
      <Hero />
      <div className="spd-bar">
        <div className="seg">{RANGES.map((r) => <button key={r.id} className={range === r.id ? 'on' : ''} onClick={() => { setRange(r.id); setCol(null); }}>{r.label}</button>)}</div>
        <div className="seg">{!firstRun && <button className={mine ? '' : 'on'} onClick={() => setMine(false)}>All series</button>}<button className={mine ? 'on' : ''} onClick={() => setMine(true)}><span className="ell">{series.name}</span></button></div>
        {col && <span className="chip acc">{nameOf(d?.range || range, col, true)}<button onClick={() => setCol(null)} aria-label="Show the whole range"><X size={13} /></button></span>}
      </div>
      {error ? <p className="err">{error}</p> : !d ? <Spinner /> : <div className={'spd-body' + (wait ? ' wait' : '')}>
        <div className="spd-sum">
          <div><strong>{money(d.total.cost)}</strong><span>spent</span>{change != null && Math.abs(change) >= 0.01 && <small>{money(Math.abs(change))} {change > 0 ? 'more' : 'less'} than {range === 'today' ? 'yesterday' : `the ${RANGES.find((r) => r.id === d.range).label} before`}</small>}</div>
          <div><b>{count(d.total.tin)}</b><span>tokens read</span>{d.total.cached > 0 && <small>{Math.round((d.total.cached / d.total.tin) * 100)}% at the cheaper repeat price</small>}</div>
          <div><b>{count(d.total.tout)}</b><span>tokens written</span></div>
          <div><b>{d.total.calls.toLocaleString()}</b><span>{d.total.calls === 1 ? 'request' : 'requests'}</span></div>
        </div>
        <div className="spd-kinds">{d.kinds.map((k) => { const Icon = ICON[k.id]; return <button key={k.id} className={(kind === k.id ? 'on' : '') + (kind && kind !== k.id ? ' off' : '')} aria-pressed={kind === k.id} disabled={!k.calls && kind !== k.id} onClick={() => setKind(kind === k.id ? '' : k.id)}><i className={`k-${k.id}`} /><Icon size={17} /><span>{k.label}</span><b>{money(k.cost)}</b></button>; })}</div>
        <Chart range={d.range} bars={d.bars} kind={kind} at={col?.from} pick={setCol} />
        {busy ? <div className="spd-two"><Where by={d.by} open={open} /><Receipts list={d.receipts} more={d.more} loadMore={() => setLimit(limit + 40)} open={open} /></div>
          : <div className="empty"><div className="ico"><ReceiptText size={30} /></div><h3>Nothing spent {range === 'today' ? 'today' : 'here yet'}</h3></div>}
      </div>}
    </div>
  );
}
