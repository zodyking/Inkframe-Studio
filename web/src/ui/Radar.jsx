// The stat chart: one corner per stat, 0 in the middle and the best there is at the edge.
import { useRef, useState } from 'react';
import { along, corner, kept, shown } from '@shared/stats.js';
import './radar.css';

const GAP = 16;
const pts = (list, r) => list.map((v, i) => corner(i, list.length, v ?? 0, r).map((x) => x.toFixed(1)).join(',')).join(' ');
const nearest = (n, x, y) => { let best = 0, top = -Infinity; for (let i = 0; i < n; i++) { const [ux, uy] = corner(i, n, 100, 1), d = x * ux + y * uy; if (d > top) { top = d; best = i; } } return best; };

// axes: [{ id, name, hint, value, open }] · was, other: more shapes, as lists of values · onChange(id, value) makes it draggable
export function Radar({ axes, was, other, scale, onChange, width = 500, font = 15, values, label }) {
  const svg = useRef(), [held, setHeld] = useState(-1), n = axes.length;
  if (n < 3) return <Bars axes={axes} scale={scale} />;
  // As large as the longest names leave room for.
  const r = Math.max(56, Math.min(width * .37, ...axes.map((a, i) => { const [c] = corner(i, n, 100, 1), w = a.name.length * font * .56, side = Math.abs(c) > .1; return side ? (width / 2 - 4 - w) / Math.abs(c) - GAP : Infinity; })));
  const line = values ? font * 2.3 : font, height = r * 2 + GAP * 2 + line * 2 + 4, cy = GAP + line + r + 2;
  const read = (e) => { const b = svg.current.getBoundingClientRect(), k = width / b.width; return [(e.clientX - b.left) * k - width / 2, (e.clientY - b.top) * k - cy]; };
  const put = (i, x, y) => onChange(axes[i].id, kept(shown(along(i, n, x, y, r), scale), scale));
  const grab = onChange ? {
    onPointerDown: (e) => { const [x, y] = read(e); if (Math.hypot(x, y) > r + 14) return; const i = nearest(n, x, y); svg.current.setPointerCapture(e.pointerId); setHeld(i); put(i, x, y); },
    onPointerMove: (e) => { if (held >= 0) put(held, ...read(e)); },
    onPointerUp: () => setHeld(-1), onPointerCancel: () => setHeld(-1),
  } : {};
  return (
    <svg ref={svg} className={'radar' + (onChange ? ' live' : '')} viewBox={`0 0 ${width} ${height.toFixed(0)}`} role="img" aria-label={label || axes.map((a) => `${a.name} ${a.value == null ? 'not set' : shown(a.value, scale)}`).join(', ')} {...grab}>
      <g transform={`translate(${width / 2} ${cy.toFixed(1)})`}>
        {[100, 80, 60, 40, 20].map((v) => <polygon key={v} className="rd-ring" points={pts(axes.map(() => v), r)} />)}
        {axes.map((a, i) => { const [x, y] = corner(i, n, 100, r); return <line key={a.id} className={'rd-ring' + (held === i ? ' on' : '')} x2={x} y2={y} />; })}
        {was && <polygon className="rd-was" points={pts(was, r)} />}
        {other && <polygon className="rd-b" points={pts(other, r)} />}
        <polygon className="rd-a" points={pts(axes.map((a) => a.value), r)} />
        {other?.map((v, i) => { const [x, y] = corner(i, n, v ?? 0, r); return <circle key={i} className="rd-dot b" cx={x} cy={y} r={4} />; })}
        {axes.map((a, i) => { const [x, y] = corner(i, n, a.value ?? 0, r); return <circle key={a.id} className="rd-dot" cx={x} cy={y} r={onChange ? (held === i ? 8 : 6) : 4} />; })}
        {axes.map((a, i) => {
          const [ux, uy] = corner(i, n, 100, 1), x = ux * (r + GAP), y = uy * (r + GAP), h = values ? font * 1.15 : 0;
          const ty = uy < -.9 ? y - h + 2 : uy > .9 ? y + font * .8 : y + font * .35 - h / 2;
          return <text key={a.id} x={x} y={ty} fontSize={font} textAnchor={Math.abs(ux) < .1 ? 'middle' : ux > 0 ? 'start' : 'end'} className={'rd-t' + (a.open ? ' link' : '') + (held === i ? ' on' : '')} onClick={a.open}>
            {a.hint && <title>{a.hint}</title>}<tspan>{a.name}</tspan>{values && <tspan className="rd-v" x={x} dy={font * 1.15}>{a.value == null ? '–' : shown(a.value, scale)}</tspan>}</text>;
        })}
      </g>
    </svg>
  );
}

// One or two stats make no shape, so they are lines.
export const Bars = ({ axes, scale }) => <div className="rd-bars">{axes.map((a) => <div key={a.id}><span title={a.hint}>{a.open ? <a className="wl" onClick={a.open}>{a.name}</a> : a.name}</span><i><b style={{ width: `${a.value || 0}%` }} /></i><em>{a.value == null ? '–' : shown(a.value, scale)}</em></div>)}</div>;
