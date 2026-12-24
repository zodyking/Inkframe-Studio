// Heights: read from whatever was typed, always written in both units, "165 cm (5'5")".
const num = (s) => parseFloat(s);
const N = '(\\d+(?:\\.\\d+)?)';
const CM = new RegExp(`${N}(?:\\s*(?:-|–|—|to)\\s*${N})?\\s*(?:cms?|centimet(?:er|re)s?)\\b`);
const FEET = new RegExp(`${N}[\\s-]*(?:'|feet|foot|ft\\b)[.,]?[\\s-]*(?:and\\s*)?(?:(\\d+(?:\\.\\d+)?)(?!\\s*(?:lb|kg|pound|m\\b|\\d)))?`);
const INCHES = new RegExp(`${N}[\\s-]*(?:"|inch(?:es)?\\b|in\\b)`);
const METERS = new RegExp(`${N}(?:\\s*(?:-|–|—|to)\\s*${N})?\\s*(?:m|met(?:er|re)s?)(?![a-z])\\s*(\\d{2})?\\b`);
const mid = (a, b) => (b ? (num(a) + num(b)) / 2 : num(a));

const norm = (text) => String(text ?? '').toLowerCase().replace(/[’‘′`]/g, "'").replace(/[“”″]|''/g, '"').replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2');
const RELATIVE = /\b(taller|shorter|than)\b/; // relative to someone else

// Centimeters from a typed height ("178 cm", "1.78 m", 5'10", "6 ft"), or null when it holds no usable number.
export function heightCm(text) {
  const s = norm(text);
  if (RELATIVE.test(s)) return null;
  let m, cm = null;
  if ((m = s.match(CM))) cm = mid(m[1], m[2]);
  else if ((m = s.match(FEET))) cm = num(m[1]) * 30.48 + (m[2] && num(m[2]) < 12 ? num(m[2]) * 2.54 : 0);
  else if ((m = s.match(METERS))) cm = mid(m[1], m[2]) * 100 + (m[3] && !m[1].includes('.') ? num(m[3]) : 0);
  else if ((m = s.match(INCHES))) cm = num(m[1]) * 2.54;
  else if ((m = s.match(new RegExp(`^\\D*${N}\\D*$`)))) { const n = num(m[1]); cm = n < 3 ? n * 100 : n < 9 ? n * 30.48 : n >= 40 ? n : null; }
  return cm > 0 ? cm : null;
}

const feet = (cm) => { const n = Math.round(cm / 2.54); return `${Math.floor(n / 12)}'${n % 12}"`; };
const both = (cm) => `${Math.round(cm)} cm (${feet(cm)})`;
const RANGE = new RegExp(`${N}\\s*(?:-|–|—|to)\\s*${N}\\s*(cms?|centimet(?:er|re)s?|m|met(?:er|re)s?)(?![a-z])`);
const UNITS = /\d|\.|'|"|\b(?:cms?|centimet(?:er|re)s?|m|met(?:er|re)s?|ft|feet|foot|in|inch(?:es)?|and|tall)\b|[\s(),/~≈=-]/g;

// The same height in both units. Words around it are kept; text without a height comes back as it was.
export function heightText(text) {
  const raw = String(text ?? ''), s = norm(raw), cm = heightCm(raw);
  if (!cm) return raw;
  const hasCm = CM.test(s), hasFeet = FEET.test(s);
  const range = s.match(RANGE), k = range && /^m/.test(range[3]) ? 100 : 1;
  const out = range ? `${Math.round(num(range[1]) * k)}-${Math.round(num(range[2]) * k)} cm (${feet(num(range[1]) * k)}-${feet(num(range[2]) * k)})` : both(cm);
  const lead = raw.match(/^\s*(about|around|roughly|approximately|approx\.?|over|under|nearly|almost)\s+/i)?.[0].trim() || '';
  if (!norm(raw.slice(lead.length)).replace(/(\d)(?=[a-z])|([a-z])(?=\d)/g, '$& ').replace(UNITS, '')) return (lead ? `${lead} ` : '') + out;
  if (hasCm && hasFeet) return raw;
  // More than a height ("178 cm, 190 cm in armor"): put the other unit after the first one.
  const m = hasCm ? s.match(CM) : hasFeet ? s.match(FEET) : s.match(METERS) || s.match(INCHES);
  if (!m || s.length !== raw.length) return raw;
  const end = m.index + m[0].trimEnd().length;
  return `${raw.slice(0, m.index)}${out}${raw.slice(end).replace(/^"/, '')}`;
}

// ---------- A number where only a word came back ----------
export const yearsOf = (age) => { const m = /\d+/.exec(String(age ?? '')); return m ? +m[0] : null; };
const GROWN = { Male: 176, Female: 163 }, GROWING = [[0, 50], [1, 75], [2, 87], [4, 102], [6, 116], [8, 128], [10, 139], [12, 151], [14, 163], [16, 171], [18, 176]];
const SIZES = [[/\b(gigantic|giant|colossal|towering|huge|enormous)\b/, 26], [/\b(very|extremely|unusually|remarkably) tall\b/, 20], [/\btall(ish)?\b|\blanky\b/, 10], [/\b(tiny|minuscule|very short|diminutive)\b/, -20], [/\b(short|small|petite|little)\b/, -11]];
// Always a height that can be measured: what was written when it holds one, else one that fits the words, the age and
// the gender. seed keeps two tall people from being exactly the same height, and gives the same person the same one.
export function realHeight(text, { age, gender, seed = '' } = {}) {
  if (heightCm(text)) return heightText(text);
  const s = norm(text), years = yearsOf(age), grown = GROWN[gender] || 170, up = GROWING.findIndex(([y]) => y > (years ?? 99));
  const base = up < 1 ? grown : (() => { const [a, x] = GROWING[up - 1], [b, y] = GROWING[up]; return (x + (y - x) * (years - a) / (b - a)) * (years < 11 ? 1 : 1 + (grown / 176 - 1) * (years - 10) / 8); })();
  const size = SIZES.find(([re]) => re.test(s))?.[1] || (/\btaller\b/.test(s) ? 8 : /\bshorter\b/.test(s) ? -8 : 0);
  let n = 7; for (const c of String(seed)) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return both(base * (1 + size / 176) + (n % 7) - 3);
}
