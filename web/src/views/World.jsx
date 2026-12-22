import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Globe, Shuffle, Upload, MapPin, ChevronRight, ChevronDown, ExternalLink, Sparkles, Trash2, MousePointer2, PenTool, SlidersHorizontal, MoreHorizontal, Layers, Wand2, Grid2x2, RefreshCw, X, Check } from 'lucide-react';
import { fieldOf } from '@shared/schema.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { renderMap, landMaskUrl, toLand, STYLES, SHAPES, CLIMATES, DEFAULTS } from '../lib/mapgen.js';
import { isRegion, colorOf, REGION_COLORS, REGION_KINDS, divide, regionAt, centroid, contains, ancestors, area } from '../lib/regions.js';
import { SmartText } from '../ui/SmartText.jsx';
import { Modal, Spinner, useAsync, AutoText, Confirm, Menu, useMenu } from '../ui/kit.jsx';
import { FieldInput } from '../ui/fields.jsx';
import { TypeIcon } from '../ui/icons.jsx';
import { portraitOf } from './Record.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { DraftSlot } from '../ui/Draft.jsx';

const rand = () => Math.floor(Math.random() * 1e6);
const inWorld = (l, wid, ents) => { let c = l, n = 0; while (c && n++ < 20) { if (c.data.world === wid) return true; if (c.data.world) return false; c = ents[c.data.parent]; } return false; };
const pt = ([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`;
const labelAt = (l) => (l.data.area?.length ? (l.data.pin && contains(l.data.area, l.data.pin) ? l.data.pin : centroid(l.data.area)) : l.data.pin);

export default function World() {
  const { byType, create, nav, sid } = useStudio();
  const worlds = byType.world || [];
  const [wid, setWid] = useState(() => localStorage.getItem('ink.world.' + sid));
  const world = worlds.find((w) => w.id === wid) || worlds[0];
  useEffect(() => { if (world) localStorage.setItem('ink.world.' + sid, world.id); }, [world, sid]);
  const { ask } = useJobs();
  if (!world) return (
    <div className="page"><div className="empty"><div className="ico"><Globe size={28} /></div><h3>Build your first world</h3>
      <button className="btn pri" style={{ marginTop: 14 }} onClick={async () => { const w = await create('world', 'New world'); setWid(w.id); }}><Plus size={16} />New world</button></div></div>
  );
  return (
    <div className="page" style={{ maxWidth: 1600 }}>
      <div className="page-h">
        <h1>World</h1>
        <div className="seg">{worlds.map((w) => <button key={w.id} className={w.id === world.id ? 'on' : ''} onClick={() => setWid(w.id)}><Globe size={14} />{w.name}</button>)}</div>
        <button className="btn ghost sm icon" title="New world" onClick={async () => { const w = await create('world', `World ${worlds.length + 1}`); setWid(w.id); }}><Plus size={15} /></button>
        <span className="sp" />
        <button className="btn" onClick={() => nav('world', world.id)}><ExternalLink size={15} />Details</button>
        <DraftSlot slot={`world:${world.id}`}><button className="btn pri" onClick={() => ask({ kind: 'worldplan', args: { world: world.id } })}><Sparkles size={16} />Generate</button></DraftSlot>
      </div>
      <Builder key={world.id} world={world} onGenerate={() => ask({ kind: 'worldplan', args: { world: world.id } })} />
    </div>
  );
}

function useMap(world) {
  const { byType, create, update } = useStudio();
  const map = (byType.map || []).find((m) => m.data.world === world.id);
  const save = async (data) => { if (map) update(map.id, (m) => ({ ...m, data: { ...data, world: world.id } })); else await create('map', world.name, { world: world.id, ...data }); };
  return [map, save];
}

function Builder({ world, onGenerate }) {
  const { byType, ents, setField, update, create, remove } = useStudio();
  const [map, saveMap] = useMap(world);
  const locs = (byType.location || []).filter((l) => inWorld(l, world.id, ents));
  const regions = locs.filter(isRegion);
  const [sel, setSel] = useState(null);
  const [tool, setTool] = useState('select');
  const [draft, setDraft] = useState([]);
  const [terrain, setTerrain] = useState(false);
  const [layers, setLayers] = useState(() => JSON.parse(localStorage.getItem('ink.layers') || '{"borders":true,"labels":true,"pins":true}'));
  const [confirm, setConfirm] = useState(null);
  useEffect(() => localStorage.setItem('ink.layers', JSON.stringify(layers)), [layers]);
  const selected = ents[sel] && inWorld(ents[sel], world.id, ents) ? ents[sel] : null;
  const proc = map && !map.data.image ? { ...DEFAULTS, ...map.data.procedural } : null;
  const onLand = (p) => (proc ? toLand(proc, p) : p);

  const finishDraw = async (pts) => {
    setDraft([]);
    if (pts.length < 3) return;
    const poly = pts.map((p) => [+p.x.toFixed(4), +p.y.toFixed(4)]);
    const c = centroid(poly);
    if (selected && isRegion(selected)) { update(selected.id, (e) => ({ ...e, data: { ...e.data, area: poly, pin: e.data.pin && contains(poly, e.data.pin) ? e.data.pin : c, color: e.data.color || colorOf(e) } })); }
    else {
      const parent = regionAt(regions, c, ents);
      const e = await create('location', parent ? 'New province' : 'New nation', { kind: parent ? 'Province' : 'Nation', ...(parent ? { parent: parent.id } : { world: world.id }), area: poly, pin: c, color: REGION_COLORS[regions.length % REGION_COLORS.length] });
      setSel(e.id);
    }
    setTool('select');
  };
  const dropPin = async (id, p) => {
    const l = ents[id];
    const host = regionAt(regions.filter((r) => r.id !== id && !ancestors(r, ents).includes(id)), p, ents);
    update(id, (e) => ({ ...e, data: { ...e.data, pin: p, ...(!e.data.parent && host && !isRegion(l) ? { parent: host.id, world: undefined } : {}) } }));
  };
  const addPlace = async (p) => {
    const host = regionAt(regions, p, ents);
    const e = await create('location', 'New place', { kind: 'City', ...(host ? { parent: host.id } : { world: world.id }), pin: p });
    setSel(e.id); setTool('select');
  };
  const autoBorders = (parent) => {
    const sibs = regions.filter((r) => (parent ? r.data.parent === parent.id : !regions.some((x) => x.id === r.data.parent)) && r.data.pin);
    if (sibs.length < 2) return;
    const go = () => { for (const r of divide(sibs.map((s) => ({ id: s.id, pin: parent ? s.data.pin : onLand(s.data.pin) })), parent?.data.area, (proc?.seed || 1) + (parent ? 7 : 0))) update(r.id, (e) => ({ ...e, data: { ...e.data, area: r.area, color: e.data.color || colorOf(e) } })); };
    if (sibs.some((s) => s.data.area?.length)) setConfirm({ title: 'Redraw these borders?', body: `${sibs.map((s) => s.name).join(', ')} get new borders from their pins.`, ok: 'Redraw', run: go });
    else go();
  };

  return (
    <div className="wb">
      <aside className="card wb-side">
        <Atlas world={world} locs={locs} sel={selected?.id} setSel={setSel} />
        {selected && <Inspector key={selected.id} l={selected} world={world} regions={regions} onTool={(t) => { setSel(selected.id); setTool(t); setDraft([]); }} onDivide={() => autoBorders(selected)} onDelete={() => setConfirm({ title: `Delete ${selected.name}?`, body: 'Places inside it stay.', ok: 'Delete', run: () => { const up = selected.data.parent; for (const k of locs.filter((x) => x.data.parent === selected.id)) update(k.id, (e) => ({ ...e, data: { ...e.data, parent: up || undefined, world: up ? undefined : world.id } })); remove(selected.id); setSel(null); } })} />}
      </aside>
      <section style={{ minWidth: 0 }}>
        {!map ? <MapEmpty world={world} onGenerate={onGenerate} onBlank={() => saveMap({ procedural: { ...DEFAULTS, seed: rand() } })} onImage={(a) => saveMap({ image: a })} /> : (
          <>
            <div className="wb-bar">
              <div className="seg">
                <button className={tool === 'select' ? 'on' : ''} onClick={() => { setTool('select'); setDraft([]); }} title="Select and move"><MousePointer2 size={14} />Select</button>
                <button className={tool === 'pin' ? 'on' : ''} onClick={() => { setTool('pin'); setDraft([]); }} title={selected && !isRegion(selected) ? `Place ${selected.name}` : 'Add a place'}><MapPin size={14} />Place</button>
                <button className={tool === 'draw' ? 'on' : ''} onClick={() => { setTool('draw'); setDraft([]); }} title={selected && isRegion(selected) ? `Draw ${selected.name}` : 'Draw a region'}><PenTool size={14} />Border</button>
              </div>
              <LayerMenu layers={layers} setLayers={setLayers} />
              <span className="sp" />
              {regions.filter((r) => !regions.some((x) => x.id === r.data.parent) && r.data.pin).length > 1 && <button className="btn sm" onClick={() => autoBorders(null)}><Grid2x2 size={14} />Auto borders</button>}
              {proc && <button className={'btn sm' + (terrain ? ' on' : '')} onClick={() => setTerrain(!terrain)}><SlidersHorizontal size={14} />Terrain</button>}
              <MapMenu world={world} regions={regions} map={map} onImage={(a) => saveMap({ image: a })} onProcedural={() => saveMap({ procedural: { ...DEFAULTS, ...map.data.procedural, seed: map.data.procedural?.seed || rand() } })} onRemove={() => setConfirm({ title: 'Remove this map?', body: 'Pins and borders stay on your places and reappear on the next map.', ok: 'Remove', run: () => remove(map.id) })} />
            </div>
            {terrain && proc && <TerrainPanel p={proc} onChange={(p) => update(map.id, (m) => ({ ...m, data: { ...m.data, procedural: p } }))} />}
            <MapCanvas map={map} proc={proc} locs={locs} regions={regions} layers={layers} sel={selected?.id} setSel={setSel} tool={tool} draft={draft} setDraft={setDraft}
              onFinish={finishDraw} onPin={dropPin} onAddPlace={addPlace} onVertex={(id, area) => setField(id, 'area', area)} />
            {layers.pins && locs.some((l) => !l.data.pin && !isRegion(l)) && <div className="row wrap" style={{ marginTop: 12 }}><span className="small mute">Unplaced</span>{locs.filter((l) => !l.data.pin && !isRegion(l)).map((l) => <span key={l.id} className="chip click" onClick={() => { setSel(l.id); setTool('pin'); }}><MapPin size={12} />{l.name}</span>)}</div>}
          </>
        )}
      </section>
      {confirm && <Confirm title={confirm.title} body={confirm.body} ok={confirm.ok} onOk={confirm.run} onClose={() => setConfirm(null)} />}
    </div>
  );
}

// ---------------- Map ----------------
function ProcMap({ p }) {
  const ref = useRef();
  useEffect(() => { renderMap(ref.current, p || {}); }, [JSON.stringify(p)]);
  return <canvas ref={ref} />;
}

function useMask(proc) {
  const key = proc ? [proc.seed, proc.shape, proc.rough, proc.coast, proc.scale, proc.sea].join('|') : '';
  return useMemo(() => (proc ? landMaskUrl(proc) : null), [key]);
}

// Region fills and borders. Children are clipped to their parents; everything to land on generated maps.
export function RegionLayer({ regions, proc, sel, ents, uid = 'm' }) {
  const mask = useMask(proc);
  const byId = Object.fromEntries(regions.map((r) => [r.id, r]));
  const drawn = regions.filter((r) => r.data.area?.length).sort((a, b) => area(b.data.area) - area(a.data.area));
  const chain = (r) => ancestors(r, ents || byId).filter((id) => byId[id]?.data.area?.length).reverse();
  const wrap = (ids, el) => ids.reduceRight((acc, id) => <g clipPath={`url(#${uid}c-${id})`}>{acc}</g>, el);
  return (
    <svg className="regions" viewBox="0 0 1000 1000" preserveAspectRatio="none">
      <defs>
        {mask && <mask id={uid + 'land'} maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1000"><image href={mask} x="0" y="0" width="1000" height="1000" preserveAspectRatio="none" /></mask>}
        {drawn.map((r) => <clipPath key={r.id} id={`${uid}c-${r.id}`}><polygon points={r.data.area.map(pt).join(' ')} /></clipPath>)}
      </defs>
      <g mask={mask ? `url(#${uid}land)` : undefined}>
        {drawn.map((r) => {
          const c = colorOf(r), depth = chain(r).length, on = sel === r.id;
          return <g key={r.id}>{wrap(chain(r), <polygon points={r.data.area.map(pt).join(' ')} fill={c} fillOpacity={on ? 0.34 : depth ? 0.14 : 0.22} stroke={c} strokeOpacity={on ? 1 : 0.85} strokeWidth={on ? 3 : depth ? 1.2 : 2} strokeDasharray={depth ? '5 4' : undefined} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}</g>;
        })}
      </g>
    </svg>
  );
}

function MapCanvas({ map, proc, locs, regions, layers, sel, setSel, tool, draft, setDraft, onFinish, onPin, onAddPlace, onVertex }) {
  const { ents, nav } = useStudio();
  const wrap = useRef(), drag = useRef(null);
  const [hover, setHover] = useState(null);
  const at = (ev) => { const r = wrap.current.getBoundingClientRect(); return { x: +Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)).toFixed(4), y: +Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)).toFixed(4) }; };
  const selected = ents[sel];
  useEffect(() => {
    const mv = (ev) => {
      const d = drag.current; if (!d) return;
      const p = at(ev); d.moved = true;
      if (d.kind === 'pin') d.p = p, wrap.current.querySelector(`[data-pin="${d.id}"]`)?.setAttribute('style', `left:${p.x * 100}%;top:${p.y * 100}%`);
      if (d.kind === 'v') { d.area = d.area.map((v, i) => (i === d.i ? [p.x, p.y] : v)); onVertex(d.id, d.area); }
    };
    const up = () => { const d = drag.current; drag.current = null; if (d?.kind === 'pin' && d.moved) onPin(d.id, d.p); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
    return () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
  }, [onPin, onVertex]);
  useEffect(() => {
    if (tool !== 'draw') return;
    const k = (e) => {
      if (e.target.closest?.('input,textarea,select')) return;
      if (e.key === 'Enter') onFinish(draft);
      if (e.key === 'Escape') setDraft([]);
      if (e.key === 'Backspace') setDraft((d) => d.slice(0, -1));
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [tool, draft, onFinish, setDraft]);

  const click = (ev) => {
    const p = at(ev);
    if (tool === 'draw') {
      if (draft.length > 2 && Math.hypot((draft[0].x - p.x) * 1.6, draft[0].y - p.y) < 0.015) return onFinish(draft);
      return setDraft([...draft, p]);
    }
    if (tool === 'pin') {
      if (selected && !isRegion(selected) && !selected.data.pin) return onPin(selected.id, p);
      return onAddPlace(p);
    }
    const r = regionAt(regions, p, ents);
    setSel(r?.id || null);
  };
  const showVerts = tool === 'select' && selected?.data.area?.length && selected.data.area.length <= 80;
  const hint = tool === 'draw' ? (draft.length ? 'Click the first point or press Enter to finish' : selected && isRegion(selected) ? `Draw the border of ${selected.name}` : 'Click to draw a new region')
    : tool === 'pin' ? (selected && !isRegion(selected) && !selected.data.pin ? `Click to place ${selected.name}` : 'Click to add a place') : null;

  return (
    <div ref={wrap} className={'mapwrap tool-' + tool} onClick={click} onDoubleClick={(ev) => { if (tool === 'draw') { ev.preventDefault(); onFinish(draft); } }}
      onMouseMove={(ev) => { if (tool === 'select' && !drag.current) { const r = regionAt(regions, at(ev), ents); if (r?.id !== hover) setHover(r?.id || null); } }} onMouseLeave={() => setHover(null)}>
      {map.data.image ? <img src={assetUrl(map.data.image)} alt="" draggable={false} /> : <ProcMap p={proc} />}
      {layers.borders && <RegionLayer regions={regions} proc={proc} sel={sel || hover} ents={ents} />}
      {draft.length > 0 && (
        <svg className="regions" viewBox="0 0 1000 1000" preserveAspectRatio="none">
          <polyline points={draft.map((d) => pt([d.x, d.y])).join(' ')} fill="color-mix(in srgb, var(--acc) 18%, transparent)" stroke="var(--acc)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {draft.map((d, i) => <span key={i} className={'vtx' + (i === 0 ? ' first' : '')} style={{ left: d.x * 100 + '%', top: d.y * 100 + '%' }} />)}
      {showVerts && selected.data.area.map((v, i) => (
        <span key={i} className="vtx edit" style={{ left: v[0] * 100 + '%', top: v[1] * 100 + '%' }} onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => { e.stopPropagation(); drag.current = { kind: 'v', id: selected.id, i, area: selected.data.area }; }} />
      ))}
      {layers.labels && regions.filter((r) => r.data.area?.length || r.data.pin).map((r) => {
        const p = labelAt(r); if (!p) return null;
        const depth = ancestors(r, ents).filter((id) => regions.some((x) => x.id === id)).length;
        return <div key={r.id} className={'rlabel' + (depth ? ' sub' : '') + (sel === r.id ? ' on' : '')} style={{ left: p.x * 100 + '%', top: p.y * 100 + '%', '--c': colorOf(r) }}
          onClick={(e) => { if (tool === 'select') { e.stopPropagation(); setSel(r.id); } }} onDoubleClick={() => nav('world', r.id)}>{r.name}</div>;
      })}
      {layers.pins && locs.filter((l) => l.data.pin && !isRegion(l)).map((l) => (
        <div key={l.id} data-pin={l.id} className={`pin k-${l.data.kind} ${sel === l.id ? 'on' : ''}`} style={{ left: l.data.pin.x * 100 + '%', top: l.data.pin.y * 100 + '%' }}
          onClick={(e) => e.stopPropagation()} onMouseDown={(ev) => { if (tool === 'draw') return; ev.stopPropagation(); setSel(l.id); drag.current = { kind: 'pin', id: l.id }; }} onDoubleClick={() => nav('world', l.id)}>
          <span className="tag">{l.name}</span><span className="dot" />
        </div>
      ))}
      {hint && <div className="maphint">{hint}</div>}
    </div>
  );
}

function LayerMenu({ layers, setLayers }) {
  const m = useMenu();
  const L = { borders: 'Borders', labels: 'Region names', pins: 'Places' };
  return <>
    <button className="btn sm icon ghost" onClick={m.open} title="Layers" aria-label="Layers"><Layers size={15} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={200}>{Object.entries(L).map(([k, v]) => <button key={k} onClick={() => setLayers({ ...layers, [k]: !layers[k] })}><span style={{ flex: 1 }}>{v}</span>{layers[k] && <Check size={14} />}</button>)}</Menu>}
  </>;
}

function useUpload(onDone) {
  const { sid } = useStudio();
  const inp = useRef();
  const el = <input ref={inp} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; if (f) onDone((await api.upload(sid, f)).id); e.target.value = ''; }} />;
  return [el, () => inp.current.click()];
}

function MapMenu({ world, regions, map, onImage, onProcedural, onRemove }) {
  const jobs = useJobs();
  const { sid } = useStudio();
  const m = useMenu();
  const canPaint = useConnected('image');
  const [el, pick] = useUpload(onImage);
  const [busy, run] = useAsync();
  const p = { ...DEFAULTS, ...map.data.procedural };
  const paint = () => run(async () => {
    const prompt = `Top-down fantasy world map of ${world.name}. ${SHAPES[p.shape]} geography, ${CLIMATES[p.climate].toLowerCase()} climate.${world.data.summary ? ` ${world.data.summary}` : ''}${regions.length ? ` Distinct terrain for ${regions.map((r) => r.name).join(', ')}.` : ''} ${({ parchment: 'Antique hand-drawn cartography on aged parchment, ink coastlines, mountain glyphs', atlas: 'Painted atlas, soft watercolor terrain, clear biome colors', anime: 'Anime illustrated world map, vivid colors, soft cel-shaded terrain', ink: 'Black and white manga-style map, ink linework, screentone shading' })[p.style]}. No text, no labels, no borders, full map edge to edge.`;
    onImage((await jobs.run('map', { prompt, aspect: '16:10' })).id);
  }, 'Map painted');
  return <>{el}
    <button className="btn sm icon ghost" onClick={m.open} aria-label="Map options" disabled={busy}>{busy ? <Spinner /> : <MoreHorizontal size={16} />}</button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>
      {canPaint && <button onClick={() => { m.close(); paint(); }}><Wand2 size={15} />Paint with AI</button>}
      <button onClick={() => { m.close(); pick(); }}><Upload size={15} />Upload map image</button>
      {map.data.image && <button onClick={() => { m.close(); onProcedural(); }}><RefreshCw size={15} />Use generated terrain</button>}
      <button onClick={() => { m.close(); onRemove(); }}><Trash2 size={15} />Remove map</button>
    </Menu>}
  </>;
}

function TerrainPanel({ p, onChange }) {
  const set = (k, v) => onChange({ ...p, [k]: v });
  const S = ({ k, label }) => <label className="tslider"><span>{label}</span><input type="range" min={k === 'sea' ? 0.35 : 0} max={k === 'sea' ? 0.68 : 1} step="0.01" value={p[k]} onChange={(e) => set(k, +e.target.value)} /></label>;
  return (
    <div className="card terrain">
      <div className="row wrap" style={{ gap: 10 }}>
        <div className="seg">{Object.entries(STYLES).map(([k, s]) => <button key={k} className={p.style === k ? 'on' : ''} onClick={() => set('style', k)}>{s.label}</button>)}</div>
        <select className="sel" style={{ width: 170 }} value={p.shape} onChange={(e) => set('shape', e.target.value)}>{Object.entries(SHAPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="sel" style={{ width: 140 }} value={p.climate} onChange={(e) => set('climate', e.target.value)}>{Object.entries(CLIMATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <span className="sp" />
        <label className="row small dim">Seed<input className="inp" style={{ width: 96 }} type="number" value={p.seed} onChange={(e) => set('seed', +e.target.value || 1)} /></label>
        <button className="btn sm" onClick={() => set('seed', rand())}><Shuffle size={14} />Reroll</button>
      </div>
      <div className="tgrid"><S k="sea" label="Ocean" /><S k="scale" label="Landmass size" /><S k="coast" label="Coastline" /><S k="rough" label="Ruggedness" /><S k="relief" label="Elevation" /></div>
    </div>
  );
}

function MapEmpty({ world, onGenerate, onBlank, onImage }) {
  const [el, pick] = useUpload(onImage);
  return (
    <div className="card" style={{ padding: 48, textAlign: 'center' }}>{el}
      <div className="ico" style={{ width: 64, height: 64, borderRadius: 20, margin: '0 auto 14px', display: 'grid', placeItems: 'center', background: 'var(--panel2)', color: 'var(--acc)' }}><Globe size={28} /></div>
      <h3 style={{ fontSize: 22 }}>Give this world a map</h3>
      <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
        <DraftSlot slot={`world:${world.id}`}><button className="btn pri" onClick={onGenerate}><Sparkles size={15} />Generate world</button></DraftSlot>
        <button className="btn" onClick={onBlank}><Shuffle size={15} />Blank terrain</button>
        <button className="btn" onClick={pick}><Upload size={15} />Upload</button>
      </div>
    </div>
  );
}

// ---------------- Atlas tree + inspector ----------------
function Atlas({ world, locs, sel, setSel }) {
  const { create } = useStudio();
  const m = useMenu();
  const roots = locs.filter((l) => !l.data.parent || !locs.some((x) => x.id === l.data.parent));
  const add = async (kind) => { m.close(); const e = await create('location', kind === 'Nation' ? 'New nation' : 'New place', { kind, world: world.id, ...(kind === 'Nation' ? { color: REGION_COLORS[locs.filter(isRegion).length % REGION_COLORS.length] } : {}) }); setSel(e.id); };
  return (
    <div>
      <div className="row" style={{ marginBottom: 8 }}><b className="sp">Atlas</b><span className="mute small">{locs.length}</span><button className="btn ghost sm icon" onClick={m.open} aria-label="Add"><Plus size={15} /></button></div>
      {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={180}><button onClick={() => add('Nation')}><span className="swatch" style={{ background: REGION_COLORS[0] }} />Nation</button><button onClick={() => add('City')}><MapPin size={14} />Place</button></Menu>}
      {!locs.length && <p className="mute small">No places yet</p>}
      <div className="tree">{roots.sort(byRegion).map((l) => <Node key={l.id} l={l} locs={locs} sel={sel} setSel={setSel} />)}</div>
    </div>
  );
}
const byRegion = (a, b) => (isRegion(b) - isRegion(a)) || a.name.localeCompare(b.name);

function Node({ l, locs, sel, setSel }) {
  const kids = locs.filter((x) => x.data.parent === l.id).sort(byRegion);
  const [open, setOpen] = useState(true);
  const { nav } = useStudio();
  return (
    <div>
      <div className={'node' + (sel === l.id ? ' on' : '')} onClick={() => setSel(l.id)} onDoubleClick={() => nav('world', l.id)}>
        <span onClick={(e) => { e.stopPropagation(); setOpen(!open); }} style={{ width: 14, display: 'flex' }}>{kids.length ? (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : null}</span>
        {isRegion(l) ? <span className="swatch" style={{ background: colorOf(l), opacity: l.data.area?.length ? 1 : 0.4 }} /> : <MapPin size={12} className={l.data.pin ? 'dim' : 'mute'} />}
        <span className="sp">{l.name}</span><span className="mute small">{l.data.kind}</span>
      </div>
      {open && kids.length > 0 && <div className="kids">{kids.map((k) => <Node key={k.id} l={k} locs={locs} sel={sel} setSel={setSel} />)}</div>}
    </div>
  );
}

function Inspector({ l, world, regions, onTool, onDivide, onDelete }) {
  const { ents, byType, update, setField, create, nav } = useStudio();
  const region = isRegion(l);
  const inside = (id) => { let c = ents[id], n = 0; while (c && n++ < 20) { if (c.id === l.id) return true; c = ents[c.data.parent]; } return false; };
  const people = (byType.character || []).filter((c) => c.data.origin && inside(c.data.origin));
  const factions = (byType.faction || []).filter((f) => (f.data.base && inside(f.data.base)) || (f.data.territory || []).includes(l.id));
  const childRegions = regions.filter((r) => r.data.parent === l.id && r.data.pin);
  const F = (k) => fieldOf('location', k);
  return (
    <div className="insp">
      <div className="row">
        {region ? <label className="swatch big" style={{ background: colorOf(l) }}><input type="color" value={colorOf(l)} onChange={(e) => setField(l.id, 'color', e.target.value)} /></label> : <TypeIcon type="location" size={16} className="ai" />}
        <input className="inp bare name" value={l.name} onChange={(e) => update(l.id, { name: e.target.value })} aria-label="Name" />
        <button className="btn ghost sm icon" title="Open page" onClick={() => nav('world', l.id)}><ExternalLink size={14} /></button>
      </div>
      <div className="col" style={{ gap: 8 }}>
        <div><label className="f">Kind</label><FieldInput f={F('kind')} value={l.data.kind} onChange={(v) => setField(l.id, 'kind', v)} entity={l} /></div>
        <div><label className="f">Part of</label><FieldInput f={F('parent')} value={l.data.parent} onChange={(v) => update(l.id, (e) => ({ ...e, data: { ...e.data, parent: v, world: v ? undefined : world.id } }))} entity={l} /></div>
      </div>
      <div><label className="f">Summary</label><AutoText value={l.data.summary} onChange={(v) => setField(l.id, 'summary', v)} placeholder="—" /></div>
      <div className="row wrap">
        {region ? <>
          <button className="btn sm" onClick={() => onTool('draw')}><PenTool size={13} />{l.data.area?.length ? 'Redraw' : 'Draw border'}</button>
          {l.data.area?.length > 0 && <button className="btn sm ghost" onClick={() => setField(l.id, 'area', undefined)}><X size={13} />Clear</button>}
          {childRegions.length > 1 && l.data.area?.length > 0 && <button className="btn sm" onClick={onDivide}><Grid2x2 size={13} />Divide</button>}
        </> : <button className="btn sm" onClick={() => { if (l.data.pin) setField(l.id, 'pin', undefined); onTool('pin'); }}><MapPin size={13} />{l.data.pin ? 'Move pin' : 'Place on map'}</button>}
        <button className="btn sm ghost" onClick={async () => { const e = await create('location', region ? 'New place' : 'New spot', { kind: region ? 'City' : 'Landmark', parent: l.id }); nav('world', e.id); }}><Plus size={13} />Inside</button>
        <span className="sp" />
        <button className="btn sm icon ghost danger" title="Delete" onClick={onDelete}><Trash2 size={13} /></button>
      </div>
      {(people.length > 0 || factions.length > 0) && <div className="links">
        {people.length > 0 && <><label className="f">From here</label><div className="row wrap">{people.map((c) => <span key={c.id} className="chip click" onClick={() => nav('characters', c.id)}>{portraitOf(c) ? <img src={assetUrl(portraitOf(c))} alt="" /> : <TypeIcon type="character" size={12} />}{c.name}</span>)}</div></>}
        {factions.length > 0 && <><label className="f">Factions</label><div className="row wrap">{factions.map((f) => <span key={f.id} className="chip click vi" onClick={() => nav('codex', f.id)}><TypeIcon type="faction" size={12} />{f.name}</span>)}</div></>}
      </div>}
    </div>
  );
}

// ---------------- Generate ----------------
const IDEAS = ['Floating sky islands ruled by rival wind guilds', 'A frozen empire on the edge of a dying sun', 'Desert city-states built around buried mecha', 'An archipelago of spirit shrines and pirate clans', 'Two continents at war across a haunted strait'];

// Without job: the description. With job: the plan that came back.
export function GenerateWorld({ world, args, job, onClose }) {
  const jobs = useJobs();
  const { ents, byType, create, update, nav } = useStudio();
  const canWrite = useConnected('text');
  const [map, saveMap] = useMap(world);
  const [prompt, setPrompt] = useState(() => localStorage.getItem('ink.worldprompt.' + world.id) || '');
  const [nations, setNations] = useState(args.nations || 5);
  const [places, setPlaces] = useState(args.places ?? 2);
  const plan = job?.result;
  const [seed, setSeed] = useState(rand);
  const [applying, apply] = useAsync();
  useEffect(() => localStorage.setItem('ink.worldprompt.' + world.id, prompt), [prompt, world.id]);
  const locs = (byType.location || []).filter((l) => inWorld(l, world.id, ents));

  // Lay the plan onto terrain: snap to land, draw borders, keep places inside their nation.
  const laid = useMemo(() => {
    if (!plan) return null;
    const proc = { ...DEFAULTS, ...plan.map, seed };
    const named = new Set(plan.regions.map((r) => r.name.toLowerCase()));
    const regs = plan.regions.map((r, i) => ({ ...r, id: 'r' + i, pin: toLand(proc, { x: r.x, y: r.y }), color: r.color || REGION_COLORS[i % REGION_COLORS.length] }));
    for (const l of locs.filter((l) => isRegion(l) && l.data.pin && !named.has(l.name.toLowerCase()) && !locs.some((x) => x.id === l.data.parent)))
      regs.push({ id: l.id, existing: l.id, name: l.name, kind: l.data.kind, color: colorOf(l), summary: l.data.summary, pin: toLand(proc, l.data.pin), places: [] });
    const cells = divide(regs, null, seed);
    regs.forEach((r, i) => { r.area = cells[i].area; });
    for (const r of regs) r.places = r.places.map((p, j) => {
      let q = toLand(proc, { x: p.x, y: p.y });
      if (!contains(r.area, q)) q = toLand(proc, { x: r.pin.x + Math.cos(j * 2.4) * 0.04, y: r.pin.y + Math.sin(j * 2.4) * 0.06 });
      return { ...p, pin: { x: +q.x.toFixed(4), y: +q.y.toFixed(4) } };
    });
    return { proc, regs };
  }, [plan, seed]);

  const generate = () => { jobs.start('worldplan', { world: world.id, prompt, nations, places }); onClose(); };
  const commit = () => apply(async () => {
    const { proc, regs } = laid;
    await saveMap({ procedural: proc });
    const find = (name) => locs.find((l) => l.name.toLowerCase() === name.toLowerCase());
    for (const r of regs) {
      if (r.existing) { update(r.existing, (e) => ({ ...e, data: { ...e.data, pin: r.pin, area: r.area, color: r.color } })); continue; }
      const data = { kind: r.kind, color: r.color, pin: r.pin, area: r.area };
      const fill = { summary: r.summary, climate: r.climate, government: r.government, culture: r.culture };
      let reg = find(r.name);
      if (reg) update(reg.id, (e) => ({ ...e, data: { ...Object.fromEntries(Object.entries(fill).filter(([, v]) => v)), ...e.data, ...data } }));
      else reg = await create('location', r.name, { world: world.id, ...data, ...fill });
      for (const p of r.places) {
        const ex = find(p.name);
        if (ex) update(ex.id, (e) => ({ ...e, data: { ...e.data, pin: p.pin, summary: e.data.summary || p.summary, ...(e.data.parent ? {} : { parent: reg.id, world: undefined }) } }));
        else await create('location', p.name, { kind: p.kind, parent: reg.id, summary: p.summary, pin: p.pin });
      }
    }
    const w = plan.world || {};
    update(world.id, (e) => ({ ...e, data: { ...e.data, summary: e.data.summary || w.summary, tone: e.data.tone || w.tone, era: e.data.era || w.era, genre: e.data.genre?.length ? e.data.genre : w.genre } }));
    jobs.close(job.id); onClose();
  }, 'World generated');

  return (
    <Modal wide title={plan ? 'Your world' : 'Generate world'} icon={<Sparkles size={18} className="ai" />} onClose={onClose}
      footer={plan ? <>
        <button className="btn ghost" onClick={() => { jobs.close(job.id); onClose(); }}>Discard</button>
        <button className="btn" onClick={() => setSeed(rand())}><Shuffle size={15} />New terrain</button>
        <span className="sp" />
        <button className="btn" onClick={() => { onClose(); jobs.ask({ kind: 'worldplan', args: job.args }); }}><RefreshCw size={15} />Try again</button>
        <button className="btn pri" disabled={applying} onClick={commit}>{applying ? <Spinner /> : <Check size={15} />}{map ? 'Replace map' : 'Create world'}</button>
      </> : <>
        <span className="sp" />
        {canWrite ? <button className="btn pri" onClick={generate}><Sparkles size={15} />Generate</button>
          : <button className="btn pri" onClick={() => { onClose(); nav('settings'); }}>Connect AI</button>}
      </>}>
      {!plan ? (
        <div className="col">
          <label className="f">Describe your world</label>
          <SmartText value={prompt} onChange={setPrompt} placeholder="A storm-wracked archipelago where five sea kingdoms fight over sunken sky-iron…" style={{ minHeight: 120 }} autoFocus />
          <div className="row wrap">{IDEAS.map((i) => <span key={i} className="chip click" onClick={() => setPrompt(i)}>{i}</span>)}</div>
          <div className="row" style={{ gap: 24, marginTop: 6 }}>
            <Stepper label="Nations" value={nations} set={setNations} min={1} max={12} />
            <Stepper label="Places each" value={places} set={setPlaces} min={0} max={6} />
            {locs.length > 0 && <span className="small mute">Keeps your {locs.length} places</span>}
          </div>
        </div>
      ) : (
        <div className="genview">
          <div className="mapwrap"><ProcMap p={laid.proc} /><RegionLayer uid="g" regions={laid.regs.map((r) => ({ id: r.id, name: r.name, data: { area: r.area, color: r.color } }))} proc={laid.proc} />
            {laid.regs.map((r) => <div key={r.id} className="rlabel" style={{ left: r.pin.x * 100 + '%', top: r.pin.y * 100 + '%', '--c': r.color }}>{r.name}</div>)}
            {laid.regs.flatMap((r) => r.places).map((p, i) => <div key={i} className="pin" style={{ left: p.pin.x * 100 + '%', top: p.pin.y * 100 + '%' }}><span className="tag">{p.name}</span><span className="dot" /></div>)}
          </div>
          <div className="genlist">
            {plan.world?.summary && <p className="dim small" style={{ marginTop: 0 }}>{plan.world.summary}</p>}
            {laid.regs.map((r) => (
              <div key={r.id} className="genrow">
                <div className="row"><span className="swatch" style={{ background: r.color }} /><b className="sp">{r.name}</b><span className="mute small">{r.kind}</span></div>
                {r.summary && <p className="small dim">{r.summary}</p>}
                {r.places.length > 0 && <div className="row wrap">{r.places.map((p) => <span key={p.name} className="chip"><MapPin size={11} />{p.name}</span>)}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Stepper({ label, value, set, min, max }) {
  return <div className="row small"><span className="dim">{label}</span><div className="stepper"><button onClick={() => set(Math.max(min, value - 1))}>−</button><b>{value}</b><button onClick={() => set(Math.min(max, value + 1))}>+</button></div></div>;
}

export { REGION_KINDS };
