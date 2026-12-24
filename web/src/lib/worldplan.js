// A world plan from the AI, saved as records from the World page.
export { layOut } from '@shared/layout.js';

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
