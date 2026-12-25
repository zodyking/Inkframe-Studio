// What "write with AI" means where the user already typed something: their text is the idea to build on.
import { isEmpty } from './schema.js';
import { changeColors, fillColors, missingParts } from './palette.js';

export const EXPAND_RULE = "Text that is already there is the author's own idea. Build on it: keep every fact, name and intent in it, fix the wording, add the specifics it is missing and make it fit the story. Never drop, replace or contradict it, and never return less than the author wrote, except where a short field has a length limit.";

const norm = (s) => String(s ?? '').trim().toLowerCase();
const bare = (v) => (typeof v === 'string' ? v.trim() : Array.isArray(v) ? v.map(bare) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => !isEmpty(x)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, bare(x)])) : v);
// Same value, ignoring key order and the many ways of being blank.
export const sameValue = (a, b) => (isEmpty(a) && isEmpty(b)) || JSON.stringify(bare(a)) === JSON.stringify(bare(b));

// The model's version of an item over the author's: blanks never erase, and fields it left out stay.
export const overItem = (old, next) => ({ ...old, ...Object.fromEntries(Object.entries(next).filter(([, v]) => !isEmpty(v))), id: old.id });

// Fingerprint of a script, storyboard or shot list, blind to art, clips and voices the app adds on its own.
const MEDIA = new Set(['image', 'video', 'audio', 'takes', 'timed', 'seek', 'loose', 'check', 'reels']);
export function stampOf(v) {
  let h = 5381;
  for (const c of JSON.stringify(v ?? null, (k, x) => (MEDIA.has(k) ? undefined : x))) h = ((h * 33) ^ c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

export function mergeItems(cur, next, { drop } = {}) {
  const used = new Set(), title = (x) => norm(x?.name || x?.rule || x?.fact);
  const kept = cur.map((old) => {
    let i = next.findIndex((x, j) => !used.has(j) && x?.id && x.id === old.id);
    if (i < 0 && title(old)) i = next.findIndex((x, j) => !used.has(j) && title(x) === title(old));
    if (i < 0) return drop ? null : old;
    used.add(i);
    return overItem(old, next[i]);
  }).filter(Boolean);
  return [...kept, ...next.filter((_, j) => !used.has(j))];
}

const words = (s) => norm(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|and|for|her|his|with|from)$/.test(w));
const covers = (tag, old) => norm(tag) === norm(old) || words(old).some((w) => words(tag).includes(w));

// Applied to a section draft. asked: the user gave a direction, which may ask for things to be changed or removed.
export function keepWritten(e, sec, patch, { asked } = {}) {
  const d = e.data || {}, out = { ...patch };
  for (const f of sec.fields) {
    const cur = d[f.k], next = out[f.k];
    if (!(f.k in out) || isEmpty(cur)) continue;
    if (isEmpty(next)) { delete out[f.k]; continue; }
    if (f.parts) { out[f.k] = (asked ? changeColors : fillColors)(cur, next); continue; }
    if (f.t === 'list') { if (f.k !== 'relations' && !f.of.some((s) => s.t === 'images')) out[f.k] = mergeItems(cur, next, { drop: asked }); }
    else if (asked) continue;
    else if (['select', 'ref', 'num'].includes(f.t)) delete out[f.k]; // a choice has nothing to expand
    else if (f.t === 'stats') out[f.k] = { ...next, ...cur };
    else if (f.t === 'refs') out[f.k] = [...new Set([...cur, ...next])];
    else if (f.t === 'tags') out[f.k] = [...cur.filter((x) => !next.some((n) => covers(n, x))), ...next];
  }
  return out;
}

// Fields a single "expand" makes sense on.
export const canWrite = (f, value) => (f.parts && !isEmpty(value) ? missingParts({ palette: value }).length > 0 :  !f.manual && !['images', 'unlock'].includes(f.t) && (isEmpty(value) || !['select', 'ref', 'refs', 'num', 'colors', 'stats'].includes(f.t)));
export const sectionOf = (sections, k) => sections.find((s) => s.fields.some((f) => f.k === k));

// ---------- Text outside the record sections ----------
// Where: { at: 'series', k } | { at: 'arc', arc, k } | { at: 'unit', id, k } | { at: 'scene', id, scene, k } | { at: 'note', id, k }
export const TEXTS = {
  'series.logline': { label: 'Logline', len: '1 sentence' },
  'series.genre': { label: 'Genre', len: '2-4 items, 1-2 words each', list: true },
  'series.audience': { label: 'Audience', len: '1-3 words, e.g. Shonen' },
  'series.tone': { label: 'Tone', len: '2-8 words' },
  'series.artStyle': { label: 'Art style', len: '2-4 sentences', hint: 'line weight, shading, proportions, faces and backgrounds, for an image model', look: true },
  'series.coloring': { label: 'Color script', len: '3-15 words', hint: 'the palette, by color names', look: true },
  'series.negative': { label: 'Never draw', len: '3-15 words', hint: 'comma-separated things to keep out of every picture', look: true },
  'series.mangaStyle': { label: 'Manga finish', len: '1-2 sentences', hint: 'inking, shading, texture; in color unless the art style is black and white', look: true },
  'series.animeStyle': { label: 'Anime finish', len: '1-2 sentences', hint: 'shading, lighting, compositing', look: true },
  'arc.summary': { label: 'Arc', len: '2-3 sentences', hint: 'goal, conflict, how it ends' },
  'unit.moments': { label: 'Key moments', len: '4-6 items, 1 sentence each', list: true, hint: 'what happens, in order' },
  'unit.hook': { label: 'Ends on', len: '1 sentence', hint: 'the last image or line that makes people want the next one' },
  'note.text': { label: 'File', len: '2-6 short paragraphs', hint: 'working notes for this story; keep headings and lists' },
  'scene.summary': { label: 'Scene summary', len: '1-3 sentences', hint: 'what happens in this scene and how it ends' },
};
export const textSpec = (w) => TEXTS[`${w?.at}.${w?.k}`];
const scenesOf = (e) => e?.data?.script?.scenes || [];
// series: the open series. ents: records by id. Returns undefined when the place is gone.
export function readText(w, series, ents) {
  if (w.at === 'series') return series?.data?.[w.k] ?? '';
  if (w.at === 'arc') { const a = (series?.data?.arcs || []).find((x) => x.id === w.arc); return a && (a[w.k] ?? ''); }
  const e = ents[w.id]; if (!e) return undefined;
  if (w.at === 'unit' || w.at === 'note') return e.data[w.k] ?? '';
  const s = scenesOf(e).find((x) => x.id === w.scene); return s && (s[w.k] ?? '');
}
// The same place in fresh data with a new value: series.data for series and arcs, record data for the rest.
export function placeText(w, data, value) {
  if (w.at === 'arc') return { ...data, arcs: (data.arcs || []).map((a) => (a.id === w.arc ? { ...a, [w.k]: value } : a)) };
  if (w.at === 'scene') return { ...data, script: { ...data.script, scenes: (data.script?.scenes || []).map((s) => (s.id === w.scene ? { ...s, [w.k]: value } : s)) } };
  return { ...data, [w.k]: value };
}
