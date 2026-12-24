// One manga page, drawn the same everywhere: storyboard, lists, reader and print.
import './manga.css';
import { memo, useId } from 'react';
import { BookOpen, ChevronDown, Check } from 'lucide-react';
import { PAGE, ORDERS, layoutOf, orderOf, panelsOf, pathOf } from '@shared/pages.js';
import { soundOf } from '@shared/onoma.js';
import { useStudio } from '../lib/store.jsx';
import { assetUrl } from '../lib/api.js';
import { Menu, useMenu } from './kit.jsx';

const VIEW = `0 0 ${PAGE.w} ${PAGE.h}`;
// Small panels lie on the others, so they are drawn last.
const stack = (list) => list.map((p, i) => ({ p, i })).sort((a, b) => !!a.p.top - !!b.p.top);

// on: the chosen panel. state: panel index → running | error. words: show what an empty panel is about.
export const MangaPage = memo(function MangaPage({ page, order = 'ltr', on, onPick, state, words, className = '' }) {
  const id = useId(), l = layoutOf(page), list = panelsOf(page, order), paper = l.night ? '#141617' : '#fff', panels = page.panels || [];
  const pick = onPick && ((i) => ({ role: 'button', tabIndex: 0, 'aria-label': `Panel ${i + 1}`, 'aria-pressed': on === i, onClick: () => onPick(i), onKeyDown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onPick(i); } } }));
  return (
    <svg className={`mg ${className}${onPick ? ' pick' : ''}`} viewBox={VIEW} aria-hidden={onPick ? undefined : 'true'}>
      <rect width={PAGE.w} height={PAGE.h} fill={paper} />
      {stack(list).map(({ p, i }) => { const f = panels[i], d = pathOf(p), b = p.box, st = state?.(i); return (
        <g key={i} className={st} {...pick?.(i)}>
          <clipPath id={`${id}${i}`}><path d={d} /></clipPath>
          {p.top && <path d={d} fill={paper} stroke={paper} strokeWidth="3.4" strokeLinejoin="round" />}
          <path className="mg-bg" d={d} />
          {f?.image ? <image href={assetUrl(f.image)} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}${i})`} />
            : words && <foreignObject x={b.x} y={b.y} width={b.w} height={b.h}><div className="mg-t"><span>{f?.action || `Panel ${i + 1}`}</span></div></foreignObject>}
          <path className="mg-line" d={d} />
        </g>); })}
      {on != null && list[on] && <path className="mg-on" d={pathOf(list[on])} />}
    </svg>
  );
});

// Just the cut of the page, for pickers and short lists.
export const PageShape = ({ page, order }) => <span className="mg-shape"><MangaPage page={{ layout: page.layout }} order={order} /></span>;

// Finished panels whose balloons were placed for reading the other way.
const misread = (chapters) => chapters.filter((c) => orderOf(null, c) !== 'scroll').flatMap((c) => c.data.pages || []).flatMap((p) => p.panels || []).filter((f) => f.image && (f.dialogue || []).filter((d) => d.text?.trim() && (d.kind !== 'sfx' || soundOf(d.text))).length > 1).length;

export function useOrder() {
  const { series, saveSeries, byType, toast } = useStudio(), order = orderOf(series);
  const set = (reading) => {
    if (reading === order) return;
    saveSeries({ data: { reading } });
    const n = (reading === 'rtl') !== (order === 'rtl') ? misread(byType.chapter || []) : 0;
    if (n) toast(`${n} drawn ${n === 1 ? 'panel has' : 'panels have'} balloons placed for the old order`);
  };
  return [order, set];
}

// Which way every manga in the project reads.
export function OrderPicker({ sm, className = 'btn' }) {
  const [order, set] = useOrder(), m = useMenu(), now = ORDERS.find((o) => o.id === order);
  return <>
    <button className={className + (sm ? ' sm' : '')} onClick={m.open} aria-haspopup="menu" title="Reading order"><BookOpen size={15} />{now.note}<ChevronDown size={14} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={264}>{ORDERS.map((o) => (
      <button key={o.id} className="mg-order" aria-checked={o.id === order} role="menuitemradio" onClick={() => { set(o.id); m.close(); }}>
        <OrderIcon id={o.id} /><span className="sp"><b>{o.label}</b><small>{o.note}</small></span>{o.id === order && <Check size={15} />}</button>))}</Menu>}
  </>;
}
const OrderIcon = ({ id }) => (
  <svg width="46" height="32" viewBox="0 0 46 32" aria-hidden="true">
    {id === 'scroll' ? <><rect x="14" y="1" width="18" height="30" rx="2" /><path d="M23 8v15M18.5 18.5 23 23l4.5-4.5" /></> : <><path d="M23 4c-5-3-14-3-21-1v26c7-2 16-2 21 1 5-3 14-3 21-1V3c-7-2-16-2-21 1zM23 4v26" /><path d={id === 'rtl' ? 'M36 16H10M15 11l-5 5 5 5' : 'M10 16h26M31 11l5 5-5 5'} /></>}
  </svg>
);
