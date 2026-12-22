// A character's locked colors: one exact color per body part, drawn the same in every picture.
// Entry: { part, hex, name }. part '' marks a color that is not tied to a body part.

export const CORE_PARTS = ['Hair', 'Eyes', 'Skin'];
export const PARTS = [...CORE_PARTS, 'Hair streaks', 'Left eye', 'Right eye', 'Eyebrows', 'Lips', 'Marks', 'Horns', 'Ears', 'Tail', 'Wings', 'Nails', 'Aura'];
const LABEL = { Hair: 'Hair color', Eyes: 'Eye color', Skin: 'Skin tone' };
export const partLabel = (p) => LABEL[p] || p || 'Other colors';
const TEXT_KEY = { Hair: 'hair', Eyes: 'eyes', Skin: 'skin' };

const HEX = {
  black: '#1c1a1e', raven: '#1c1a1e', ink: '#1f1e24', charcoal: '#36353a', slate: '#4a5058', grey: '#8a8d91', gray: '#8a8d91', ash: '#a9a7a3', silver: '#c3c8cf', white: '#f4f2ee', pearl: '#f0ebe3',
  platinum: '#e8dfc4', blond: '#e6cf8b', blonde: '#e6cf8b', golden: '#d9a93b', gold: '#d9a93b', yellow: '#efcf45', honey: '#c9923e', amber: '#d98e2b', orange: '#e8782a', ginger: '#c8622d', copper: '#b5623a', auburn: '#7d3324',
  red: '#c0282d', crimson: '#b3262c', scarlet: '#d2302a', maroon: '#6b1f2a', pink: '#f08fb0', rose: '#d9647f', magenta: '#c23a8c', purple: '#7b3f9c', violet: '#7f4cc0', lavender: '#b9a2dc', indigo: '#3b3a8c', navy: '#1f2a50',
  blue: '#3f78c8', azure: '#3f9fe0', cyan: '#3cc3dd', teal: '#1f8f8f', turquoise: '#3dbdb3', green: '#3f9a5a', emerald: '#1f9d63', jade: '#4fa883', olive: '#7a7a3c', hazel: '#8e7440', chestnut: '#6e3b24', chocolate: '#4c2d20', brown: '#6b4428', tan: '#c99a6b',
};
const SKIN = {
  porcelain: '#fbece2', pale: '#f8e4d8', ivory: '#f7e6d3', fair: '#f6dcc8', light: '#f2d2b8', peach: '#f2c6a5', olive: '#c8a27a', tan: '#c99a6b', tanned: '#c99a6b', bronze: '#a9714a', browned: '#b07a50',
  brown: '#8a5a3c', dark: '#5f3d2b', ebony: '#3f281e', ashen: '#cfc8c2',
};
const FAMILIES = [
  ['blond', 'blonde', 'golden', 'gold', 'yellow', 'platinum', 'flaxen', 'honey', 'sandy'], ['black', 'raven', 'ink', 'jet', 'charcoal', 'onyx'], ['grey', 'gray', 'silver', 'slate', 'ash', 'steel', 'charcoal'],
  ['white', 'pearl', 'snow', 'ivory'], ['red', 'crimson', 'scarlet', 'ruby', 'maroon'], ['orange', 'ginger', 'copper', 'auburn'], ['amber', 'golden', 'gold', 'honey', 'yellow'], ['pink', 'rose', 'magenta'],
  ['purple', 'violet', 'lavender', 'lilac', 'plum', 'indigo'], ['blue', 'navy', 'azure', 'sapphire', 'cobalt', 'cyan'], ['green', 'emerald', 'jade', 'olive'], ['teal', 'turquoise', 'aqua', 'cyan'],
  ['brown', 'chestnut', 'chocolate', 'hazel', 'auburn'], ['tan', 'tanned', 'bronze', 'browned'], ['fair', 'pale', 'light', 'porcelain', 'ivory', 'peach'],
];
const SHADE = /^(pale|light|dark|deep|bright|soft|warm|cool|icy?|mist|misty|dusty|muted|clear|vivid|rich|glowing|faded|sky|ocean|sea|storm|stormy|midnight|moss|forest|blood)$/;
// Clothes and insignia: never the color of a body part.
const WORN = /\b(vest|scarf|sash|obi|coat|cloak|cape|robes?|shirt|top|jacket|dress|skirt|trousers|pants|shorts|belt|boots?|shoes|gloves?|armou?r|uniform|kimono|yukata|haori|hakama|ribbon|band|headband|trim|thread|leather|metal|steel|cloth|fabric|clan|crest|emblem|accents?|pin|ties?|patch|liner|tight)\b/i;
const NAMED = [
  ['Hair streaks', /\b(hair[\s-]+)?(streaks?|highlights?)\b|\bhair[\s-]+(tips?|ends|roots)\b/i], ['Left eye', /\bleft[\s-]+(eye|iris)\b/i], ['Right eye', /\bright[\s-]+(eye|iris)\b/i],
  ['Eyebrows', /\b(eye)?brows?\b/i], ['Hair', /\b(hair|mane)(\s+colou?r)?\b/i], ['Eyes', /\b(eyes?|iris(es)?)(\s+colou?r)?\b/i], ['Skin', /\b(skin|complexion)(\s+(tone|colou?r))?\b/i],
  ['Lips', /\b(lips?|lipstick)\b/i], ['Horns', /\bhorns?\b/i], ['Wings', /\bwings?\b/i], ['Tail', /\btail\b/i], ['Ears', /\bears?\b/i], ['Nails', /\b(nails?|claws)\b/i], ['Marks', /\b(marks?|markings?|tattoos?|scars?|freckles)\b/i], ['Aura', /\b(aura|chakra)\b/i],
];

const words = (s) => String(s || '').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
export const families = (s) => { const w = words(s); return FAMILIES.flatMap((f, i) => (f.some((x) => w.includes(x)) ? [i] : [])); };
export const isShade = (w) => SHADE.test(w);
export const isColor = (w, part) => !!(HEX[w] || (part === 'Skin' && SKIN[w]) || FAMILIES.some((f) => f.includes(w)));
const known = (w) => SHADE.test(w) || FAMILIES.some((f) => f.includes(w));
// "Violet", "Pale Amber": a color, even when somebody is called Violet or Amber.
export const plainColor = (s) => { const w = words(s); return w.length > 0 && w.every((x) => known(x) || HEX[x]); };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const far = (a, b) => { const x = rgb(a), y = rgb(b), m = (x[0] + y[0]) / 2, [r, g, l] = x.map((v, i) => v - y[i]); return Math.sqrt((2 + m / 256) * r * r + 4 * g * g + (3 - m / 256) * l * l); };
export function hex6(h) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(String(h || '').trim());
  return m ? '#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase() : '';
}

// "Long platinum-blond hair" -> a starting swatch, or '' when no color is named.
export function hexFromWords(text, part) {
  const tables = part === 'Skin' ? [SKIN, HEX] : [HEX];
  for (const t of tables) { const w = words(text).find((x) => t[x]); if (w) return t[w]; }
  return '';
}
export const startHex = (d, part) => hexFromWords(d?.[TEXT_KEY[part]], part) || { Hair: '#6b4428', Eyes: '#3f78c8', Skin: '#f2d2b8' }[part] || '#d9a93b';

const closest = (hex, part) => Object.entries(part === 'Skin' ? SKIN : HEX).reduce((a, [w, h]) => { const n = far(hex, h); return n < a[1] ? [w, n] : a; }, ['', Infinity]);
// The name after a new color is picked: kept while it still fits, replaced when it now says another color.
export function rename(name, hex, part) {
  const [word, near] = closest(hex, part), was = hexFromWords(name, part), said = String(name || '').trim();
  if (said && (!was || far(was, hex) < near + 130)) return said;
  return word[0].toUpperCase() + word.slice(1);
}

export function partOf(v) {
  const s = String(v || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const own = PARTS.find((p) => p.toLowerCase() === s.toLowerCase());
  return own || NAMED.find(([, re]) => s.replace(re, '').trim() === '')?.[0] || s[0].toUpperCase() + s.slice(1);
}

// Every color gets a part, once. Older palettes only had names: "crimson hair" says its part itself,
// "Yamanaka Blond" is matched to the written hair, eyes and skin. What stays unclear keeps part ''.
export function assignParts(list, d = {}) {
  const taken = new Set();
  const out = list.map((c) => {
    if (c.part === undefined) return { ...c };
    let part = partOf(c.part);
    if (part && taken.has(part)) part = '';
    if (part) taken.add(part);
    return { ...c, part };
  });
  const give = (c, part, name = c.name) => { taken.add(part); c.part = part; c.name = name; };
  const open = () => out.filter((c) => c.part === undefined);
  for (const c of open()) {
    if (WORN.test(c.name)) continue;
    const hit = NAMED.find(([, re]) => re.test(c.name));
    if (!hit || taken.has(hit[0])) continue;
    const rest = c.name.replace(hit[1], '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s:,–—-]+|[\s:,–—-]+$/g, '');
    give(c, hit[0], rest);
  }
  for (const part of CORE_PARTS) {
    const said = families(d[TEXT_KEY[part]]);
    if (taken.has(part) || !said.length) continue;
    // Eyes and skin only take a plain color name: "Synod blue" is more likely a coat.
    const c = open().find((x) => !WORN.test(x.name) && families(x.name).some((i) => said.includes(i)) && (part === 'Hair' || words(x.name).every(known)));
    if (c) give(c, part);
  }
  // #888888 is what a color gets when no hex came with it.
  const rank = (p) => (p ? (PARTS.indexOf(p) + 1 || 90) : 99);
  return out.map((c) => {
    const part = c.part || '', hex = hex6(c.hex);
    return { part, hex: (hex === '#888888' ? '' : hex) || hexFromWords(c.name, part) || '#888888', name: c.name || '' };
  }).sort((a, b) => rank(a.part) - rank(b.part));
}

export const lockedOf = (d) => (d?.palette || []).filter((c) => c?.part && c.hex);
export const missingParts = (d) => CORE_PARTS.filter((p) => !lockedOf(d).some((c) => c.part === p || (p === 'Eyes' && /^(Left|Right) eye$/.test(c.part))));

// AI writers fill open parts and never touch a locked one.
export function fillColors(cur = [], next = []) {
  if (!cur.length) return next;
  const have = new Set(cur.map((c) => c.part).filter(Boolean));
  if (have.has('Left eye') || have.has('Right eye')) have.add('Eyes');
  const add = next.filter((c) => c.part && !have.has(c.part));
  // A loose color the writer has now placed on the body is not listed twice.
  return assignParts([...add, ...cur.filter((c) => c.part || !add.some((x) => x.hex === c.hex))]);
}
// A requested change replaces the parts it names; the other locks stay.
export function changeColors(cur = [], next = []) {
  const named = new Set(next.map((c) => c.part).filter(Boolean)), same = (c) => next.some((x) => x.hex === c.hex && (x.part || !c.part));
  return assignParts([...next, ...cur.filter((c) => (c.part ? !named.has(c.part) : !same(c)))]);
}

export const tone = (h) => { const [r, g, b] = rgb(h), l = (r * 0.3 + g * 0.59 + b * 0.11) / 255; return l > 0.88 ? 'white' : l > 0.65 ? 'light grey' : l > 0.4 ? 'mid grey' : l > 0.18 ? 'dark grey' : 'solid black'; };
// Prompt facts. mono: black and white art, where the locks become fixed tones.
export function colorFacts(d, { mono, form } = {}) {
  const say = (c) => [c.part.toLowerCase(), c.name, mono ? `(${tone(c.hex)})` : c.hex === '#888888' && c.name ? '' : c.hex].filter(Boolean).join(' ');
  const locked = lockedOf(d), loose = (d?.palette || []).filter((c) => c && !c.part && (c.name || c.hex)), out = [];
  if (locked.length) out.push([`${mono ? 'Locked tones' : 'Locked colors'} (exactly these in every picture${form ? `; only ${form} may change them` : ''})`, locked.map(say).join('; ')]);
  if (loose.length && !mono) out.push(['Accent colors', loose.map((c) => [c.name, c.hex === '#888888' && c.name ? '' : c.hex].filter(Boolean).join(' ')).join('; ')]);
  return out;
}
export const isMono = (style) => /black[\s-]*(and|&|n)[\s-]*white|\bb\s?&\s?w\b|monochrom|screen\s?ton|gr[ea]yscale|no colou?r/i.test(String(style || ''));

export const COLOR_SHAPE = `[{"part":"${PARTS.join('|')}","hex":"#rrggbb","name":"1-3 words"}] (always Hair, Eyes and Skin, matching the written hair, eyes and skin; other parts only if this character has them; body only, never clothes)`;
// The color that stands for a character in captions and cards.
export const signatureHex = (d) => { const l = (d?.palette || []).map((c) => (typeof c === 'string' ? { hex: c } : c)).filter((c) => hex6(c?.hex)); return (l.find((c) => c.part !== 'Skin') || l[0])?.hex; };
