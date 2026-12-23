// The map itself: zoom, pan, pins, borders and the drawing tools. It reports what the user did; World.jsx saves it.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Plus, Minus, Maximize, MousePointer2, MapPin, PenTool, Wand2, Brush, Move, Scissors, Droplets, Undo2, Redo2 } from 'lucide-react';
import { ringsOf } from '@shared/world.js';
import { assetUrl } from '../lib/api.js';
import { renderMap, landMaskUrl } from '../lib/mapgen.js';
import { isRegion, colorOf, regionAt, centroid, contains, ancestors, area } from '../lib/regions.js';
import { nudge, dense } from '../lib/trace.js';

const pt = ([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`;
export const pathOf = (rings) => rings.map((r) => `M${r.map(pt).join('L')}Z`).join('');
const labelAt = (l) => (l.data.area?.length ? (l.data.pin && ringsOf(l.data).some((r) => contains(r, l.data.pin)) ? l.data.pin : centroid(l.data.area)) : l.data.pin);

export function ProcMap({ p }) {
  const ref = useRef();
  useEffect(() => { renderMap(ref.current, p || {}); }, [JSON.stringify(p)]);
  return <canvas ref={ref} />;
}
function useMask(proc) {
  const key = proc ? [proc.seed, proc.shape, proc.rough, proc.coast, proc.scale, proc.sea].join('|') : '';
  return useMemo(() => (proc ? landMaskUrl(proc) : null), [key]);
}

// Region fills and borders. Children are clipped to their parents; everything to land on generated maps.
export function RegionLayer({ regions, proc, sel, ents, uid = 'm', fill = 1 }) {
  const mask = useMask(proc), byId = Object.fromEntries(regions.map((r) => [r.id, r]));
  const drawn = regions.filter((r) => r.data.area?.length).sort((a, b) => area(b.data.area) - area(a.data.area));
  const chain = (r) => ancestors(r, ents || byId).filter((id) => byId[id]?.data.area?.length).reverse();
  const wrap = (ids, el) => ids.reduceRight((acc, id) => <g clipPath={`url(#${uid}c-${id})`}>{acc}</g>, el);
  return (
    <svg className="regions" viewBox="0 0 1000 1000" preserveAspectRatio="none">
      <defs>
        {mask && <mask id={uid + 'land'} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000"><image href={mask} x="0" y="0" width="1000" height="1000" preserveAspectRatio="none" /></mask>}
        {drawn.map((r) => <clipPath key={r.id} id={`${uid}c-${r.id}`}><path d={pathOf(ringsOf(r.data))} /></clipPath>)}
      </defs>
      <g mask={mask ? `url(#${uid}land)` : undefined}>
        {drawn.map((r) => {
          const c = colorOf(r), depth = chain(r).length, on = sel === r.id;
          return <g key={r.id}>{wrap(chain(r), <path d={pathOf(ringsOf(r.data))} fill={c} fillOpacity={(on ? 0.36 : depth ? 0.14 : 0.22) * fill} stroke={c} strokeOpacity={on ? 1 : 0.85} style={{ strokeWidth: `calc(${on ? 3 : depth ? 1.2 : 2}px * var(--iz, 1))`, strokeDasharray: depth ? 'calc(5px * var(--iz, 1)) calc(4px * var(--iz, 1))' : undefined }} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}</g>;
        })}
      </g>
    </svg>
  );
}

export const TOOLS = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer2 },
  { id: 'place', label: 'Add place', key: 'P', icon: MapPin },
  { id: 'draw', label: 'Draw border', key: 'D', icon: PenTool },
  { id: 'wand', label: 'Trace area', key: 'W', icon: Wand2 },
  { id: 'brush', label: 'Paint land', key: 'B', icon: Brush },
  { id: 'push', label: 'Push border', key: 'M', icon: Move },
  { id: 'split', label: 'Split', key: 'S', icon: Scissors },
];
const typing = (e) => e.target.closest?.('input,textarea,select,[contenteditable=true],.overlay');

export default function MapCanvas({ map, proc, aspect, regions, places, ents, layers, sel, setSel, tool, setTool, opts, setOpts, on, busy, camRef, undo, redo, drawFor, canUndo, canRedo, ties, onOpen, onDropPlace }) {
  const box = useRef(), inner = useRef();
  const [dim, setDim] = useState({ w: 0, h: 0 });
  const [cam, setCam] = useState({ k: 1, x: 0, y: 0 });
  const [path, setPath] = useState([]); // line being drawn, 0..1
  const [live, setLive] = useState(null); // geometry while a border is being pushed
  const [pinAt, setPinAt] = useState(null); // pin being dragged
  const [hover, setHover] = useState(null), [cur, setCur] = useState(null), [held, setHeld] = useState(false);
  const now = useRef(); now.current = { cam, dim, path, tool, opts, sel, regions, ents };

  useLayoutEffect(() => { const f = () => { const b = box.current; if (b) setDim({ w: b.clientWidth, h: b.clientHeight }); }; f(); const ro = new ResizeObserver(f); ro.observe(box.current); return () => ro.disconnect(); }, []);
  // The whole map fits at zoom 1.
  const fit = aspect && dim.w ? (dim.w / dim.h > aspect ? { h: dim.h, w: dim.h * aspect } : { w: dim.w, h: dim.w / aspect }) : { w: 0, h: 0 };
  const hold = useCallback((c) => { // never lose the map off the edge
    const k = Math.min(16, Math.max(1, c.k)), W = fit.w * k, H = fit.h * k, one = (v, size, room) => (size <= room ? (room - size) / 2 : Math.min(room * 0.35, Math.max(room * 0.65 - size, v)));
    return { k, x: one(c.x, W, dim.w), y: one(c.y, H, dim.h) };
  }, [fit.w, fit.h, dim.w, dim.h]);
  useEffect(() => setCam((c) => hold(c)), [hold]);
  useEffect(() => { setCam(hold({ k: 1, x: 0, y: 0 })); setPath([]); }, [map.id]);
  const zoom = useCallback((f, cx, cy) => setCam((c) => { const k = Math.min(16, Math.max(1, c.k * f)), x = cx ?? dim.w / 2, y = cy ?? dim.h / 2, r = k / c.k; return hold({ k, x: x - (x - c.x) * r, y: y - (y - c.y) * r }); }), [hold, dim]);
  useEffect(() => {
    const b = box.current, f = (e) => { e.preventDefault(); const r = b.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top); };
    b.addEventListener('wheel', f, { passive: false }); return () => b.removeEventListener('wheel', f);
  }, [zoom]);
  // What is on screen, for reading only that part; and a way to bring a place into view.
  if (camRef) camRef.current = {
    view: () => { const W = fit.w * cam.k, H = fit.h * cam.k, x = Math.max(0, -cam.x / W), y = Math.max(0, -cam.y / H); return { x, y, w: Math.min(1, (dim.w - cam.x) / W) - x, h: Math.min(1, (dim.h - cam.y) / H) - y }; },
    zoomed: cam.k > 1.15,
    show: (p) => setCam((c) => { const k = Math.max(c.k, 1), X = p.x * fit.w * k + c.x, Y = p.y * fit.h * k + c.y; return X > 60 && Y > 40 && X < dim.w - 60 && Y < dim.h - 40 ? c : hold({ k, x: dim.w / 2 - p.x * fit.w * k, y: dim.h / 2 - p.y * fit.h * k }); }),
  };

  const at = (ev) => { const r = inner.current.getBoundingClientRect(); return { x: +Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)).toFixed(4), y: +Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)).toFixed(4) }; };
  const track = (ev, move, up) => {
    const from = [ev.clientX, ev.clientY]; let moved = false;
    const mv = (e) => { if (!moved && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 4) return; moved = true; move(e); };
    const end = (e) => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); up?.(e, moved); };
    addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };
  const pan = (ev, tap) => { const c0 = now.current.cam, x0 = ev.clientX, y0 = ev.clientY; track(ev, (e) => setCam(hold({ ...c0, x: c0.x + e.clientX - x0, y: c0.y + e.clientY - y0 })), (e, moved) => !moved && tap?.(e)); };
  const finish = () => { const p = now.current.path; setPath([]); if (p.length > 2) on.draw(p); };

  const down = (ev) => {
    if (ev.button === 1 || held || (ev.button === 0 && tool === 'select')) { ev.preventDefault(); return pan(ev, held || ev.button === 1 ? null : (e) => setSel(regionAt(regions, at(e), ents)?.id || null)); }
    if (ev.button !== 0 || busy) return;
    const p = at(ev), xy = [p.x, p.y];
    if (tool === 'place') return pan(ev, () => on.add(p));
    if (tool === 'wand') return pan(ev, () => (opts.water ? on.water(p) : on.wand(p)));
    if (tool === 'draw') {
      const had = now.current.path;
      if (had.length > 2 && Math.hypot((had[0][0] - p.x) * aspect, had[0][1] - p.y) * cam.k < 0.022) return finish();
      setPath([...had, xy]);
      let last = xy; const step = 0.004 / cam.k;
      return track(ev, (e) => { const q = at(e); if (Math.hypot((q.x - last[0]) * aspect, q.y - last[1]) > step) { last = [q.x, q.y]; setPath((l) => [...l, last]); } }, (e, moved) => { if (moved && now.current.path.length > 12) finish(); });
    }
    if (tool === 'brush' || tool === 'split') {
      if (tool === 'split' && !now.current.regions.find((r) => r.id === sel)?.data.area?.length) return setSel(regionAt(regions, p, ents)?.id || null);
      let line = [xy]; setPath(line);
      const erase = opts.erase || ev.altKey;
      return track(ev, (e) => { const q = at(e); line = [...line, [q.x, q.y]]; setPath(line); }, () => { setPath([]); if (tool === 'brush') on.paint(line, erase, opts.size / cam.k); else if (line.length > 1) on.split(line); });
    }
    if (tool === 'push') {
      const r = (opts.size * 1.6) / cam.k, shapes = regions.filter((x) => x.data.area?.length).map((x) => ({ id: x.id, rings: ringsOf(x.data) })).filter((x) => x.rings.some((q) => q.some(([a, b], i) => { const [c, d] = q[(i + 1) % q.length], L = ((c - a) * aspect) ** 2 + (d - b) ** 2, t = Math.max(0, Math.min(1, ((p.x - a) * aspect * (c - a) * aspect + (p.y - b) * (d - b)) / (L || 1))); return Math.hypot((a + (c - a) * t - p.x) * aspect, b + (d - b) * t - p.y) < r; })))
        .map((x) => ({ ...x, rings: x.rings.map((q) => dense(q, p, r, aspect, 0.01 / Math.sqrt(cam.k))) }));
      if (!shapes.length) return pan(ev);
      let out = null;
      track(ev, (e) => { const q = at(e); out = Object.fromEntries(shapes.map(({ id, rings }) => { const [a, ...rest] = rings.map((z) => nudge(z, p, q, r, aspect).map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])); return [id, { area: a, islands: rest.length ? rest : undefined }]; })); setLive(out); }, () => { setLive(null); if (out) on.shape(out); });
    }
  };
  const vertex = (r, i) => (ev) => {
    ev.stopPropagation(); let out = null;
    track(ev, (e) => { const q = at(e); out = { [r.id]: { area: r.data.area.map((v, k) => (k === i ? [q.x, q.y] : v)), islands: r.data.islands } }; setLive(out); }, (e, moved) => { setLive(null); if (moved) on.shape(out); });
  };
  const pinDown = (l) => (ev) => {
    if (ev.button !== 0 || !['select', 'place'].includes(tool) || held) return;
    ev.stopPropagation(); let q = null;
    track(ev, (e) => { q = at(e); setPinAt({ id: l.id, ...q }); }, (e, moved) => { setPinAt(null); setSel(l.id); if (moved && q) on.pin(l.id, q); });
  };

  useEffect(() => {
    const k = (e) => {
      if (typing(e) || document.querySelector('.menu, .overlay')) return;
      if (e.code === 'Space') { e.preventDefault(); setHeld(e.type === 'keydown'); return; }
      if (e.type !== 'keydown') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo(); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' && path.length) return finish();
      if (e.key === 'Escape') { if (path.length) setPath([]); else if (tool !== 'select') setTool('select'); else setSel(null); return; }
      if (e.key === 'Backspace' && path.length) return setPath((p) => p.slice(0, -1));
      if (e.key === '[' || e.key === ']') return setOpts({ size: Math.min(0.2, Math.max(0.008, opts.size * (e.key === ']' ? 1.25 : 0.8))) });
      const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase()); if (t) setTool(t.id);
    };
    addEventListener('keydown', k, true); addEventListener('keyup', k); return () => { removeEventListener('keydown', k, true); removeEventListener('keyup', k); };
  }, [path, tool, opts, undo, redo, setTool, setSel, setOpts]);
  useEffect(() => setPath([]), [tool]);

  const shown = live ? regions.map((r) => (live[r.id] ? { ...r, data: { ...r.data, ...live[r.id] } } : r)) : regions;
  const me = shown.find((r) => r.id === sel), verts = tool === 'select' && me?.data.area?.length <= 60;
  const brushy = tool === 'brush' || tool === 'push', rad = ((tool === 'push' ? opts.size * 1.6 : opts.size) / cam.k);
  const line = path.map(pt).join(' '), nib = opts.size / cam.k;
  const tip = busy ? '' : tool === 'draw' ? (path.length ? 'Click the first point or press Enter to close' : drawFor ? `Draw the border of ${drawFor.name}` : 'Click or drag to draw a new region')
    : tool === 'place' ? 'Click to add a place' : tool === 'split' ? (me?.data.area?.length ? `Draw a line across ${me.name}` : 'Click the region to split')
    : tool === 'wand' ? (opts.water ? 'Click the sea' : drawFor ? `Click the land of ${drawFor.name}` : 'Click a nation on the map') : tool === 'brush' ? (me ? `${opts.erase ? 'Erase from' : 'Paint'} ${me.name}` : 'Paint a new region') : tool === 'push' ? 'Drag a border' : '';
  const links = ties ? regions.flatMap((r) => (r.data.ties || []).map((t) => ({ a: r, b: regions.find((x) => x.id === t.target), is: t.is }))).filter((x) => x.b && labelAt(x.a) && labelAt(x.b)) : [];

  return (
    <div ref={box} className={`wm t-${tool}${held ? ' held' : ''}`} onPointerDown={down} onDoubleClick={() => tool === 'draw' && finish()} onAuxClick={(e) => e.preventDefault()}
      onPointerMove={(ev) => { if (brushy) { const r = box.current.getBoundingClientRect(); setCur([ev.clientX - r.left, ev.clientY - r.top]); } if (tool === 'select' && !ev.buttons) { const r = regionAt(regions, at(ev), ents)?.id || null; if (r !== hover) setHover(r); } }}
      onPointerLeave={() => { setHover(null); setCur(null); }} onDragOver={(e) => e.dataTransfer.types.includes('ink/place') && e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData('ink/place'); if (id) { e.preventDefault(); onDropPlace(id, at(e)); } }}>
      <div ref={inner} className={'wm-in' + (layers.names ? '' : ' quiet')} style={{ width: fit.w, height: fit.h, transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`, '--iz': 1 / cam.k }}>
        {map.data.image ? <img src={assetUrl(map.data.image)} alt={map.name} draggable={false} style={{ opacity: map.data.fade ? 1 - map.data.fade : undefined }} /> : <ProcMap p={proc} />}
        {layers.borders && <RegionLayer regions={shown} proc={proc} sel={sel || hover} ents={ents} fill={proc ? 1 : 0.55} />}
        {links.length > 0 && <svg className="regions" viewBox="0 0 1000 1000" preserveAspectRatio="none">{links.map(({ a, b, is }, i) => { const p = labelAt(a), q = labelAt(b); return <line key={i} x1={p.x * 1000} y1={p.y * 1000} x2={q.x * 1000} y2={q.y * 1000} className={`tie ${/war|rival/i.test(is) ? 'bad' : /uneasy/i.test(is) ? 'warn' : 'ok'}`} vectorEffect="non-scaling-stroke"><title>{`${a.name}, ${is.toLowerCase()}, ${b.name}`}</title></line>; })}</svg>}
        {path.length > 0 && <svg className="regions" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          {tool === 'brush' ? null : <polyline points={line} fill={tool === 'draw' ? 'color-mix(in srgb, var(--acc) 18%, transparent)' : 'none'} stroke="var(--acc)" style={{ strokeWidth: 'calc(2px * var(--iz))' }} vectorEffect="non-scaling-stroke" />}</svg>}
        {path.length > 0 && tool === 'brush' && <svg className="regions" viewBox={`0 0 ${1000 * aspect} 1000`}><polyline points={(path.length > 1 ? path : [path[0], path[0]]).map(([x, y]) => `${x * 1000 * aspect},${y * 1000}`).join(' ')} fill="none" stroke={opts.erase ? '#fff' : me ? colorOf(me) : 'var(--acc)'} strokeOpacity=".55" strokeWidth={nib * 2000} strokeLinecap="round" strokeLinejoin="round" /></svg>}
        {tool === 'draw' && path.length > 0 && path.length < 40 && path.map(([x, y], i) => <span key={i} className={'vtx' + (i ? '' : ' first')} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />)}
        {verts && me.data.area.map(([x, y], i) => <span key={i} className="vtx edit" style={{ left: `${x * 100}%`, top: `${y * 100}%` }} onPointerDown={vertex(me, i)} />)}
        {tool === 'wand' && (map.data.water || []).map((p, i) => <button key={i} className="wm-water" title="Remove" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} onPointerDown={(e) => { e.stopPropagation(); on.water(p, i); }}><Droplets size={13} /></button>)}
        {shown.map((r) => {
          // A picture has its own names printed on it, so only the region in hand is named there.
          const p = labelAt(r); if (!p || !(layers.names || sel === r.id || hover === r.id || !r.data.area?.length)) return null;
          const depth = ancestors(r, ents).filter((id) => regions.some((x) => x.id === id)).length;
          return <button key={r.id} className={'rlabel' + (depth ? ' sub' : '') + (sel === r.id ? ' on' : '')} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, '--c': colorOf(r) }} onPointerDown={r.data.area?.length ? (e) => { if (tool === 'select' && e.button === 0 && !held) { e.stopPropagation(); setSel(r.id); } } : pinDown(r)} onDoubleClick={() => onOpen(r.id)}>{r.name}</button>;
        })}
        {layers.pins && places.filter((l) => l.data.pin).map((l) => { const p = pinAt?.id === l.id ? pinAt : l.data.pin; return (
          <button key={l.id} className={`pin k-${l.data.kind} ${sel === l.id ? 'on' : ''}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} onPointerDown={pinDown(l)} onDoubleClick={() => onOpen(l.id)}><span className="tag">{l.name}</span><span className="dot" /></button>); })}
      </div>
      {brushy && cur && <span className={'wm-nib' + (opts.erase && tool === 'brush' ? ' erase' : '')} style={{ left: cur[0], top: cur[1], width: rad * 2 * fit.h * cam.k, height: rad * 2 * fit.h * cam.k }} />}
      <div className="wm-tools" onPointerDown={(e) => e.stopPropagation()}>
        {TOOLS.map((t) => <button key={t.id} className={tool === t.id ? 'on' : ''} onClick={() => setTool(t.id)} title={`${t.label} (${t.key})`} aria-label={t.label} aria-pressed={tool === t.id}><t.icon size={17} /></button>)}
        <i /><button onClick={undo} disabled={!canUndo} title="Undo (Ctrl Z)" aria-label="Undo"><Undo2 size={17} /></button><button onClick={redo} disabled={!canRedo} title="Redo (Ctrl Shift Z)" aria-label="Redo"><Redo2 size={17} /></button>
      </div>
      <div className="wm-zoom" onPointerDown={(e) => e.stopPropagation()}><button onClick={() => zoom(1.5)} title="Zoom in" aria-label="Zoom in"><Plus size={16} /></button><button onClick={() => zoom(1 / 1.5)} title="Zoom out" aria-label="Zoom out"><Minus size={16} /></button><button onClick={() => setCam(hold({ k: 1, x: 0, y: 0 }))} title="Whole map" aria-label="Whole map"><Maximize size={15} /></button></div>
      {(tip || busy) && <div className="maphint">{busy || tip}</div>}
    </div>
  );
}
