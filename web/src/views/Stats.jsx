// Character stats: which ones the series has, the Stats tab in the editor, and the chart in the wiki. Rules in shared/stats.js.
import { useMemo, useRef, useState } from 'react';
import { Check, GripVertical, Plus, Settings2, Sparkles, Swords, Trash2, X, Zap } from 'lucide-react';
import { PRESETS, SCALES, growthOf, kept, rated, scaleOf, shown, statList, statsAt, statsFor, stepOf, unrated } from '@shared/stats.js';
import { awake, statsWith } from '@shared/gifts.js';
import { useConnected, useStudio } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { useJobs } from '../lib/jobs.jsx';
import { JobBar } from '../ui/Tasks.jsx';
import { Bars, Radar } from '../ui/Radar.jsx';
import { Modal, Picker, Spinner, useAsync, useMenu } from '../ui/kit.jsx';
import { When } from './Life.jsx';
import { unlockText } from './Record.jsx';
import './stats.css';

const uid = () => Math.random().toString(36).slice(2, 12);
const blank = () => ({ key: uid(), name: '', meaning: '', scope: 'series', target: '' });

// ---------- Editor ----------
export function StatsTab({ e }) {
  const { ents, byType, series, setField, saveAll } = useStudio(), jobs = useJobs(), ai = useConnected('text');
  const [setup, setSetup] = useState(null), [at, setAt] = useState(''), [foe, setFoe] = useState(''), [using, setUsing] = useState(''), vs = useMenu(), [, run] = useAsync();
  const scale = scaleOf(series), stats = statsFor(e, ents), growth = growthOf(e, ents);
  const step = growth.findIndex((x) => x.id === at), here = growth[step];
  // The numbers after so many steps of growth; 0 is the start of the story.
  const after = (n) => Object.assign({}, e.data.stats, ...growth.slice(0, n).map((x) => x.stats));
  const now = after(step + 1), was = here && after(step), other = ents[foe] && ents[foe].id !== e.id ? ents[foe] : null;
  const theirs = other && Object.fromEntries(statsAt(other, ents).map((x) => [x.p.id, x.value]));
  // With a special ability in use, on top of the numbers shown.
  const gifts = awake(e, ents), gift = !other && gifts.find((x) => x.p.id === using), lifted = gift && Object.fromEntries(statsWith({ ...e, data: { ...e.data, stats: now, growth: [] } }, ents, undefined, gift).map((x) => [x.p.id, x.value]));
  const saveGrowth = (id, patch) => setField(e.id, 'growth', e.data.growth.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const set = (id, v) => (here ? saveGrowth(here.id, { stats: { ...here.stats, [id]: v } }) : setField(e.id, 'stats', { ...e.data.stats, [id]: v }));
  const add = () => { const id = uid(); setField(e.id, 'growth', [...(e.data.growth || []), { id, unlock: {}, stats: {}, detail: '' }]); setAt(id); };
  const left = (byType.character || []).filter((c) => unrated(c, ents).length), job = jobs.find('stats');

  if (!statList(ents).length) return <><FirstSet onPick={setSetup} />{setup && <StatSetup from={setup} onClose={() => setSetup(null)} />}</>;
  return (
    <div className="stat-tab">
      <div className="stat-bar">
        <div className="stat-steps" role="tablist">
          <button role="tab" aria-selected={!here} className={here ? '' : 'on'} onClick={() => setAt('')}>Start</button>
          {growth.map((x) => <button key={x.id} role="tab" aria-selected={x.id === at} className={x.id === at ? 'on' : ''} onClick={() => setAt(x.id)}>{unlockText(x.unlock) || 'No chapter yet'}</button>)}
          {stats.length > 0 && <button className="stat-add" onClick={add}><Plus size={14} />Growth</button>}
        </div>
        <span className="sp" />
        {job ? <span className="row small dim"><Spinner />Rating the cast<JobBar job={job} /></span> : ai && left.length > 1 && <button className="btn sm ai-btn" onClick={() => run(async () => { await saveAll(); await jobs.run('stats', {}); }, 'Cast rated')}><Sparkles size={14} />Rate all {left.length} unrated</button>}
        <button className="btn sm" onClick={() => setSetup({ edit: true })}><Settings2 size={14} />Choose stats</button>
      </div>
      {here && <div className="stat-when"><When value={here.unlock} onChange={(unlock) => saveGrowth(here.id, { unlock })} />
        <input value={here.detail || ''} onChange={(ev) => saveGrowth(here.id, { detail: ev.target.value })} placeholder="What made them grow" aria-label="What made them grow" />
        <button className="btn ghost sm icon" title="Remove" aria-label="Remove growth" onClick={() => { setField(e.id, 'growth', e.data.growth.filter((x) => x.id !== here.id)); setAt(''); }}><Trash2 size={14} /></button></div>}
      {!stats.length ? <p className="dim">None of this series' stats apply to {e.name}.</p> : <div className="stat-main">
        <div className="stat-chart">
          <Radar axes={stats.map((p) => ({ id: p.id, name: p.name, hint: p.data.meaning, value: now[p.id] }))} was={was && stats.map((p) => was[p.id])} other={(theirs || lifted) && stats.map((p) => (theirs || lifted)[p.id])} scale={scale} onChange={set} />
          <div className="stat-key">
            {(other || here || gift) && <span><i className="a" />{e.name}</span>}{here && <span><i className="was" />Before</span>}
            {!other && gifts.map((x) => <button key={x.p.id} className="stat-vs" aria-pressed={gift === x} onClick={() => setUsing(gift === x ? '' : x.p.id)}>{gift === x ? <i className="b" /> : <Zap size={14} />}{x.p.name}</button>)}
            {other ? <span><i className="b" />{other.name}<button aria-label="Stop comparing" onClick={() => setFoe('')}><X size={13} /></button></span> : <button className="stat-vs" onClick={vs.open}><Swords size={14} />Compare</button>}
          </div>
          {vs.anchor && <Picker anchor={vs.anchor} onClose={vs.close} placeholder="Search characters…" items={(byType.character || []).filter((c) => c.id !== e.id && rated(statsAt(c, ents)).length).map((c) => ({ id: c.id, label: c.name, hint: c.data.role }))} onPick={(x) => { setFoe(x.id); vs.close(); }} />}
        </div>
        <ul className="stat-list">{stats.map((p) => <Row key={p.id} p={p} value={now[p.id]} was={was?.[p.id]} other={(theirs || lifted)?.[p.id]} scale={scale} onChange={(v) => set(p.id, v)} />)}</ul>
      </div>}
      {setup && <StatSetup from={setup} onClose={() => setSetup(null)} />}
    </div>
  );
}

function Row({ p, value, was, other, scale, onChange }) {
  const [typed, setTyped] = useState(null), v = value == null ? '' : shown(value, scale), up = was != null && value != null ? shown(value, scale) - shown(was, scale) : 0;
  const done = () => { if (typed != null && typed.trim() !== '' && Number.isFinite(+typed)) onChange(kept(Math.max(0, Math.min(scale, +typed)), scale)); setTyped(null); };
  return (
    <li>
      <label htmlFor={`st-${p.id}`}><b>{p.name}</b>{p.data.meaning && <small>{p.data.meaning}</small>}</label>
      <div className="stat-slide"><input id={`st-${p.id}`} type="range" min="0" max={scale} step={stepOf(scale)} value={v || 0} className={value == null ? 'none' : ''} style={{ '--v': `${value || 0}%` }} onChange={(ev) => onChange(kept(+ev.target.value, scale))} />{other != null && <i className="stat-mark" style={{ '--v': other / 100 }} />}</div>
      <span className="stat-n"><input inputMode="decimal" aria-label={`${p.name}, 0 to ${scale}`} value={typed ?? v} placeholder="–" onChange={(ev) => setTyped(ev.target.value.replace(',', '.').replace(/[^\d.]/g, '').slice(0, 5))} onBlur={done} onKeyDown={(ev) => ev.key === 'Enter' && ev.target.blur()} />{up !== 0 && <small className={up > 0 ? 'up' : 'down'}>{up > 0 ? '+' : '−'}{Math.abs(up)}</small>}</span>
    </li>
  );
}

// ---------- Which stats there are ----------
// A sample shape, only to tell the cards apart.
const SHAPE = [88, 62, 78, 55, 92, 48, 70, 60];
function FirstSet({ onPick }) {
  const { sid } = useStudio(), ai = useConnected('text'), [busy, run] = useAsync();
  return (
    <div className="stat-first">
      <h4>What decides a fight in this series?</h4>
      <div className="stat-sets">
        {PRESETS.map((s) => <button key={s.id} className="stat-set" onClick={() => onPick({ stats: s.stats })}>
          <Radar axes={s.stats.map((x, i) => ({ id: x.name, name: '', value: SHAPE[i] }))} scale={10} width={150} label={s.label} /><b>{s.label}</b><span>{s.stats.map((x) => x.name).join(', ')}</span></button>)}
      </div>
      <div className="row">{ai && <button className="btn ai-btn" disabled={busy} onClick={() => run(async () => { const r = await api.post(`/series/${sid}/stats/suggest`, {}); onPick({ stats: r.stats }); })}>{busy ? <Spinner /> : <Sparkles size={15} />}Suggest from my story</button>}
        <button className="btn" onClick={() => onPick({ stats: [] })}><Plus size={15} />Make my own</button></div>
    </div>
  );
}

export function StatSetup({ from, onClose }) {
  const { ents, byType, series, sid, create, update, remove, saveSeries } = useStudio(), ai = useConnected('text');
  const old = useMemo(() => statList(ents), []), [busy, run] = useAsync(), [asking, ask] = useAsync();
  const [rows, setRows] = useState(() => (from.edit ? old.map((p) => ({ key: p.id, id: p.id, name: p.name, meaning: p.data.meaning || '', scope: p.data.scope, target: p.data.target })) : from.stats.length ? from.stats.map((x) => ({ ...blank(), ...x })) : [blank(), blank(), blank()]));
  const [scale, setScale] = useState(scaleOf(series)), drag = useRef(null);
  const edit = (key, patch) => setRows((l) => l.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const move = (key, to) => setRows((l) => { const i = l.findIndex((x) => x.key === key), n = [...l]; if (i < 0 || to < 0 || to >= l.length || i === to) return l; n.splice(to, 0, ...n.splice(i, 1)); return n; });
  const named = rows.filter((x) => x.name.trim()), names = named.map((x) => x.name.trim().toLowerCase()), twice = names.find((x, i) => names.indexOf(x) !== i);
  const gone = old.filter((p) => !named.some((x) => x.id === p.id)), lost = gone.filter((p) => (byType.character || []).some((c) => c.data.stats?.[p.id] != null));
  const save = () => run(async () => {
    for (const [order, x] of named.entries()) {
      const data = { kind: 'stat', meaning: x.meaning.trim(), order, scope: x.scope, target: x.target }, name = x.name.trim();
      if (x.id) update(x.id, (cur) => ({ ...cur, name, data: { ...cur.data, ...data } })); else await create('param', name, data);
    }
    for (const p of gone) await remove(p.id, 'sure');
    if (scale !== scaleOf(series)) saveSeries({ data: { statScale: scale } });
    onClose();
  });
  const suggest = () => ask(async () => { const r = await api.post(`/series/${sid}/stats/suggest`, {}); setRows((l) => { const have = new Set(l.map((x) => x.name.trim().toLowerCase())); return [...l.filter((x) => x.name.trim()), ...r.stats.filter((x) => !have.has(x.name.toLowerCase())).map((x) => ({ ...blank(), ...x }))]; }); });
  return (
    <Modal wide title="Stats of this series" onClose={onClose} footer={<>
      {ai && <button className="btn ghost ai-btn" disabled={asking} onClick={suggest}>{asking ? <Spinner /> : <Sparkles size={15} />}Suggest</button>}
      <span className="sp small warn-t">{twice ? `“${twice}” is there twice` : lost.length ? `Deletes everyone's ${lost.map((p) => p.name).join(', ')}` : ''}</span>
      <button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn pri" disabled={busy || !!twice || !named.length} onClick={save}>{busy ? <Spinner /> : <Check size={15} />}Save</button></>}>
      <div className="row stat-scale"><span>Out of</span><div className="seg">{SCALES.map((n) => <button key={n} className={n === scale ? 'on' : ''} onClick={() => setScale(n)}>{n}</button>)}</div></div>
      <ol className="stat-rows">{rows.map((x, i) => (
        <li key={x.key} onDragOver={(ev) => { ev.preventDefault(); if (drag.current && drag.current !== x.key) move(drag.current, i); }}>
          <button className="stat-grip" draggable aria-label={`Move ${x.name || 'stat'}`} title="Drag, or use the arrow keys" onDragStart={(ev) => { drag.current = x.key; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', x.name); }} onDragEnd={() => { drag.current = null; }}
            onKeyDown={(ev) => { const d = { ArrowUp: -1, ArrowDown: 1 }[ev.key]; if (d) { ev.preventDefault(); move(x.key, i + d); } }}><GripVertical size={15} /></button>
          <input className="nm" value={x.name} onChange={(ev) => edit(x.key, { name: ev.target.value })} placeholder="Name" aria-label="Name" autoFocus={!x.name && i === rows.length - 1} />
          <input className="mn" value={x.meaning} onChange={(ev) => edit(x.key, { meaning: ev.target.value })} placeholder="What it measures" aria-label="What it measures" />
          <Who x={x} onChange={(p) => edit(x.key, p)} />
          <button className="btn ghost sm icon" title="Remove" aria-label={`Remove ${x.name || 'stat'}`} onClick={() => setRows((l) => l.filter((y) => y !== x))}><Trash2 size={14} /></button>
        </li>))}</ol>
      <button className="btn ghost sm" onClick={() => setRows((l) => [...l, blank()])}><Plus size={14} />Add stat</button>
    </Modal>
  );
}

// Everybody, or only one clan or one character.
function Who({ x, onChange }) {
  const { ents, byType } = useStudio(), m = useMenu();
  const items = [{ id: '', label: 'Everyone' }, ...(byType.faction || []).map((f) => ({ id: f.id, label: f.name, hint: f.data.kind })), ...(byType.character || []).map((c) => ({ id: c.id, label: c.name, hint: 'Character' }))];
  return <><button className="stat-who ell" onClick={m.open}>{x.target ? ents[x.target]?.name || 'Deleted' : 'Everyone'}</button>
    {m.anchor && <Picker anchor={m.anchor} onClose={m.close} items={items} selected={[x.target || '']} placeholder="Who has it…" onPick={(it) => { onChange(it.id ? { scope: ents[it.id].type, target: it.id } : { scope: 'series', target: '' }); m.close(); }} />}</>;
}

// ---------- Wiki ----------
// Each stat has a Lore page of its own, made on the first click.
function useStatPage() {
  const { ents, create, nav } = useStudio();
  return async (p) => { const hit = Object.values(ents).find((x) => x.type === 'lore' && x.data.param === p.id); nav('codex', hit ? hit.id : (await create('lore', p.name, { category: 'Parameter', topic: 'Stat', param: p.id, summary: p.data.meaning || '' })).id); };
}
// Only what is known, at the point of the story being read.
export function StatChart({ e, point, width = 300 }) {
  const { ents, series } = useStudio(), open = useStatPage(), list = rated(statsAt(e, ents, point));
  // The first ability that changes any of them is drawn over the usual shape.
  const lift = awake(e, ents, point).map((x) => ({ x, now: statsWith(e, ents, point, x) })).find(({ now }) => list.some((s) => now.find((y) => y.p.id === s.p.id).value !== s.value));
  return list.length > 0 && <><Radar values other={lift && list.map((s) => lift.now.find((y) => y.p.id === s.p.id).value)} width={width} font={12.5} scale={scaleOf(series)} axes={list.map(({ p, value }) => ({ id: p.id, name: p.name, hint: p.data.meaning, value, open: () => open(p) }))} />{lift && <div className="stat-key"><span><i className="b" />With {lift.x.p.name}</span></div>}</>;
}
export const hasStats = (e, ents, point) => rated(statsAt(e, ents, point)).length > 0;

// On the stat's own page: the whole cast, best first.
export function StatRanking({ p }) {
  const { byType, ents, series, nav } = useStudio();
  const list = (byType.character || []).map((c) => ({ c, value: statsAt(c, ents).find((x) => x.p.id === p.id)?.value })).filter((x) => x.value != null).sort((a, b) => b.value - a.value);
  return list.length > 0 && <section className="wsec"><h2>Ranking</h2><Bars scale={scaleOf(series)} axes={list.map(({ c, value }) => ({ id: c.id, name: c.name, value, open: () => nav('characters', c.id) }))} /></section>;
}
