// What each list can be filtered, sorted and grouped by.
// Picks, references and shared labels come straight from the schema, so a new field or record type shows up here by itself.
// EXTRA adds what only makes sense for one kind of record.
//
// Facet: { k, label, of(e) -> [value], name?(value), order?: [value], group? } (group: also offered under "Group by")
// Sort:  { k, label, of(e) -> number | string, down? }  (down: starts from the highest)
import { TYPES, fieldsOf, isId, isEmpty, formatOf } from './schema.js';
import { heightCm } from './height.js';
import { ageOf, guessCm } from './lineup.js';
import { entrance, peopleOf } from './casting.js';
import { EVENTS, STATUSES, lifeOf, statusAt } from './life.js';
import { relationsFor } from './bonds.js';
import { eligibleFor } from './uniforms.js';
import { paramList, paramValue } from './params.js';
import { arcsOf, unitName, inOrder } from './story.js';
import { unitSteps, currentStep, isFinished, hasArt } from './workflow.js';

const arr = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const uniq = (a) => [...new Set(a)];
const cmp = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }));
const total = (n, f) => n.reduce((a, x) => a + f(x), 0);

export const NONE = '\0'; // records without a value
const AGES = [['Child', 13], ['Teen', 20], ['Adult', 50], ['Older', Infinity]];
const ageBand = (e) => (text(e.data.age) ? AGES.find(([, max]) => ageOf(e.data.age) < max)[0] : null);
// Free text that people use like labels. Long or one-off wording would only fill the menu.
const LABELS = new Set(['species', 'topic', 'climate', 'materials']);
const SKIP = new Set(['character.catchphrases', 'character.aliases', 'character.likes', 'character.dislikes']);

function fromSchema(type, ents) {
  const out = [];
  for (const f of fieldsOf(type)) {
    if (SKIP.has(`${type}.${f.k}`) || f.ranks) continue;
    if (f.t === 'select') out.push({ k: f.k, label: f.label, of: (e) => arr(e.data[f.k]), order: f.opts, group: true });
    else if (f.t === 'ref' || f.t === 'refs') out.push({ k: f.k, label: f.label, of: (e) => arr(e.data[f.k]).filter((v) => !isId(v) || ents[v]), name: (v) => ents[v]?.name || v, group: true });
    else if (f.t === 'tags' || LABELS.has(f.k)) out.push({ k: f.k, label: f.label, of: (e) => (f.t === 'tags' ? arr(e.data[f.k]) : [text(e.data[f.k])].filter(Boolean)), group: LABELS.has(f.k) });
  }
  return out;
}

const missing = (checks) => ({ k: 'missing', label: 'Missing', none: false, of: (e) => checks.filter(([, has]) => !has(e)).map(([l]) => l), order: checks.map(([l]) => l) });
const pictured = (e) => hasArt(e);

function extra(type, { ents, series }) {
  const all = Object.values(ents), of = (t) => all.filter((e) => e.type === t);
  if (type === 'character') {
    const seen = new Map(), units = [...inOrder(of('chapter')), ...inOrder(of('episode'))];
    for (const u of units) for (const id of peopleOf(u)) seen.set(id, [...(seen.get(id) || []), u.id]);
    const ties = new Map(), bonds = (e) => { if (!ties.has(e.id)) ties.set(e.id, uniq(relationsFor(e, ents).map((r) => r.target)).length); return ties.get(e.id); };
    const at = (track, type) => (e) => entrance(e, track) || +ents[(seen.get(e.id) || []).find((id) => ents[id].type === type)]?.data.number || null;
    return {
      facets: [
        { k: 'status', label: 'Status', of: (e) => arr(statusAt(e, all)), order: STATUSES, group: true },
        { k: 'event', label: 'Life events', of: (e) => uniq(['manga', 'anime'].flatMap((t) => lifeOf(e, all, t)).map((x) => x.event)), order: EVENTS },
        { k: 'ageBand', label: 'Age', of: (e) => arr(ageBand(e)), order: AGES.map(([a]) => a), group: true },
        { k: 'in', label: 'Appears in', of: (e) => seen.get(e.id) || [], name: (v) => unitName(ents[v]), order: units.map((u) => u.id) },
        { k: 'can', label: 'Ability type', of: (e) => uniq(arr(e.data.abilities).map((a) => a.type).filter(Boolean)) },
        ...paramList(ents).filter((p) => ['one', 'many'].includes(p.data.kind)).map((p) => ({ k: `param:${p.id}`, label: p.name, of: (e) => arr(paramValue(p, e.data.params?.[p.id])), order: p.data.options, group: true })),
        missing([['Reference art', pictured], ['Summary', (e) => text(e.data.summary)], ['Appearance', (e) => text(e.data.hair) || text(e.data.build) || text(e.data.concept)], ['Affiliation', (e) => arr(e.data.affiliation).length], ['Relationships', bonds], ['Voice', (e) => text(e.data.voiceDesc)]]),
      ],
      sorts: [
        { k: 'height', label: 'Height', down: true, of: (e) => heightCm(e.data.height) ?? guessCm(e.data) },
        { k: 'age', label: 'Age', of: (e) => (/\d/.test(e.data.age || '') ? ageOf(e.data.age) : null) },
        { k: 'debutM', label: 'First manga chapter', of: at('manga', 'chapter') },
        { k: 'debutA', label: 'First anime episode', of: at('anime', 'episode') },
        { k: 'seen', label: 'Appearances', down: true, of: (e) => (seen.get(e.id) || []).length },
        { k: 'ties', label: 'Relationships', down: true, of: bonds },
      ],
      drop: ['status'],
      first: ['role', 'affiliation', 'status', 'gender', 'ageBand', 'in'],
    };
  }
  if (type === 'faction') {
    const size = (e) => of('character').filter((c) => arr(c.data.affiliation).includes(e.id)).length;
    return { facets: [missing([['Picture', pictured], ['Summary', (e) => text(e.data.summary)], ['Leader', (e) => e.data.leader], ['Colors', (e) => arr(e.data.palette).length], ['Members', size]])], sorts: [{ k: 'members', label: 'Members', down: true, of: size }], first: ['kind', 'base', 'parent', 'leader'] };
  }
  if (type === 'uniform') {
    return { facets: [missing([['Picture', pictured], ['Garments', (e) => text(e.data.description)], ['Colors', (e) => arr(e.data.palette).length]])], sorts: [{ k: 'wearers', label: 'People who can wear it', down: true, of: (e) => eligibleFor(e, ents).length }], first: ['occasion', 'factions', 'places'] };
  }
  if (type === 'item') {
    const carried = (e) => of('character').filter((c) => c.id === e.data.owner || arr(c.data.gear).includes(e.id)).map((c) => c.id);
    return { facets: [{ k: 'carried', label: 'Carried by', of: carried, name: (v) => ents[v]?.name || v, group: true }, { k: 'powered', label: 'Abilities', none: false, of: (e) => [arr(e.data.abilities).length ? 'Has abilities' : 'No abilities'] }, missing([['Picture', pictured], ['Summary', (e) => text(e.data.summary)], ['Owner', (e) => carried(e).length]])], sorts: [{ k: 'powers', label: 'Abilities', down: true, of: (e) => arr(e.data.abilities).length }], drop: ['owner'], first: ['kind', 'carried', 'powered', 'materials'] };
  }
  if (type === 'lore') {
    return { facets: [missing([['Full entry', (e) => text(e.data.body)], ['Summary', (e) => text(e.data.summary)], ['Picture', pictured]])], sorts: [{ k: 'length', label: 'Length', down: true, of: (e) => text(e.data.body).length + text(e.data.summary).length }], first: ['category', 'topic', 'world'] };
  }
  if (type === 'chapter' || type === 'episode') {
    const arcs = arcsOf(series), manga = type === 'chapter', people = new Map(), cast = (e) => { if (!people.has(e.id)) people.set(e.id, [...peopleOf(e)].filter((c) => ents[c]?.type === 'character')); return people.get(e.id); };
    const steps = [];
    for (const e of of(type)) for (const s of unitSteps(e)) if (!steps.includes(s.label)) steps.push(s.label);
    const size = manga ? (e) => arr(e.data.pages).length : (e) => total(arr(e.data.scenes), (s) => total(arr(s.shots), (f) => +f.duration || 0));
    return {
      facets: [
        { k: 'step', label: 'Step', none: false, of: (e) => [isFinished(e) ? 'Finished' : currentStep(e).label], order: [...steps, 'Finished'], group: true },
        { k: 'arc', label: 'Arc', of: (e) => arr(e.data.arc).filter((a) => arcs.some((x) => x.id === a)), name: (v) => arcs.find((a) => a.id === v)?.name || `Arc ${arcs.findIndex((a) => a.id === v) + 1}`, order: arcs.map((a) => a.id), group: true },
        { k: 'cast', label: 'Characters', of: cast, name: (v) => ents[v]?.name || v },
        { k: 'format', label: 'Format', none: false, of: (e) => [formatOf(manga ? 'manga' : 'anime', e.data.format).label], group: true },
      ],
      sorts: [
        { k: 'number', label: 'Story order', of: (e) => +e.data.number || 0 },
        { k: 'progress', label: 'Progress', down: true, of: (e) => (isFinished(e) ? 9 : unitSteps(e).filter((s) => s.status === 'approved').length) },
        { k: 'size', label: manga ? 'Pages' : 'Length', down: true, of: size },
      ],
      first: ['step', 'arc', 'cast', 'format'], start: 'number',
    };
  }
  if (type === 'asset') {
    const maker = (e) => e.data.model || 'Uploaded', days = (e) => (Date.now() - e.created) / 864e5;
    const homes = { character: 'Characters', faction: 'Codex', uniform: 'Codex', item: 'Codex', lore: 'Codex', location: 'World', world: 'World', chapter: 'Manga', episode: 'Anime' };
    const used = new Map();
    for (const e of all) if (homes[e.type] !== undefined || TYPES[e.type]) for (const [id] of JSON.stringify(e.data).matchAll(/\b[0-9a-f]{16}\b/g)) used.set(id, uniq([...(used.get(id) || []), homes[e.type] || 'Codex']));
    return {
      facets: [
        { k: 'used', label: 'Used in', none: false, of: (e) => used.get(e.id) || ['Not used'], order: ['Characters', 'World', 'Codex', 'Manga', 'Anime', 'Not used'], group: true },
        { k: 'maker', label: 'Made with', none: false, of: (e) => [maker(e)], group: true },
        { k: 'when', label: 'Added', none: false, of: (e) => [days(e) < 1 ? 'Last 24 hours' : days(e) < 7 ? 'Last 7 days' : days(e) < 30 ? 'Last 30 days' : 'Earlier'], order: ['Last 24 hours', 'Last 7 days', 'Last 30 days', 'Earlier'], group: true },
      ],
      sorts: [], start: 'created',
    };
  }
  return { facets: [missing([['Picture', pictured], ['Summary', (e) => text(e.data.summary)]])], sorts: [] };
}

// Everything a list of this type offers: { facets, sorts, start }. The most useful facets come first.
export function filtersFor(type, { ents = {}, series } = {}) {
  const x = extra(type, { ents, series }), unit = type === 'chapter' || type === 'episode';
  const facets = [...(TYPES[type] && !unit ? fromSchema(type, ents) : []).filter((f) => !x.drop?.includes(f.k)), ...x.facets];
  const rank = (f) => (f.k === 'missing' ? 99 : x.first?.includes(f.k) ? x.first.indexOf(f.k) : 50);
  facets.sort((a, b) => rank(a) - rank(b));
  const main = facets.find((f) => TYPES[type] && f.order && fieldsOf(type).some((s) => s.k === f.k && s.t === 'select'));
  const sorts = [
    { k: 'name', label: 'Name', of: (e) => e.name },
    ...(main ? [{ k: 'main', label: main.label, of: (e) => { const i = main.order.indexOf(main.of(e)[0]); return i < 0 ? null : i; } }] : []),
    ...x.sorts,
    ...(type === 'asset' ? [] : [{ k: 'updated', label: 'Last edited', down: true, of: (e) => e.updated || 0 }]),
    { k: 'created', label: 'Date added', down: true, of: (e) => e.created || 0 },
  ];
  return { facets, sorts, start: x.start || 'name' };
}

const valuesOf = (f, e) => { const v = f.of(e); return v.length ? v : f.none === false ? [] : [NONE]; };
const passes = (f, picks, e) => { const v = valuesOf(f, e); return picks.some((p) => v.includes(p)); };
export const labelOf = (f, v) => (v === NONE ? 'Not set' : f.name ? f.name(v) : v);

// All the words typed must be somewhere in the record.
function words(e, ents) {
  const out = [e.name];
  const add = (v) => { if (typeof v === 'string') out.push(isId(v) ? ents[v]?.name || '' : v); else if (Array.isArray(v)) v.forEach(add); else if (v && typeof v === 'object') Object.values(v).forEach(add); };
  if (TYPES[e.type]) for (const f of fieldsOf(e.type)) if (!isEmpty(e.data[f.k]) && !['images', 'colors'].includes(f.t)) add(e.data[f.k]);
  if (!TYPES[e.type]) for (const k of ['synopsis', 'hook', 'moments', 'model', 'prompt']) add(e.data[k]);
  return out.join(' ').toLowerCase();
}
export const searchIn = (list, q, ents = {}) => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); return w.length ? list.filter((e) => { const t = words(e, ents); return w.every((x) => t.includes(x)); }) : list; };

// state: { q, picks: { [facet]: [value] }, sort, down, group }
// Returns { list, groups: [{ key, label, list }], options: { [facet]: [{ v, label, n }] } }.
// An option's count is what choosing it would show, given the other filters.
export function applyFilters(all, spec, state = {}, ents = {}) {
  const picked = spec.facets.filter((f) => state.picks?.[f.k]?.length);
  const found = searchIn(all, state.q || '', ents);
  const only = (skip) => found.filter((e) => picked.every((f) => f === skip || passes(f, state.picks[f.k], e)));
  const rest = only(null), options = {};
  for (const f of spec.facets) {
    const n = new Map(), chosen = state.picks?.[f.k] || [];
    for (const e of all) for (const v of valuesOf(f, e)) n.set(v, 0);
    for (const v of chosen) if (!n.has(v) && v !== NONE) n.set(v, 0);
    for (const e of picked.includes(f) ? only(f) : rest) for (const v of valuesOf(f, e)) n.set(v, n.get(v) + 1);
    const at = (v) => (v === NONE ? 1e6 : f.order ? (f.order.indexOf(v) + 1 || 1e5) : 0);
    options[f.k] = [...n].map(([v, c]) => ({ v, n: c, label: labelOf(f, v) })).sort((a, b) => at(a.v) - at(b.v) || cmp(a.label, b.label));
  }
  const sort = spec.sorts.find((s) => s.k === state.sort) || spec.sorts.find((s) => s.k === spec.start), down = state.down ?? !!sort.down;
  const key = new Map(rest.map((e) => [e, sort.of(e)]));
  // Records without a value stay at the end in both directions.
  const list = [...rest].sort((a, b) => { const x = key.get(a), y = key.get(b); return (x == null) - (y == null) || (x == null ? 0 : down ? cmp(y, x) : cmp(x, y)) || cmp(a.name, b.name); });
  const g = spec.facets.find((f) => f.k === state.group && f.group);
  const groups = g ? options[g.k].map((o) => ({ key: o.v, label: o.label, list: list.filter((e) => valuesOf(g, e).includes(o.v)) })).filter((x) => x.list.length) : [{ key: '', label: '', list }];
  return { list, groups, options, sort, down };
}

// Facets worth showing: ones that split the list, or that are in use.
export const usable = (spec, options, state) => spec.facets.filter((f) => state.picks?.[f.k]?.length || (f.k === 'missing' ? options[f.k].length > 0 : options[f.k].filter((o) => o.v !== NONE).length > (options[f.k].some((o) => o.v === NONE) ? 0 : 1)));
