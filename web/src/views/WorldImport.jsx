// Bringing an existing map in: crop and turn the picture, have its names read, and lay the result over it.
import './world.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardPaste, Copy, MapPin, RotateCw, ScanText, Upload, Sparkles, X } from 'lucide-react';
import { mapsOf, inWorld, isInside, geoOf, ringsOf } from '@shared/world.js';
import { useStudio, useSight } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { api, assetUrl } from '../lib/api.js';
import { copyWithImage } from '../lib/copyprompt.js';
import { loadImage, fitted, pixelsOf, redraw, traceAll } from '../lib/atlas.js';
import { REGION_COLORS, covers, isRegion, regionAt } from '../lib/regions.js';
import { Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { SmartText } from '../ui/SmartText.jsx';
import { RegionLayer } from './WorldMap.jsx';

// Step 1: the picture. file: a File to bring in. of: the place this is a map of, or nothing for the world.
export function ImportMap({ world, of, map, file, onClose, onDone }) {
  const { sid, create, update, ents } = useStudio();
  const [src, setSrc] = useState(null), [turn, setTurn] = useState(0), [crop, setCrop] = useState(null), [size, setSize] = useState(null);
  const [busy, run] = useAsync(), box = useRef(), url = useRef();
  useEffect(() => {
    let on = true; const u = URL.createObjectURL(file); url.current = u;
    loadImage(u).then((i) => { if (on) { setSrc(i); setSize([i.naturalWidth || 1600, i.naturalHeight || 1000]); } }, (e) => { if (on) setSize(e.message); });
    return () => { on = false; URL.revokeObjectURL(u); };
  }, [file]);
  const preview = useRef();
  useEffect(() => {
    if (!src) return; const c = preview.current, [iw, ih] = size, [w, h] = turn % 2 ? [ih, iw] : [iw, ih], k = Math.min(1, 1400 / Math.max(w, h));
    c.width = w * k; c.height = h * k; const x = c.getContext('2d'); x.scale(k, k); x.translate(w / 2, h / 2); x.rotate((turn * Math.PI) / 2); x.drawImage(src, -iw / 2, -ih / 2, iw, ih);
  }, [src, turn, size]);
  const at = (e) => { const r = box.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const drag = (ev) => {
    ev.preventDefault(); const [x0, y0] = at(ev);
    const mv = (e) => { const [x, y] = at(e); setCrop({ x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); setCrop((c) => (c && c.w > 0.04 && c.h > 0.04 ? c : null)); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };
  const save = (read) => run(async () => {
    const plain = !crop && !turn && /^image\/(png|jpeg|webp)$/.test(file.type) && Math.max(...size) <= 4096;
    const out = plain ? { file, aspect: size[0] / size[1] } : await redraw(src, { crop, turn, name: `${file.name.replace(/\.\w+$/, '')}.jpg` });
    const a = await api.upload(sid, out.file), data = { image: a.id, aspect: +out.aspect.toFixed(4), water: undefined };
    let m = map;
    if (m) update(m.id, (e) => ({ ...e, data: { ...e.data, ...data } })); else m = await create('map', of ? ents[of].name : world.name, { world: world.id, ...(of ? { of } : {}), ...data });
    onDone({ ...m, data: { ...m.data, ...data } }, read);
  });
  return (
    <Modal wide title={of ? `Map of ${ents[of]?.name}` : 'Import map'} icon={<Upload size={18} />} onClose={onClose}
      footer={<><button className="btn" onClick={() => { setTurn((turn + 1) % 4); setCrop(null); }} disabled={!src}><RotateCw size={15} />Turn</button>{crop && <button className="btn ghost" onClick={() => setCrop(null)}><X size={15} />Clear crop</button>}<span className="sp" />
        <button className="btn" disabled={!src || busy} onClick={() => save(false)}>Import only</button><button className="btn pri" disabled={!src || busy} onClick={() => save(true)}>{busy ? <Spinner /> : <ScanText size={15} />}Import and read names</button></>}>
      {typeof size === 'string' ? <p className="dim">{size}</p> : <div className="im-stage"><div ref={box} className="im-pic" onPointerDown={drag}><canvas ref={preview} />
        {crop && <i style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%` }} />}{!crop && src && <span className="maphint">Drag to crop</span>}</div></div>}
    </Modal>
  );
}

// The picture a model gets: the map as it is when small enough, else a lighter copy of the part asked for.
async function readable(sid, map, box) {
  const img = await loadImage(assetUrl(map.data.image)), big = Math.max(img.naturalWidth, img.naturalHeight);
  if (!box && big <= 2200) return map.data.image;
  const { file } = await redraw(img, { crop: box, max: 2200, name: `${map.name} close-up.jpg` });
  return (await api.upload(sid, file)).id;
}

// Step 2: who reads it. view: the part of the map on screen, when zoomed in.
export function ReadMap({ world, map, view, onClose, onPlan }) {
  const { sid, update, saved, toast } = useStudio(), jobs = useJobs(), sight = useSight();
  const [notes, setNotes] = useState(() => localStorage.getItem('ink.mapnotes.' + world.id) || ''), [part, setPart] = useState(false), [answer, setAnswer] = useState(null);
  const [busy, run] = useAsync(), box = part && view ? Object.fromEntries(Object.entries(view).map(([k, v]) => [k, +v.toFixed(4)])) : undefined;
  useEffect(() => localStorage.setItem('ink.mapnotes.' + world.id, notes), [notes, world.id]);
  const go = () => run(async () => {
    await saved(map.id); const asset = await readable(sid, map, box);
    await jobs.start('mapread', { world: world.id, map: map.id, of: map.data.of, asset, notes, box }); onClose();
  });
  const copy = () => run(async () => {
    await saved(world.id); const asset = await readable(sid, map, box), { prompt } = await api.post(`/series/${sid}/world/read-prompt`, { world: world.id, of: map.data.of, notes, box });
    const both = await copyWithImage(prompt, assetUrl(asset)).then(() => true, () => false); if (!both) await navigator.clipboard.writeText(prompt);
    toast(both ? 'Prompt and map copied' : 'Prompt copied. Attach the map image.', 'ok'); setAnswer((a) => a ?? '');
  });
  const use = () => run(async () => onPlan(await api.post(`/series/${sid}/world/read-answer`, { text: answer, box })));
  return (
    <Modal title="Read map" icon={<ScanText size={18} className="ai" />} onClose={onClose}
      footer={<>{!sight && answer == null && <button className="btn" onClick={() => setAnswer('')}><ClipboardPaste size={15} />Paste answer</button>}<span className="sp" />
        {sight ? <button className="btn pri" disabled={busy} onClick={go}>{busy ? <Spinner /> : <Sparkles size={15} />}Read map</button>
          : answer?.trim() ? <button className="btn pri" disabled={busy} onClick={use}>{busy ? <Spinner /> : <Check size={15} />}Review</button>
          : <button className="btn pri" disabled={busy} onClick={copy}>{busy ? <Spinner /> : <Copy size={15} />}Copy for ChatGPT</button>}</>}>
      <div className="col" style={{ gap: 14 }}>
        <div><label className="f">Based on</label><input className="inp" value={world.data.source || ''} placeholder="Name of the manga, or empty for your own world" onChange={(e) => update(world.id, (w) => ({ ...w, data: { ...w.data, source: e.target.value } }))} /></div>
        <div><label className="f">Notes</label><SmartText className="ta lg" value={notes} onChange={setNotes} placeholder="Nations, villages and facts the map does not show" /></div>
        {view && <div className="seg" style={{ alignSelf: 'start' }}><button className={part ? '' : 'on'} onClick={() => setPart(false)}>Whole map</button><button className={part ? 'on' : ''} onClick={() => setPart(true)}>What is on screen</button></div>}
        {answer != null && <div><label className="f">ChatGPT's answer</label><textarea className="ta" rows={5} style={{ overflow: 'auto', maxHeight: 220 }} autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Paste it here" /></div>}
      </div>
    </Modal>
  );
}

// Step 3: what was read, laid over the map. Nothing is saved until Apply.
export function MapReview({ world, args, plan, job, onClose }) {
  const { ents, create, update, refresh, toast } = useStudio(), jobs = useJobs();
  const map = ents[args.map] || mapsOf(world.id, ents)[0];
  const [off, setOff] = useState(() => new Set()), [names, setNames] = useState({}), [borders, setBorders] = useState(true), [geo, setGeo] = useState(null), [hot, setHot] = useState(null);
  const [busy, run] = useAsync();
  const rows = useMemo(() => [...plan.regions.map((r, i) => ({ ...r, id: `r${i}`, region: true, color: r.color || REGION_COLORS[i % REGION_COLORS.length] })), ...plan.places.map((p, i) => ({ ...p, id: `p${i}` }))], [plan]);
  const byName = (n) => rows.find((r) => r.region && r.name.toLowerCase() === String(n).toLowerCase());
  const land = rows.filter((r) => r.region && r.kind !== 'Ocean');
  const keep = (r) => !off.has(r.id), key = [...off].sort().join();
  // Regions already on this map keep the borders they have, and new ones stay off their ground.
  const inside = Object.values(ents).filter((e) => e.type === 'location' && (map?.data.of ? isInside(e, map.data.of, ents) : inWorld(e, world.id, ents)));
  const known = (n) => inside.find((l) => l.name.toLowerCase() === n.toLowerCase());
  const has = (r) => { const l = known(r.name); return l && geoOf(map, l).area?.length ? geoOf(map, l) : null; };
  // Borders: top regions on the whole map, then each region's own parts inside it.
  useEffect(() => {
    let live = true; setGeo(null);
    if (!borders || !map) return void setGeo({});
    const wait = setTimeout(async () => {
      try {
        const img = await pixelsOf(map), on = land.filter((r) => keep(r) && !has(r)), seed = (r) => ({ id: r.id, points: [r.pin, ...r.more] }), top = on.filter((r) => { const p = byName(r.parent); return !p || !on.includes(p); });
        const water = [...plan.water, ...rows.filter((r) => r.kind === 'Ocean').map((r) => r.pin), ...(map.data.water || [])];
        const old = inside.filter(isRegion).map((l) => ({ id: l.id, name: l.name, data: { ...l.data, area: undefined, islands: undefined, ...geoOf(map, l) } })).filter((l) => l.data.area?.length && !on.some((r) => known(r.name)?.id === l.id));
        const around = (r) => old.filter((l) => !covers(l.data, r.pin)), out = top.length ? traceAll(img, [...top.map(seed), ...old.filter((l) => l.data.pin && !top.some((r) => covers(l.data, r.pin))).map((l) => ({ id: l.id, points: [l.data.pin] }))], { water }) : {};
        for (const r of top) if (out[r.id]?.area && old.length) out[r.id] = fitted(around(r), r.id, ringsOf(out[r.id]), img.w / img.h);
        for (const l of old) delete out[l.id];
        for (const p of on) { const kids = on.filter((r) => byName(r.parent) === p && !top.includes(r)), rings = out[p.id]?.area ? [out[p.id].area, ...(out[p.id].islands || [])] : []; if (kids.length > 1 && rings.length) Object.assign(out, traceAll(img, kids.map(seed), { water, inside: rings })); }
        for (const r of land) if (has(r)) out[r.id] = { area: has(r).area, islands: has(r).islands };
        if (live) setGeo(out);
      } catch (e) { if (live) { setGeo({}); toast(e.message, 'error'); } }
    }, 60);
    return () => { live = false; clearTimeout(wait); };
  }, [borders, key, map?.id, plan]);
  if (!map) return null;
  const nameOf = (r) => (names[r.id] ?? r.name).trim();
  const views = land.filter(keep).filter((r) => geo?.[r.id]?.area).map((r) => ({ id: r.id, name: nameOf(r), data: { ...geo[r.id], color: r.color, parent: byName(r.parent)?.id } }));
  const done = () => { if (job) jobs.close(job.id); onClose(); };

  const apply = () => run(async () => {
    const made = [], ids = {}, main = !map.data.of, spots = {}, picked = rows.filter((r) => keep(r) && nameOf(r));
    const later = (r, seen = new Set()) => { const p = byName(r.parent); return p && !seen.has(p.id) ? 1 + later(p, seen.add(p.id)) : 0; };
    for (const r of [...picked].sort((a, b) => (b.region ? 1 : 0) - (a.region ? 1 : 0) || later(a) - later(b))) {
      const was = known(nameOf(r)), g = { pin: (was && geoOf(map, was).pin) || r.pin, ...(r.region && geo?.[r.id]?.area ? geo[r.id] : {}) };
      const up = byName(r.parent) && ids[byName(r.parent).id] || (r.parent && known(r.parent)?.id) || (!r.region && ids[regionAt(views, r.pin, Object.fromEntries(views.map((v) => [v.id, v])))?.id]) || (!r.region && main && regionAt(inside.filter(isRegion), r.pin, ents)?.id) || map.data.of || '';
      if (was) {
        ids[r.id] = was.id;
        update(was.id, (e) => ({ ...e, data: { ...e.data, ...(main ? g : {}), color: e.data.color || (r.region ? r.color : undefined), kind: e.data.kind || r.kind, summary: e.data.summary || r.summary, ...(!e.data.parent && up && up !== was.id && !isInside(ents[up], was.id, ents) ? { parent: up, world: undefined } : {}) } }));
      } else {
        const e = await create('location', nameOf(r), { kind: r.kind, summary: r.summary, ...(r.region ? { color: r.color } : {}), ...(up ? { parent: up } : { world: world.id }), ...(main ? g : {}) });
        ids[r.id] = e.id; made.push(e.id);
      }
      if (!main) spots[ids[r.id]] = g;
    }
    update(map.id, (m) => ({ ...m, data: { ...m.data, ...(plan.water.length ? { water: [...(m.data.water || []), ...plan.water].slice(-16) } : {}), ...(main ? {} : { places: { ...m.data.places, ...spots } }) } }));
    done();
    toast(`${picked.length} places on the map`, 'ok', made.length ? { label: 'Undo', run: async () => { await api.post('/undo', { changes: made.map((id) => ({ id, created: true })) }); await refresh(); } } : undefined);
  });
  const toggle = (r) => setOff((s) => { const n = new Set(s); n.has(r.id) ? n.delete(r.id) : n.add(r.id); return n; });
  const row = (r) => (
    <div key={r.id} className={'mr-row' + (keep(r) ? '' : ' off')} onPointerEnter={() => setHot(r.id)} onPointerLeave={() => setHot(null)}>
      <input type="checkbox" checked={keep(r)} onChange={() => toggle(r)} aria-label={`Keep ${r.name}`} />
      {r.region ? <span className="swatch" style={{ background: r.color }} /> : <MapPin size={12} className="mute" />}
      <input className="inp bare" value={names[r.id] ?? r.name} onChange={(e) => setNames({ ...names, [r.id]: e.target.value })} aria-label="Name" />
      <span className="small mute">{known(nameOf(r)) ? 'Update' : r.kind}</span>
    </div>
  );
  return (
    <Modal wide title="Read from your map" icon={<ScanText size={18} className="ai" />} onClose={onClose}
      footer={<><button className="btn ghost" onClick={done}>Discard</button><label className="row small"><input type="checkbox" checked={borders} onChange={(e) => setBorders(e.target.checked)} />Trace borders</label><span className="sp" />
        <button className="btn pri" disabled={busy || !geo || !rows.some(keep)} onClick={apply}>{busy ? <Spinner /> : <Check size={15} />}Add {rows.filter(keep).length} places</button></>}>
      <div className="genview">
        <div className="mapwrap mr-map"><img src={assetUrl(map.data.image)} alt="" />
          {geo ? <RegionLayer uid="rv" regions={views} sel={hot} /> : <div className="busy"><Spinner /></div>}
          {rows.filter(keep).map((r) => (r.region ? <span key={r.id} className={'rlabel' + (byName(r.parent) ? ' sub' : '')} style={{ left: `${r.pin.x * 100}%`, top: `${r.pin.y * 100}%`, '--c': r.color }}>{nameOf(r)}</span>
            : <span key={r.id} className={'mr-dot' + (hot === r.id ? ' on' : '')} title={nameOf(r)} style={{ left: `${r.pin.x * 100}%`, top: `${r.pin.y * 100}%` }} />))}
        </div>
        <div className="genlist mr-list">
          {rows.some((r) => r.region) && <b className="small dim">Regions</b>}{rows.filter((r) => r.region).map(row)}
          {rows.some((r) => !r.region) && <b className="small dim" style={{ marginTop: 8 }}>Places</b>}{rows.filter((r) => !r.region).map(row)}
        </div>
      </div>
    </Modal>
  );
}
