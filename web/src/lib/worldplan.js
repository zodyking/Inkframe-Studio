// A world plan from the AI laid onto terrain, and saved as records. Used by the World page and the new series wizard.
import { toLand } from './mapgen.js';
import { isRegion, colorOf, REGION_COLORS, divide, contains } from './regions.js';

// Snap to land, draw borders, keep places inside their nation. locs: places the world already has.
export function layOut(plan, proc, locs = []) {
  const named = new Set(plan.regions.map((r) => r.name.toLowerCase()));
  const regs = plan.regions.map((r, i) => ({ ...r, id: 'r' + i, pin: toLand(proc, { x: r.x, y: r.y }), color: r.color || REGION_COLORS[i % REGION_COLORS.length] }));
  for (const l of locs.filter((l) => isRegion(l) && l.data.pin && !named.has(l.name.toLowerCase()) && !locs.some((x) => x.id === l.data.parent)))
    regs.push({ id: l.id, existing: l.id, name: l.name, kind: l.data.kind, color: colorOf(l), summary: l.data.summary, pin: toLand(proc, l.data.pin), places: [] });
  const cells = divide(regs, null, proc.seed);
  regs.forEach((r, i) => { r.area = cells[i].area; });
  for (const r of regs) r.places = r.places.map((p, j) => {
    let q = toLand(proc, { x: p.x, y: p.y });
    if (!contains(r.area, q)) q = toLand(proc, { x: r.pin.x + Math.cos(j * 2.4) * 0.04, y: r.pin.y + Math.sin(j * 2.4) * 0.06 });
    return { ...p, pin: { x: +q.x.toFixed(4), y: +q.y.toFixed(4) } };
  });
  return regs;
}

// Nations and places by name: ones that exist keep what is written on them, the rest are created.
export async function savePlan({ plan, regs, world, locs, create, update }) {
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
}
