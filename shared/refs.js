// Which files a record uses, and taking files out of one.

// Every id written anywhere inside a value, also in the middle of a text or an address.
export function idsIn(v, out = new Set()) {
  if (typeof v === 'string') { out.add(v); if (v.length > 16) for (const [id] of v.matchAll(/\b[0-9a-f]{16}\b/g)) out.add(id); }
  else if (Array.isArray(v)) for (const x of v) idsIn(x, out);
  else if (v && typeof v === 'object') for (const k in v) { out.add(k); idsIn(v[k], out); }
  return out;
}

// The value without the files in `gone`. Pictures, takes and recordings leave their lists; a single picture leaves its field empty.
export function without(v, gone) {
  if (Array.isArray(v)) {
    let same = true; const out = [];
    for (const x of v) {
      if (typeof x === 'string' ? gone.has(x) : gone.has(x?.asset)) { same = false; continue; }
      const n = without(x, gone); if (n !== x) same = false;
      out.push(n);
    }
    return same ? v : out;
  }
  if (!v || typeof v !== 'object') return v;
  let out = v;
  for (const k in v) {
    const x = v[k];
    // A clip that is gone is no longer a take to choose from.
    const n = typeof x === 'string' ? (gone.has(x) ? undefined : x) : without(k === 'reels' && Array.isArray(x) && x.some((r) => gone.has(r?.video)) ? x.filter((r) => !gone.has(r?.video)) : x, gone);
    if (n === x) continue;
    if (out === v) out = { ...v };
    if (n === undefined) delete out[k]; else out[k] = n;
  }
  return out;
}

// The files a value shows: pictures, clips, recordings and their takes.
const HOLDS = ['asset', 'image', 'video', 'audio', 'plate', 'takes'];
export function filesIn(v, out = new Set()) {
  if (Array.isArray(v)) for (const x of v) filesIn(x, out);
  else if (v && typeof v === 'object') for (const k in v) {
    if (HOLDS.includes(k)) for (const x of [v[k]].flat()) if (typeof x === 'string' && x) out.add(x);
    filesIn(v[k], out);
  }
  return [...out];
}
