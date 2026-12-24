// The checker: reads the whole series and flags what is wrong, unfinished or doesn't add up.
// Everything here is worked out from the records alone, so it runs on every edit and costs nothing. What needs
// judgment (is "Boil rice" a power?) is asked of the AI in server/ai/audit.mjs, which returns flags of the same shape.
//
// Flag: { id, group: wrong|missing|plot|change, weight 1-3, about: record id or '', text, sig?, go: { view, id, sub }, fix?: { label, ops }, fill?, ai? }
// group change: a place an edit broke, listed under that edit. change: the edited record, at: the place, where: its name.
// sig: what the flag was raised about. An ignored flag comes back only when that changes.
import { TYPES, CODEX, fieldsOf, isEmpty, isId } from './schema.js';
import { ESSENTIALS, placeholder } from './profile.js';
import { isGone, lifeOf, statusAt } from './life.js';
import { appearances, entrance, isFiller, peopleOf, trackOf, trails } from './casting.js';
import { dutyUniform, undecided } from './uniforms.js';
import { traitState, traitsFor } from './kin.js';
import { giftAt, giftsOf, names as saysName } from './gifts.js';
import { hasArt, unitSteps, unitWord } from './workflow.js';
import { arcsOf, hasSummary, inOrder, unitName } from './story.js';
import { isExtra } from './filler.js';
import { roleOf } from './relations.js';
import { sig } from './director.js';
import { statsFor } from './stats.js';
import { artOf } from './world.js';
import { quoteCount, swapped, textAt, withSeries } from './ripple.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const low = (s) => String(s ?? '').trim().toLowerCase();
const cap = (s) => s[0].toUpperCase() + s.slice(1);
export const listed = (l, max = 4) => { const x = l.length > max ? [...l.slice(0, max - 1), `${l.length - max + 1} more`] : l; return x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`; };

export const GROUPS = [{ id: 'wrong', label: 'Mistakes' }, { id: 'missing', label: 'Unfinished' }, { id: 'plot', label: 'Story' }];
export const BROKEN = { id: 'change', label: 'Broken by edits' };
export const viewOfType = (t) => (t === 'character' ? 'characters' : t === 'world' || t === 'location' ? 'world' : CODEX.includes(t) ? 'codex' : t === 'chapter' || t === 'episode' ? 'story' : 'codex');
// Where a flag about a record is dealt with. key: the field in question.
export function goTo(e, key) {
  if (!e) return { view: 'story' };
  if (e.type === 'chapter' || e.type === 'episode') return { view: 'story', id: e.id, sub: key || 'summary' };
  return { view: viewOfType(e.type), id: e.id, sub: TYPES[e.type]?.sections.find((s) => s.fields.some((f) => f.k === key))?.id || 'core' };
}

// ---------- Things carried ----------
// What belongs under Weapons & Tools. Anything else somebody owns is a belonging.
export const GEAR_KINDS = ['Weapon', 'Tool', 'Armor', 'Artifact', 'Relic', 'Vehicle'];
export const isGear = (it) => !it?.data?.kind || GEAR_KINDS.includes(it.data.kind);

// ---------- Everyday words ----------
// Only names made of nothing but these are flagged here; anything less plain is left to the AI.
const words = (s) => new Set(s.split(' '));
const CHORES = words('cooking cook cleaning clean sweeping laundry washing dishes shopping errands errand chores chore housework homework studying study reading writing walking walk running run jogging talking listening eating drinking sleeping sleep napping sewing knitting gardening farming fishing driving singing dancing painting drawing bookkeeping accounting typing teaching babysitting cycling swimming boiling baking tea making breakfast lunch dinner food meals');
const STUFF = { Consumable: words('lunch bento lunchbox box snack snacks food bread apple tea coffee water rice candy medicine bandages bandage dumplings'), Document: words('letter letters book books notebook diary journal photo photograph photos picture note notes map maps scroll newspaper ticket contract'), Other: words('coin coins money wallet purse clothes shirt coat scarf hat shoes boots gloves dress ring necklace bracelet earrings toy doll pillow blanket cup mug flower flowers keepsake pendant') };
const FILL = words('a an the of and to for in with basic simple everyday daily good great his her their old new small little family skill skills ability lessons doing making go going');
const madeOf = (name, set) => { const w = low(name).split(/[^\p{L}]+/u).filter((x) => x && !FILL.has(x)); return w.length > 0 && w.every((x) => set.has(x)); };
export const isChore = (name) => madeOf(name, CHORES);
export const plainKind = (name) => Object.keys(STUFF).find((k) => madeOf(name, STUFF[k])) || '';

// The two kinds of misfiled entry, raised by the rules and by the AI alike, so each is only listed once.
export function abilityFlag(e, a, why, ai) {
  return { id: `ability:${e.id}:${a.id}`, group: 'wrong', weight: 3, about: e.id, text: `${a.name} is listed as an ability`, detail: why || 'An everyday task, not a power', sig: sig([a.name, a.description]), go: goTo(e, 'abilities'), fix: { label: 'Move to trivia', ops: [{ op: 'trivia', id: e.id, item: a.id }] }, ...(ai ? { ai } : {}) };
}
export function kindFlag(e, to, why, ai) {
  const f = fieldsOf(e.type).find((x) => x.k === 'kind'); if (!f?.opts.includes(to) || to === e.data.kind) return null;
  const an = (w) => (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w.toLowerCase();
  return { id: `kind:${e.id}`, group: 'wrong', weight: 3, about: e.id, text: `${e.name} is filed as ${an(e.data.kind || 'nothing')}`, detail: why || `Looks like ${to === 'Other' ? 'a personal belonging' : an(to)}`, sig: sig([e.name, e.data.kind]), go: goTo(e, 'kind'), fix: { label: to === 'Other' ? 'File under Other' : `Change to ${to}`, ops: [{ op: 'set', id: e.id, k: 'kind', v: to }] }, ...(ai ? { ai } : {}) };
}

// ---------- What a finished record has ----------
// Each entry: a field, several of which one is enough, or [test, label].
const pic = (label) => [(e) => hasArt(e), label];
const NEEDS = {
  world: ['summary', 'genre', 'era'],
  location: ['kind', 'summary', ['architecture', 'climate'], [(e) => !!artOf(e), 'picture']],
  faction: ['kind', 'summary', 'leader', 'base', 'goals', [(e) => arr(e.data.crest).some((x) => x.asset), 'emblem']],
  uniform: ['description', ['factions', 'places', 'wearers'], pic('picture')],
  power: ['kind', ['summary', 'effect'], 'limits'],
  creature: ['kind', 'summary', 'appearance', pic('picture')],
  item: ['kind', ['summary', 'description'], 'appearance', pic('picture')],
  lore: ['category', ['summary', 'body']],
};
const PLAIN_CAST = ['role', 'gender', 'summary', 'hair'];
const KINFOLK = ['Clan', 'Family']; // groups that are nothing without members
const labelOf = (type, k) => low(fieldsOf(type).find((f) => f.k === k)?.label || k).replace(/^part of$/, 'parent');

// Labels of what a record still lacks, with the field to start at: [{ label, key }]
// light: somebody who has only been seen once or twice, who can do without a drawing and written ties.
export function gaps(e, g, { light } = {}) {
  const d = e.data, out = [], say = (key, label = labelOf(e.type, key)) => out.push({ key, label });
  if (e.type === 'character') {
    const dressed = dutyUniform(e, g) || undecided(e, g), alone = Object.values(g).filter((x) => x.type === 'character').length < 2;
    const keys = isFiller(e) ? PLAIN_CAST : Object.values(ESSENTIALS).flat();
    for (const k of keys) if (isEmpty(d[k]) && !(k === 'outfits' && dressed) && !(k === 'relations' && (alone || light))) say(k);
    if (!isFiller(e) && !light && !hasArt(e)) say('views', 'character sheet');
    return out;
  }
  for (const n of NEEDS[e.type] || []) {
    if (typeof n === 'string') { if (isEmpty(d[n])) say(n); }
    else if (typeof n[0] === 'function') { if (!n[0](e)) say(n[1] === 'emblem' ? 'crest' : 'images', n[1]); }
    else if (n.every((k) => isEmpty(d[k]))) say(n[0]);
  }
  return out;
}

// ---------- The checks ----------
const years = (c) => { const m = String(c.data.age ?? '').match(/^\s*(\d{1,4})\b/); return m ? +m[1] : NaN; };
const SAFE = new Set(['images', 'unlock']);

export function audit(series, ents) {
  const g = ents, all = Object.values(ents), of = (t) => all.filter((e) => e.type === t), out = [];
  const add = (f) => { if (f) out.push({ weight: 2, ...f }); };
  const chars = of('character'), units = [...inOrder(of('chapter')), ...inOrder(of('episode'))];
  const seen = { manga: trails(all, 'manga'), anime: trails(all, 'anime') };
  const members = new Map();
  for (const c of chars) for (const id of arr(c.data.affiliation)) members.set(id, (members.get(id) || 0) + 1);

  for (const e of all) {
    if (!TYPES[e.type]) continue;
    const d = e.data, fields = fieldsOf(e.type);
    // Unfinished. One flag per record, however much it lacks.
    const lacks = gaps(e, g, { light: d.role === 'Supporting' && Math.max(seen.manga[e.id]?.times || 0, seen.anime[e.id]?.times || 0) < 3 });
    if (KINFOLK.includes(d.kind) && e.type === 'faction' && !members.get(e.id)) lacks.push({ key: 'leader', label: 'members' });
    const weak = arr(d.abilities).filter((a) => a.name && isEmpty(a.description));
    if (weak.length) lacks.push({ key: 'abilities', label: `effect of ${listed(weak.map((a) => a.name), 3)}` });
    if (e.type === 'character' && !isFiller(e) && isEmpty(d.stats) && statsFor(e, g).length) lacks.push({ key: 'stats', label: 'stats' });
    if (placeholder(e.name)) lacks.unshift({ key: fields[0]?.k, label: 'name' });
    if (lacks.length) {
      const used = e.type === 'character' ? seen.manga[e.id] || seen.anime[e.id] : false, total = e.type === 'character' ? (isFiller(e) ? 4 : 17) : (NEEDS[e.type] || []).length;
      add({ id: `gaps:${e.id}`, group: 'missing', weight: used && !isFiller(e) ? 3 : isFiller(e) || lacks.length < total / 3 ? 1 : 2, about: e.id, text: `${e.name || 'Untitled'} is unfinished`, detail: `No ${listed(lacks.map((x) => x.label), 5).replace(/ and (?=[^,]*$)/, ' or ')}`, sig: sig(lacks.map((x) => x.label)), go: goTo(e, lacks[0].key), ...(e.type === 'character' && lacks.some((x) => !['views', 'abilities'].includes(x.key)) ? { fill: true } : {}) });
    }
    // Links to records that are gone.
    for (const f of fields) {
      const lost = (v) => isId(v) && !g[v];
      if (f.t === 'ref' && lost(d[f.k])) add({ id: `lost:${e.id}:${f.k}`, group: 'wrong', about: e.id, text: `${e.name}: ${low(f.label)} was deleted`, go: goTo(e, f.k), fix: { label: 'Clear it', ops: [{ op: 'set', id: e.id, k: f.k, v: '' }] } });
      if (f.t === 'refs' && arr(d[f.k]).some(lost)) add({ id: `lost:${e.id}:${f.k}`, group: 'wrong', about: e.id, text: `${e.name}: ${low(f.label)} lists something deleted`, go: goTo(e, f.k), fix: { label: 'Clear it', ops: arr(d[f.k]).filter(lost).map((item) => ({ op: 'drop', id: e.id, k: f.k, item })) } });
      if (f.t === 'list') for (const s of f.of) if (s.t === 'ref') { const bad = arr(d[f.k]).filter((x) => lost(x[s.k])); if (bad.length) add({ id: `lost:${e.id}:${f.k}`, group: 'wrong', about: e.id, text: `${e.name}: ${low(f.label)} with ${f.k === 'relations' ? 'someone' : 'something'} deleted`, go: goTo(e, f.k), fix: { label: bad.length > 1 ? 'Remove them' : 'Remove it', ops: bad.map((x) => ({ op: 'drop', id: e.id, k: f.k, item: x.id })) } }); }
      // The same entry twice in one list.
      if (f.t === 'list' && f.of.some((s) => s.k === 'name')) {
        const had = new Set(), twice = arr(d[f.k]).filter((x) => { const n = low(x.name); if (!n) return false; if (had.has(n)) return true; had.add(n); return false; });
        if (twice.length) add({ id: `twice:${e.id}:${f.k}`, group: 'wrong', about: e.id, text: `${e.name} has ${twice[0].name} twice`, detail: `Under ${low(f.label)}`, go: goTo(e, f.k) });
      }
    }
    // Part of itself, however many steps around.
    if (d.parent && g[d.parent]) { const path = new Set([e.id]); let p = d.parent; while (p && g[p] && !path.has(p)) { path.add(p); p = g[p].data.parent; } if (p === e.id) add({ id: `loop:${e.id}`, group: 'wrong', weight: 3, about: e.id, text: `${e.name} is part of itself`, detail: path.size > 1 ? `Through ${listed([...path].slice(1).map((x) => g[x].name))}` : '', go: goTo(e, 'parent') }); }

    if (e.type === 'character') {
      for (const a of arr(d.abilities)) if (isChore(a.name)) add(abilityFlag(e, a));
      for (const t of traitsFor(e, g)) if (traitState(d, t) === 'differs') add({ id: `trait:${e.id}:${t.id || t.part}`, group: 'wrong', about: e.id, text: `${e.name}'s ${low(t.part)} ${/s$/i.test(t.part) ? "don't" : "doesn't"} match ${t.from.name}`, detail: `Everyone there has ${listed(t.colors.map((c) => c.name).filter(Boolean)) || 'other colors'}`, sig: sig([t.colors, d.palette, d.hair, d.eyes, d.skin]), go: goTo(e, 'hair') });
      // Dead, but nothing says when, though the story shows them.
      const dated = arr(d.life).some((x) => x.event) || ['manga', 'anime'].some((t) => lifeOf(e, all, t).some((x) => x.status));
      if (isGone(d.status) && !dated && (seen.manga[e.id] || seen.anime[e.id])) add({ id: `when:${e.id}`, group: 'plot', about: e.id, text: `${e.name} is ${low(d.status)}, but nothing says when`, detail: 'The story shows them', sig: sig(d.status), go: goTo(e, 'life') });
      const loose = arr(d.life).filter((x) => x.event && !+x.unlock?.manga && !+x.unlock?.anime);
      if (loose.length) add({ id: `undated:${e.id}`, group: 'missing', weight: 1, about: e.id, text: `${e.name}'s timeline has an event with no chapter`, detail: listed(loose.map((x) => x.event)), sig: sig(loose.map((x) => x.id)), go: goTo(e, 'life') });
      const mine = years(e);
      for (const r of arr(d.relations)) {
        const o = g[r.target], theirs = o && years(o), role = roleOf(r.is); if (!(mine >= 0) || !(theirs >= 0)) continue;
        const flag = (detail) => add({ id: `age:${e.id}:${o.id}`, group: 'wrong', weight: 3, about: e.id, text: `Ages don't fit: ${e.name} and ${o.name}`, detail, sig: sig([mine, theirs, r.is]), go: goTo(e, 'age') });
        if ((role === 'parent' || role === 'birthParent') && mine - theirs < 12) flag(`${r.is} aged ${mine}, child aged ${theirs}`);
        if (role === 'grandparent' && mine - theirs < 25) flag(`${r.is} aged ${mine}, grandchild aged ${theirs}`);
        if (role === 'olderSibling' && mine < theirs) flag(`The older one is ${mine}, the younger ${theirs}`);
      }
      for (const track of ['manga', 'anime']) {
        const from = entrance(e, track), first = seen[track][e.id]?.first, w = track === 'manga' ? 'chapter' : 'episode';
        // Drawn or written where they were meant to come in, and they aren't there.
        const there = of(track === 'manga' ? 'chapter' : 'episode').find((x) => +x.data.number === from);
        if (from && first > from && there && peopleOf(there).size) add({ id: `late:${e.id}:${track}`, group: 'plot', about: e.id, text: `${e.name} isn't there yet`, detail: `Set to enter in ${w} ${from}, but first seen in ${w} ${first}`, sig: sig([from, first]), go: goTo(e, 'entrance'), fix: { label: `Enter in ${w} ${first}`, ops: [{ op: 'merge', id: e.id, k: 'entrance', v: { [track]: first } }] } });
        // Shown after they died or were sealed, with nothing to bring them back.
        const life = lifeOf(e, all, track), ends = life.some((x) => isGone(x.status)), after = ends ? appearances(e.id, all, track).map((x) => +x.data.number || 0).filter((n) => n && isGone(statusAt(e, all, { track, at: n }, { before: true })) && !life.some((x) => x.at === n && x.status && !isGone(x.status))) : [];
        if (after.length) { const end = life.findLast((x) => isGone(x.status) && x.at < after[0]) || life.find((x) => isGone(x.status)); add({ id: `after:${e.id}:${track}`, group: 'plot', weight: 3, about: e.id, text: `${e.name} appears after ${end.event === 'Sealed' ? 'being sealed' : 'dying'}`, detail: `${end.event} in ${w} ${end.at}, back in ${w}${after.length > 1 ? 's' : ''} ${listed(after.map(String))}. Ignore it if that is a flashback`, sig: sig([end.at, after]), go: goTo(e, 'life') }); }
        if (from && first && first < from) add({ id: `early:${e.id}:${track}`, group: 'plot', weight: 3, about: e.id, text: `${e.name} appears too early`, detail: `In ${w} ${first}, but set to enter in ${w} ${from}`, sig: sig([from, first]), go: goTo(e, 'entrance'), fix: { label: `Enter in ${w} ${first}`, ops: [{ op: 'merge', id: e.id, k: 'entrance', v: { [track]: first } }] } });
      }
    }
    if (e.type === 'item' && isGear(e) && d.kind) add(plainKind(e.name) && kindFlag(e, plainKind(e.name)));
    const head = e.type === 'faction' && d.status === 'Active' && g[d.leader];
    if (head && isGone(statusAt(head, all))) add({ id: `head:${e.id}`, group: 'plot', about: e.id, text: `${e.name} is left without a leader`, detail: `${head.name} is ${low(statusAt(head, all))} by the end`, sig: sig(head.id), go: goTo(e, 'leader') });
    if (e.type === 'faction') { const both = arr(d.allies).filter((x) => arr(d.rivals).includes(x) && g[x]); if (both.length) add({ id: `sides:${e.id}`, group: 'wrong', about: e.id, text: `${e.name} is both ally and rival`, detail: `Of ${listed(both.map((x) => g[x].name))}`, sig: sig(both), go: goTo(e, 'allies') }); }
  }

  // Two records for one thing. "Ash" and "the Ash Clan" are the same group.
  const names = new Map();
  for (const e of all) if (TYPES[e.type] && !placeholder(e.name)) { const k = `${e.type}|${low(e.name).replace(/^the\s+/, '').replace(e.type === 'faction' ? /\s+(clan|family|crew|guild|order)$/ : /$^/, '')}`; names.set(k, [...(names.get(k) || []), e]); }
  for (const l of names.values()) if (l.length > 1) { l.sort((a, b) => a.created - b.created); add({ id: `same:${l.map((x) => x.id).sort().join('-')}`, group: 'wrong', weight: 3, about: l.at(-1).id, text: `${l.length === 2 ? 'Two' : l.length} ${low(TYPES[l[0].type].plural)} named ${l[0].name}`, detail: 'Stories and pictures can mix them up', go: goTo(l.at(-1)) }); }

  // ---------- The story ----------
  for (const type of ['chapter', 'episode']) {
    const list = inOrder(of(type)), word = type === 'chapter' ? 'chapter' : 'episode', by = new Map();
    for (const e of list) { const n = +e.data.number || 0; by.set(n, [...(by.get(n) || []), e]); }
    for (const [n, l] of by) if (n && l.length > 1) add({ id: `number:${type}:${n}`, group: 'plot', weight: 3, about: l.at(-1).id, text: `Two ${word}s are number ${n}`, detail: listed(l.map((x) => x.name)), sig: sig(l.map((x) => x.id)), go: goTo(l.at(-1)) });
    const nums = [...by.keys()].filter((n) => n > 0 && Number.isInteger(n)), holes = [];
    for (let n = Math.min(...nums) + 1; nums.length && n < Math.max(...nums) && holes.length < 50; n++) if (!by.has(n)) holes.push(n);
    if (holes.length) add({ id: `hole:${type}`, group: 'plot', about: '', text: `${cap(word)}${holes.length > 1 ? 's' : ''} ${listed(holes.map(String))} ${holes.length > 1 ? 'are' : 'is'} missing`, detail: `The numbers go up to ${Math.max(...nums)}`, sig: sig(holes), go: { view: 'story' } });
    // An untold chapter with told ones after it leaves a gap in the story.
    const told = (e) => hasSummary(e) || arr(e.data.script?.scenes).length > 0, last = list.findLastIndex(told);
    for (const e of list.slice(0, Math.max(0, last))) if (!told(e)) add({ id: `untold:${e.id}`, group: 'plot', weight: 3, about: e.id, text: `Nothing is written for ${low(unitName(e))}`, detail: `The story goes on in ${low(unitName(list.slice(list.indexOf(e)).find(told)))}`, go: goTo(e, 'summary') });
  }
  for (const e of units) {
    const gone = [...peopleOf(e)].filter((id) => id && !g[id] && !isExtra(id));
    if (gone.length) add({ id: `ghost:${e.id}`, group: 'plot', weight: 3, about: e.id, text: `${unitName(e)} uses a deleted character`, sig: sig(gone), go: goTo(e, arr(e.data.script?.scenes).length ? 'script' : 'summary') });
    for (const s of unitSteps(e)) if (s.status === 'stale') add({ id: `stale:${e.id}:${s.id}`, group: 'plot', about: e.id, text: `${unitName(e)}: the ${low(s.label)} is out of date`, detail: s.id === 'script' ? 'The summary changed after it was written' : 'The script changed after it was made', go: { view: s.view, id: e.id, sub: s.sub } });
  }
  // A special ability at work in somebody who has not awakened it by then.
  for (const type of ['chapter', 'episode']) for (const e of inOrder(of(type))) {
    const at = +e.data.number || 0; if (!at) continue;
    const early = new Map(), point = { track: trackOf(type), at };
    for (const f of [...arr(e.data.pages).flatMap((p) => arr(p.panels)), ...arr(e.data.scenes).flatMap((s) => arr(s.shots))]) {
      const could = arr(f.cast).filter((c) => g[c.id]).flatMap((c) => giftsOf(g[c.id], g).map((x) => ({ c, x, on: giftAt(x, g, point).on })));
      for (const { c, x, on } of could) if (!on && (arr(c.abilities).includes(x.p.name) || (saysName(f.action, x.p.name) && !could.some((y) => y.x.p === x.p && (y.on || y.c !== c))))) early.set(`${c.id}:${x.p.id}`, { c: g[c.id], x });
    }
    for (const [k, { c, x }] of early) { const next = giftAt(x, g, point).next; add({ id: `gift:${e.id}:${k}`, group: 'plot', weight: 3, about: c.id, text: `${c.name} uses ${x.p.name} in ${low(unitName(e))}`, detail: next ? `It only awakens in ${type} ${next.at}` : x.off ? 'They can never have it' : 'It has not awakened in them', sig: sig([at, next?.at, x.off]), go: goTo(c, 'gifts') }); }
  }
  const arcs = arcsOf(series);
  if (arcs.length && units.some((e) => arcs.some((a) => a.id === e.data.arc))) {
    const loose = units.filter((e) => !arcs.some((a) => a.id === e.data.arc));
    if (loose.length) add({ id: 'loose', group: 'plot', weight: 1, about: '', text: `${listed(loose.map(unitName))} ${loose.length > 1 ? 'belong' : 'belongs'} to no arc`, sig: sig(loose.map((x) => x.id)), go: goTo(loose[0]) });
    // Only arcs that later arcs have already overtaken.
    const used = (a) => units.some((e) => e.data.arc === a.id), last = arcs.findLastIndex(used);
    for (const a of arcs.slice(0, last)) if (!used(a)) add({ id: `arc:${a.id}`, group: 'plot', about: '', text: `The arc ${a.name || 'without a name'} was skipped`, detail: 'Later arcs have chapters or episodes', go: { view: 'story', id: a.id } });
  }
  for (const type of ['chapter', 'episode']) {
    const told = of(type).filter((e) => peopleOf(e).size), track = trackOf(type);
    if (told.length >= 3) for (const c of chars) if (['Protagonist', 'Deuteragonist', 'Antagonist'].includes(c.data.role) && !seen[track][c.id] && !(entrance(c, track) > Math.max(...told.map((e) => +e.data.number || 0)))) add({ id: `unseen:${c.id}:${type}`, group: 'plot', weight: 2, about: c.id, text: `${c.name} is never in the ${type === 'chapter' ? 'manga' : 'anime'}`, detail: `${c.data.role}, not in any of ${told.length} ${type}s`, go: goTo(c, 'role') });
  }
  return out;
}

// ---------- Flags from the AI, and flags waved through ----------
// A flag of the AI's stands until what it is about changes: fixing the field clears it at once, without asking again.
export const watched = (e, keys) => sig(keys.map((k) => (k === 'name' ? e?.name : e?.data?.[k]) ?? ''));
// edits: the open ones from breaks.js. A broken place stands while its edit does and the words in question are still there.
export function stands(f, ents, edits) {
  if (f.change) return arr(edits).some((c) => c.about === f.change) && !!ents[f.at.id] && (f.at.quote ? quoteCount(ents, f.at, f.at.quote) > 0 : sig(textAt(ents, f.at)) === f.at.was);
  const e = f.about && ents[f.about];
  if (f.about && !e) return false;
  if (f.keys) return arr(f.keys).every(([id, keys, was]) => ents[id] && watched(ents[id], keys) === was);
  if (f.item) { const a = arr(e?.data.abilities).find((x) => x.id === f.item); return !!a && sig([a.name, a.description]) === f.sig; }
  if (f.kind !== undefined) return (e?.data.kind || '') === f.kind;
  return true;
}
export const isIgnored = (f, ignored) => !!ignored?.[f.id] && (ignored[f.id].sig || '') === (f.sig || '');

const RANK = { change: -1, wrong: 0, plot: 1, missing: 2 };
// Rules and AI together, most pressing first: { open, ignored }
export function flags(series, ents, { flags: ai = [], ignored = {}, edits = [] } = {}) {
  const by = new Map(), g = edits.length ? withSeries(series, ents) : ents;
  const sure = edits.flatMap((c) => c.sure), dated = new Set(edits.filter((c) => c.sure.length && c.diff.some((d) => ['life', 'status', 'entrance'].includes(d.k))).map((c) => c.about));
  // Somebody shown after dying is listed place by place under the edit, when an edit caused it.
  const rules = audit(series, ents).filter((f) => !(dated.has(f.about) && /^(after|early):/.test(f.id)));
  for (const f of [...sure, ...rules, ...ai.filter((x) => stands(x, g, edits))]) if (!by.has(f.id)) by.set(f.id, f);
  const list = [...by.values()].sort((a, b) => b.weight - a.weight || RANK[a.group] - RANK[b.group] || a.text.localeCompare(b.text));
  return { open: list.filter((f) => !isIgnored(f, ignored)), ignored: list.filter((f) => isIgnored(f, ignored)) };
}

// What a fix changes: { recordId: data }. Nothing is saved here.
export function applyFix(fix, ents) {
  const out = {}, at = (id) => (out[id] ||= { ...ents[id].data });
  for (const o of fix?.ops || []) {
    if (!ents[o.id]) continue;
    const d = at(o.id);
    if (o.op === 'set') d[o.k] = o.v;
    if (o.op === 'merge') d[o.k] = { ...(d[o.k] || {}), ...o.v };
    if (o.op === 'swap') d[o.k] = swapped(d, o);
    if (o.op === 'drop') d[o.k] = arr(d[o.k]).filter((x) => x !== o.item && x?.id !== o.item);
    if (o.op === 'trivia') {
      const a = arr(d.abilities).find((x) => x.id === o.item); if (!a) continue;
      d.abilities = d.abilities.filter((x) => x !== a);
      d.trivia = [...arr(d.trivia), { id: a.id, fact: [a.name, a.description].filter(Boolean).join(': ') }];
    }
  }
  return out;
}
