// The first page of the series, drawn as it becomes known: every panel is one thing the interview has to find out.
// Its outline is inked as the answer settles, and the real map, people and pictures move in while the series is built.
import { useEffect, useMemo, useState } from 'react';
import { TOPICS } from '@shared/wizard.js';
import { artOf } from '@shared/world.js';
import { cutout } from '@shared/workflow.js';
import { frames } from '@shared/director.js';
import { sampleOf } from '@shared/style.js';
import { DEFAULTS, renderMap } from '../../lib/mapgen.js';
import { assetUrl } from '../../lib/api.js';

const W = 600, H = 860;
const SHAPE = {
  premise: [[24, 24], [576, 24], [576, 150], [24, 174]], world: [[24, 186], [374, 171], [354, 402], [24, 402]],
  nations: [[386, 170], [576, 162], [576, 280], [377, 280]], rules: [[376, 292], [576, 292], [576, 402], [366, 402]],
  lead: [[24, 414], [332, 414], [292, 642], [24, 642]], circle: [[344, 414], [576, 414], [576, 524], [325, 524]],
  foe: [[323, 536], [576, 536], [576, 642], [304, 642]], opening: [[24, 654], [576, 654], [576, 836], [24, 836]],
};
export const pts = (p) => p.map((q) => q.join()).join(' ');
export const box = (p) => { const x = p.map((q) => q[0]), y = p.map((q) => q[1]), l = Math.min(...x), t = Math.min(...y); return { x: l, y: t, width: Math.max(...x) - l, height: Math.max(...y) - t }; };

// Speed lines: long thin wedges pointing at one spot.
export const lines = (cx, cy, inner, n, seed = 1) => { let r = seed, d = ''; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + rnd() * 0.05, w = 0.008 + rnd() * 0.022, q = inner * (0.75 + rnd() * 0.6); d += `M${cx + Math.cos(a) * q} ${cy + Math.sin(a) * q}L${cx + Math.cos(a - w) * 900} ${cy + Math.sin(a - w) * 900}L${cx + Math.cos(a + w) * 900} ${cy + Math.sin(a + w) * 900}Z`; } return d; };
export const star = (cx, cy, R, r, n) => Array.from({ length: n * 2 }, (_, i) => { const a = (i * Math.PI) / n - Math.PI / 2, q = i % 2 ? r : R; return `${cx + Math.cos(a) * q},${cy + Math.sin(a) * q}`; }).join(' ');
const BUST = 'M50 14c-13 0-21 9-21 22 0 8 3 15 8 20l-1 8c-14 3-25 9-28 22v90h84V86c-3-13-14-19-28-22l-1-8c5-5 8-12 8-20 0-13-8-22-21-22z';
export const Bust = ({ x, y, k, ...p }) => <path d={BUST} transform={`translate(${x} ${y}) scale(${k})`} {...p} />;
const STROKE = 'M14.2 46.8c-1.6 2.6.4 5.6 3.6 4.4 3-1.2 5.2-3.4 7.8-6C33 37.4 41 27.5 48.6 17.2c1.1-1.5-.6-3-2-1.8C37.2 23.6 28 31.8 19.6 40.6c-2.2 2.2-4.1 4-5.4 6.2z';

// What stands in a panel until there is a picture for it.
const ART = {
  premise: () => <><path d={lines(470, 96, 60, 84, 3)} fill="#ffd23f" /><path d={STROKE} transform="translate(408 26) scale(2.1)" fill="#171a1b" /></>,
  world: () => <><rect x="24" y="160" width="360" height="250" fill="url(#wzp-t1)" /><circle cx="246" cy="262" r="56" fill="#ffd23f" /><path d="M24 330l54-46 40 30 62-64 48 52 44-30 100 60v80H24z" fill="#aeb6b7" /><path d="M24 402v-52h26v-34h18v26h34v-60l12-18 12 18v72h40v-22h22v-34h16v34h44v-18h28v40h52v44z" fill="#171a1b" /></>,
  nations: ({ plan }) => { const c = plan?.nations.map((n) => n.color) || []; return <>{[0, 1, 2].map((i) => <g key={i} transform={`translate(${412 + i * 56} ${196 + (i % 2) * 12})`}><path d="M0 0v120" stroke="#171a1b" strokeWidth="4" /><path className="wzp-flag" d="M2 2c14-6 24 6 40 0v40c-16 6-26-6-40 0z" fill={c[i] || ['#ffd23f', '#171a1b', '#aeb6b7'][i]} style={{ '--i': i }} /></g>)}</>; },
  rules: () => <><path d={lines(474, 347, 40, 60, 8)} fill="#171a1b" /><polygon className="wzp-star" points={star(474, 347, 46, 18, 8)} fill="#ffd23f" stroke="#171a1b" strokeWidth="3" /></>,
  lead: () => <><path d={lines(160, 500, 92, 90, 5)} fill="#171a1b" opacity=".85" /><Bust x={34} y={420} k={2.5} fill="#ffd23f" stroke="#171a1b" strokeWidth="1.6" /></>,
  circle: () => <><rect x="320" y="410" width="260" height="120" fill="url(#wzp-t1)" /><Bust x={352} y={432} k={1.05} fill="#8f9a9a" /><Bust x={478} y={428} k={1.05} fill="#566061" /><Bust x={410} y={418} k={1.25} fill="#171a1b" stroke="#fff" strokeWidth="2" /></>,
  foe: () => <><rect x="300" y="530" width="280" height="116" fill="#171a1b" /><path d={lines(446, 590, 60, 50, 9)} fill="#3d4648" /><Bust x={352} y={530} k={1.9} fill="#000" /><path className="wzp-eyes" d="M418 602l24 9-20 2zM474 602l-24 9 20 2z" fill="#ffd23f" /></>,
  opening: () => <><path d={lines(300, 745, 120, 96, 12)} fill="#e0412a" opacity=".9" /><g transform="translate(212 662) scale(2.6)"><path d="M14 26V14h16M50 38v12H34" transform="translate(2 0)" fill="none" stroke="#171a1b" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" /><path d={STROKE} transform="translate(2 0)" fill="#ffd23f" stroke="#171a1b" strokeWidth=".8" /></g></>,
};

function useMap(plan) {
  const key = plan ? JSON.stringify(plan.map) : '', [url, setUrl] = useState('');
  useEffect(() => { if (!key) return setUrl(''); const t = setTimeout(() => { const c = document.createElement('canvas'); renderMap(c, { ...DEFAULTS, ...JSON.parse(key), seed: 7 }); setUrl(c.toDataURL('image/jpeg', 0.88)); }, 60); return () => clearTimeout(t); }, [key]);
  return url;
}
const first = (list) => (list || []).map((v) => v?.asset).find(Boolean);

// The newest picture for each panel, from what is already saved.
function usePictures({ byType, series, unit, plan }) {
  const map = useMap(plan);
  return useMemo(() => {
    const all = (t) => byType[t] || [], who = all('character'), role = (r) => who.filter((c) => r.includes(c.data.role)), pic = (id) => id && { src: assetUrl(id) }, body = (l, n) => { const ids = l.map(cutout).filter(Boolean).slice(0, n); return ids.length ? { cast: ids.map(assetUrl) } : null; };
    const lead = role(['Protagonist'])[0], foes = role(['Antagonist', 'Rival']), shots = unit ? frames(unit).map((x) => x.f.image).filter(Boolean) : [];
    return {
      premise: pic(sampleOf(series.data, unit?.type === 'chapter' ? 'manga' : 'anime')?.asset), world: pic(all('world').map((w) => first(w.data.images)).find(Boolean)) || (map && { src: map }),
      nations: pic(all('location').map(artOf).find(Boolean)), rules: pic([...all('power'), ...all('item')].map((e) => first(e.data.images)).find(Boolean)),
      lead: lead && body([lead], 1), circle: body(who.filter((c) => c !== lead && !foes.includes(c)), 3), foe: body(foes, 1), opening: pic(shots.at(-1)),
    };
  }, [byType, series, unit, map]);
}

export default function Page({ s, byType, series, active }) {
  const plan = s.plan, unit = [...(byType.chapter || []), ...(byType.episode || [])].find((e) => e.id === s.build?.made?.unit), art = usePictures({ byType, series, unit, plan });
  const lead = plan?.cast.find((c) => c.role === 'Protagonist') || plan?.cast[0], foe = plan?.cast.find((c) => c.role === 'Antagonist');
  const name = { premise: plan?.title, world: plan?.world.name, nations: plan?.nations[0]?.name, rules: (plan?.powers[0] || plan?.items[0])?.name, lead: lead?.name, circle: plan?.cast.filter((c) => c !== lead && c !== foe).map((c) => c.name.split(' ')[0]).slice(0, 3).join(', '), foe: foe?.name, opening: plan?.first.title };
  const move = (e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--rx', ((e.clientY - r.top) / r.height - 0.5).toFixed(3)); e.currentTarget.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5).toFixed(3)); };
  return <div className="wzp" onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.setProperty('--rx', 0); e.currentTarget.style.setProperty('--ry', 0); }}>
    <div className="rays" />
    <svg className="wzp-sheet" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${TOPICS.filter((t) => (s.known[t.id] || 0) >= 0.7).length} of ${TOPICS.length} panels inked`}>
      <defs>
        <pattern id="wzp-t1" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff" /><circle cx="3.5" cy="3.5" r="1.5" fill="#aeb6b7" /></pattern>
        {TOPICS.map((t) => <clipPath key={t.id} id={`wzp-${t.id}`}><polygon points={pts(SHAPE[t.id])} /></clipPath>)}
      </defs>
      <rect width={W} height={H} rx="6" fill="#fff" />
      {TOPICS.map((t, i) => {
        const k = plan ? 1 : Math.min(1, s.known[t.id] || 0), p = SHAPE[t.id], b = box(p), now = active === t.id, a = art[t.id], Motif = ART[t.id], label = name[t.id] || t.label;
        const low = ['premise', 'opening'].includes(t.id);
        return <g key={t.id} className={'wzp-p' + (k > 0 ? ' known' : '') + (now ? ' now' : '')} style={{ '--i': i }}>
          <polygon className="wzp-bed" points={pts(p)} />
          <g clipPath={`url(#wzp-${t.id})`}>
            <g className="wzp-art" style={{ opacity: k ? 0.12 + 0.88 * Math.min(1, k / 0.7) : 0 }}><Motif plan={plan} /></g>
            {a?.src && <image key={a.src.length > 200 ? 'map' : a.src} className="wzp-img" href={a.src} {...b} preserveAspectRatio="xMidYMid slice" />}
            {a?.cast && <g key={a.cast.join()} className="wzp-img"><rect {...b} fill={t.id === 'foe' ? '#c93d25' : t.id === 'lead' ? '#ffd23f' : '#fff'} /><path d={lines(b.x + b.width / 2, b.y + b.height / 2, 60, 70, 4)} fill={t.id === 'circle' ? 'url(#wzp-t1)' : '#ffffff66'} />
              {a.cast.map((src, n) => { const w = b.width / a.cast.length; return <image key={src} href={src} x={b.x + w * n - 40} y={b.y + 8} width={w + 80} height={b.height * (t.id === 'lead' ? 2.1 : 2.5)} preserveAspectRatio="xMidYMin meet" />; })}</g>}
          </g>
          <polygon className="wzp-ink" points={pts(p)} pathLength="1" style={{ strokeDashoffset: 1 - Math.min(1, k / 0.7) }} />
          {now && <polygon className="wzp-now" points={pts(p)} pathLength="1" />}
          <foreignObject x={b.x + 8} y={low ? b.y + b.height - 44 : b.y + 8 + (t.id === 'world' ? 12 : t.id === 'nations' ? 6 : 0)} width={b.width - (low ? 16 : 44)} height="36" transform={t.id === 'premise' ? 'translate(0 -24)' : undefined}><div className={'wzp-l' + (k ? ' on' : '')} key={label}><span>{label}</span></div></foreignObject>
        </g>;
      })}
    </svg>
  </div>;
}
