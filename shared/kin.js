// Traits a clan, nation or other group fixes for its members: data.sharedTraits = [{ id, name, colors, detail }].
// name is a body part ("Hair") or any feature ("Fangs"). colors are the ones allowed, one of which each member has.
// A member's own locked color wins over the group's, and data.traitsOff = [traitId] marks exceptions
// (someone who married in). A part ruled by several groups follows the nearest one.
import { groupsOf } from './uniforms.js';
import { yearsOf } from './height.js';
import { families, far, hex6, hexFromWords, isColor, isShade, lockedOf, partOf, tone } from './palette.js';

const TEXT_KEY = { Hair: 'hair', Eyes: 'eyes', Skin: 'skin' };
const NEAR = 60; // the same color, give or take
const arr = (v) => (Array.isArray(v) ? v : []);

export const cleanTraits = (list) => arr(list).map((t) => {
  const part = partOf(t?.name);
  const colors = arr(t?.colors).map((c) => { const hex = hex6(c?.hex); return { name: String(c?.name || '').trim(), hex: (hex === '#888888' && c?.name ? '' : hex) || hexFromWords(c?.name, part) || hex }; }).filter((c) => c.hex);
  return { id: t?.id, part, colors, detail: String(t?.detail || '').trim().replace(/[.;,\s]+$/, '') };
}).filter((t) => t.part && (t.colors.length || t.detail));

// Everything a character's groups fix for them, exceptions marked off: [{ id, part, colors, detail, from, off }]
export function allTraits(ch, g) {
  const out = [], taken = new Set(), off = new Set(arr(ch?.data?.traitsOff));
  for (const { e } of groupsOf(ch, g)) for (const t of cleanTraits(e.data?.sharedTraits)) {
    const x = { ...t, from: e, off: off.has(t.id) };
    if (!x.off) { if (taken.has(t.part)) continue; taken.add(t.part); }
    out.push(x);
  }
  return out;
}
export const traitsFor = (ch, g) => allTraits(ch, g).filter((t) => !t.off);

const fits = (c, t) => t.colors.some((x) => far(x.hex, c.hex) < NEAR || (x.name && x.name.toLowerCase() === String(c.name || '').toLowerCase()));
const says = (text, t) => { const f = families(text); return !f.length || t.colors.some((x) => families(x.name).some((i) => f.includes(i)) || far(x.hex, hexFromWords(text, t.part) || x.hex) < 150); };
// What life does to a body outranks what a clan passes on: hair goes gray with age or is shaved off, an eye goes blind.
const GRAY = /\b(gr[ae]y(ing|ed)?|white|silver(ed|y)?|salt[\s-]and[\s-]pepper|snowy?)\b/i, OLD_AGE = 45;
export const isOld = (age) => { const n = yearsOf(age); return n === null || n < 10 ? /\b(old|elderly|elder|aged|senior|ancient|forties|fifties|sixties|seventies|eighties|nineties)\b/i.test(String(age || '')) : n >= OLD_AGE; };
const isGray = (hex) => { const x = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return Math.min(...x) > 110 && Math.max(...x) - Math.min(...x) < 34; };
function byLife(d, t) {
  const c = lockOf(d, t.part), text = String(d?.[TEXT_KEY[t.part]] || '');
  if (t.part === 'Hair') return /\b(bald|hairless|shaved head)\b/i.test(text) || (isOld(d?.age) && (c ? GRAY.test(c.name) || isGray(c.hex) : GRAY.test(text)));
  return t.part === 'Eyes' && /\b(blind(ed)?|milky|clouded|glass eyes?|eyeless)\b/i.test(text);
}
const lockOf = (d, part) => lockedOf(d).find((c) => c.part === part) || (part === 'Eyes' && lockedOf(d).find((c) => /^(Left|Right) eye$/.test(c.part)));

// 'ok' | 'open' (no color of their own yet) | 'differs'
export function traitState(d, t) {
  if (!t.colors.length || byLife(d, t)) return 'ok';
  const c = lockOf(d, t.part);
  if (c) return fits(c, t) ? 'ok' : 'differs';
  return says(d?.[TEXT_KEY[t.part]], t) ? 'open' : 'differs';
}

// Which allowed color a member has: the one their description or old color is closest to, else always the same one for them.
function pick(t, d, id) {
  if (t.colors.length < 2) return t.colors[0];
  const text = String(d?.[TEXT_KEY[t.part]] || '').toLowerCase(), cur = lockOf(d, t.part);
  const named = t.colors.find((c) => c.name && text.includes(c.name.toLowerCase())) || (families(text).length && t.colors.find((c) => families(c.name).some((i) => families(text).includes(i))));
  if (named) return named;
  if (cur) return t.colors.reduce((a, c) => (far(c.hex, cur.hex) < far(a.hex, cur.hex) ? c : a));
  let n = 7; for (const ch of String(id)) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return t.colors[(n >>> 3) % t.colors.length];
}

const word = (c, t) => [t.part.toLowerCase(), c.name, c.hex].filter(Boolean).join(' ');
// Prompt facts: what the group adds to a member's look beyond their own locked colors.
export function traitFacts(ch, g, { mono } = {}) {
  const by = new Map();
  for (const t of traitsFor(ch, g)) {
    const c = traitState(ch.data, t) === 'open' && pick(t, ch.data, ch.id);
    const say = [c && (mono ? `${t.part.toLowerCase()} ${c.name} (${tone(c.hex)})` : word(c, t)), t.detail && (c ? t.detail : `${t.part.toLowerCase()} ${t.detail}`)].filter(Boolean).join(', ');
    if (say) by.set(t.from.name, [...(by.get(t.from.name) || []), say]);
  }
  return [...by].map(([name, list]) => [`Shared by all of ${name}`, list.join('; ')]);
}

// For writers: what a new member's look has to include.
export function traitRule(ch, g, who = ch.name) {
  const list = traitsFor(ch, g).filter((t) => traitState(ch.data, t) !== 'differs');
  if (!list.length) return '';
  const names = [...new Set(list.map((t) => t.from.name))].join(' and ');
  return `Everyone in ${names} shares these traits, and ${who} must have them: ${list.map((t) => `${t.part}: ${[t.colors.map((c) => [c.name, c.hex].filter(Boolean).join(' ')).join(' or '), t.detail, t.part === 'Hair' && isOld(ch.data?.age) && 'or gone gray or white, which fits this age'].filter(Boolean).join(', ')}`).join('; ')}. Write the appearance and the locked colors to match, using exactly these colors. Vary only what is not listed.`;
}

// Swap the color words in a description: "long red hair" -> "long blond hair".
function recolor(text, name, part) {
  const at = [...String(text).matchAll(/\p{L}+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length, w: m[0].toLowerCase() }));
  const color = (x) => isColor(x.w, part);
  for (let i = 0; i < at.length; i++) {
    let j = i, last = -1;
    for (; j < at.length && (color(at[j]) || isShade(at[j].w)) && (j === i || /^[\s-]+$/.test(text.slice(at[j - 1].to, at[j].from))); j++) if (color(at[j])) last = j;
    if (last >= 0) return text.slice(0, at[i].from) + (at[i].from ? name.toLowerCase() : name) + text.slice(at[last].to);
  }
  return text;
}

// Data with the group's colors locked in. keep: parts and fields to leave alone, as the user set them.
export function withTraits(ch, g, { keep = new Set(), only } = {}) {
  const d = { ...ch.data };
  for (const t of traitsFor(ch, g)) {
    if (!t.colors.length || (only && t.id !== only) || keep.has(t.part)) continue;
    const state = traitState(d, t); if (state === 'ok') continue;
    const c = pick(t, d, ch.id), k = TEXT_KEY[t.part];
    d.palette = [{ part: t.part, hex: c.hex, name: c.name }, ...arr(d.palette).filter((x) => x.part !== t.part && !(t.part === 'Eyes' && /^(Left|Right) eye$/.test(x.part)))];
    if (k && d[k] && !keep.has(k) && c.name && !says(d[k], { ...t, colors: [c] })) d[k] = recolor(d[k], c.name, t.part);
  }
  return d;
}

// The same in running text: "a red-haired girl with green eyes" follows the colors d has locked by now. Only a color
// right before the hair, eyes or skin counts, so a black coat stays black.
const NOUN = { Hair: /^(hair|haired|mane|ponytail|braids?|bun|curls|locks)$/, Eyes: /^(eyes?|eyed|irises|gaze)$/, Skin: /^(skin|skinned|complexion)$/ };
const STOP = /^(and|or|with|in|of|over|under|on|above|below|from|to|at|by|one|both|her|his|their|the|an?)$/;
// any: every color the clan allows is fine, not only the one this member has.
export function proseFit(text, ch, g, any) {
  let out = String(text || '');
  for (const t of traitsFor(ch, g)) {
    const re = NOUN[t.part], c = t.colors.length && lockOf(ch.data, t.part); if (!re || !c?.name || byLife(ch.data, t)) continue;
    const at = [...out.matchAll(/\p{L}+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length, w: m[0].toLowerCase() }));
    for (let i = at.length - 1; i > 0; i--) {
      if (!re.test(at[i].w)) continue;
      let from = i; while (from > 0 && i - from < 4 && /^[\s-]+$/.test(out.slice(at[from - 1].to, at[from].from)) && !STOP.test(at[from - 1].w) && !Object.values(NOUN).some((n) => n.test(at[from - 1].w))) from--;
      const part = out.slice(at[from].from, at[i].from); if (from === i || says(part, any ? t : { ...t, colors: [c] })) continue;
      out = out.slice(0, at[from].from) + recolor(part, at[from].from ? c.name.toLowerCase() : c.name, t.part) + out.slice(at[i].from);
    }
  }
  return out;
}
