import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Globe, Shuffle, Upload, Wand2, Copy, MapPin, ChevronRight, ChevronDown, ExternalLink, Sparkles, Crosshair, Trash2 } from 'lucide-react';
import { useStudio, useConnected } from '../lib/store.jsx';
import { api, assetUrl } from '../lib/api.js';
import { renderMap, STYLES } from '../lib/mapgen.js';
import { optimizePrompt, tokens } from '@shared/compile.js';
import { Modal, Spinner, useAsync, AutoText, Confirm } from '../ui/kit.jsx';
import { NewRecord } from './Collection.jsx';
import { TypeIcon } from '../ui/icons.jsx';

export default function World() {
  const { byType, create, nav, sid } = useStudio();
  const worlds = byType.world || [];
  const [wid, setWid] = useState(() => localStorage.getItem('ink.world.' + sid));
  const world = worlds.find((w) => w.id === wid) || worlds[0];
  useEffect(() => { if (world) localStorage.setItem('ink.world.' + sid, world.id); }, [world, sid]);
  const [adding, setAdding] = useState(null);
  if (!world) return (
    <div className="page"><div className="empty"><div className="ico"><Globe size={28} /></div><h3>Build your first world</h3><p>Worlds hold maps, nations, cities and the rules your story obeys.</p>
      <button className="btn pri" onClick={async () => { const w = await create('world', 'New world'); setWid(w.id); }}><Plus size={16} />New world</button></div></div>
  );
  return (
    <div className="page" style={{ maxWidth: 1600 }}>
      <div className="page-h">
        <h1>World</h1>
        <div className="seg">{worlds.map((w) => <button key={w.id} className={w.id === world.id ? 'on' : ''} onClick={() => setWid(w.id)}><Globe size={14} />{w.name}</button>)}</div>
        <button className="btn ghost sm" onClick={async () => { const w = await create('world', `World ${worlds.length + 1}`); setWid(w.id); }}><Plus size={14} />World</button>
        <span className="sp" />
        <button className="btn" onClick={() => nav('world', world.id)}><ExternalLink size={15} />World bible</button>
        <button className="btn pri" onClick={() => setAdding({ world: world.id })}><Plus size={16} />Location</button>
      </div>
      <Builder world={world} onAdd={setAdding} />
      {adding && <NewRecord type="location" data={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function Builder({ world, onAdd }) {
  const { byType, ents, setField, create, nav, update, remove } = useStudio();
  const map = (byType.map || []).find((m) => m.data.world === world.id);
  const locs = (byType.location || []).filter((l) => inWorld(l, world.id, ents));
  const [sel, setSel] = useState(null);
  const [placing, setPlacing] = useState(null);
  const [wizard, setWizard] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const wrap = useRef(), drag = useRef(null);
  const selected = ents[sel];
  const roots = locs.filter((l) => !l.data.parent || !locs.some((x) => x.id === l.data.parent));
  const at = (ev) => { const r = wrap.current.getBoundingClientRect(); return { x: +((ev.clientX - r.left) / r.width).toFixed(4), y: +((ev.clientY - r.top) / r.height).toFixed(4) }; };
  const clickMap = (ev) => { if (placing) { setField(placing, 'pin', at(ev)); setSel(placing); setPlacing(null); } };
  useEffect(() => {
    const mv = (ev) => { if (drag.current) { const p = at(ev); setField(drag.current, 'pin', p); } };
    const up = () => (drag.current = null);
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
    return () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
  }, [setField]);
  const newMap = async (data) => { if (map) update(map.id, (m) => ({ ...m, data: { ...data, world: world.id } })); else await create('map', world.name, { world: world.id, ...data }); };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 18, alignItems: 'start' }}>
      <div className="card pad" style={{ position: 'sticky', top: 10 }}>
        <div className="row" style={{ marginBottom: 10 }}><b className="sp">Locations</b><span className="mute small">{locs.length}</span></div>
        {!locs.length && <p className="dim small">Add continents, nations and cities, then pin them on the map.</p>}
        <div className="tree">{roots.map((l) => <Node key={l.id} l={l} locs={locs} sel={sel} setSel={setSel} onAdd={onAdd} world={world} />)}</div>
        {selected && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
            <div className="row"><TypeIcon type="location" size={15} className="ai" /><b className="sp">{selected.name}</b><span className="chip">{selected.data.kind || 'Place'}</span></div>
            {selected.data.summary && <p className="dim small" style={{ margin: '8px 0' }}>{selected.data.summary}</p>}
            <div className="row wrap" style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => nav('world', selected.id)}><ExternalLink size={13} />Open</button>
              <button className="btn sm" onClick={() => setPlacing(selected.id)}><Crosshair size={13} />{selected.data.pin ? 'Move pin' : 'Place on map'}</button>
              <button className="btn sm" onClick={() => onAdd({ world: world.id, parent: selected.id })}><Plus size={13} />Inside</button>
            </div>
          </div>
        )}
      </div>
      <div>
        {!map ? <MapEmpty onProcedural={() => newMap({ procedural: { seed: Math.floor(Math.random() * 1e6), sea: 0.52, style: 'parchment', shape: 'continents' } })} onWizard={() => setWizard(true)} onImage={(a) => newMap({ image: a })} /> : (
          <>
            <MapToolbar map={map} onWizard={() => setWizard(true)} onImage={(a) => newMap({ image: a })} onClear={() => setConfirm(true)} />
            <div ref={wrap} className="mapwrap" onClick={clickMap} style={{ cursor: placing ? 'crosshair' : 'default' }}>
              {map.data.image ? <img src={assetUrl(map.data.image)} alt="" draggable={false} /> : <ProcMap p={map.data.procedural} />}
              {locs.filter((l) => l.data.pin).map((l) => (
                <div key={l.id} className={`pin k-${l.data.kind} ${sel === l.id ? 'sel' : ''}`} style={{ left: l.data.pin.x * 100 + '%', top: l.data.pin.y * 100 + '%' }}
                  onMouseDown={(ev) => { ev.stopPropagation(); setSel(l.id); drag.current = l.id; }} onDoubleClick={() => nav('world', l.id)}>
                  <span className="tag">{l.name}</span><span className="dot" />
                </div>
              ))}
              {placing && <div className="chip acc" style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)' }}>Click the map to place {ents[placing]?.name}</div>}
            </div>
            {locs.some((l) => !l.data.pin) && <div className="row wrap" style={{ marginTop: 12 }}><span className="small mute">Not on the map:</span>{locs.filter((l) => !l.data.pin).map((l) => <span key={l.id} className="chip click" onClick={() => { setSel(l.id); setPlacing(l.id); }}><MapPin size={12} />{l.name}</span>)}</div>}
          </>
        )}
      </div>
      {wizard && <MapWizard world={world} locs={locs} onClose={() => setWizard(false)} onDone={(a) => { newMap({ image: a }); setWizard(false); }} onProcedural={(p) => { newMap({ procedural: p }); setWizard(false); }} />}
      {confirm && <Confirm title="Remove this map?" body="Pins stay on your locations and reappear on the next map." ok="Remove" onOk={() => remove(map.id)} onClose={() => setConfirm(false)} />}
    </div>
  );
}

const inWorld = (l, wid, ents) => { let c = l, n = 0; while (c && n++ < 20) { if (c.data.world === wid) return true; if (c.data.world) return false; c = ents[c.data.parent]; } return false; };

function Node({ l, locs, sel, setSel, onAdd, world }) {
  const kids = locs.filter((x) => x.data.parent === l.id);
  const [open, setOpen] = useState(true);
  const { nav } = useStudio();
  return (
    <div>
      <div className={'node' + (sel === l.id ? ' on' : '')} onClick={() => setSel(l.id)} onDoubleClick={() => nav('world', l.id)}>
        <span onClick={(e) => { e.stopPropagation(); setOpen(!open); }} style={{ width: 14, display: 'flex' }}>{kids.length ? (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />) : null}</span>
        <span className="sp">{l.name}</span><span className="mute small">{l.data.kind}</span>{!l.data.pin && <MapPin size={11} className="mute" />}
      </div>
      {open && kids.length > 0 && <div className="kids">{kids.map((k) => <Node key={k.id} l={k} locs={locs} sel={sel} setSel={setSel} onAdd={onAdd} world={world} />)}</div>}
    </div>
  );
}

function ProcMap({ p }) {
  const ref = useRef();
  useEffect(() => { renderMap(ref.current, p || {}); }, [JSON.stringify(p)]);
  return <canvas ref={ref} />;
}

function useUpload(onDone) {
  const { sid } = useStudio();
  const inp = useRef();
  const el = <input ref={inp} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files[0]; if (f) onDone((await api.upload(sid, f)).id); e.target.value = ''; }} />;
  return [el, () => inp.current.click()];
}

function MapEmpty({ onProcedural, onWizard, onImage }) {
  const [el, pick] = useUpload(onImage);
  return (
    <div className="card" style={{ padding: 40, textAlign: 'center' }}>{el}
      <div className="ico" style={{ width: 64, height: 64, borderRadius: 20, margin: '0 auto 14px', display: 'grid', placeItems: 'center', background: 'var(--panel2)', color: 'var(--acc)' }}><Globe size={28} /></div>
      <h3 style={{ fontFamily: 'var(--serif)', fontSize: 22 }}>Give this world a map</h3>
      <p className="dim">Pin every nation and city to real geography.</p>
      <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
        <button className="btn pri" onClick={onWizard}><Wand2 size={15} />Map wizard</button>
        <button className="btn" onClick={onProcedural}><Shuffle size={15} />Instant terrain</button>
        <button className="btn" onClick={pick}><Upload size={15} />Upload</button>
      </div>
    </div>
  );
}

function MapToolbar({ map, onWizard, onImage, onClear }) {
  const { update } = useStudio();
  const [el, pick] = useUpload(onImage);
  const p = map.data.procedural;
  const set = (k, v) => update(map.id, (m) => ({ ...m, data: { ...m.data, procedural: { ...m.data.procedural, [k]: v } } }));
  return (
    <div className="row wrap" style={{ marginBottom: 12 }}>{el}
      {p && !map.data.image && <>
        <div className="seg">{Object.keys(STYLES).map((s) => <button key={s} className={p.style === s ? 'on' : ''} onClick={() => set('style', s)}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div>
        <div className="seg">{['continents', 'archipelago', 'pangaea'].map((s) => <button key={s} className={(p.shape || 'continents') === s ? 'on' : ''} onClick={() => set('shape', s)}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div>
        <label className="row small dim">Sea<input type="range" min="0.3" max="0.7" step="0.01" value={p.sea} onChange={(e) => set('sea', +e.target.value)} /></label>
        <button className="btn sm" onClick={() => set('seed', Math.floor(Math.random() * 1e6))}><Shuffle size={14} />Reroll</button>
      </>}
      <span className="sp" />
      <button className="btn sm" onClick={onWizard}><Wand2 size={14} />Wizard</button>
      <button className="btn sm" onClick={pick}><Upload size={14} />Replace</button>
      <button className="btn sm icon ghost danger" onClick={onClear} title="Remove map"><Trash2 size={14} /></button>
    </div>
  );
}

const SHAPES = ['One great continent', 'Two continents divided by an ocean', 'A scattered archipelago', 'A supercontinent with an inland sea', 'Floating sky islands', 'A ring of islands around a central sea'];
const MAP_STYLES = { 'Fantasy parchment': 'antique hand-drawn fantasy cartography on aged parchment, ink coastlines, mountain glyphs, sepia washes', 'Painted atlas': 'painted atlas map, soft watercolor terrain, clear biome colors', 'Anime world map': 'anime-style illustrated world map, vivid colors, soft cel-shaded terrain, clouds at the edges', Satellite: 'photorealistic satellite view, natural terrain colors, top-down orthographic', 'Ink & screentone': 'black and white manga-style map, ink linework, screentone shading' };
const BIOMES = ['Temperate forest', 'Tundra', 'Desert', 'Jungle', 'Volcanic', 'Mountain ranges', 'Great rivers', 'Swamps', 'Grasslands', 'Glaciers', 'Coral seas', 'Crystal fields'];

function MapWizard({ world, locs, onClose, onDone, onProcedural }) {
  const { sid, toast } = useStudio();
  const canGen = useConnected('image');
  const [shape, setShape] = useState(SHAPES[0]);
  const [style, setStyle] = useState('Fantasy parchment');
  const [biomes, setBiomes] = useState(['Temperate forest', 'Mountain ranges', 'Great rivers']);
  const [notes, setNotes] = useState('');
  const [busy, run] = useAsync();
  const [el, pick] = useUpload(onDone);
  const nations = locs.filter((l) => ['Continent', 'Nation', 'Region', 'Ocean'].includes(l.data.kind)).map((l) => `${l.name}${l.data.climate ? ` (${l.data.climate})` : ''}`);
  const raw = `Top-down world map of ${world.name}. ${shape}. ${MAP_STYLES[style]}.\nTerrain: ${biomes.join(', ')}.${world.data.summary ? `\nWorld: ${world.data.summary}` : ''}${nations.length ? `\nDistinct regions for: ${nations.join('; ')}.` : ''}${notes ? `\n${notes}` : ''}\nNo text, no labels, no borders drawn, full map edge to edge, 16:9.`;
  const opt = useMemo(() => optimizePrompt(raw), [raw]);
  return (
    <Modal wide title="Map wizard" icon={<Wand2 size={18} className="ai" />} onClose={onClose}
      footer={<>{el}<button className="btn ghost" onClick={() => onProcedural({ seed: Math.floor(Math.random() * 1e6), sea: shape.includes('archipelago') || shape.includes('islands') ? 0.6 : 0.5, style: style.includes('Ink') ? 'ink' : style.includes('Anime') ? 'anime' : style.includes('parchment') ? 'parchment' : 'atlas', shape: shape.includes('archipelago') || shape.includes('islands') ? 'archipelago' : shape.includes('super') ? 'pangaea' : 'continents' })}><Shuffle size={15} />Instant terrain instead</button>
        <span className="sp" /><button className="btn" onClick={() => { navigator.clipboard.writeText(opt.text); toast('Prompt copied'); }}><Copy size={15} />Copy prompt</button><button className="btn" onClick={pick}><Upload size={15} />Upload result</button>
        {canGen && <button className="btn pri" disabled={busy} onClick={() => run(async () => onDone((await api.post(`/series/${sid}/map`, { prompt: opt.text })).id))}>{busy ? <Spinner /> : <Sparkles size={15} />}Generate map</button>}</>}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div className="col">
          <label className="f">Geography</label>
          <div className="row wrap">{SHAPES.map((s) => <span key={s} className={'chip click' + (shape === s ? ' acc' : '')} onClick={() => setShape(s)}>{s}</span>)}</div>
          <label className="f" style={{ marginTop: 8 }}>Terrain</label>
          <div className="row wrap">{BIOMES.map((b) => <span key={b} className={'chip click' + (biomes.includes(b) ? ' vi' : '')} onClick={() => setBiomes((x) => (x.includes(b) ? x.filter((y) => y !== b) : [...x, b]))}>{b}</span>)}</div>
          <label className="f" style={{ marginTop: 8 }}>Style</label>
          <div className="row wrap">{Object.keys(MAP_STYLES).map((s) => <span key={s} className={'chip click' + (style === s ? ' acc' : '')} onClick={() => setStyle(s)}>{s}</span>)}</div>
          <label className="f" style={{ marginTop: 8 }}>Anything else</label>
          <AutoText value={notes} onChange={setNotes} placeholder="A scar-shaped canyon across the north, a dead volcano in the center" />
        </div>
        <div>
          <label className="f">Prompt</label>
          <div className="prompt-box">{opt.text}</div>
          <div className="meter"><span>{tokens(opt.text)} tokens</span>{opt.before > opt.after && <span><b>−{opt.before - opt.after}</b> trimmed, nothing lost</span>}{nations.length > 0 && <span>{nations.length} regions from your world</span>}</div>
        </div>
      </div>
    </Modal>
  );
}
