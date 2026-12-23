// Slash references: "/" in a text field inserts a character, place, item, ability… by name.
// The writers then get that record's facts as extra context wherever its name appears.
import { TYPES, isEmpty, revealed } from './schema.js';
import { entityBlock } from './compile.js';
import { CJK, COMMON, TITLES } from './rename.js';

// type: a record type; sub: a list field on character/item records.
export const COMMANDS = [
  { id: 'character', label: 'Character', type: 'character', alias: ['char', 'cast', 'person'] },
  { id: 'item', label: 'Weapon or tool', type: 'item', alias: ['weapon', 'tool', 'gear', 'item'] },
  { id: 'ability', label: 'Ability', sub: 'abilities', alias: ['power', 'skill', 'move'] },
  { id: 'form', label: 'Transformation', sub: 'forms', alias: ['form', 'transform'] },
  { id: 'outfit', label: 'Outfit', sub: 'outfits', alias: ['costume', 'clothes'] },
  { id: 'uniform', label: 'Uniform', type: 'uniform', alias: ['dress', 'costume', 'clothes'] },
  { id: 'location', label: 'Location', type: 'location', alias: ['place', 'where', 'region'] },
  { id: 'faction', label: 'Affiliation', type: 'faction', alias: ['faction', 'clan', 'group', 'team'] },
  { id: 'power', label: 'Power', type: 'power', alias: ['technique', 'jutsu', 'magic', 'bloodline'] },
  { id: 'creature', label: 'Creature', type: 'creature', alias: ['beast', 'monster', 'animal', 'summon'] },
  { id: 'world', label: 'World', type: 'world' },
  { id: 'lore', label: 'Lore', type: 'lore', alias: ['history', 'myth'] },
];

const SUB_OWNERS = ['character', 'item'];

// Everything that can be referenced: [{ key, cmd, name, owner, e, it }]
export function mentionables(g) {
  const out = [];
  const all = Object.values(g || {});
  for (const c of COMMANDS) {
    if (c.type) for (const e of all) { if (e.type === c.type && e.name?.trim()) out.push({ key: e.id, cmd: c.id, name: e.name.trim(), e }); }
    else for (const e of all) {
      if (!SUB_OWNERS.includes(e.type)) continue;
      (e.data?.[c.sub] || []).forEach((it, i) => { if (it?.name?.trim()) out.push({ key: `${e.id}:${c.sub}:${i}`, cmd: c.id, name: it.name.trim(), owner: e.name, e, it }); });
    }
  }
  return out;
}

// Commands matching what was typed after "/".
export function matchCommands(q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return COMMANDS;
  return COMMANDS.filter((c) => [c.id, c.label.toLowerCase(), ...(c.alias || [])].some((w) => w.startsWith(s) || s.startsWith(w)));
}

export function searchMentions(list, q, cmd) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((m) => (!cmd || m.cmd === cmd) && words.every((w) => `${m.name} ${m.owner || ''}`.toLowerCase().includes(w)));
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Records and sub-items named in the text (longest names first, no overlaps).
export function findMentions(text, g) {
  const t = String(text || '');
  if (!t.trim()) return [];
  const list = mentionables(g).filter((m) => m.name.length >= 2).sort((a, b) => b.name.length - a.name.length);
  const taken = [];
  const hits = [];
  for (const m of list) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${esc(m.name)}(?=$|[^\\p{L}\\p{N}])`, 'giu');
    let r, hit = false;
    while ((r = re.exec(t))) {
      const a = r.index + r[1].length, b = a + m.name.length;
      if (taken.some(([x, y]) => a < y && b > x)) continue;
      taken.push([a, b]); hit = true;
    }
    if (hit && !hits.some((h) => h.key === m.key)) hits.push(m);
  }
  return hits;
}

const subBlock = (m, g, point) => {
  const c = COMMANDS.find((x) => x.id === m.cmd);
  const f = TYPES[m.e.type].sections.flatMap((s) => s.fields).find((x) => x.k === c.sub);
  if (!revealed(m.it.unlock, point)) return '';
  const facts = (f?.of || []).filter((s) => s.k !== 'name' && s.t !== 'images' && s.t !== 'unlock' && !isEmpty(m.it[s.k]))
    .map((s) => `${s.label}: ${Array.isArray(m.it[s.k]) ? m.it[s.k].map((x) => x?.name || x?.hex || x).join(', ') : m.it[s.k]}`);
  return `## ${m.name} (${c.label} of ${m.owner})\n${facts.join('\n')}`.trim();
};

// Extra context for every record named in the texts. skip: ids already in context.
export function mentionContext(texts, g, { skip = [], point, max = 12 } = {}) {
  const text = [].concat(texts).filter(Boolean).join('\n');
  const skipped = new Set(skip);
  const blocks = [];
  for (const m of findMentions(text, g).slice(0, max)) {
    if (m.it) { const b = subBlock(m, g, point); if (b) blocks.push(b); }
    else if (!skipped.has(m.e.id)) { skipped.add(m.e.id); blocks.push(entityBlock(m.e, g, { focus: m.e.type === 'uniform' ? 'all' : 'story', point })); }
  }
  return blocks.length ? `REFERENCED IN THE DIRECTION:\n${blocks.join('\n\n')}` : '';
}

// ---------- Names shown in the text ----------
const parts = (s) => s.trim().split(/\s+/).filter(Boolean);
const low = (s) => s.toLowerCase();
// "Will you come?" and "a mask" are not about Will or Mask.
const NOT_BEFORE = /(?:^|[^\p{L}])(?:an?|the|his|her|their|its|my|your|our|this|that|every|each|no)\s+$/iu;
const NOT_AFTER = /^\s+(?:i|you|he|she|it|we|they|me|him|us|them|this|that|these|those|the|an?|my|your|his|her|our|their|be|not|of)(?![\p{L}])/iu;

// (text) => [{ from, to, m }] in reading order: every name in it, with what it names.
// Looser than findMentions: first names and aliases count, and ordinary words that happen to be names don't.
export function marker(g) {
  const all = mentionables(g), rules = new Map(); // lower-case name -> [mentionable]
  const add = (name, m) => { const k = low(parts(name).join(' ')); if (k.length > 1) rules.set(k, [...(rules.get(k) || []), m]); };
  for (const m of all) add(m.name, m);
  const people = all.filter((m) => m.cmd === 'character'), taken = new Set(rules.keys()), extra = new Map();
  const alias = (name, m) => { const k = low(parts(name).join(' ')); if (k.length > 1 && !taken.has(k)) extra.set(k, extra.has(k) && extra.get(k) !== m ? null : m); };
  for (const m of people) for (const a of [].concat(m.e.data?.aliases || [])) if (typeof a === 'string') alias(a, m);
  // "Goro" is enough for Goro Akabane, but a name several people or a clan carry points at nobody.
  const seen = new Map();
  for (const m of people) for (const w of new Set(parts(low(m.name)))) seen.set(w, (seen.get(w) || 0) + 1);
  for (const m of all) if (['faction', 'location', 'lore'].includes(m.cmd)) for (const w of parts(low(m.name))) seen.set(w, 9);
  for (const m of people) if (parts(m.name).length > 1) for (const w of parts(m.name)) if (seen.get(low(w)) === 1 && w.length >= (CJK.test(w) ? 2 : 3) && !TITLES.has(low(w)) && /^[\p{L}'’-]+$/u.test(w)) alias(w, m);
  for (const m of all) if (/^the\s+\S+\s+\S/i.test(m.name)) alias(m.name.replace(/^the\s+/i, ''), m);
  for (const [k, m] of extra) if (m) rules.set(k, [m]);
  if (!rules.size) return () => [];

  // Looked up by first word, so a big cast costs no more than a small one. Names without word borders are searched for as they are.
  const L = '\\p{L}\\p{N}', first = new Map(), loose = [];
  for (const n of [...rules.keys()].sort((a, b) => b.length - a.length)) {
    const w = n.match(/^[\p{L}\p{N}]+/u)?.[0], body = parts(n).map(esc).join('\\s+');
    if (!w || CJK.test(n)) loose.push(`${CJK.test(n[0]) ? '' : `(?<![${L}])`}${body}${CJK.test(n.at(-1)) ? '' : `(?![${L}])`}`);
    else first.set(w, [...(first.get(w) || []), new RegExp(`${body}(?![${L}])`, 'iuy')]);
  }
  const any = loose.length && new RegExp(loose.join('|'), 'giu');
  const find = (text) => {
    const out = []; let end = 0;
    for (const w of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      if (w.index < end) continue;
      for (const re of first.get(low(w[0])) || []) { re.lastIndex = w.index; const r = re.exec(text); if (r) { out.push(r); end = w.index + r[0].length; break; } }
    }
    if (any) for (const r of text.matchAll(any)) if (!out.some((o) => o.index < r.index + r[0].length && r.index < o.index + o[0].length)) out.push(r);
    return out.sort((a, b) => a.index - b.index);
  };
  const read = (text) => {
    const out = []; let who = null;
    for (const r of find(text)) {
      const hit = r[0], k = low(parts(hit).join(' ')), list = rules.get(k); if (!list) continue;
      if (!/\s/.test(hit) && !CJK.test(hit)) {
        if (hit === low(hit) && !list.some((m) => m.name === hit)) continue;
        if (COMMON.has(k) && (NOT_BEFORE.test(text.slice(0, r.index)) || NOT_AFTER.test(text.slice(r.index + hit.length)))) continue;
      }
      // Several people can own a move or an outfit of the same name: it belongs to whoever was named last.
      const m = list.find((x) => x.it && x.e.id === who) || list[0];
      if (m.cmd === 'character') who = m.e.id;
      out.push({ from: r.index, to: r.index + hit.length, m });
    }
    return out;
  };
  const cache = new Map();
  return (text) => {
    const t = String(text || ''); if (!t) return [];
    let hits = cache.get(t);
    if (!hits) { if (cache.size > 4000) cache.clear(); cache.set(t, hits = read(t)); }
    return hits;
  };
}

// Who and what a text holds, and where. segs: [{ text, ids }] in order; ids: records it belongs to, such as a speaker.
// Returns [{ key, m, n, at: [0..1] }], people first, then places, then the rest, each by how often they come up.
export function presence(segs, mark, g) {
  const total = segs.reduce((a, s) => a + (s.text?.length || 0) + 1, 0), found = new Map(); let pos = 0;
  const put = (key, m, at) => { const f = found.get(key) || { key, m, n: 0, at: [] }; f.n++; f.at.push(at / total); found.set(key, f); };
  for (const s of segs) {
    for (const id of s.ids || []) { const e = g[id], c = e && COMMANDS.find((x) => x.type === e.type); if (c) put(id, { key: id, cmd: c.id, name: e.name, e }, pos); }
    for (const h of mark(s.text)) put(h.m.key, h.m, pos + h.from);
    pos += (s.text?.length || 0) + 1;
  }
  const rank = (f) => (f.m.cmd === 'character' ? 0 : f.m.cmd === 'location' ? 1 : 2);
  return [...found.values()].sort((a, b) => rank(a) - rank(b) || b.n - a.n || a.at[0] - b.at[0]);
}
