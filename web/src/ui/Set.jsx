// The set on screen: a canvas that follows its shot, small tiles that show a setting on the real cast, and the floor plan.
import { useCallback, useEffect, useRef } from 'react';
import { eye, cameraFor, norm, restAt, standIns } from '@shared/stage.js';
import { retaken } from '@shared/blocking.js';
import { assetUrl } from '../lib/api.js';
import { drawSet, onArt, HUES } from '../lib/stage.js';
import { useTheme } from './kit.jsx';
import { portraitOf } from '../views/Record.jsx';

// clock: { current: 0..1 } read each frame while playing.
export function SetCanvas({ model, playing, loop = 2600, at = restAt(model.f), onDraw, className, ...rest }) {
  const cv = useRef(), m = useRef(); m.current = model;
  const done = useRef(); done.current = onDraw;
  const paint = useCallback((p) => {
    const c = cv.current; if (!c || !c.clientWidth) return;
    const k = Math.min(2, devicePixelRatio || 1), W = Math.round(c.clientWidth * k), H = Math.round(c.clientHeight * k);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const r = drawSet(c.getContext('2d'), W, H, { ...m.current, p });
    done.current?.({ ...r, k });
  }, []);
  useEffect(() => { if (!playing) paint(at); });
  useEffect(() => { const off = onArt(() => paint(at)), ro = new ResizeObserver(() => paint(at)); ro.observe(cv.current); return () => { off(); ro.disconnect(); }; }, [paint, at]);
  useEffect(() => {
    if (!playing) return;
    let raf; const t0 = performance.now(), tick = (now) => { const x = (now - t0) / loop; paint(x % 1.12 > 1 ? 1 : x % 1.12); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [playing, loop, paint]);
  return <canvas ref={cv} className={className} {...rest} />;
}

const PLAN = 4.4; // meters from the middle to the edge
const R = (d) => (d * Math.PI) / 180, D = (r) => (r * 180) / Math.PI;
// Top view. Drag people, turn them by their arrow, swing the camera, move the sun.
export function FloorPlan({ f, people, ents, sun, onMark, onView, onSun, onPick }) {
  const svg = useRef();
  const extras = people.length ? [] : standIns(f), c = cameraFor(f, people.length ? people : extras), e = eye(c), far = Math.hypot(e.pos[0], e.pos[2]), k = far > PLAN - 0.7 ? (PLAN - 0.7) / far : 1, cam = [e.pos[0] * k, e.pos[2] * k];
  const spot = (ev) => { const r = svg.current.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width - 0.5) * 2 * PLAN, ((ev.clientY - r.top) / r.height - 0.5) * 2 * PLAN]; };
  const drag = (fn, tap) => (ev) => {
    ev.preventDefault(); ev.stopPropagation(); const from = [ev.clientX, ev.clientY]; let moved = false;
    const mv = (m) => { if (!moved && Math.hypot(m.clientX - from[0], m.clientY - from[1]) < 3) return; moved = true; fn(spot(m)); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (!moved) tap?.(); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const r1 = (x) => Math.round(Math.max(-PLAN + 0.4, Math.min(PLAN - 0.4, x)) * 10) / 10;
  const rig = (f.shot === 'Over-the-shoulder' || f.shot === 'POV') && people.length > 1;
  const half = Math.min(60, D(Math.atan(Math.tan(R(c.fov / 2)) * (16 / 9)))), look = Math.atan2(c.aim[0] - e.pos[0], c.aim[2] - e.pos[2]);
  const ray = (a) => [cam[0] + Math.sin(a) * 12, cam[1] + Math.cos(a) * 12];
  const [l, r] = [ray(look + R(half)), ray(look - R(half))], [a, b] = people;
  const s = sun ?? 40, sp = [Math.sin(R(s)) * (PLAN - 0.35), Math.cos(R(s)) * (PLAN - 0.35)];
  const ln = a && b && Math.hypot(b.x - a.x, b.z - a.z) > 0.2 ? [(b.x - a.x) / Math.hypot(b.x - a.x, b.z - a.z), (b.z - a.z) / Math.hypot(b.x - a.x, b.z - a.z)] : null;
  return (
    <svg ref={svg} className="plan-svg" viewBox={`${-PLAN} ${-PLAN} ${PLAN * 2} ${PLAN * 2}`} role="group" aria-label="Floor plan">
      <defs><clipPath id="pface"><circle r=".36" /></clipPath><pattern id="pgrid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" className="pl-grid" /></pattern></defs>
      <rect x={-PLAN} y={-PLAN} width={PLAN * 2} height={PLAN * 2} fill="url(#pgrid)" />
      <circle r={PLAN - 0.35} className="pl-ring" />
      {ln && <line className="pl-line" x1={a.x - ln[0] * 9} y1={a.z - ln[1] * 9} x2={b.x + ln[0] * 9} y2={b.z + ln[1] * 9} />}
      <path className="pl-cone" d={`M${cam} L${l} L${r} Z`} />
      <g className="pl-sun" transform={`translate(${sp})`} onPointerDown={drag(([x, z]) => onSun(Math.round(norm(D(Math.atan2(x, z))) / 5) * 5))} opacity={sun == null ? 0.45 : 1}><title>Main light</title><circle r=".24" />{[0, 45, 90, 135, 180, 225, 270, 315].map((d) => <line key={d} x1={Math.sin(R(d)) * 0.32} y1={Math.cos(R(d)) * 0.32} x2={Math.sin(R(d)) * 0.44} y2={Math.cos(R(d)) * 0.44} />)}</g>
      <g className={'pl-cam' + (rig ? ' off' : '')} transform={`translate(${cam}) rotate(${-D(look) + 180})`} onPointerDown={drag(([x, z]) => onView({ az: Math.round(norm(D(Math.atan2(x - c.aim[0], z - c.aim[2])))) }))}><title>Camera</title><rect x="-.27" y="-.12" width=".54" height=".4" rx=".08" /><path d="M-.14 -.12 L-.22 -.36 H.22 L.14 -.12 Z" /></g>
      {extras.map((p) => <circle key={p.id} className="pl-stand" cx={p.x} cy={p.z} r=".36" />)}
      {people.map((p, i) => { const pic = portraitOf(ents[p.id]), h = R(p.face), on = f.on === p.id; return (
        <g key={p.id} transform={`translate(${p.x} ${p.z})`}>
          <g className="pl-face" onPointerDown={drag(([x, z]) => onMark(p.id, { x: p.x, z: p.z, face: Math.round(norm(D(Math.atan2(x - p.x, z - p.z))) / 5) * 5 }))}><title>Turn</title><path transform={`translate(${Math.sin(h) * 0.62} ${Math.cos(h) * 0.62}) rotate(${-p.face + 180})`} d="M0 -.2 L.2 .13 H-.2 Z" fill={HUES[i % HUES.length]} /></g>
          <g className={'pl-who' + (on ? ' on' : '')} onPointerDown={drag(([x, z]) => onMark(p.id, { x: r1(x), z: r1(z), face: p.face }), () => onPick(p.id))}><title>{ents[p.id].name}</title><circle r=".42" fill={HUES[i % HUES.length]} />{pic ? <image href={assetUrl(pic)} x="-.4" y="-.4" width=".8" height=".8" preserveAspectRatio="xMidYMin slice" clipPath="url(#pface)" /> : <text y=".14" textAnchor="middle">{ents[p.id].name[0]}</text>}</g>
        </g>); })}
    </svg>
  );
}

// A choice shown as the shot itself with that choice made. Moves and effects play while the pointer is on them.
export function Tile({ label, on, onClick, model, set, at: from, wide, children }) {
  const cv = useRef(), raf = useRef(), { dark } = useDark();
  const f = retaken(model.f, set), at = from ?? restAt(f), box = useRef(f); box.current = { ...model, f, plain: true, dark };
  const paint = useCallback((p) => { const c = cv.current; if (!c?.clientWidth) return; const k = Math.min(2, devicePixelRatio || 1); const W = Math.round(c.clientWidth * k), H = Math.round(c.clientHeight * k); if (c.width !== W) { c.width = W; c.height = H; } drawSet(c.getContext('2d'), W, H, { ...box.current, p }); }, []);
  useEffect(() => { if (!raf.current) paint(at); });
  useEffect(() => { const off = onArt(() => paint(at)); return () => { off(); cancelAnimationFrame(raf.current); }; }, [paint, at]);
  const play = () => { if (raf.current || ((f.move || 'Static') === 'Static' && !f.fx?.length)) return; const t0 = performance.now(); const tick = (now) => { const x = ((now - t0) / 2200) % 1.15; paint(Math.min(1, x)); raf.current = requestAnimationFrame(tick); }; raf.current = requestAnimationFrame(tick); };
  const stop = () => { cancelAnimationFrame(raf.current); raf.current = null; paint(at); };
  return <button type="button" className={'tl' + (on ? ' on' : '') + (wide ? ' wide' : '')} aria-pressed={!!on} onClick={onClick} onPointerEnter={play} onPointerLeave={stop} onFocus={play} onBlur={stop}><canvas ref={cv} /><span>{label}</span>{children}</button>;
}
export const useDark = () => ({ dark: useTheme()[0] === 'dark' });
