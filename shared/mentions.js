// Slash references: "/" in a text field inserts a character, place, item, ability… by name.
// The writers then get that record's facts as extra context wherever its name appears.
import { TYPES, isEmpty, revealed } from './schema.js';
import { entityBlock } from './compile.js';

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
