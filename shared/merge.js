const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const byId = (v) => Array.isArray(v) && v.every((x) => x && typeof x === 'object' && x.id) && new Map(v.map((x) => [x.id, x]));
// A list both sides changed, such as scenes being typed while one of them is drawn: joined item by item.
function mergeList(base, server, local) {
  const b = byId(base || []), s = byId(server || []), l = byId(local || []);
  if (!b || !s || !l) return local;
  const kept = local.filter((x) => s.has(x.id) || !b.has(x.id) || !same(x, b.get(x.id))).map((x) => {
    const was = b.get(x.id), now = s.get(x.id); if (!was || !now) return x;
    const out = { ...now };
    for (const k of new Set([...Object.keys(was), ...Object.keys(x)])) if (!same(x[k], was[k])) { if (x[k] === undefined) delete out[k]; else out[k] = x[k]; }
    return out;
  });
  return [...kept, ...server.filter((x) => !b.has(x.id) && !l.has(x.id))];
}
// Two saves of one record met: fields changed here since the last sync win, everything else comes from the server.
export function mergeFields(base, server, local) {
  const data = { ...server.data };
  for (const k of new Set([...Object.keys(base), ...Object.keys(local.data)])) {
    if (same(local.data[k], base[k])) continue;
    if (local.data[k] === undefined) delete data[k]; else data[k] = same(server.data[k], base[k]) ? local.data[k] : mergeList(base[k], server.data[k], local.data[k]);
  }
  // A character's name is saved on its own, never with their other fields.
  const renamed = server.type !== 'character' && local.name !== server.name && !/^(untitled|new \w+)$/i.test(local.name.trim());
  return { ...server, name: renamed ? local.name : server.name, data };
}
