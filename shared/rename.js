// Renaming a character rewrites the name wherever it was typed: wiki text, scripts, panels, dialogue, story, titles.
// Plain search and replace, with care for first names, shared family names and names that are also ordinary words.
import { pronounce } from './pronounce.js';
import { plainColor } from './palette.js';
import { placeholder } from './profile.js';
import { approve, planSig, sig } from './director.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const low = (s) => s.toLowerCase();
export const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

// Never read as somebody's name on their own.
export const TITLES = new Set('the a an of and old young little big great dark black white red blue captain commander general lord lady king queen prince princess master mistress miss mister mr mrs ms dr doctor professor sir madam elder saint father mother brother sister uncle aunt grandpa grandma guard soldier knight ninja samurai warrior man woman boy girl kid child stranger villager student teacher merchant bandit thief boss chief leader number no'.split(' '));
// Names that are also everyday words: only changed where the sentence shows they are a name.
export const COMMON = new Set('will may mark hope faith grace joy rose lily daisy ivy violet iris ruby pearl amber jade dawn summer autumn winter april june august hunter archer mason cooper baker carter chase chance hunt grant frank jack bill rob pat sue drew art ray rich dick miles max ace ash sage sky star storm rain snow frost blaze flame blade shadow raven wolf fox bear hawk crow tiger dragon angel demon ghost king duke baron earl sun moon sea river lake forest stone rock steel iron silver gold crystal echo nova luna victor justice honor trinity destiny melody harmony penny robin jay wren dean dale glen cliff heath reed clay brook ford lance pierce skip buck gene guy major rusty sandy tide kite mine same dune ten gin sake tea hero zero sage one two here there more some time make take name home game gate made fame tame note tone bone cute mute rude nine yoke use hate date mate rate sane kin son sun fun run pan can man'.split(' '));

// (text) => text, or null when there is nothing sensible to replace.
// others: names of the other characters. places: names of clans, places and lore. texts: everything written, to spot ordinary words.
export function renamer(from, to, { others = [], places = [], texts = '' } = {}) {
  const f = words(from), t = words(to), old = f.join(' '), next = t.join(' ');
  if (old === next || placeholder(old) || placeholder(next)) return null;
  if (others.some((n) => low(words(n).join(' ')) === low(old))) return null; // two people share it: no telling them apart
  const has = (list, w) => list.some((x) => low(x) === low(w));
  const gone = f.filter((w) => !has(t, w)), added = t.filter((w) => !has(f, w));
  // "Goro" becoming "Goro Akabane": the text already names him correctly.
  if (f.length === 1 && !gone.length && t.length > 1) return null;

  const common = (w) => COMMON.has(low(w)) || new RegExp(`\\b(?:a|an|the|his|her|their|its|my|your|our|this|that|every|each)\\s+${esc(low(w))}(?![\\p{L}\\p{N}])`, 'u').test(texts);
  const rules = new Map(); // lower-case text to find -> { to, careful, lower }
  // Where only a first name was known, it stays a first name.
  const short = added.find((w) => !TITLES.has(low(w)));
  rules.set(low(old), {
    to: f.length === 1 && t.length > 1 ? (short && !TITLES.has(low(t[0])) ? short : next) : next,
    careful: f.length === 1 && common(old),
    lower: f.length > 1 ? !f.some((w) => TITLES.has(low(w)) || common(w)) : !common(old) && !!pronounce(old)?.sure,
  });
  if (f.length > 1 && added.length) {
    const pairs = gone.length === added.length ? gone.map((w, i) => [w, added[i]]) : [[gone[0], added[0]], [gone.at(-1), added.at(-1)]].filter(([w]) => w === f[0] || w === f.at(-1));
    const shared = new Set([...others, ...places.map((p) => p.replace(/[\p{L}]+['’]s?(?!\p{L})/gu, ''))].flatMap(words).map(low));
    for (const [w, n] of pairs) {
      if (!/^[\p{L}'’-]+$/u.test(w) || w.length < (CJK.test(w) ? 2 : 3) || TITLES.has(low(w)) || TITLES.has(low(n)) || shared.has(low(w)) || rules.has(low(w))) continue;
      rules.set(low(w), { to: n, careful: common(w), lower: !common(w) && !!pronounce(w)?.sure });
    }
  }
  // Longer names win, so "Goro Tanaka" is never half renamed, and the new name is left alone where it already stands.
  const keep = [...others, next].map((n) => low(words(n).join(' '))).filter((n) => n && !rules.has(n));
  const L = '\\p{L}\\p{N}';
  const find = [...new Set([...rules.keys(), ...keep])].sort((a, b) => b.length - a.length)
    .map((n) => `${CJK.test(n[0]) ? '' : `(?<![${L}])`}${words(n).map(esc).join('\\s+')}${CJK.test(n.at(-1)) ? '' : `(?![${L}])`}`).join('|');
  const re = new RegExp(`((?:(?<![${L}])\\p{L}-(?:\\p{L}-)*)?)(${find})`, 'giu');

  return (text) => text.replace(re, (all, stutter, hit, at) => {
    const rule = rules.get(low(words(hit).join(' ')));
    if (!rule) return all;
    const upper = hit.length > 1 && hit === hit.toUpperCase() && hit !== low(hit), lower = hit === low(hit) && hit !== hit.toUpperCase();
    if (lower && !rule.lower) return all;
    if (rule.careful && all.trim() !== text.trim()) {
      const before = text.slice(0, at), after = text.slice(at + all.length);
      if (upper || (!/^['’]s/.test(after) && (/(^|[.!?…:;\n"“”(*—–-])\s*$/.test(before) || /\b(a|an|the)\s+$/i.test(before)))) return all;
    }
    const out = upper ? rule.to.toUpperCase() : lower ? low(rule.to) : rule.to;
    // "G-Goro!" stutters on the new first letter.
    return (stutter && low(stutter[0]) === low(hit[0]) ? stutter.replace(/\p{L}/gu, (c) => (c === low(c) ? low(out[0]) : out[0])) : stutter) + out;
  });
}

// Settings and links, not prose.
const FIXED = new Set(['id', 'asset', 'hex', 'part', 'kind', 'type', 'role', 'status', 'event', 'gender', 'category', 'slot', 'is', 'shot', 'angle', 'move', 'format', 'layout', 'transition', 'style', 'font', 'position', 'voiceId', 'voiceProvider', 'provider', 'model', 'sayAuto', 'stages', 'parent']);

// Fields that may hold nothing but a color.
const LOOKS = new Set(['hair', 'eyes', 'skin']);

// Rewrites every piece of text inside a value; the same value comes back when nothing changed.
export function renameIn(v, fn, skip) {
  if (typeof v === 'string') return fn(v);
  if (Array.isArray(v)) { let hit = false; const out = v.map((x) => { const n = renameIn(x, fn); if (n !== x) hit = true; return n; }); return hit ? out : v; }
  if (!v || typeof v !== 'object') return v;
  let out = v;
  for (const [k, x] of Object.entries(v)) {
    if (FIXED.has(k) || skip?.has(k)) continue;
    if (typeof x === 'string' && (LOOKS.has(k) || (k === 'name' && v.hex)) && plainColor(x)) continue;
    const n = renameIn(x, fn);
    if (n !== x) { if (out === v) out = { ...v }; out[k] = n; }
  }
  return out;
}

// Their own page keeps the names they go by and how their name is said.
const OWN = new Set(['aliases', 'pronunciation']);
export const renameOwn = (data, fn) => renameIn(data, fn, OWN);

// A chapter or episode keeps its approvals: a new name is not a rewrite.
export function renameUnit(e, fn) {
  const data = renameIn(e.data, fn), st = data.stages;
  if (data === e.data || !st) return data;
  const next = { ...e, data }, stages = { ...st };
  const scenes = (x) => sig(x.data.script?.scenes || []);
  for (const id of ['script', 'board']) if (st[id]?.approved && st[id].sig === approve(e, id)[id].sig) stages[id] = { ...st[id], sig: approve(next, id)[id].sig };
  if (st.script?.from && st.script.from === planSig(e)) stages.script = { ...stages.script, from: planSig(next) };
  if (st.board?.from && st.board.from === scenes(e)) stages.board = { ...stages.board, from: scenes(next) };
  return { ...data, stages };
}
