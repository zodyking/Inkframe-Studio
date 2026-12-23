// Search, filters, sorting and grouping for any list. What is offered comes from shared/filters.js.
import './filters.css';
import { useMemo, useState } from 'react';
import { Search, X, ChevronDown, ArrowDownWideNarrow, ArrowUpNarrowWide, SlidersHorizontal, Check } from 'lucide-react';
import { filtersFor, applyFilters, usable, labelOf } from '@shared/filters.js';
import { useStudio } from '../lib/store.jsx';
import { Menu, useMenu } from './kit.jsx';

const kept = new Map(); // picks last until the app closes, so coming back from a record finds the list as it was
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };

export function useFilters(type, all) {
  const { ents, series, sid } = useStudio(), key = `${sid}/${type}`, memo = `ink.sort.${type}`;
  const [, redraw] = useState(0);
  if (!kept.has(key)) kept.set(key, { q: '', picks: {}, ...load(memo) });
  const state = kept.get(key);
  const set = (patch) => {
    const n = { ...state, ...patch }; kept.set(key, n);
    if ('sort' in patch || 'down' in patch || 'group' in patch) localStorage.setItem(memo, JSON.stringify({ sort: n.sort, down: n.down, group: n.group }));
    redraw((x) => x + 1);
  };
  const spec = useMemo(() => filtersFor(type, { ents, series }), [type, ents, series]);
  const out = useMemo(() => applyFilters(all, spec, state, ents), [all, spec, state, ents]);
  const active = !!state.q.trim() || Object.values(state.picks).some((p) => p.length);
  return { ...out, spec, state, set, active, total: all.length, clear: () => set({ q: '', picks: {} }) };
}

function Facet({ f, options, picks, onChange }) {
  const m = useMenu(), [q, setQ] = useState('');
  const flip = (v) => onChange(picks.includes(v) ? picks.filter((x) => x !== v) : [...picks, v]);
  const list = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <button className={'flt' + (picks.length ? ' on' : '')} onClick={(e) => (m.anchor ? m.close() : (setQ(''), m.open(e)))} aria-haspopup="true" aria-expanded={!!m.anchor}>
      <span className="ell">{picks.length === 1 ? labelOf(f, picks[0]) : f.label}</span>{picks.length > 1 && <b>{picks.length}</b>}<ChevronDown size={14} />
    </button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={252}>
      <div className="flt-h"><span>{f.label}</span>{picks.length > 0 && <button onClick={() => onChange([])}>Clear</button>}</div>
      {options.length > 9 && <input autoFocus className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Find ${f.label.toLowerCase()}`} />}
      {list.map((o) => <button key={o.v} role="menuitemcheckbox" aria-checked={picks.includes(o.v)} className={'flt-o' + (picks.includes(o.v) ? ' on' : '') + (o.n ? '' : ' none')} onClick={() => flip(o.v)}><i>{picks.includes(o.v) && <Check size={12} strokeWidth={3.5} />}</i><span className="ell">{o.label}</span><small>{o.n}</small></button>)}
    </Menu>}
  </>;
}

function Sorting({ F }) {
  const m = useMenu(), { spec, sort, down, state, set } = F, by = spec.facets.filter((f) => f.group && (F.options[f.k].length > 1 || state.group === f.k));
  return <div className="flt-sort">
    <button className="flt" onClick={(e) => (m.anchor ? m.close() : m.open(e))} aria-haspopup="true" aria-label={`Sort by ${sort.label}`}><span className="ell">{sort.label}</span><ChevronDown size={14} /></button>
    <button className="flt ic" onClick={() => set({ down: !down })} title={down ? 'Highest first' : 'Lowest first'} aria-label={down ? 'Highest first' : 'Lowest first'}>{down ? <ArrowDownWideNarrow size={16} /> : <ArrowUpNarrowWide size={16} />}</button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={228}>
      <div className="flt-h"><span>Sort by</span></div>
      {spec.sorts.map((s) => <button key={s.k} className="flt-o" onClick={() => { set({ sort: s.k, down: undefined }); m.close(); }}><span className="ell">{s.label}</span>{s === sort && <Check size={14} />}</button>)}
      {by.length > 0 && <><div className="menu-sep" /><div className="flt-h"><span>Group by</span></div>
        {[{ k: '', label: 'No groups' }, ...by].map((f) => <button key={f.k} className="flt-o" onClick={() => { set({ group: f.k }); m.close(); }}><span className="ell">{f.label}</span>{(state.group || '') === f.k && <Check size={14} />}</button>)}</>}
    </Menu>}
  </div>;
}

const FEW = 4;
export function FilterBar({ F, noun }) {
  const { spec, options, state, set, active, list, total, clear } = F, [more, setMore] = useState(false);
  const all = usable(spec, options, state), used = (f) => !!state.picks[f.k]?.length;
  const shown = more || all.length <= FEW + 1 ? all : all.filter((f, i) => i < FEW || used(f));
  const pick = (k, v) => set({ picks: { ...state.picks, [k]: v } });
  return (
    <div className="flts">
      <div className="flts-r">
        <label className="flt-q"><Search size={15} /><input value={state.q} onChange={(e) => set({ q: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && set({ q: '' })} placeholder={`Search ${noun}`} aria-label={`Search ${noun}`} />{state.q && <button onClick={() => set({ q: '' })} aria-label="Clear search"><X size={14} /></button>}</label>
        {shown.map((f) => <Facet key={f.k} f={f} options={options[f.k]} picks={state.picks[f.k] || []} onChange={(v) => pick(f.k, v)} />)}
        {all.length > FEW + 1 && <button className="flt more" onClick={() => setMore(!more)} aria-expanded={more}><SlidersHorizontal size={14} />{more ? 'Fewer' : `${all.length - shown.length} more`}</button>}
        <span className="sp" />
        <Sorting F={F} />
      </div>
      {active && <div className="flts-a"><span>{list.length} of {total}</span>
        {spec.facets.flatMap((f) => (state.picks[f.k] || []).map((v) => <button key={f.k + v} className="flt-x" onClick={() => pick(f.k, state.picks[f.k].filter((x) => x !== v))} aria-label={`Remove ${labelOf(f, v)}`}><small>{f.label}</small>{labelOf(f, v)}<X size={13} /></button>))}
        <button className="flt-c" onClick={clear}>Clear all</button></div>}
    </div>
  );
}

// The filtered list, under headings when it is grouped. children(list, key) draws one group.
export function Grouped({ F, children }) {
  if (!F.list.length) return <div className="flt-0"><b>Nothing matches</b><button className="btn sm" onClick={F.clear}>Clear filters</button></div>;
  return F.groups.map((g) => <section key={g.key} className="grp">{g.label && <h2 className="grp-h">{g.label}<small>{g.list.length}</small></h2>}{children(g.list, g.key)}</section>);
}

// Chapters or episodes with their filters. children(e) draws one row.
export function UnitList({ type, list, noun, children }) {
  const F = useFilters(type, list);
  return <>{list.length > 1 && <FilterBar F={F} noun={noun} />}<Grouped F={F}>{(l) => <div className="wlist">{l.map(children)}</div>}</Grouped></>;
}
