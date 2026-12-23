// What the AI can see of a record (its art and likeness photo), and the rules that keep
// AI drafts true to that art: describe what is drawn, never redesign pictured items.
import { fieldsOf, isEmpty } from './schema.js';
import { fillColors } from './palette.js';
import { overItem } from './expand.js';

const LOOK_ORDER = ['Front', 'Close-up', 'Three-quarter', 'Back', 'Left', 'Right', 'Expressions', 'Sheet'];
const ids = (v) => [].concat(v || []).map((x) => (typeof x === 'string' ? x : x?.asset)).filter(Boolean);
const norm = (s) => String(s || '').trim().toLowerCase();

// Photo of a real person or existing character the record is drawn in the likeness of.
export const likenessOf = (e) => ids(e?.data?.likeness);

// Images that show the record itself: split character views (sheet only if nothing else), or the gallery.
export function lookArt(e) {
  const d = e?.data || {};
  if (e?.type !== 'character') return [...ids(d.crest), ...ids(d.images)];
  const v = (d.views || []).filter((x) => x?.asset).sort((a, b) => LOOK_ORDER.indexOf(a.slot) - LOOK_ORDER.indexOf(b.slot));
  const split = v.filter((x) => x.slot !== 'Sheet');
  return (split.length ? split : v).map((x) => x.asset);
}

// List fields whose items carry their own image (outfits, transformations).
export const picturedLists = (type) => fieldsOf(type).filter((f) => f.t === 'list' && f.of.some((s) => s.t === 'images'));
const imgKey = (f) => f.of.find((s) => s.t === 'images')?.k;
export const itemArt = (f, it) => ids(it?.[imgKey(f)]);
// Top-level fields that only describe looks (appearance, architecture, palette...).
const lookOnly = (f) => f.visual && !f.story && f.t !== 'list' && f.t !== 'images';

// Art to show the AI for one section draft: [{ asset, label }], capped.
export function artFor(e, sec, { cap = 8 } = {}) {
  const out = [];
  const look = lookArt(e);
  if (sec.fields.some(lookOnly) || (look.length && sec.id === 'core')) {
    const d = e.data || {};
    for (const a of look.slice(0, 4)) out.push({ asset: a, label: e.type === 'character' ? `${(d.views || []).find((v) => v.asset === a)?.slot || 'Approved'} view of ${e.name}` : `Art of ${e.name}` });
  }
  if (!look.length) for (const a of likenessOf(e).slice(0, 2)) out.push({ asset: a, label: `Likeness photo ${e.name} is based on`, likeness: true });
  for (const f of sec.fields.filter((x) => picturedLists(e.type).includes(x))) {
    for (const it of e.data?.[f.k] || []) { const a = itemArt(f, it)[0]; if (a) out.push({ asset: a, label: `${f.label.replace(/s$/, '')} "${it.name || 'Untitled'}"` }); }
  }
  return out.slice(0, cap);
}

// Prompt lines that tell the writer how to treat the art.
// asked: the user picked this one field to expand, so its wording may grow even when the art can't be seen.
export function artRules(e, sec, shown, { seen, asked }) {
  const look = lookArt(e).length > 0;
  const pictured = sec.fields.filter((f) => picturedLists(e.type).includes(f)).flatMap((f) => (e.data?.[f.k] || []).filter((it) => itemArt(f, it).length).map((it) => `${f.label.replace(/s$/, '')} "${it.name || 'Untitled'}"`));
  const lines = [];
  if (seen && shown.length) {
    lines.push(`ART. Attached images, in order: ${shown.map((x, i) => `${i + 1}. ${x.label}`).join('; ')}.`);
    if (look) lines.push('These images are the approved design. Every visual detail you write (build, face, hair, eyes, skin, marks, colors, clothing) must describe exactly what the images show. Never invent or change a look the art already fixes.');
    else if (shown.some((x) => x.likeness)) lines.push(`The likeness photo shows who ${e.name} is based on. Describe their look as an anime character drawn in this person's likeness (age, build, face, hair, eyes, skin).`);
  } else if (asked && look) lines.push(`${e.name} already has approved art you cannot see. Reword and round out what is written, but add no visual detail that is not already written somewhere in the record.`);
  else if (look || pictured.length) lines.push(`${e.name} already has approved art you cannot see. Never change an appearance detail that is already written. Fill blank appearance fields only, staying true to every written detail (concept, palette, outfits, other fields).`);
  if (pictured.length) lines.push(`Already drawn, keep exactly as they are (describe from their image only where blank): ${pictured.join(', ')}. You may add new items; they will be drawn later.`);
  return lines.join('\n');
}

// Keep pictured list items: never dropped, image kept, existing values kept; AI only fills blanks.
// New items come in without images.
export function guardList(f, cur = [], next = [], { seen } = {}) {
  if (!Array.isArray(next)) return cur;
  const ik = imgKey(f);
  const used = new Set();
  const match = (old) => {
    let i = next.findIndex((x, j) => !used.has(j) && x?.id && x.id === old.id);
    if (i < 0 && old.name) i = next.findIndex((x, j) => !used.has(j) && norm(x?.name) === norm(old.name));
    if (i < 0) return null; used.add(i); return next[i];
  };
  const kept = cur.map((old) => {
    const nu = match(old);
    if (!itemArt(f, old).length) return nu ? { ...overItem(old, nu), ...(ik ? { [ik]: old[ik] || [] } : {}), ...(old.unlock ? { unlock: old.unlock } : {}) } : old;
    const m = { ...old };
    if (nu) for (const s of f.of) {
      if (s.k === ik || s.k === 'name' || s.t === 'unlock') continue;
      if (isEmpty(old[s.k]) && !isEmpty(nu[s.k])) m[s.k] = nu[s.k];
    }
    return m;
  });
  const added = next.filter((x, j) => !used.has(j) && x && typeof x === 'object').map((x) => ({ ...x, ...(ik ? { [ik]: [] } : {}) }));
  return [...kept, ...added];
}

// Relationships rewritten by the AI: the same one keeps its id, tie to the other side and reveal point.
// Without drop, ones the AI left out stay.
export function keepRelations(cur = [], next = [], { drop } = {}) {
  const used = new Set();
  const out = next.filter((r) => r?.target).map((r) => {
    const o = cur.find((x) => !used.has(x) && x.target === r.target && (x.id === r.id || norm(x.is) === norm(r.is)))
      || (cur.filter((x) => x.target === r.target).length === 1 && next.filter((x) => x?.target === r.target).length === 1 ? cur.find((x) => x.target === r.target) : null);
    if (!o) return r;
    used.add(o);
    const { they, ...rest } = o;
    return { ...rest, ...(norm(o.is) === norm(r.is) && they ? { they } : {}), ...r, id: o.id, detail: r.detail || o.detail || '' };
  });
  return drop ? out : [...cur.filter((x) => !used.has(x)), ...out];
}

// Apply all art rules to a section draft patch. A writer that cannot see the art (or only has a
// likeness photo) fills blank appearance fields but never rewrites one already written.
export function guardDraft(e, sec, patch, { seen, asked } = {}) {
  const d = e.data || {}, out = { ...patch };
  const look = lookArt(e).length > 0, likeOnly = !look && likenessOf(e).length > 0;
  const lists = picturedLists(e.type);
  for (const f of sec.fields) {
    if (!(f.k in out)) continue;
    if (f.t === 'images' || f.manual) delete out[f.k];
    else if (f.k === 'relations' && Array.isArray(out[f.k])) out[f.k] = keepRelations(d[f.k], out[f.k].filter((r) => r.target !== e.id));
    else if (lists.includes(f)) out[f.k] = guardList(f, d[f.k] || [], out[f.k], { seen });
    else if (f.parts && look && !seen && !asked && !isEmpty(d[f.k])) out[f.k] = fillColors(d[f.k], out[f.k]);
    else if (lookOnly(f) && ((look && !seen) || (likeOnly && e.type === 'character')) && !asked && !isEmpty(d[f.k])) delete out[f.k];
  }
  return out;
}

// Assistant edits: pictured items can be changed on request, but never lose their image or vanish.
export function keepPictured(type, cur = {}, data = {}) {
  const out = { ...data };
  for (const f of picturedLists(type)) {
    const old = cur[f.k] || [], next = out[f.k];
    if (!Array.isArray(next) || next === old) continue;
    const ik = imgKey(f);
    const fixed = next.map((x) => {
      const o = old.find((y) => (x?.id && y.id === x.id) || (x?.name && norm(y.name) === norm(x.name)));
      return o && itemArt(f, o).length && !itemArt(f, x).length ? { ...x, id: o.id, [ik]: o[ik] } : x;
    });
    for (const o of old) if (itemArt(f, o).length && !fixed.some((x) => x?.id === o.id)) fixed.push(o);
    out[f.k] = fixed;
  }
  return out;
}
