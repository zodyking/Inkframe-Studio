// Uniforms are Codex records shared by many characters. Who wears one follows from who it is assigned to:
// affiliations (and the groups those belong to), places of origin, ranks, or people by name.
// Ranks come from two places:
//   universal: Smart Parameters used as ranks ("Rank": Genin, Chunin, Jonin). A character's value is in data.params.
//   internal:  a faction's own ladder, data.ranks. A character's place on it is data.standing = { [factionId]: rankItemId }.
// Being entitled to a uniform never puts it on anyone. The user picks, and a character's picks are
// data.uniforms = [uniformId], data.dress = the one worn by default ('own' = their own clothes, '' = nobody chose yet),
// data.passed = [uniformId] already turned down. data.outfitAsk = { batch, sheet } marks someone the AI writers left
// undressed until the user answers; server/ai/dress.mjs finishes them.
// A uniform lists ranks as internal rank ids or plain names; a name matches a rank of that name anywhere.
import { revealed } from './schema.js';
import { paramList, paramsFor, paramValue } from './params.js';

export const EVERYDAY = 'Everyday', ON_DUTY = 'On duty';
const low = (s) => String(s ?? '').trim().toLowerCase();
const arr = (v) => (Array.isArray(v) ? v : []);
const uniforms = (g) => Object.values(g || {}).filter((x) => x?.type === 'uniform');

export const isRankParam = (p) => p?.type === 'param' && ['one', 'many'].includes(p.data?.kind || 'one') && (p.data?.rank ?? /\branks?\b/i.test(p.name || ''));

// Everything a character belongs to, nearest first: affiliations, the groups above them, then home and the places around it.
export function groupsOf(ch, g) {
  const out = [], seen = new Set();
  const climb = (id, kind, depth) => {
    for (; g[id] && !seen.has(id); id = g[id].data?.parent, depth++) { seen.add(id); out.push({ e: g[id], kind, depth }); }
  };
  for (const id of arr(ch?.data?.affiliation)) climb(id, 'faction', 0);
  climb(ch?.data?.origin, 'place', 0);
  return out;
}

const rankItems = (f) => arr(f?.data?.ranks).filter((r) => r?.name?.trim());

// Ranks a character holds: [{ key, name, insignia?, group? (faction), param? }]
export function ranksOf(ch, g) {
  const out = [];
  for (const p of paramsFor(ch, g).filter(isRankParam)) for (const v of [].concat(paramValue(p, ch.data?.params?.[p.id]))) if (v) out.push({ key: v, name: v, param: p });
  for (const { e, kind } of groupsOf(ch, g)) {
    const r = kind === 'faction' && rankItems(e).find((x) => x.id === ch.data?.standing?.[e.id]);
    if (r) out.push({ key: r.id, name: r.name, insignia: r.insignia, group: e });
  }
  return out;
}

// Factions a character can hold an internal rank in.
export const laddersOf = (ch, g) => groupsOf(ch, g).filter((x) => x.kind === 'faction' && rankItems(x.e).length).map((x) => x.e);

// Every rank in the series, highest first as the user ordered them: [{ key, name, from }]
export function rankChoices(g, factions = []) {
  const near = new Set(factions);
  const fs = Object.values(g || {}).filter((x) => x?.type === 'faction' && rankItems(x).length).sort((a, b) => near.has(b.id) - near.has(a.id) || a.name.localeCompare(b.name));
  return [
    ...paramList(g).filter(isRankParam).flatMap((p) => arr(p.data.options).map((o) => ({ key: o, name: o, from: p.name }))),
    ...fs.flatMap((f) => rankItems(f).map((r) => ({ key: r.id, name: r.name, from: f.name }))),
  ];
}
export function rankName(key, g) {
  for (const f of Object.values(g || {})) { const r = f?.type === 'faction' && rankItems(f).find((x) => x.id === key); if (r) return r.name; }
  return /^(?=.*\d)[a-z0-9]{6,16}$/.test(key) ? 'Removed rank' : key;
}

// Assistant and writers name ranks; an internal rank of the uniform's own factions is stored by id so renaming it is safe.
export const rankKeys = (names, factions, g) => arr(names).map((n) => {
  for (const id of arr(factions)) { const r = rankItems(g[id]).find((x) => x.id === n || low(x.name) === low(n)); if (r) return r.id; }
  return n;
});

// Put a character on a rank by name, wherever that rank lives. Returns changed data, or null when nobody uses that rank.
export function withRank(ch, name, g, factionId) {
  for (const f of laddersOf(ch, g)) {
    if (factionId && f.id !== factionId) continue;
    const r = rankItems(f).find((x) => x.id === name || low(x.name) === low(name));
    if (r) return { ...ch.data, standing: { ...(ch.data.standing || {}), [f.id]: r.id } };
  }
  if (factionId) return null;
  for (const p of paramsFor(ch, g).filter(isRankParam)) {
    const o = arr(p.data.options).find((x) => low(x) === low(name));
    if (o) return { ...ch.data, params: { ...(ch.data.params || {}), [p.id]: p.data.kind === 'many' ? [...new Set([...arr(ch.data.params?.[p.id]), o])] : o } };
  }
  return null;
}

// Why a uniform is a character's, as a score: the closer and more specific the assignment, the higher. 0 = not theirs.
function claim(u, ch, groups, held) {
  const d = u.data || {}, ranks = arr(d.ranks);
  if (arr(d.wearers).includes(ch.id)) return 100;
  if (ranks.length && !ranks.some((r) => held.some((h) => h.key === r || low(h.name) === low(r)))) return 0;
  const facs = arr(d.factions), places = arr(d.places), forRank = ranks.length ? 30 : 0;
  if (!facs.length && !places.length) return forRank && 5 + forRank;
  const hit = groups.filter((x) => (x.kind === 'faction' ? facs : places).includes(x.e.id)).map((x) => (x.kind === 'faction' ? 25 : 15) - Math.min(9, x.depth));
  return hit.length ? Math.max(...hit) + forRank : 0;
}

// Uniforms a character is entitled to, best match first.
export function uniformsFor(ch, g, point) {
  if (ch?.type !== 'character') return [];
  const all = uniforms(g); if (!all.length) return [];
  const groups = groupsOf(ch, g), held = ranksOf(ch, g);
  return all.filter((u) => revealed(u.data?.unlock, point)).map((u) => ({ u, n: claim(u, ch, groups, held) })).filter((x) => x.n)
    .sort((a, b) => b.n - a.n || a.u.name.localeCompare(b.u.name)).map((x) => x.u);
}
// Uniforms the user has given a character, the default first.
export function givenTo(ch, g, point) {
  const d = ch?.data || {};
  return [...new Set([d.dress, ...arr(d.uniforms)])].map((id) => g[id]).filter((u) => u?.type === 'uniform' && revealed(u.data?.unlock, point));
}
// Uniforms to ask about: theirs to wear, but neither given nor turned down.
export const offersFor = (ch, g) => { const done = new Set([ch?.data?.dress, ...arr(ch?.data?.uniforms), ...arr(ch?.data?.passed)]); return uniformsFor(ch, g).filter((u) => !done.has(u.id)); };
// The AI writers don't invent clothes, or draw anyone, while this is an open question.
export const undecided = (ch, g) => !ch?.data?.dress && !arr(ch?.data?.outfits).length && !givenTo(ch, g).length && offersFor(ch, g).length > 0;

// Everything the character's groups wear, for the picture list: [{ group, items }]. What fits their rank comes first.
export function outfitGroups(people, g) {
  const out = new Map(), seen = new Set(), put = (k, name, u) => { if (seen.has(u.id)) return; seen.add(u.id); if (!out.has(k)) out.set(k, { key: k, name, items: [] }); out.get(k).items.push(u); };
  for (const ch of people) for (const { e } of groupsOf(ch, g)) { const mine = new Set(uniformsFor(ch, g)); for (const u of uniformsOfGroup(e.id, g).sort((a, b) => mine.has(b) - mine.has(a))) put(e.id, e.name, u); }
  for (const ch of people) for (const u of [...uniformsFor(ch, g), ...givenTo(ch, g)]) put('', 'Other uniforms', u);
  return [...out.values()];
}
// Affiliations and places a text names ("two guards of the Ash clan"), as a stand-in character who belongs to them.
export function belongsTo(text, g, { affiliation = [], origin = '' } = {}) {
  const t = ` ${String(text || '')} `, esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), at = (s, f = '') => new RegExp(`(?<![\\p{L}\\p{N}])${esc(s)}(?![\\p{L}\\p{N}])`, 'u' + f).test(t);
  const named = (type) => Object.values(g).filter((x) => x?.type === type && x.name.trim().length > 2 && (at(x.name.replace(/^the\s+/i, ''), 'i') || (bareName(x.name).length > 2 && at(bareName(x.name))))).map((x) => x.id);
  return { id: '', type: 'character', name: '', data: { affiliation: [...new Set([...affiliation, ...named('faction')])], origin: origin || named('location')[0] || '' } };
}
const bareName = (n) => String(n).replace(/^the\s+/i, '').replace(/\s+(clan|guild|order|army|crew|cult|company|school|family)$/i, '').trim();

// The user's answer. picks: uniform ids in the order chosen, or [] for their own clothes. shown: everything on the list.
export function dressAs(ch, picks, g, shown = []) {
  const d = ch.data;
  const fits = new Set(uniformsFor(ch, g).map((u) => u.id));
  // Several people share one answer: each takes the picks that fit them, or the first when none does.
  const own = picks.filter((id) => fits.has(id)), mine = picks.length > 1 && own.length ? own : picks.slice(0, own.length ? undefined : 1);
  return { ...d, uniforms: mine, dress: mine[0] || 'own', passed: [...new Set([...arr(d.passed), ...shown, ...offersFor(ch, g).map((u) => u.id)])].filter((id) => !mine.includes(id)) };
}
export const passOffers = (ch, g) => ({ ...ch.data, passed: [...new Set([...arr(ch.data.passed), ...offersFor(ch, g).map((u) => u.id)])] });

const people = (g) => Object.values(g).filter((c) => c?.type === 'character').sort((a, b) => a.name.localeCompare(b.name));
export const wearersOf = (u, g) => people(g).filter((c) => givenTo(c, g).includes(u));
export const eligibleFor = (u, g) => people(g).filter((c) => uniformsFor(c, g).includes(u));
// Uniforms that name this faction or place itself.
export const uniformsOfGroup = (id, g) => uniforms(g).filter((u) => arr(u.data?.factions).includes(id) || arr(u.data?.places).includes(id)).sort((a, b) => a.name.localeCompare(b.name));

const asUniform = (u) => u && { kind: 'uniform', key: u.id, name: u.name, u };
const asOwn = (o) => o && { kind: 'own', key: o.name, name: o.name, item: o };

// What a character has on. outfit: chosen for the shot (an outfit's name, or a uniform's id or name).
// Otherwise what the user chose for them, else their own first outfit.
export function wearing(ch, g, { outfit, point } = {}) {
  const own = arr(ch?.data?.outfits).filter((x) => x && revealed(x.unlock, point));
  const all = uniforms(g), find = (k) => all.find((u) => u.id === k) || all.find((u) => low(u.name) === low(k));
  if (outfit) { const hit = asOwn(own.find((x) => x.name === outfit)) || asUniform(find(outfit)); if (hit) return hit; }
  const mine = givenTo(ch, g, point), set = mine.find((u) => u.id === ch.data.dress);
  return asUniform(set) || asOwn(own[0]) || asUniform(mine[0]) || null;
}
// The uniform a character wears by default. New characters who have one need no invented outfit.
export const dutyUniform = (ch, g) => (ch?.data?.dress === 'own' ? null : givenTo(ch, g)[0] || null);

// The cast of a shot with uniforms its action asks for by name ("Aki arrives in Jonin gear"), for those entitled to them.
export function dressed(g, f, point) {
  const cast = f.cast || [], text = low(f.action);
  if (!text) return cast;
  return cast.map((c) => {
    if (c.outfit || !g[c.id]) return c;
    const u = uniformsFor(g[c.id], g, point).filter((x) => x.name.trim().length > 2 && text.includes(low(x.name))).sort((a, b) => b.name.length - a.name.length)[0];
    return u ? { ...c, outfit: u.id } : c;
  });
}

const tidy = (s) => String(s || '').trim().replace(/\s+/g, ' ').replace(/[.;,\s]+$/, '');
const colors = (list, mono) => arr(list).map((c) => (mono ? [c?.name] : [c?.name, c?.hex]).filter(Boolean).join(' ')).filter(Boolean).join(', ');
// A uniform in words, as this character wears it. mono: for black and white pages, colors by name only.
export function uniformText(u, ch, g, { mono } = {}) {
  const d = u.data || {};
  const ids = new Set(arr(d.factions)), marks = ch ? ranksOf(ch, g).filter((r) => r.insignia && ids.has(r.group?.id)) : [];
  const facts = [tidy(d.description), tidy(d.accessories), d.materials && `made of ${tidy(d.materials)}`, d.insignia && `emblem: ${tidy(d.insignia)}`, colors(d.palette, mono) && `colors ${colors(d.palette, mono)}`,
    ...marks.map((r) => `${r.name} rank mark: ${tidy(r.insignia)}`), ch?.data?.wearStyle && `worn their own way: ${tidy(ch.data.wearStyle)}`].filter(Boolean);
  return `${u.name}${facts.length ? `: ${facts.join('; ')}` : ''}`;
}
export const uniformPic = (u) => arr(u?.data?.images).find((x) => x?.asset)?.asset;

// What each person can wear, for the writers who plan shots. Empty when there is nothing to choose.
export function wardrobeText(g, ids, point) {
  const lines = ids.map((id) => g[id]).filter(Boolean).map((ch) => {
    const now = wearing(ch, g, { point });
    const own = arr(ch.data.outfits).filter((o) => o?.name && revealed(o.unlock, point)).map((o) => ({ key: o.name, name: o.name, tag: 'own clothes' }));
    const list = [...own, ...givenTo(ch, g, point).map((u) => ({ key: u.id, name: u.name, tag: `uniform, ${low(u.data.occasion || ON_DUTY)}` }))];
    return list.length > 1 ? `${ch.name}: ${list.map((x) => `"${x.name}" (${x.tag}${x.key === now?.key ? ', default' : ''})`).join('; ')}` : '';
  }).filter(Boolean);
  return lines.length ? `WARDROBE:\n${lines.join('\n')}` : '';
}
export const WARDROBE_RULE = 'WARDROBE lists what people can wear. Give "outfit" its exact name when the scene calls for something other than the default (duty, battle, ceremony, off duty), keep the same clothes through a scene, and otherwise leave it empty. Do not describe clothing in the action.';
