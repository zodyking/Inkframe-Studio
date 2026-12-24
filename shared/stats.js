// Character stats. Every series picks its own: Taijutsu and Chakra in one, Ki in another.
// - A stat is a parameter record (type 'param', see params.js) of kind 'stat':
//     data = { kind: 'stat', meaning, order, scope: series|faction|character, target }
// - Values are kept from 0 to 100 on the character, whatever scale the series shows (series.data.statScale):
//     data.stats  = { [stat id]: value } at the start of the story
//     data.growth = [{ id, unlock: { manga, anime }, stats: { [stat id]: new value }, detail }]
import { carries } from './params.js';
import { adapted } from './life.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v) => +v || 0;
const low = (s) => String(s ?? '').trim().toLowerCase();

export const SCALES = [5, 10, 100];
export const scaleOf = (series) => (SCALES.includes(num(series?.data?.statScale)) ? num(series.data.statScale) : 10);
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
// The smallest step on a scale: halves, except out of 100.
export const stepOf = (scale) => (scale === 100 ? 1 : .5);
export const shown = (v, scale) => Math.round(num(v) * scale / 100 / stepOf(scale)) * stepOf(scale);
export const kept = (n, scale) => clamp(num(n) * 100 / scale);

export function cleanStats(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, n]) => n != null && n !== '' && Number.isFinite(+n)).map(([k, n]) => [k, clamp(+n)]));
}

export const statList = (g) => Object.values(g || {}).filter((x) => x?.type === 'param' && x.data.kind === 'stat').sort((a, b) => num(a.data.order) - num(b.data.order) || a.name.localeCompare(b.name));
export const statsFor = (c, g) => (c?.type === 'character' ? statList(g).filter((p) => carries(c, p)) : []);
export const findStat = (g, key) => statList(g).find((p) => p.id === key) || statList(g).find((p) => low(p.name) === low(key));
export const unrated = (c, g) => statsFor(c, g).filter((p) => c.data.stats?.[p.id] == null);

// Growth in story order: [{ ...entry, at }]. On one track, or on both with the manga leading.
// Growth set for the manga only counts in the anime once its chapter is adapted. Without a chapter it counts at the end.
export function growthOf(c, g, track) {
  const all = Object.values(g || {});
  const at = (u) => (!track ? num(u?.manga) || (num(u?.anime) ? 1e5 + num(u.anime) : 1e9) : num(u?.[track]) || (track === 'anime' && num(u?.manga) ? adapted(all, num(u.manga)) : 0));
  return arr(c?.data?.growth).map((x) => ({ ...x, at: at(x.unlock) })).filter((x) => x.at).sort((a, b) => a.at - b.at);
}

// What somebody is worth at a point of the story ({ track, at }), or at the end: [{ p, value }]. value is null when never rated.
export function statsAt(c, g, point) {
  const now = { ...cleanStats(c?.data?.stats) };
  for (const x of growthOf(c, g, point?.track)) if (!point || x.at <= point.at) Object.assign(now, cleanStats(x.stats));
  return statsFor(c, g).map((p) => ({ p, value: now[p.id] ?? null }));
}
export const rated = (list) => list.filter((x) => x.value != null);

// ---------- For the writers ----------
// Always out of 100, so a prompt reads the same in every series.
export const statText = (c, g, point) => rated(statsAt(c, g, point)).map(({ p, value }) => `${p.name} ${value}`).join(', ');

export const FIGHT_RULE = 'Every fight, chase, duel and contest is decided by STATS first. Compare the stats that matter in that moment, as they are now; then condition, place and numbers; only then abilities and weapons, which are as strong as the stats behind them. A gap under 10 is an even match. A gap of 20 shows in every exchange. A gap of 40 or more is never beaten head-on: it takes a plan, surprise, terrain, help or a price that is shown on the page. Somebody using a special ability fights with the stats listed for it, and only while it lasts. Let each person fight to their high stats and get caught by their low ones. Show it in what they do. Never write a number or talk about stats in dialogue, captions or narration.';

// What the stats mean and how to use them, once somebody in the scene has any.
export function statGuide(people, g, point) {
  const used = new Set(people.flatMap((c) => rated(statsAt(c, g, point)).map((x) => x.p.id)));
  const list = statList(g).filter((p) => used.has(p.id)); if (!list.length) return '';
  const told = list.filter((p) => p.data.meaning).map((p) => `${p.name}: ${p.data.meaning}`);
  return `## Stats (0 to 100)\n${told.length ? `${told.join('\n')}\n` : ''}${FIGHT_RULE}`;
}

// ---------- Starting points ----------
const set = (id, label, rows) => ({ id, label, stats: rows.map(([name, meaning]) => ({ name, meaning })) });
export const PRESETS = [
  set('battle', 'Battle', [['Strength', 'Raw physical force'], ['Speed', 'Movement and reaction'], ['Endurance', 'Taking damage and lasting'], ['Skill', 'Technique and experience'], ['Intelligence', 'Tactics and reading people'], ['Hax', 'Powers that break the normal rules']]),
  set('ninja', 'Ninja', [['Stamina', 'Energy to keep fighting and casting'], ['Strength', 'Raw physical force'], ['Speed', 'Movement and reaction'], ['Taijutsu', 'Hand-to-hand combat'], ['Ninjutsu', 'Techniques that shape energy'], ['Genjutsu', 'Casting and breaking illusions'], ['Intelligence', 'Tactics and knowledge']]),
  set('ki', 'Ki fighters', [['Strength', 'Raw physical force'], ['Speed', 'Movement and reaction'], ['Durability', 'Taking hits'], ['Ki', 'Amount of energy held'], ['Ki control', 'Shaping, sensing and hiding energy'], ['Technique', 'Martial arts skill']]),
  set('magic', 'Magic', [['Mana', 'Amount of magic held'], ['Spellcraft', 'Control and range of spells'], ['Resistance', 'Standing up to magic'], ['Strength', 'Raw physical force'], ['Agility', 'Movement and reaction'], ['Wisdom', 'Knowledge and judgment']]),
  set('sports', 'Sports', [['Power', 'Force behind every play'], ['Speed', 'Pace and reaction'], ['Stamina', 'Lasting the whole match'], ['Technique', 'Skill with the ball or body'], ['Game sense', 'Reading the play'], ['Mental', 'Nerve under pressure']]),
];

// ---------- The radar chart ----------
// Corner i of n, at v (0 to 100) of radius r around the middle. The first points straight up.
export const corner = (i, n, v, r) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2; return [Math.cos(a) * r * v / 100, Math.sin(a) * r * v / 100]; };
// The value a pointer at (x, y) means on axis i.
export const along = (i, n, x, y, r) => { const [ux, uy] = corner(i, n, 100, 1); return clamp(((x * ux + y * uy) / r) * 100); };
