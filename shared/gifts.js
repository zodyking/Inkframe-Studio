// Special abilities that run in a clan, nation or other group, such as eyes that awaken in some of its members.
// - The ability is a power record. The group lists it: data.gifts = [power id].
// - Being a member never means having it. Everybody starts out not awakened, and data.traitsOff = [power id] marks
//   the ones who can never have it.
// - What a character has reached, in story order: data.gifts = [{ id, power, stage, unlock: { manga, anime }, detail }].
//   Without a chapter it holds from the start of the story. Somebody from outside can have one too.
// - The power says what it does to stats while it is in use, data.boosts and stages[].boosts = { [stat id]: points },
//   and which parameter values come with it, data.params = { [param id]: value }.
import { groupsOf } from './uniforms.js';
import { revealed } from './schema.js';
import { adapted, storyOf } from './life.js';
import { rated, statsAt } from './stats.js';
import { hasValue, paramFacts, paramValue, paramsFor } from './params.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => +v || 0;
const low = (s) => String(s ?? '').trim().toLowerCase();
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const names = (text, name) => !!low(name) && new RegExp(`(?<![\\p{L}\\p{N}])${escape(low(name))}(?![\\p{L}\\p{N}])`, 'iu').test(String(text || ''));

// The special abilities of a group itself.
export const groupGifts = (e, g) => [...new Set(arr(e?.data?.gifts))].map((id) => g[id]).filter((p) => p?.type === 'power');
export const stagesOf = (p) => arr(p?.data?.stages).filter((s) => s?.name);

// When something happens, as a number to sort by and compare with. 0 is the start of the story, null never on this track.
function when(unlock, all, track) {
  const m = num(unlock?.manga), a = num(unlock?.anime);
  if (!m && !a) return 0;
  if (!track) return m || 1e5 + a;
  return (track === 'anime' ? a || adapted(all, m) : m) || null;
}

// Every special ability somebody could have or has: [{ p, from, off, steps }].
// from: the group it runs in, null for somebody from outside. steps: [{ id, stage, unlock, detail, source, lost }]
// source '' is the character's own entry. The rest is read from what is already written elsewhere: the ability's list of
// users, the character's list of abilities, and events in the story that name it.
export function giftsOf(c, g) {
  if (c?.type !== 'character' || !g) return [];
  const own = arr(c.data?.gifts), off = new Set(arr(c.data?.traitsOff)), out = new Map();
  for (const { e } of groupsOf(c, g)) for (const p of groupGifts(e, g)) if (!out.has(p.id)) out.set(p.id, { p, from: e });
  for (const x of own) { const p = g[x.power]; if (p?.type === 'power' && !out.has(p.id)) out.set(p.id, { p, from: null }); }
  if (!out.size) return [];
  const told = storyOf(c, Object.values(g)).filter((x) => ['Awakens power', 'Loses power'].includes(x.event));
  return [...out.values()].map(({ p, from }) => {
    const mine = own.filter((x) => x.power === p.id).map((x) => ({ id: x.id, stage: x.stage || '', unlock: x.unlock || {}, detail: x.detail || '', source: '' }));
    const listed = arr(c.data?.abilities).filter((a) => low(a.name) === low(p.name)).map((a) => ({ id: a.id, stage: '', unlock: a.unlock || {}, detail: '', source: 'ability' }));
    const steps = [...mine, ...(mine.length ? [] : listed), ...told.filter((x) => names(x.text, p.name)).map((x) => ({ id: x.id, stage: '', unlock: x.at || {}, detail: '', source: 'event', lost: x.event === 'Loses power' }))];
    if (!steps.some((x) => !x.lost) && arr(p.data?.users).includes(c.id)) steps.unshift({ id: 'users', stage: '', unlock: {}, detail: '', source: 'users' });
    return { p, from, off: off.has(p.id), steps };
  });
}

// Where somebody stands with one ability at a point of the story, or at the end: { on, stage, since, next }.
// since, next: the steps that brought them here and that come after it.
export function giftAt(x, g, point) {
  const all = Object.values(g || {}), track = point?.track;
  if (x.off) return { on: false, stage: '', since: null, next: null };
  const steps = x.steps.map((s, i) => ({ ...s, i, at: when(s.unlock, all, track) })).filter((s) => s.at !== null).sort((a, b) => a.at - b.at || a.i - b.i);
  let on = false, stage = '', since = null;
  const past = steps.filter((s) => !point || s.at <= point.at);
  for (const s of past) { if (s.lost) { on = false; stage = ''; since = null; continue; } if (!on || s.stage) since = s; on = true; stage = s.stage || stage; }
  return { on, stage, since, next: steps.find((s) => !past.includes(s)) || null };
}
// Abilities somebody can use at a point: [{ p, from, stage, since }].
export const awake = (c, g, point) => giftsOf(c, g).filter((x) => revealed(x.p.data?.unlock, point)).map((x) => ({ ...x, ...giftAt(x, g, point) })).filter((x) => x.on);

// ---------- Stats ----------
// Points at a stage: what the ability gives, with a later stage's own number in place of an earlier one for the same stat.
export function boostsOf(p, stage) {
  const list = stagesOf(p), i = list.findIndex((s) => low(s.name) === low(stage));
  return Object.assign({}, p?.data?.boosts, ...(stage ? list.slice(0, i + 1).map((s) => s.boosts || {}) : []));
}
// Stats while it is in use: the same list as statsAt. A stat nobody rated stays unrated.
export function statsWith(c, g, point, { p, stage }) {
  const add = boostsOf(p, stage);
  return statsAt(c, g, point).map((x) => (x.value == null ? x : { ...x, value: clamp(x.value + num(add[x.p.id])) }));
}
const boosted = (c, g, point, x) => { const add = boostsOf(x.p, x.stage); return rated(statsWith(c, g, point, x)).filter((s) => num(add[s.p.id])); };

// ---------- Parameters ----------
// A character's parameters with the values their awakened abilities bring along. What somebody typed always stays.
export function paramsWith(c, g, point) {
  const list = paramFacts(c, g), on = c?.type === 'character' ? awake(c, g, point).filter((x) => Object.keys(x.p.data?.params || {}).length) : [];
  if (!on.length) return list;
  const had = new Map(list.map((x) => [x.p.id, x.value]));
  return paramsFor(c, g).map((p) => {
    let value = had.get(p.id);
    for (const x of on) { const v = paramValue(p, x.p.data.params[p.id]); if (!hasValue(v)) continue; value = p.data.kind === 'many' ? paramValue(p, [...arr(value), ...v]) : value ?? v; }
    return { p, value };
  }).filter((x) => x.value !== undefined && hasValue(x.value));
}

// ---------- For the writers and artists ----------
const clip = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/[.;,\s]+$/, '');
const spot = (u) => [u?.manga && `chapter ${u.manga}`, u?.anime && `episode ${u.anime}`].filter(Boolean).join(', ');
const stageAt = (x) => stagesOf(x.p).find((s) => low(s.name) === low(x.stage));
// "Sharingan (runs in the Uchiha Clan), awakened, stage Two tomoe: reads movement. Cost: chakra. ..."
export function giftLines(c, g, point) {
  return giftsOf(c, g).filter((x) => revealed(x.p.data?.unlock, point)).map((x) => {
    const d = x.p.data, s = giftAt(x, g, point), head = `${x.p.name}${x.from ? ` (runs in ${x.from.name})` : ''}`;
    if (x.off) return `${head}: they do not have it and never will`;
    if (!s.on) return `${head}: not awakened, they cannot use it${s.next ? `; set by the author to awaken in ${spot(s.next.unlock)}, never before${s.next.detail ? `: ${clip(s.next.detail)}` : ''}` : ''}`;
    const now = { p: x.p, stage: s.stage }, st = stageAt(now), up = boosted(c, g, point, now);
    return [`${head}: awakened${s.stage ? `, stage ${s.stage}` : ''}. ${[clip(d.effect || d.summary), clip(st?.description)].filter(Boolean).join('. ')}`.replace(/\.\s*$/, ''), d.limits && `Cost: ${clip(d.limits)}`, d.counters && `Weak against: ${clip(d.counters)}`, up.length && `Stats while in use: ${up.map((v) => `${v.p.name} ${v.value}`).join(', ')}`,
      s.next && !s.next.lost && `Next, set by the author for ${spot(s.next.unlock)}, never before: ${s.next.stage || 'it grows'}`].filter(Boolean).join('. ');
  });
}
export const GIFT_RULE = 'SPECIAL ABILITIES run in a group, but being born into it does not mean having one. Somebody who has not awakened it cannot use it, is never drawn with it, and may never awaken it. Awakening one, or reaching its next stage, is a turning point the story has to earn: the moment that sets it off is shown, and it is recorded as an event that names the ability. Do not awaken one because a fight needs winning. Somebody who has it uses it seldom and pays its cost each time, and only while it is in use do their stats change.';
export const giftGuide = (people, g, point) => (people.some((c) => giftLines(c, g, point).length) ? GIFT_RULE : '');

// What happens to somebody's ability in exactly this chapter or episode, for the list of things it has to show.
export function giftDue(c, g, point) {
  const all = Object.values(g);
  return giftsOf(c, g).filter((x) => !x.off).flatMap((x) => { const was = giftAt(x, g, { ...point, at: point.at - 1 }).on;
    return x.steps.filter((s) => !s.source && when(s.unlock, all, point.track) === point.at).map((s) => `${was ? `${x.p.name} reaches a new stage` : `awakens ${x.p.name}`}${s.stage ? `${was ? '' : ', stage'} ${s.stage}` : ''}${s.detail ? `: ${clip(s.detail)}` : ''}`); });
}

// The look of an ability while it is in use. It wins over the usual colors.
export function giftLook(x, mono) {
  const d = x.p.data || {}, colors = arr(d.palette).map((k) => [k.name, !mono && k.hex].filter(Boolean).join(' ')).filter(Boolean).join(', ');
  const look = [clip(stageAt(x)?.visual) || clip(d.visual), colors].filter(Boolean).join(', ');
  return look && `${look}, in place of their usual look there`;
}
// The cast of a panel or shot, with the abilities its action names switched on for whoever has awakened them.
export const lit = (g, cast, text, point) => arr(cast).map((c) => {
  const on = g[c.id] ? awake(g[c.id], g, point).map((x) => x.p.name).filter((n) => names(text, n) && !arr(c.abilities).includes(n)) : [];
  // With several people in the picture, the one named next to it: only somebody alone, or the only one who has it, is certain.
  const sure = on.filter((n) => cast.filter((o) => g[o.id] && awake(g[o.id], g, point).some((x) => x.p.name === n)).length === 1 || names(text, `${g[c.id].name.split(/\s+/)[0]}'s ${n}`));
  return sure.length ? { ...c, abilities: [...arr(c.abilities), ...sure], lit: sure } : c;
});

// ---------- Changing it ----------
// Character data with one ability set: to 'none', 'dormant' or 'awake'. Chapters already set stay when it is awake.
export function withGift(c, p, to, patch) {
  const d = { ...c.data }, id = p.id, rest = arr(d.gifts).filter((x) => x.power !== id), off = arr(d.traitsOff).filter((x) => x !== id);
  const mine = arr(d.gifts).filter((x) => x.power === id);
  return { ...d, traitsOff: to === 'none' ? [...off, id] : off, gifts: to === 'awake' ? [...rest, ...(mine.length ? mine : [{ id: Math.random().toString(36).slice(2, 12), power: id, stage: '', unlock: {}, detail: '', ...patch }])] : rest };
}
// An AI's words for it: a stage by its real name, or ''.
export const stageNamed = (p, name) => stagesOf(p).find((s) => low(s.name) === low(name))?.name || '';
// { "Speed": 10 } or { [stat id]: 10 } -> { [stat id]: 10 }
export const boostIds = (v, find) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, n]) => [find(k)?.id, Math.max(0, Math.min(60, Math.round(+n || 0)))]).filter(([k, n]) => k && n)) : {});
