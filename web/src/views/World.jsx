// The world workspace: the tree of places, the map with its tools, and the place being worked on.
import './world.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, ChevronRight, Clapperboard, Copy, Ellipsis, Globe, Grid2x2, Images, Layers, Map as MapIcon, MapPin, PanelLeft, PenLine, Plus, RefreshCw, ScanText, Search, Shuffle, SlidersHorizontal, Sparkles, Trash2, Upload, Wand2, X, Minus, ExternalLink } from 'lucide-react';
import { GEO, artOf, geoOf, inWorld, isInside, isWritten, mapsOf, ringsOf, worldState } from '@shared/world.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs, LIVE } from '../lib/jobs.jsx';
import { api } from '../lib/api.js';
import { toLand, STYLES, SHAPES, CLIMATES, DEFAULTS } from '../lib/mapgen.js';
import { isRegion, colorOf, REGION_COLORS, divide, regionAt, contains, ancestors } from '../lib/regions.js';
import { fitted, halve, heart, join, paint, pick, pixelsOf, traceAll, useAspect } from '../lib/atlas.js';
import { Confirm, Menu, Modal, Spinner, useAsync, useMenu } from '../ui/kit.jsx';
import { DraftSlot } from '../ui/Draft.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import MapCanvas from './WorldMap.jsx';
import { ImportMap, ReadMap, MapReview } from './WorldImport.jsx';
import { Place, SceneCard } from './WorldPlace.jsx';
import { rand } from './WorldGenerate.jsx';

const keep = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const isPicture = (f) => f?.type.startsWith('image/');

export default function World() {
  const { byType, create, sid } = useStudio(), worlds = byType.world || [];
  const [wid, setWid] = useState(() => localStorage.getItem('ink.world.' + sid)), world = worlds.find((w) => w.id === wid) || worlds[0];
  useEffect(() => { if (world) localStorage.setItem('ink.world.' + sid, world.id); }, [world, sid]);
  const add = async () => setWid((await create('world', worlds.length ? `World ${worlds.length + 1}` : 'New world')).id);
  if (!world) return <div className="wd-start"><Globe size={34} /><h2>Build your first world</h2><button className="btn pri" onClick={add}><Plus size={16} />New world</button></div>;
  return <Workspace key={world.id} world={world} worlds={worlds} setWid={setWid} addWorld={add} />;
}

function Workspace({ world, worlds, setWid, addWorld }) {
  const { byType, ents, update, create, remove, sid, toast } = useStudio(), jobs = useJobs(), canWrite = useConnected('text');
  const maps = mapsOf(world.id, ents), [mapId, setMapId] = useState(() => sessionStorage.getItem('ink.map.' + world.id)), map = maps.find((m) => m.id === mapId) || maps[0];
  const locs = useMemo(() => (byType.location || []).filter((l) => inWorld(l, world.id, ents)), [byType.location, ents, world.id]);
  const [sel, setSel0] = useState(() => sessionStorage.getItem('ink.place.' + world.id)), l = ents[sel] && inWorld(ents[sel], world.id, ents) ? ents[sel] : null;
  const [view, setView] = useState('map'), [tab, setTab] = useState('about'), [tool, setTool] = useState('select'), [redrawing, setRedrawing] = useState(''), [fresh, setFresh] = useState(''), [tree, setTree] = useState(() => keep('ink.tree', true));
  const [opts, setOpts0] = useState({ size: 0.04, tol: 26, erase: false, water: false }), setOpts = useCallback((o) => setOpts0((x) => ({ ...x, ...o })), []);
  const [layers, setLayers] = useState(() => ({ borders: true, labels: true, pins: true, ties: false, printed: false, ...keep('ink.layers', {}) }));
  const [confirm, setConfirm] = useState(null), [terrain, setTerrain] = useState(false), [busy, setBusy] = useState(''), [incoming, setIncoming] = useState(null), [reading, setReading] = useState(null), [plan, setPlan] = useState(null), [batch, setBatch] = useState('');
  const [hist, setHist] = useState({ done: [], undone: [] }), cam = useRef(), file = useRef(), want = useRef({});
  useEffect(() => localStorage.setItem('ink.layers', JSON.stringify(layers)), [layers]);
  useEffect(() => localStorage.setItem('ink.tree', JSON.stringify(tree)), [tree]);
  useEffect(() => { sessionStorage.setItem('ink.place.' + world.id, sel || ''); }, [sel, world.id]);
  useEffect(() => { sessionStorage.setItem('ink.map.' + world.id, map?.id || ''); setTool('select'); }, [map?.id, world.id]);
  const setSel = useCallback((id) => { setSel0(id); setFresh(''); }, []);

  // ---------- What this map shows ----------
  const of = map?.data.of, aspect = useAspect(map), proc = map && !map.data.image ? { ...DEFAULTS, ...map.data.procedural } : null;
  // A map of one place has its own pins and borders, so its places are seen through them.
  const seen = useMemo(() => {
    if (!of) return ents;
    return Object.fromEntries(Object.entries(ents).map(([id, e]) => (e.type !== 'location' ? [id, e] : [id, { ...e, data: { ...e.data, ...Object.fromEntries(GEO.map((k) => [k, undefined])), ...geoOf(map, e) } }])));
  }, [ents, of, map]);
  const shown = useMemo(() => locs.filter((x) => !of || isInside(x, of, ents)).map((x) => seen[x.id]), [locs, of, ents, seen]);
  const regions = shown.filter(isRegion), places = shown.filter((x) => !isRegion(x)), me = l && shown.find((x) => x.id === l.id), onLand = (p) => (proc ? toLand(proc, p) : p);
  // Drawing and tracing fill in the region in hand while it has no border, or redraw it when asked to; otherwise they make a new one.
  const drawFor = me && isRegion(me) && (!me.data.area?.length || redrawing === me.id) ? me : null;
  useEffect(() => { if (tool === 'select') setRedrawing(''); }, [tool]);
  const top = regions.filter((r) => !regions.some((x) => x.id === r.data.parent));

  // ---------- Changing pins and borders, with undo ----------
  const write = (mid, geo) => {
    const m = ents[mid] || map;
    if (m.data.of) return update(mid, (e) => { const p = { ...e.data.places }; for (const [id, g] of Object.entries(geo)) p[id] = { ...p[id], ...g }; return { ...e, data: { ...e.data, places: p } }; });
    for (const [id, g] of Object.entries(geo)) update(id, (e) => ({ ...e, data: { ...e.data, ...g } }));
  };
  const setGeo = (geo, made) => {
    const full = Object.fromEntries(Object.entries(geo).map(([id, g]) => { const x = { ...g }; if (x.area?.length && !('pin' in x)) { const pin = seen[id]?.data.pin; if (!pin || !ringsOf(x).some((r) => contains(r, pin))) x.pin = heart(x.area, aspect); } return [id, x]; }));
    const before = Object.fromEntries(Object.entries(full).map(([id, g]) => [id, Object.fromEntries(Object.keys(g).map((k) => [k, seen[id]?.data[k]]))]));
    write(map.id, full); setHist((h) => ({ done: [...h.done, { map: map.id, before, after: full, made }].slice(-60), undone: [] }));
  };
  const undo = useCallback(() => {
    const e = hist.done.at(-1); if (!e) return;
    write(e.map, e.before); if (e.made && ents[e.made]) { if (sel === e.made) setSel(null); remove(e.made, 'undo'); }
    setHist((h) => ({ done: h.done.slice(0, -1), undone: e.made ? [] : [...h.undone, e] }));
  }, [hist, ents, sel, map]);
  const redo = useCallback(() => { const e = hist.undone.at(-1); if (!e) return; write(e.map, e.after); setHist((h) => ({ done: [...h.done, e], undone: h.undone.slice(0, -1) })); }, [hist, ents, map]);
  const makeRegion = async (geo, name) => {
    const at = heart(geo.area, aspect), host = regionAt(regions, at, seen), up = host?.id || of;
    const e = await create('location', name || (up ? 'New province' : 'New nation'), { kind: up ? 'Province' : 'Nation', ...(up ? { parent: up } : { world: world.id }), color: REGION_COLORS[regions.length % REGION_COLORS.length] });
    setGeo({ [e.id]: { ...geo, pin: at } }, e.id); setSel0(e.id); setFresh(e.id); setTab('about'); return e;
  };
  const shape = (geo) => (drawFor ? setGeo({ [drawFor.id]: geo }) : makeRegion(geo));
  // Slow work on pixels: let the label paint first.
  const slow = async (text, fn) => { setBusy(text); await new Promise((ok) => setTimeout(ok, 30)); try { await fn(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(''); } };
  const siblings = (id) => regions.filter((x) => x.id !== id && !isInside(x, id, ents) && !isInside(seen[id], x.id, ents)); // neighbors, not what lies around or within
  const on = {
    draw: (pts) => { const ring = pts, id = drawFor?.id || ''; const up = id ? null : regionAt(regions, heart(ring, aspect), seen); const g = fitted(id ? siblings(id) : up ? regions.filter((r) => r.data.parent === up.id) : top.filter((r) => !contains(ring, r.data.pin || { x: -1, y: -1 })), id, [ring], aspect); if (!g.area) return toast('That ground belongs to another region already', 'warn'); shape(g); setTool('select'); },
    paint: (path, erase, size) => {
      const id = me && isRegion(me) ? me.id : ''; if (!id && erase) return;
      const out = paint(id ? [...siblings(id), seen[id]] : top, id || 'new', path, size, { aspect, erase });
      if (id) return setGeo(out);
      const { new: mine, ...rest } = out; if (!mine?.area) return;
      makeRegion(mine).then(() => { if (Object.keys(rest).length) setGeo(rest); });
    },
    shape: setGeo,
    pin: (id, p) => { const r = isRegion(ents[id]) ? null : regionAt(regions, p, seen); setGeo({ [id]: { pin: p } }); if (r && !ents[id].data.parent) update(id, (e) => ({ ...e, data: { ...e.data, parent: r.id, world: undefined } })); },
    add: async (p) => {
      if (me && !isRegion(me) && !me.data.pin) { on.pin(me.id, p); return setTool('select'); }
      const up = regionAt(regions, p, seen)?.id || of, e = await create('location', 'New place', { kind: of ? 'Landmark' : 'City', ...(up ? { parent: up } : { world: world.id }) });
      setGeo({ [e.id]: { pin: p } }, e.id); setSel0(e.id); setFresh(e.id); setTab('about'); setTool('select');
    },
    wand: (p) => slow('Tracing', async () => { const id = drawFor?.id || '', img = await pixelsOf(map, proc), g = pick(img, p, opts.tol, id ? siblings(id) : top.filter((r) => !ringsOf(r.data).some((x) => contains(x, p))), id); if (!g?.area) return toast('No closed area there. Try a different spot or tolerance.', 'warn'); await shape(g); }),
    water: (p, i) => update(map.id, (m) => ({ ...m, data: { ...m.data, water: i == null ? [...(m.data.water || []), p] : (m.data.water || []).filter((_, j) => j !== i) } })),
    split: async (path) => {
      const two = halve([seen[me.id]], me.id, path, aspect); if (!two) return toast('Draw the line all the way across', 'warn');
      const [a, b] = two, pin = me.data.pin, first = pin && ringsOf(b).some((r) => contains(r, pin)) ? [b, a] : [a, b];
      const e = await create('location', `${me.name} (new)`, { kind: me.data.kind || 'Province', ...(me.data.parent ? { parent: me.data.parent } : { world: world.id }), color: REGION_COLORS[(REGION_COLORS.indexOf(colorOf(me)) + 5) % REGION_COLORS.length] });
      setGeo({ [me.id]: first[0], [e.id]: { ...first[1], pin: heart(first[1].area, aspect) } }, e.id); setSel0(e.id); setFresh(e.id); setTool('select');
    },
  };
  // Every border at once: traced from the picture, or drawn between the pins on generated terrain.
  const borders = (parent) => {
    const sibs = regions.filter((r) => (parent ? r.data.parent === parent.id : top.includes(r)) && r.data.pin && r.data.kind !== 'Ocean'), inside = parent ? ringsOf(seen[parent.id].data) : undefined;
    if (!sibs.length || (parent && sibs.length < 2)) return toast('Add regions with a pin first', 'warn');
    const go = () => slow('Tracing borders', async () => {
      if (proc) return setGeo(Object.fromEntries(divide(sibs.map((s) => ({ id: s.id, pin: parent ? s.data.pin : onLand(s.data.pin) })), inside?.[0], (proc.seed || 1) + (parent ? 7 : 0)).map((r) => [r.id, { area: r.area, islands: undefined }])));
      const water = [...(map.data.water || []), ...regions.filter((r) => r.data.kind === 'Ocean' && r.data.pin).map((r) => r.data.pin)];
      const got = Object.entries(traceAll(await pixelsOf(map, proc), sibs.map((s) => ({ id: s.id, points: [s.data.pin] })), { water, inside })).filter(([, g]) => g.area);
      if (!got.length) return toast('No borders found. Mark the sea, then try again.', 'warn');
      setGeo(Object.fromEntries(got));
    });
    if (sibs.some((s) => s.data.area?.length)) setConfirm({ title: 'Redraw these borders?', body: sibs.map((s) => s.name).join(', '), ok: 'Redraw', run: go }); else go();
  };
  const merge = (into) => setConfirm({ title: `Merge ${me.name} into ${ents[into].name}?`, body: `${ents[into].name} takes its land and the places inside it. ${me.name} is deleted for good.`, ok: 'Merge', run: async () => {
    const g = join(me, seen[into], aspect);;
    if (!(await remove(me.id, 'sure'))) return;
    setGeo({ [into]: g });
    for (const k of locs.filter((x) => x.data.parent === me.id)) update(k.id, (e) => ({ ...e, data: { ...e.data, parent: into === k.id ? undefined : into, world: undefined } }));
    setSel(into);
  } });
  const drop = () => setConfirm({ title: `Delete ${l.name}?`, body: "Places inside it stay. This can't be undone.", ok: 'Delete', run: async () => { if (!(await remove(l.id, 'sure'))) return; const up = l.data.parent; for (const k of locs.filter((x) => x.data.parent === l.id)) update(k.id, (e) => ({ ...e, data: { ...e.data, parent: up || undefined, world: up ? undefined : world.id } })); setSel(null); } });
  const blank = Object.fromEntries(GEO.map((k) => [k, undefined]));
  const addPlace = async (kind, parent) => { const region = kind === 'Nation' || kind === 'Province', e = await create('location', region ? `New ${kind.toLowerCase()}` : 'New place', { kind, ...(parent ? { parent } : { world: world.id }), ...(region ? { color: REGION_COLORS[regions.length % REGION_COLORS.length] } : {}) }); setSel0(e.id); setFresh(e.id); setTab('about'); };
  const move = (id, to) => { if (id === to || (to && isInside(ents[to], id, ents))) return; update(id, (e) => ({ ...e, data: { ...e.data, parent: to || undefined, world: to ? undefined : world.id } })); };

  // ---------- Bringing pictures in ----------
  const choose = (w = {}) => { want.current = w; file.current.click(); };
  useEffect(() => {
    const f = (e) => { if (e.target.closest?.('input,textarea,[contenteditable=true],.overlay')) return; const p = [...(e.clipboardData?.files || [])].find(isPicture); if (p) { e.preventDefault(); setIncoming({ file: p }); } };
    addEventListener('paste', f); return () => removeEventListener('paste', f);
  }, []);
  const dropFile = { onDragOver: (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }, onDrop: (e) => { const p = [...e.dataTransfer.files].find(isPicture); if (p) { e.preventDefault(); setIncoming({ file: p }); } } };
  const openMap = () => { const m = maps.find((x) => x.data.of === l.id); if (m) { setMapId(m.id); setView('map'); } else choose({ of: l.id }); };
  const generate = () => jobs.ask({ kind: 'worldplan', args: { world: world.id } });

  // ---------- Where the work stands ----------
  const st = worldState(world.id, ents), live = Object.values(jobs.jobs).find((j) => LIVE(j) && ['places', 'mockups'].includes(j.kind) && j.sid === sid);
  const steps = [
    { id: 'map', label: 'Map', done: st.map, go: () => setView('map') },
    { id: 'places', label: 'Places', n: st.places || '', done: st.places > 1, go: () => { setView('map'); if (map?.data.image) setReading({}); } },
    { id: 'written', label: 'Written', n: st.places ? `${st.written}/${st.places}` : '', done: st.places > 1 && st.written >= st.places, go: () => setBatch('write') },
    { id: 'drawn', label: 'Drawn', n: st.places ? `${st.drawn}/${st.places}` : '', done: st.places > 1 && st.drawn >= st.places, go: () => setBatch('draw') },
    { id: 'story', label: 'Story', done: !!(byType.chapter?.length || byType.episode?.length), go: () => setBatch('story') },
  ], next = steps.find((s) => !s.done);

  return (
    <div className={`wd${tree && locs.length ? '' : ' no-tree'}${l ? ' with-place' : ''}`}>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) setIncoming({ ...want.current, file: f }); }} />
      <header className="wd-h">
        <WorldMenu world={world} worlds={worlds} setWid={setWid} add={addWorld} />
        <ol className="wd-steps">{steps.map((s) => <li key={s.id}><button className={(s.done ? 'done' : '') + (next?.id === s.id ? ' now' : '')} onClick={s.go} disabled={!st.places && ['written', 'drawn', 'story'].includes(s.id)}>{s.done && <Check size={13} strokeWidth={3} />}{s.label}{s.n !== '' && s.n != null && <small>{s.n}</small>}</button></li>)}</ol>
        <span className="sp" />
        <div className="seg"><button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}><MapIcon size={14} />Map</button><button className={view === 'scenes' ? 'on' : ''} onClick={() => setView('scenes')}><Clapperboard size={14} />Scenes</button></div>
        {live ? <DraftSlot job={live} /> : <DraftSlot slot={`world:${world.id}`}>
          {map?.data.image ? <button className="btn" onClick={() => setReading({})}><ScanText size={15} />Read map</button> : <button className="btn" onClick={generate}><Sparkles size={15} />Generate</button>}</DraftSlot>}
      </header>
      {tree && locs.length > 0 && <Atlas world={world} locs={locs} sel={l?.id} setSel={(id) => { setSel(id); const p = seen[id]?.data.pin; if (p) cam.current?.show(p); }} onAdd={addPlace} move={move} onMap={(x) => !!(seen[x.id]?.data.pin || seen[x.id]?.data.area?.length)} />}
      <section className="wd-main">
        {view === 'scenes' ? <Board world={world} locs={locs} onOpen={(id) => { setSel(id); setTab('scenes'); }} onWrite={() => setBatch('write')} onDraw={() => setBatch('scenes')} /> : !map ? <Start world={world} dropFile={dropFile} onFile={() => choose()} onGenerate={generate} onBlank={() => create('map', world.name, { world: world.id, procedural: { ...DEFAULTS, seed: rand() } })} /> : <>
          <div className="wd-bar">
            {locs.length > 0 && <button className={'btn ghost sm icon' + (tree ? '' : ' on')} onClick={() => setTree(!tree)} title="Places" aria-label="Places"><PanelLeft size={16} /></button>}
            <div className="wd-maps">{maps.map((m) => <button key={m.id} className={m.id === map.id ? 'on' : ''} onClick={() => setMapId(m.id)}>{m.data.of ? ents[m.data.of]?.name || m.name : world.name}</button>)}</div>
            <span className="sp" />
            {top.length > 0 && <button className="btn sm" disabled={!!busy} onClick={() => borders(null)}>{proc ? <Grid2x2 size={14} /> : <Wand2 size={14} />}{proc ? 'Auto borders' : 'Trace all borders'}</button>}
            {proc && <button className={'btn sm' + (terrain ? ' on' : '')} onClick={() => setTerrain(!terrain)}><SlidersHorizontal size={14} />Terrain</button>}
            <LayerMenu layers={layers} setLayers={setLayers} map={map} fade={(v) => update(map.id, (m) => ({ ...m, data: { ...m.data, fade: v } }))} />
            <MapMenu world={world} regions={regions} map={map} onFile={() => choose({ map })} onImage={(a) => update(map.id, (m) => ({ ...m, data: { ...m.data, image: a, aspect: undefined, water: undefined } }))} onProcedural={() => update(map.id, (m) => ({ ...m, data: { ...m.data, image: undefined, aspect: undefined, procedural: { ...DEFAULTS, ...m.data.procedural, seed: m.data.procedural?.seed || rand() } } }))} onRemove={() => setConfirm({ title: 'Remove this map?', body: of ? 'Its pins and borders go with it.' : 'Pins and borders stay on your places and reappear on the next map.', ok: 'Remove', run: () => remove(map.id, 'sure') })} />
          </div>
          {terrain && proc && <TerrainPanel p={proc} onChange={(p) => update(map.id, (m) => ({ ...m, data: { ...m.data, procedural: p } }))} />}
          <div className="wd-map" {...dropFile}>
            {aspect && <MapCanvas map={map} proc={proc} aspect={aspect} regions={regions} places={places} ents={seen} layers={{ ...layers, names: proc ? layers.labels : layers.printed }} ties={layers.ties} sel={me?.id} setSel={setSel} tool={tool} setTool={setTool} opts={opts} setOpts={setOpts} on={on} drawFor={drawFor} busy={busy} camRef={cam} undo={undo} redo={redo} canUndo={!!hist.done.length} canRedo={!!hist.undone.length} onOpen={(id) => { setSel(id); setTab('about'); }} onDropPlace={(id, p) => on.pin(id, p)} />}
            <ToolOptions tool={tool} opts={opts} setOpts={setOpts} proc={proc} />
          </div>
        </>}
      </section>
      {l && <Place key={l.id} l={l} world={world} map={me ? map : null} geo={me?.data} regions={regions} fresh={fresh === l.id} tab={tab} setTab={setTab} onTool={(t) => { setView('map'); setRedrawing(l.id); setTool(t); }} onDivide={() => borders(l)} onMerge={merge} onClear={() => setGeo({ [l.id]: { area: undefined, islands: undefined } })} onUnmap={() => setGeo({ [l.id]: blank })} onDelete={drop} onMap={openMap} onInside={() => addPlace(isRegion(l) ? 'City' : 'Landmark', l.id)} onClose={() => setSel(null)} />}
      {incoming && <ImportMap world={world} {...incoming} onClose={() => setIncoming(null)} onDone={(m, read) => { setIncoming(null); setMapId(m.id); setView('map'); if (read) setReading({ map: m }); }} />}
      {reading && (reading.map || map)?.data.image && <ReadMap world={world} map={ents[reading.map?.id] || reading.map || map} view={!reading.map && cam.current?.zoomed ? cam.current.view() : null} onClose={() => setReading(null)} onPlan={(p) => { setPlan({ plan: p, map: (reading.map || map).id }); setReading(null); }} />}
      {plan && <MapReview world={world} args={{ map: plan.map }} plan={plan.plan} onClose={() => setPlan(null)} />}
      {batch === 'write' && <WriteAll world={world} locs={locs} canWrite={canWrite} onClose={() => setBatch('')} />}
      {(batch === 'draw' || batch === 'scenes') && <DrawAll world={world} locs={locs} scenes={batch === 'scenes'} onClose={() => setBatch('')} />}
      {batch === 'story' && <StoryFrom locs={locs} l={l} onClose={() => setBatch('')} />}
      {confirm && <Confirm {...confirm} onOk={confirm.run} onClose={() => setConfirm(null)} />}
    </div>
  );
}

// ---------------- Header ----------------
function WorldMenu({ world, worlds, setWid, add }) {
  const { update, nav } = useStudio(), m = useMenu();
  return <div className="wd-name"><input className="inp bare" value={world.name} onChange={(e) => update(world.id, { name: e.target.value })} aria-label="World name" size={Math.max(6, world.name.length)} /><button className="btn ghost sm icon" onClick={m.open} aria-label="Worlds"><ChevronDown size={16} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>
      {worlds.map((w) => <button key={w.id} onClick={() => { m.close(); setWid(w.id); }}><Globe size={14} /><span style={{ flex: 1 }}>{w.name}</span>{w.id === world.id && <Check size={14} />}</button>)}
      <div className="menu-sep" /><button onClick={() => { m.close(); nav('world', world.id); }}><ExternalLink size={14} />World details</button><button onClick={() => { m.close(); add(); }}><Plus size={14} />New world</button></Menu>}</div>;
}

// ---------------- Around the map ----------------
function ToolOptions({ tool, opts, setOpts, proc }) {
  if (!['brush', 'push', 'wand'].includes(tool)) return null;
  return <div className="wm-opts">
    {tool === 'brush' && <div className="seg"><button className={opts.erase ? '' : 'on'} onClick={() => setOpts({ erase: false })}><Plus size={14} />Add</button><button className={opts.erase ? 'on' : ''} onClick={() => setOpts({ erase: true })}><Minus size={14} />Erase</button></div>}
    {tool !== 'wand' && <label>Size<input type="range" min="0.008" max="0.2" step="0.002" value={opts.size} onChange={(e) => setOpts({ size: +e.target.value })} /></label>}
    {tool === 'wand' && <>{!proc && <div className="seg"><button className={opts.water ? '' : 'on'} onClick={() => setOpts({ water: false })}>Area</button><button className={opts.water ? 'on' : ''} onClick={() => setOpts({ water: true })}>Mark sea</button></div>}
      {!opts.water && <label>Tolerance<input type="range" min="6" max="70" value={opts.tol} onChange={(e) => setOpts({ tol: +e.target.value })} /></label>}</>}
  </div>;
}

function LayerMenu({ layers, setLayers, map, fade }) {
  const m = useMenu(), L = { borders: 'Borders', [map.data.image ? 'printed' : 'labels']: 'Names', pins: 'Places', ties: 'Alliances and wars' };
  return <><button className="btn sm icon ghost" onClick={m.open} title="Layers" aria-label="Layers"><Layers size={16} /></button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>{Object.entries(L).map(([k, v]) => <button key={k} onClick={() => setLayers({ ...layers, [k]: !layers[k] })}><span style={{ flex: 1 }}>{v}</span>{layers[k] && <Check size={14} />}</button>)}
      {map.data.image && <label className="wm-fade">Fade map<input type="range" min="0" max="0.85" step="0.05" value={map.data.fade || 0} onChange={(e) => fade(+e.target.value)} /></label>}</Menu>}</>;
}

function MapMenu({ world, regions, map, onFile, onImage, onProcedural, onRemove }) {
  const jobs = useJobs(), m = useMenu(), canPaint = useConnected('image'), [busy, run] = useAsync(), p = { ...DEFAULTS, ...map.data.procedural };
  const paintIt = () => run(async () => {
    const prompt = `Top-down fantasy world map of ${world.name}. ${SHAPES[p.shape]} geography, ${CLIMATES[p.climate].toLowerCase()} climate.${world.data.summary ? ` ${world.data.summary}` : ''}${regions.length ? ` Distinct terrain for ${regions.map((r) => r.name).join(', ')}.` : ''} ${({ parchment: 'Antique hand-drawn cartography on aged parchment, ink coastlines, mountain glyphs', atlas: 'Painted atlas, soft watercolor terrain, clear biome colors', anime: 'Anime illustrated world map, vivid colors, soft cel-shaded terrain', ink: 'Black and white manga-style map, ink linework, screentone shading' })[p.style]}. No text, no labels, no borders, full map edge to edge.`;
    onImage((await jobs.run('map', { prompt, aspect: '16:10' })).id);
  }, 'Map painted'), go = (f) => () => { m.close(); f(); };
  return <><button className="btn sm icon ghost" onClick={m.open} aria-label="Map options" disabled={busy}>{busy ? <Spinner /> : <Ellipsis size={16} />}</button>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={220}>
      <button onClick={go(onFile)}><Upload size={15} />Replace map picture</button>
      {canPaint && !map.data.of && <button onClick={go(paintIt)}><Wand2 size={15} />Paint with AI</button>}
      {map.data.image && !map.data.of && <button onClick={go(onProcedural)}><RefreshCw size={15} />Use generated terrain</button>}
      <button onClick={go(onRemove)}><Trash2 size={15} />Remove map</button></Menu>}</>;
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

function Start({ world, dropFile, onFile, onGenerate, onBlank }) {
  const [over, setOver] = useState(false);
  return <div className={'wd-start' + (over ? ' over' : '')} {...dropFile} onDragEnter={() => setOver(true)} onDragLeave={(e) => e.currentTarget === e.target && setOver(false)} onDropCapture={() => setOver(false)}>
    <MapIcon size={34} /><h2>Bring in your map</h2><p>Drop, paste or choose a picture</p>
    <button className="btn pri" onClick={onFile}><Upload size={16} />Import map</button>
    <div className="row"><DraftSlot slot={`world:${world.id}`}><button className="btn" onClick={onGenerate}><Sparkles size={15} />Generate a world</button></DraftSlot><button className="btn" onClick={onBlank}><Shuffle size={15} />Blank terrain</button></div>
  </div>;
}

// ---------------- Tree of places ----------------
const byRegion = (a, b) => (isRegion(b) - isRegion(a)) || a.name.localeCompare(b.name);
function Atlas({ world, locs, sel, setSel, onAdd, move, onMap }) {
  const m = useMenu(), [q, setQ] = useState(''), t = q.trim().toLowerCase(), roots = locs.filter((l) => !locs.some((x) => x.id === l.data.parent)).sort(byRegion), [over, setOver] = useState(null);
  const add = (k) => { m.close(); onAdd(k); }, hits = t ? locs.filter((l) => l.name.toLowerCase().includes(t)).sort(byRegion) : null;
  const zone = (id) => ({ onDragOver: (e) => { if (e.dataTransfer.types.includes('ink/place')) { e.preventDefault(); e.stopPropagation(); setOver(id); } }, onDragLeave: () => setOver(null), onDrop: (e) => { const x = e.dataTransfer.getData('ink/place'); setOver(null); if (x) { e.preventDefault(); e.stopPropagation(); move(x, id); } } });
  const row = { sel, setSel, locs, over, zone, onMap };
  return <aside className="wd-tree" {...zone('')}>
    <div className="row"><div className="wd-find"><Search size={14} /><input className="inp" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a place" aria-label="Find a place" />{q && <button onClick={() => setQ('')} aria-label="Clear"><X size={13} /></button>}</div><button className="btn sm icon" onClick={m.open} aria-label="Add"><Plus size={16} /></button></div>
    {m.anchor && <Menu anchor={m.anchor} onClose={m.close} width={170}>{['Nation', 'City', 'Village', 'Landmark'].map((k) => <button key={k} onClick={() => add(k)}>{k === 'Nation' ? <span className="swatch" style={{ background: REGION_COLORS[0] }} /> : <MapPin size={14} />}{k}</button>)}</Menu>}
    <div className={'tree' + (over === '' ? ' over' : '')} role="tree" aria-label={world.name}>{(hits || roots).map((l) => <Node key={l.id} l={l} flat={!!hits} {...row} />)}{hits && !hits.length && <p className="mute small">Nothing found</p>}</div>
  </aside>;
}
function Node({ l, flat, ...p }) {
  const { locs, sel, setSel, over, zone, onMap } = p, kids = flat ? [] : locs.filter((x) => x.data.parent === l.id).sort(byRegion), [open, setOpen] = useState(true), ref = useRef();
  useEffect(() => { if (sel === l.id) ref.current?.scrollIntoView({ block: 'nearest' }); }, [sel, l.id]);
  return <div role="treeitem" aria-selected={sel === l.id} aria-expanded={kids.length ? open : undefined}>
    <div ref={ref} className={'node' + (sel === l.id ? ' on' : '') + (over === l.id ? ' over' : '')} draggable onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.setData('ink/place', l.id); }} {...zone(l.id)} onClick={() => setSel(l.id)}>
      <button className="tw" tabIndex={kids.length ? 0 : -1} aria-label={open ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen(!open); }}>{kids.length > 0 && (open ? <ChevronDown size={13} /> : <ChevronRight size={13} />)}</button>
      {isRegion(l) ? <span className="swatch" style={{ background: colorOf(l), opacity: onMap(l) ? 1 : 0.35 }} /> : <MapPin size={13} style={{ opacity: onMap(l) ? 1 : 0.35 }} />}
      <span className="ell sp">{l.name}</span>
      {isWritten(l) && <PenLine size={12} className="okc" aria-label="Written" />}{artOf(l) && <Images size={12} className="okc" aria-label="Drawn" />}
    </div>
    {open && kids.length > 0 && <div className="kids" role="group">{kids.map((k) => <Node key={k.id} l={k} {...p} />)}</div>}
  </div>;
}

// ---------------- Scenes of the whole world ----------------
function Board({ world, locs, onOpen, onWrite, onDraw }) {
  const { ents } = useStudio(), withScenes = locs.filter((l) => l.data.scenes?.length), topOf = (l) => { const up = ancestors(l, ents); return ents[up.at(-1)] || l; };
  const [only, setOnly] = useState(''), tops = [...new Map(withScenes.map((l) => [topOf(l).id, topOf(l)])).values()].sort(byRegion), n = withScenes.reduce((a, l) => a + l.data.scenes.filter((s) => !s.image?.length).length, 0);
  if (!withScenes.length) return <div className="wd-start"><Clapperboard size={34} /><h2>No scenes yet</h2><button className="btn pri" disabled={!locs.length} onClick={onWrite}><Sparkles size={16} />Write scenes for {world.name}</button></div>;
  return <div className="wd-board">
    <div className="row wrap"><button className={'chip click' + (only ? '' : ' acc')} onClick={() => setOnly('')}>All</button>{tops.map((r) => <button key={r.id} className={'chip click' + (only === r.id ? ' acc' : '')} onClick={() => setOnly(r.id)}><span className="swatch" style={{ background: colorOf(r) }} />{r.name}</button>)}<span className="sp" />{n > 0 && <button className="btn sm ai-btn" onClick={onDraw}><Sparkles size={14} />Draw {n} scene{n > 1 ? 's' : ''}</button>}</div>
    {tops.filter((r) => !only || r.id === only).map((r) => <section key={r.id}><h3>{r.name}</h3><div className="sc-grid">{withScenes.filter((l) => topOf(l).id === r.id).sort((a, b) => (b.id === r.id) - (a.id === r.id) || a.name.localeCompare(b.name)).flatMap((l) => l.data.scenes.map((s) => <div key={s.id} className="sc-cell"><span className="small mute">{l.name}</span><SceneCard l={l} s={s} onOpen={() => onOpen(l.id)} /></div>))}</div></section>)}
  </div>;
}

// ---------------- Whole-world tasks ----------------
function WriteAll({ world, locs, canWrite, onClose }) {
  const { sid, saved, nav } = useStudio(), [text, setText] = useState(''), [scenes, setScenes] = useState(true), [busy, run] = useAsync();
  const left = locs.filter((l) => !isWritten(l)).length, bare = locs.filter((l) => !l.data.scenes?.length).length, n = scenes ? locs.filter((l) => !isWritten(l) || !l.data.scenes?.length).length : left;
  const go = () => run(async () => { await saved(world.id); await api.post(`/series/${sid}/jobs`, { kind: 'places', args: { world: world.id, instruction: text, scenes } }); onClose(); });
  return <Modal title="Write places" icon={<Sparkles size={18} className="ai" />} onClose={onClose} footer={canWrite ? <button className="btn pri" disabled={busy || !n} onClick={go}>{busy ? <Spinner /> : <Sparkles size={15} />}Write {n} place{n === 1 ? '' : 's'}</button> : <button className="btn pri" onClick={() => { onClose(); nav('settings'); }}>Connect AI</button>}>
    <div className="col" style={{ gap: 14 }}><div><label className="f">Direction</label><SmartText className="ta lg" value={text} onChange={setText} placeholder="What should drive this world: grudges, secrets, who holds power" autoFocus /></div>
      <label className="row"><input type="checkbox" checked={scenes} onChange={(e) => setScenes(e.target.checked)} />Scenes to set stories in<span className="mute small">{bare} without</span></label></div></Modal>;
}

function DrawAll({ world, locs, scenes: first, onClose }) {
  const { sid, saved, nav } = useStudio(), can = useConnected('image'), [scenes, setScenes] = useState(first), [price, setPrice] = useState({}), [busy, run] = useAsync();
  useEffect(() => { if (can) api.get('/place-price').then(setPrice).catch(() => {}); }, [can]);
  const nP = locs.filter((l) => !artOf(l)).length, nS = locs.reduce((a, l) => a + (l.data.scenes || []).filter((s) => !s.image?.length).length, 0), n = scenes ? nS : nP;
  const go = () => run(async () => { await saved(world.id); await api.post(`/series/${sid}/jobs`, { kind: 'mockups', args: { world: world.id, scenes } }); onClose(); });
  return <Modal title="Draw world" icon={<Images size={18} className="ai" />} onClose={onClose} footer={can ? <><span className="mute small">{price.each && n ? `About $${(price.each * n).toFixed(2)}` : ''}</span><span className="sp" /><button className="btn pri" disabled={busy || !n} onClick={go}>{busy ? <Spinner /> : <Sparkles size={15} />}Draw {n} picture{n === 1 ? '' : 's'}</button></> : <><button className="btn" onClick={() => { onClose(); nav('settings'); }}>Connect OpenRouter</button></>}>
    <div className="wd-pick">{[[false, 'Places', `${nP} without a picture`], [true, 'Scenes', nS ? `${nS} not drawn yet` : 'Write scenes first']].map(([v, a, b]) => <button key={a} className={scenes === v ? 'on' : ''} onClick={() => setScenes(v)}><b>{a}</b><span className="mute small">{b}</span></button>)}</div>
    {!can && <p className="dim small" style={{ marginBottom: 0 }}><Copy size={12} /> Each place has a prompt you can copy into ChatGPT.</p>}</Modal>;
}

function StoryFrom({ locs, l, onClose }) {
  const jobs = useJobs(), [type, setType] = useState('chapter'), [ids, setIds] = useState(() => new Set(l ? [l.id] : []));
  const names = locs.filter((x) => ids.has(x.id)).map((x) => x.name), flip = (id) => setIds((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return <Modal title="Story from this world" icon={<Clapperboard size={18} />} onClose={onClose} footer={<button className="btn pri" onClick={() => { onClose(); jobs.ask({ kind: 'plan', args: { type, instruction: names.length ? `Set it in ${names.join(', ')}. Use the tensions, ties and scenes of ${names.length > 1 ? 'these places' : 'this place'}.` : 'Build it from the tensions, ties and scenes of the world.' } }); }}>Plan {type === 'chapter' ? 'chapters' : 'episodes'}<ArrowRight size={15} /></button>}>
    <div className="col" style={{ gap: 14 }}><div className="seg" style={{ alignSelf: 'start' }}><button className={type === 'chapter' ? 'on' : ''} onClick={() => setType('chapter')}>Manga</button><button className={type === 'episode' ? 'on' : ''} onClick={() => setType('episode')}>Anime</button></div>
      <div><label className="f">Where it plays</label><div className="row wrap wd-where">{[...locs].sort(byRegion).map((x) => <button key={x.id} className={'chip click' + (ids.has(x.id) ? ' acc' : '')} onClick={() => flip(x.id)}>{isRegion(x) ? <span className="swatch" style={{ background: colorOf(x) }} /> : <MapPin size={11} />}{x.name}</button>)}</div></div></div></Modal>;
}
