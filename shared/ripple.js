// What an edit reaches, worked out from the records alone.
// facts(): what a record says, in small lines, so a change is exactly the lines that went and the lines that came;
// passages(): the whole series cut into places a reader could point at; reader(): the few a change could reach.
// breaks.js decides which of those are certainly wrong. The AI (server/ai/ripple.mjs) only reads what is left.
import { TYPES, fieldOf, fieldsOf, isEmpty, isId } from './schema.js';
import { TITLES } from './rename.js';
import { plain } from './rich.js';
import { marker } from './mentions.js';
import { relationText } from './relations.js';
import { titled } from './story.js';

const arr = (v) => (Array.isArray(v) ? v : []);
// Plain text on one line. The same lines come by on every search, so they are kept.
let flat = new Map();
const one = (s) => { const t = String(s ?? ''); let x = flat.get(t); if (x === undefined) { if (flat.size > 60000) flat = new Map(); flat.set(t, x = plain(t).replace(/\s+/g, ' ').trim()); } return x; };
const low = (s) => String(s ?? '').toLowerCase();
const key = (s) => low(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const UNITS = { chapter: 'manga', episode: 'anime' };

// The series itself takes part like a record: its story script, arcs and premise.
export const SERIES = 'series';
export const withSeries = (series, ents) => ({ ...ents, [SERIES]: { id: SERIES, type: SERIES, name: 'Story script', updated: series?.updated, data: series?.data || {} } });

// ---------- What a record says ----------
// Taste and wording: nothing in the story depends on these.
const SKIP = new Set(['aliases', 'birthday', 'catchphrases', 'likes', 'dislikes', 'motto', 'speech', 'genre', 'tone', 'source', 'wearStyle', 'notable']);
// Seen rather than told. These only reach a passage that describes them.
export const LOOKS = new Set(['hair', 'eyes', 'skin', 'marks', 'height', 'build', 'face']);
const counts = (type, f) => (type === 'character' && LOOKS.has(f.k)) || f.k === 'entrance' || (f.story && !SKIP.has(f.k) && !['colors', 'images', 'unlock', 'stats'].includes(f.t));
export const sentences = (s) => String(s ?? '').split(/\n+/).flatMap((l) => one(l).split(/(?<=[.!?…。！？]["'”’)]?)\s+/)).filter(Boolean);
const at = (u) => [+u?.manga && `chapter ${+u.manga}`, +u?.anime && `episode ${+u.anime}`].filter(Boolean).join(', ');
const ref = (v) => (isId(v) ? `@${v}` : one(v)); // named when shown, so renaming something is not a change
// One entry of a list as a line.
function entry(f, x) {
  if (f.k === 'relations') return isId(x.target) ? [`${one(x.is) || 'tied'} of @${x.target}`, one(x.detail)].filter(Boolean).join(': ') : '';
  const said = f.of.filter((s) => !['images', 'colors', 'unlock', 'stats'].includes(s.t) && !(s.visual && !s.story) && !isEmpty(x[s.k])).map((s) => (s.t === 'ref' ? ref(x[s.k]) : one([].concat(x[s.k]).join(', '))));
  const when = f.of.find((s) => s.t === 'unlock'), n = when && at(x[when.k]);
  return said.length ? said.join(': ') + (n ? ` (${n})` : '') : '';
}
// { field: [lines] }, worked out once per version of a record.
const FACTS = new WeakMap();
export function facts(e) {
  const known = FACTS.get(e); if (known) return known;
  const d = e.data, out = {}, put = (k, l) => { const x = l.map((s) => s.slice(0, 400)).filter(Boolean); if (x.length) out[k] = x; };
  FACTS.set(e, out);
  if (TYPES[e.type] && e.type !== 'character') put('name', [e.name]); // a character's new name is written everywhere on its own
  if (UNITS[e.type]) {
    put('synopsis', sentences(d.synopsis)); put('hook', sentences(d.hook));
    put('script', arr(d.script?.scenes).flatMap((s) => sentences(s.summary)));
    put('changes', arr(d.changes).filter((c) => c.who && (c.text || c.event)).map((c) => `@${c.who}: ${[c.event, one(c.text)].filter(Boolean).join(': ')}`));
    return out;
  }
  if (e.type === SERIES) { put('logline', sentences(d.logline)); put('story', sentences(d.story)); put('arcs', arr(d.arcs).filter((a) => a?.name || a?.summary).map((a) => [one(a.name), one(a.summary)].filter(Boolean).join(': '))); return out; }
  for (const f of fieldsOf(e.type)) {
    const v = d[f.k]; if (!counts(e.type, f) || isEmpty(v)) continue;
    if (f.t === 'list') put(f.k, arr(v).map((x) => entry(f, x)));
    else if (f.t === 'long') put(f.k, sentences(v));
    else if (f.t === 'unlock') put(f.k, [at(v)]);
    else put(f.k, [].concat(v).map(ref));
  }
  return out;
}
const LABELS = { name: 'Name', synopsis: 'Summary', hook: 'Ending', script: 'Script', changes: 'What changed', logline: 'Premise', story: 'Story script', arcs: 'Arcs', moments: 'Key moments', pages: 'Pages', scenes: 'Shots' };
export const labelOf = (type, k) => (TYPES[type] && fieldOf(type, k)?.label) || LABELS[k] || k;

// The lines that went and came, field by field. Moving a line or its punctuation is no change.
export function differ(was = {}, now = {}) {
  return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap((k) => {
    const a = arr(was[k]), b = arr(now[k]), A = new Set(a.map(key)), B = new Set(b.map(key));
    const gone = a.filter((x) => !B.has(key(x))), came = b.filter((x) => !A.has(key(x)));
    return gone.length || came.length ? [{ k, was: gone, now: came }] : [];
  });
}
export const spoken = (line, g) => line.replace(/@([0-9a-f]{16})/g, (_, id) => g[id]?.name || 'someone deleted');

// ---------- Places in the series ----------
const LONG = 700;
// Long text in pieces of whole paragraphs or sentences.
function pieces(s) {
  const out = []; let cur = '';
  for (const p of String(s || '').split(/\n+/).map(one).filter(Boolean).flatMap((l) => (l.length > LONG ? sentences(l) : [l]))) { if (cur && cur.length + p.length > LONG) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + p; }
  return cur ? [...out, cur] : out;
}
const frames = (x) => arr(x.panels || x.shots);
const said = (l, g) => `${g[l.speaker] ? `${g[l.speaker].name}: ` : ''}${one(l.text)}`;

// [{ id, k, item?, where, lines: [{ text, ids }], ids, track?, n? }]   item: which entry of field k.
export function passages(series, ents) {
  const g = withSeries(series, ents), out = [];
  const add = (e, k, where, lines, more = {}) => { const l = lines.filter((x) => x.text); if (l.length) out.push({ id: e.id, k, where, lines: l, ids: [], ...more }); };
  const long = (e, k, where, text, more) => { for (const p of pieces(text)) add(e, k, where, [{ text: p }], more); };
  for (const e of Object.values(g)) {
    const d = e.data;
    if (UNITS[e.type]) {
      const u = { track: UNITS[e.type], n: +d.number || 0 }, name = titled(e);
      long(e, 'synopsis', `${name}, summary`, d.synopsis, u);
      add(e, 'moments', `${name}, key moments`, arr(d.moments).map((m) => ({ text: one(m) })), u);
      long(e, 'hook', `${name}, ending`, d.hook, u);
      for (const c of arr(d.changes)) if (c.text) add(e, 'changes', `${name}, what changed`, [{ text: one(c.text), ids: [c.who] }], { ...u, item: c.id });
      const scenes = arr(d.script?.scenes);
      scenes.forEach((s, i) => add(e, 'script', `${name}, scene ${i + 1}`, [{ text: one(s.heading) }, { text: one(s.summary) }, ...arr(s.beats).map((b) => ({ text: said(b, g), ids: [b.speaker], said: !!b.speaker }))], { ...u, item: s.id, ids: [s.location] }));
      // Drawn straight from the summary: the pages are the only place it is told.
      if (!scenes.length) for (const [k, word] of [['pages', 'page'], ['scenes', 'scene']]) arr(d[k]).forEach((p, i) => add(e, k, `${name}, ${word} ${i + 1}`, frames(p).flatMap((f) => [{ text: one(f.action), ids: arr(f.cast).map((c) => c.id) }, ...arr(f.dialogue).map((l) => ({ text: said(l, g), ids: [l.speaker], said: !!l.speaker }))]), { ...u, item: p.id }));
    } else if (e.type === SERIES) {
      long(e, 'logline', 'Premise', d.logline); long(e, 'story', 'Story script', d.story);
      for (const a of arr(d.arcs)) if (a?.summary) add(e, 'arcs', `Arc ${a.name || ''}`.trim(), [{ text: one(a.summary) }], { item: a.id, ids: arr(a.cast) });
    } else for (const f of fieldsOf(e.type)) {
      if (isEmpty(d[f.k]) || f.t === 'unlock' || !(counts(e.type, f) || f.k === 'trivia' || f.k === 'concept')) continue;
      const where = `${e.name}, ${low(f.label)}`;
      if (f.t === 'long' || f.t === 'text') long(e, f.k, where, d[f.k], { own: e.id });
      if (f.t === 'list') for (const x of arr(d[f.k])) {
        const ids = f.of.filter((s) => s.t === 'ref').map((s) => x[s.k]).filter(Boolean);
        const text = f.k === 'relations' ? g[x.target] && [relationText(x, e.name, g[x.target].name), one(x.detail)].filter(Boolean).join(': ') : f.k === 'trivia' ? one(x.fact) : spoken(entry(f, x), g);
        add(e, f.k, where, [{ text: text || '', ids }], { item: x.id, own: e.id });
      }
    }
  }
  return out;
}
// The text of one place as it stands now, '' once it is gone.
const holder = (e, p) => { const v = p.k === 'script' ? e?.data?.script?.scenes : e?.data?.[p.k]; return p.item ? arr(v).find((x) => x?.id === p.item) : v; };
const strings = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!FIXED.has(k)) strings(x, out); return out; };
const FIXED = new Set(['id', 'image', 'video', 'audio', 'asset', 'takes', 'kind', 'is', 'they', 'event', 'speaker', 'target', 'who', 'place', 'group', 'location', 'prompt', 'cast', 'heading']);
export const textAt = (g, p) => strings(holder(g[p.id], p)).map(one).join('\n');
export const quoteCount = (g, p, quote) => (quote ? strings(holder(g[p.id], p)).reduce((n, s) => n + s.split(quote).length - 1, 0) : 0);
// The field with one piece of its text replaced, or every such piece; the same value when it isn't there.
export function swapped(data, { k, item, from, to, every }) {
  let hit = false;
  const go = (v) => {
    if (hit && !every) return v;
    if (typeof v === 'string') { const i = v.indexOf(from); if (i < 0) return v; hit = true; if (every) return v.split(from).join(to); return v.slice(0, i) + to + v.slice(i + from.length); }
    if (Array.isArray(v)) return v.map(go);
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([n, x]) => [n, FIXED.has(n) ? x : go(x)])) : v;
  };
  const inside = (v) => (item ? arr(v).map((x) => (x?.id === item ? go(x) : x)) : go(v));
  const v = k === 'script' ? data.script && { ...data.script, scenes: inside(data.script.scenes) } : inside(data[k]);
  return hit ? v : data[k];
}

// ---------- What a change could reach ----------
const STOP = new Set('about above after again against almost alone along already although always among another anyone around because become becomes becoming before behind being below between beyond brought called cannot chapter could during either episode enough every everyone everything first found from have having herself himself however inside instead itself later leave leaves makes making might never nothing often other others outside over people perhaps rather really scene second should since someone something still story their themselves there these thing things think third those though three through together toward towards under until where whether which while whole whose without would years young'.split(' '));
const rare = (s) => [...new Set((low(s).match(/\p{L}{4,}/gu) || []).filter((w) => !STOP.has(w) && !TITLES.has(w)).map((w) => w.replace(/(ies|ing|ed|es|s)$/, '')).filter((w) => w.length > 3))];

// Reading a line for names and words is the slow part, and lines rarely change: kept for as long as nobody is renamed.
let memo = {};
function lineReader(ents) {
  const names = Object.values(ents).map((e) => `${e.id}${e.name}|${arr(e.data.aliases).join()}|${['abilities', 'forms', 'outfits'].flatMap((k) => arr(e.data[k]).map((x) => x?.name)).join()}`).join('\n');
  if (memo.names !== names || memo.lines.size > 60000) memo = { names, mark: marker(ents), lines: new Map() };
  const { mark, lines } = memo;
  return (t) => { let x = lines.get(t); if (!x) lines.set(t, x = { ids: mark(t).map((h) => h.m.e.id), words: rare(t) }); return x; };
}
// An index over every passage, built once for all the changes of a check.
export function reader(series, ents) {
  const g = withSeries(series, ents), look = lineReader(ents), list = passages(series, ents), seen = new Map();
  const named = (t) => look(t).ids;
  for (const p of list) {
    for (const l of p.lines) { l.who = new Set([...arr(l.ids).filter(Boolean), ...named(l.text)]); l.words = look(l.text).words; }
    p.who = new Set([...arr(p.ids).filter(Boolean), ...p.lines.flatMap((l) => [...l.who])]);
    p.words = new Set(p.lines.flatMap((l) => [...l.words])); for (const w of p.words) seen.set(w, (seen.get(w) || 0) + 1);
  }
  const usual = Math.max(3, list.length * 0.08), telling = (w) => (seen.get(w) || 0) <= usual;

  // Passages a change could reach, likeliest first. c: { about, diff, added }
  const reach = (c) => {
    const e = g[c.about], src = UNITS[e.type] || e.type === SERIES ? '' : e.id, story = !src;
    const lines = c.diff.flatMap((d) => [...d.was, ...d.now]), ids = new Set(lines.flatMap((l) => [...l.matchAll(/@([0-9a-f]{16})/g)].map((m) => m[1])));
    for (const l of lines) for (const id of named(l)) ids.add(id); ids.delete(src);
    const names = new Set([e.name, ...[...ids].map((id) => g[id]?.name)].flatMap((n) => rare(n || '')));
    const words = new Set(lines.flatMap(rare).filter((w) => !names.has(w) && telling(w)));
    const kept = new Set(c.diff.flatMap((d) => d.now.flatMap(rare))), gone = [...words].filter((w) => !kept.has(w)); // words only the old version had
    const looks = src && c.diff.every((d) => LOOKS.has(d.k)), old = new Set(c.diff.flatMap((d) => d.was.flatMap(rare)));
    // A thing that only happens in chapter 12 leaves the chapters before it alone.
    const from = {}; if (c.diff.length && c.diff.every((d) => d.k === 'life' && !d.was.length)) for (const [t, w] of [['manga', 'chapter'], ['anime', 'episode']]) { const n = c.diff.flatMap((d) => d.now).map((l) => +(l.match(new RegExp(`${w} (\\d+)`))?.[1] || 0)); if (n.length && n.every(Boolean)) from[t] = Math.min(...n); }
    const adapts = e.type === 'chapter' ? new Set(Object.values(ents).filter((x) => x.type === 'episode' && arr(x.data.adapts).includes(e.id)).map((x) => x.id)) : new Set();
    return list.flatMap((p) => {
      if (p.id === e.id) return [];
      if (p.track && p.n < (from[p.track] || 0)) return [];
      // Manga and anime are tellings of their own: a chapter reaches the ones after it and the episodes made from it.
      if (UNITS[e.type] && p.track && !(p.track === UNITS[e.type] ? p.n > (+e.data.number || 0) : adapts.has(p.id))) return [];
      const here = src && (p.who.has(src) || p.own === src), links = [...ids].filter((id) => p.who.has(id) || p.own === id).length, share = [...words].filter((w) => p.words.has(w)).length;
      if (looks) { if (!here || ![...old].some((w) => p.words.has(w))) return []; }
      else if (!here && !(links >= 2) && !(links && (share || (c.added && !story))) && share < 2) return [];
      return [{ p, score: (here ? 4 : 0) + links * 2 + share * 1.5, ...likely(p, c.added ? [...words] : gone, here || links > 0), text: relevant(p, src, ids, words) }];
    }).sort((a, b) => b.score - a.score);
  };
  return { g, list, reach, named };
}
export const spotOf = (p) => ({ id: p.id, k: p.k, ...(p.item ? { item: p.item } : {}) });
// Worth showing without an AI: it repeats words of what is no longer true, or of what is new.
const likely = (p, words, tied) => { const shared = words.filter((w) => p.words.has(w)); return { shared, strong: shared.length >= 2 || (shared.length > 0 && tied) }; };
// A long scene is cut down to the lines that matter and the ones right around them.
function relevant(p, src, ids, words) {
  const all = p.lines.map((l) => l.text);
  if (all.join('\n').length <= LONG) return all.join('\n');
  const near = new Set([1]);
  p.lines.forEach((l, i) => { if ((src && l.who.has(src)) || [...ids].some((id) => l.who.has(id)) || [...words].some((w) => l.words.includes(w))) for (const j of [i - 1, i, i + 1]) near.add(j); });
  let size = 0; const out = [];
  all.forEach((t, i) => { if (!near.has(i)) { if (out.at(-1) !== '…') out.push('…'); return; } if ((size += t.length) < LONG * 3) out.push(t); });
  return out.join('\n');
}

// The same tie is written on both people. It is told as a change of only one of them.
export function untwin(changes, g) {
  const order = [...changes].sort((a, b) => b.diff.filter((d) => d.k !== 'relations').length - a.diff.filter((d) => d.k !== 'relations').length || (g[a.about].updated || 0) - (g[b.about].updated || 0)), had = new Set();
  return order.map((c) => ({ ...c, diff: c.diff.map((d) => {
    if (d.k !== 'relations') return d;
    const keep = (l) => { const o = l.match(/@([0-9a-f]{16})/)?.[1]; return !o || !had.has(`${o}|${c.about}`); };
    const n = { ...d, was: d.was.filter(keep), now: d.now.filter(keep) };
    for (const l of [...n.was, ...n.now]) { const o = l.match(/@([0-9a-f]{16})/)?.[1]; if (o) had.add(`${c.about}|${o}`); }
    return n;
  }).filter((d) => d.was.length || d.now.length) })).filter((c) => c.diff.length);
}
