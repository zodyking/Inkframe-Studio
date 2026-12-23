// A new world from a description: terrain, nations and places, shown before anything is saved.
import './world.css';
import { useEffect, useMemo, useState } from 'react';
import { Check, MapPin, RefreshCw, Shuffle, Sparkles } from 'lucide-react';
import { inWorld, mapsOf } from '@shared/world.js';
import { useStudio, useConnected } from '../lib/store.jsx';
import { useJobs } from '../lib/jobs.jsx';
import { toLand, DEFAULTS } from '../lib/mapgen.js';
import { isRegion, colorOf, REGION_COLORS, divide, contains } from '../lib/regions.js';
import { SmartText } from '../ui/SmartText.jsx';
import { Modal, Spinner, useAsync } from '../ui/kit.jsx';
import { ProcMap, RegionLayer } from './WorldMap.jsx';

export const rand = () => Math.floor(Math.random() * 1e6);
const IDEAS = ['Floating sky islands ruled by rival wind guilds', 'A frozen empire on the edge of a dying sun', 'Desert city-states built around buried mecha', 'An archipelago of spirit shrines and pirate clans', 'Two continents at war across a haunted strait'];

// Without job: the description. With job: the plan that came back.
export function GenerateWorld({ world, args, job, onClose }) {
  const jobs = useJobs();
  const { ents, byType, create, update, nav } = useStudio();
  const canWrite = useConnected('text');
  const map = mapsOf(world.id, ents).find((m) => !m.data.of);
  const saveMap = async (data) => (map ? update(map.id, (m) => ({ ...m, data: { ...data, world: world.id } })) : create('map', world.name, { world: world.id, ...data }));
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
      if (r.existing) { update(r.existing, (e) => ({ ...e, data: { ...e.data, pin: r.pin, area: r.area, islands: undefined, color: r.color } })); continue; }
      const data = { kind: r.kind, color: r.color, pin: r.pin, area: r.area, islands: undefined };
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
