// Two saves of one record met: fields changed here since the last sync win, everything else comes from the server.
export function mergeFields(base, server, local) {
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const data = { ...server.data };
  for (const k of new Set([...Object.keys(base), ...Object.keys(local.data)])) {
    if (same(local.data[k], base[k])) continue;
    if (local.data[k] === undefined) delete data[k]; else data[k] = local.data[k];
  }
  // A character's name is saved on its own, never with their other fields.
  const renamed = server.type !== 'character' && local.name !== server.name && !/^(untitled|new \w+)$/i.test(local.name.trim());
  return { ...server, name: renamed ? local.name : server.name, data };
}
