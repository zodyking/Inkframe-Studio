// A world plan laid onto terrain: used by the World page and by the new series build on the server.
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
