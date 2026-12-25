// Group lineup: every character at true relative height, clans and groups together, in a loose two-row crowd.
import { groupOf } from './relations.js';
import { isId } from './schema.js';
import { heightCm } from './height.js';

const GROWTH = [[0, 50], [2, 86], [5, 110], [8, 128], [10, 138], [12, 150], [14, 160], [16, 167], [18, 170]];
export function ageOf(text) {
  const s = String(text ?? '').toLowerCase();
  const m = s.match(/(?:looks?|appears?|physically)\D*(\d+)/) || s.match(/(\d+)/);
  if (m) return +m[1];
  return /infant|baby/.test(s) ? 1 : /toddler/.test(s) ? 3 : /child|kid/.test(s) ? 9 : /teen|adolescent/.test(s) ? 15 : 30;
}

// A likely height for a character without one, from age, gender and build.
export function guessCm(d) {
  const age = ageOf(d.age), words = `${d.height || ''} ${d.build || ''}`.toLowerCase();
  const adult = d.gender === 'Male' ? 176 : d.gender === 'Female' ? 163 : 170;
  const i = GROWTH.findIndex(([a]) => a >= age);
  let cm = adult;
  if (i === 0) cm = GROWTH[0][1];
  else if (i > 0) { const [a0, h0] = GROWTH[i - 1], [a1, h1] = GROWTH[i]; cm = (h0 + ((age - a0) / (a1 - a0)) * (h1 - h0)) * (1 + (adult / 170 - 1) * Math.min(1, age / 18)); }
  if (/\b(tall|towering|giant)\b/.test(words)) cm *= 1.07;
  if (/\b(short|petite|small|tiny)\b/.test(words)) cm *= 0.93;
  return cm;
}

const LEAD = { Protagonist: 0, Deuteragonist: 1 };
const lead = (c) => LEAD[c.data.role] ?? 2;
const surname = (c) => { const w = String(c.name || '').trim().split(/\s+/); return w.length > 1 && w.at(-1).length > 2 ? w.at(-1).toLowerCase() : ''; };
const KIN = new Set(['Clan', 'Family']);
const FAMILY = new Set(['Family', 'Step, adoptive and foster']);

// [{ name, members }]: clans first choice, then the largest shared group, then family. Leads' groups come first,
// characters on their own come last in one unnamed group.
export function lineupGroups(chars, ents = {}) {
  const affs = (c) => (c.data.affiliation || []).filter((a) => (isId(a) ? ents[a] : a));
  const size = {};
  for (const c of chars) for (const a of new Set(affs(c))) size[a] = (size[a] || 0) + 1;
  const rank = (a) => (size[a] > 1 ? 1000 : 0) + (KIN.has(ents[a]?.data?.kind) ? 500 : 0) + size[a];
  const at = {};
  for (const c of chars) { const best = affs(c).sort((a, b) => rank(b) - rank(a))[0]; if (best) at[c.id] = best; }
  // No group of their own: stand with family, by relationship or shared last name.
  const kinOf = (c) => chars.filter((o) => o !== c && ((c.data.relations || []).some((r) => r.target === o.id && FAMILY.has(groupOf(r.is))) || (surname(c) && surname(c) === surname(o))));
  for (let moved = true; moved;) {
    moved = false;
    for (const c of chars) if (!at[c.id]) { const k = kinOf(c).find((o) => at[o.id]); if (k) { at[c.id] = at[k.id]; moved = true; } }
  }
  for (const c of chars) if (!at[c.id]) {
    const todo = [c], key = `family:${c.id}`;
    while (todo.length) { const x = todo.pop(); if (at[x.id]) continue; at[x.id] = key; todo.push(...kinOf(x).filter((o) => !at[o.id])); }
  }
  const by = new Map();
  for (const c of chars) by.set(at[c.id], [...(by.get(at[c.id]) || []), c]);
  const groups = [], alone = [];
  for (const [key, members] of by) {
    if (members.length < 2) alone.push(...members);
    else groups.push({ name: key.startsWith('family:') ? '' : ents[key]?.name || key, members });
  }
  const best = (g) => Math.min(...g.members.map(lead));
  groups.sort((a, b) => best(a) - best(b) || b.members.length - a.members.length || a.name.localeCompare(b.name));
  if (alone.length) groups.push({ name: '', members: alone });
  return groups;
}

// Tallest in the middle, shorter towards both ends. Takes a list sorted tallest first.
const mountain = (list) => list.reduce((out, x, i) => (i % 2 ? [...out, x] : [x, ...out]), []);
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

const STEP = 0.55; // how far neighbours stand apart, as a share of their widths
const GAP = 0.1; // extra room between groups
const CLEAR = 1.2; // the most room left beside a group with giants, so the people next to it get a shot of their own

const GIANT = 1.35; // times the usual height
const PERSON = 250; // cm: up to here somebody can set what is usual

// Where everyone stands, at one scale for all. Lengths are in units of the tallest ordinary figure (1 = its height).
// aspectOf(character) is the width / height of their picture, riseOf(character) the share of it above the head.
export function lineup(chars, ents, aspectOf = () => 0.4, riseOf = () => 0) {
  if (!chars.length) return { width: 0, frame: 1, people: [], groups: [] };
  const cm = Object.fromEntries(chars.map((c) => [c.id, heightCm(c.data.height) ?? guessCm(c.data)]));
  // Giants keep their true size: the camera makes room for them, nobody is resized to fit.
  const all = Object.values(cm), folk = all.filter((n) => n <= PERSON), usual = median(folk.length ? folk : all);
  const plain = chars.filter((c) => cm[c.id] <= usual * GIANT), unit = Math.max(...plain.map((c) => cm[c.id]));
  const h = (c) => Math.max(0.02, cm[c.id] / unit);
  const people = [], groups = [];
  let edge = 0, last = 0;
  const middles = [];
  for (const g of lineupGroups(chars, ents)) {
    const sorted = [...g.members].sort((a, b) => cm[b.id] - cm[a.id] || a.name.localeCompare(b.name));
    const cut = Math.floor(sorted.length / 2), back = mountain(sorted.slice(0, cut)), front = mountain(sorted.slice(cut));
    const big = h(sorted[0]), beside = Math.max(big, last), gap = beside > GIANT ? Math.min(CLEAR, beside * 0.15) : 0;
    if (people.length) edge += Math.max(GAP, gap);
    last = big;
    const start = edge;
    let x = 0, prev = 0, right = start;
    const row = [];
    front.forEach((c, i) => { row.push([c, false]); if (back[i]) row.push([back[i], true]); });
    row.forEach(([c, behind], i) => {
      const body = h(c), height = body / (1 - riseOf(c)), width = height * aspectOf(c), room = Math.min(width, height * 0.6);
      x = i ? x + ((prev + room) / 2) * STEP : start + width / 2;
      prev = room;
      people.push({ id: c.id, x, width, height, body, behind });
      right = Math.max(right, x + width / 2);
    });
    // A wide figure further in can reach past the group's first one.
    const mine = people.slice(-row.length), over = start - Math.min(...mine.map((p) => p.x - p.width / 2));
    if (over > 0) { for (const p of mine) p.x += over; right += over; }
    if (g.name) groups.push({ name: g.name, x: (start + right) / 2, width: right - start });
    edge = right; middles.push((start + right) / 2);
  }
  // Within a row the smaller one stands in front, so nobody disappears behind a giant.
  [...people].sort((a, b) => b.behind - a.behind || b.body - a.body).forEach((p, i) => { p.layer = i + 1; });
  // The usual framing: the tallest of everyone who isn't a giant next to the rest.
  const usuals = new Set(plain.map((c) => c.id)), frame = Math.max(...people.filter((p) => usuals.has(p.id)).map((p) => p.height));
  // Next to giants the shot may stop on the first or last group, even with open ground beyond it.
  const ends = people.some((p) => p.height > frame) ? [middles[0], middles.at(-1)] : null;
  return { width: edge, frame, ends, people, groups };
}

// How much height the shot needs with the stretch from `lo` to `hi` in view. A giant counts once a good part of it has
// come in, or it fills a good part of the shot, and until it has almost left; `now` is the height framed so far, so the shot never hovers between the two.
export function frameFor(plan, lo, hi, now = 0) {
  return Math.max(plan.frame, ...plan.people.filter((p) => {
    const inside = Math.min(p.x + p.width / 2, hi) - Math.max(p.x - p.width / 2, lo);
    return p.height > plan.frame && inside > (p.height <= now ? Math.min(p.width * 0.15, (hi - lo) * 0.05) : Math.min(p.width * 0.35, (hi - lo) * 0.12));
  }).map((p) => p.height));
}
