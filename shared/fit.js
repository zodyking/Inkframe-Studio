// Keeps AI-written values to the length each field asks for (LEN in schema.js). The same words that tell
// the model the length are read here as the limit, so the two can't drift apart.
import { fieldsOf, lenOf } from './schema.js';
import { realHeight } from './height.js';

// Limits read from a length text such as "4-6 items, 1-2 words each".
export const limitsIn = (t) => ({ text: t, items: top(t, '(?:items?|lines)'), words: top(t, 'words?'), sentences: top(t, 'sentences?') });
const top = (text, unit) => { const m = text.match(new RegExp(`(under )?(\\d+)(?:-(\\d+))? (?:\\w+ )?${unit}`)); return m ? +(m[3] || m[2]) - (m[1] ? 1 : 0) : 0; };
export function limitOf(type, key, f) {
  return limitsIn(lenOf(type, key, f));
}

const wordsIn = (s) => String(s).trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
export const sentencesIn = (s) => String(s).trim().match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)(?=\s|$)|\S[^]*?(?:[.!?…]+["'”’)]*(?=\s)|$)/g)?.map((x) => x.trim()).filter(Boolean) || [];
const tooLong = (s, l) => (l.words ? wordsIn(s).length > l.words : l.sentences ? sentencesIn(s).length > l.sentences || wordsIn(s).length > l.sentences * 32 : false);

// Words that can't end a short answer: "loyal to" reads as cut off.
const LOOSE = /^(a|an|the|and|or|but|of|to|in|on|at|for|with|by|from|as|that|who|which|whose|when|while|if|than|into|over|his|her|their|its|is|are|was|be|not|very|so|any|every|until|because|about|out|up)$/i;
// Last resort when the model won't shorten: keep the first clause, then the first words.
export function clip(s, l) {
  let out = String(s ?? '').trim();
  if (!tooLong(out, l)) return out;
  if (l.sentences) {
    out = sentencesIn(out).slice(0, l.sentences).join(' ');
    return out;
  }
  const clause = out.split(/\s*(?:[;:(—–.!?…]|,| - )\s*/).filter(Boolean)[0] || out;
  let w = clause.split(/\s+/);
  while (w.length > 1 && /^(to|a|an|the|that|being|is|are)$/i.test(w[0])) w.shift();
  w[0] = w[0].replace(/^\p{Ll}/u, (c) => (/^\p{Lu}/u.test(out) ? c.toUpperCase() : c));
  w = w.slice(0, l.words);
  while (w.length > 1 && LOOSE.test(w.at(-1))) w.pop();
  return w.join(' ').replace(/[,;:]+$/, '');
}

const plain = (s) => (typeof s === 'string' ? s.trim() : '');
// Every string in a patch that has a length: [{ path, value, limit, quote }]. path: [key, index?, subkey?].
function strings(type, patch) {
  const out = [];
  for (const f of fieldsOf(type)) {
    const v = patch[f.k];
    if (v == null || f.manual) continue;
    if (f.t === 'text' || f.t === 'long') { if (plain(v)) out.push({ path: [f.k], value: v, limit: limitOf(type, f.k, f), quote: f.quote }); }
    else if (f.t === 'tags' && Array.isArray(v)) v.forEach((x, i) => plain(x) && out.push({ path: [f.k, i], value: x, limit: limitOf(type, f.k, f), quote: f.quote }));
    else if (f.t === 'list' && Array.isArray(v)) v.forEach((it, i) => f.of.forEach((s) => {
      if ((s.t === 'text' || s.t === 'long') && !s.manual && plain(it?.[s.k])) out.push({ path: [f.k, i, s.k], value: it[s.k], limit: limitOf(type, `${f.k}.${s.k}`, s), quote: s.quote });
    }));
  }
  return out;
}
const setAt = (o, [k, ...rest], v) => { if (!rest.length) { const c = Array.isArray(o) ? [...o] : { ...o }; c[k] = v; return c; } const c = Array.isArray(o) ? [...o] : { ...o }; c[k] = setAt(o[k], rest, v); return c; };

// Values longer than their field allows. Ones already on the record are the user's and are left alone,
// except short fields when tidy is on (the user reviews that draft before it is applied).
export function overlong(type, patch, cur = {}, { tidy } = {}) {
  // Prose the user wrote past the usual length sets its own limit, so expanding it never cuts it short.
  const roomy = (x) => {
    if (!x.limit.sentences) return x;
    const [k, i, sub] = x.path, old = sub ? (cur[k] || []).find?.((it) => it?.id && it.id === patch[k][i].id)?.[sub] : i == null ? cur[k] : '';
    const n = plain(old) ? sentencesIn(old).length : 0;
    return n >= x.limit.sentences ? { ...x, limit: { ...x.limit, sentences: n + 2 } } : x;
  };
  const kept = (x) => {
    const [k, i, sub] = x.path, old = cur[k];
    if (sub) return Array.isArray(old) && old.some((it) => it?.[sub] === x.value);
    const has = i == null ? old === x.value : Array.isArray(old) && old.includes(x.value);
    return has && !(tidy && x.limit.words);
  };
  return strings(type, patch).map(roomy).filter((x) => tooLong(x.value, x.limit) && !kept(x));
}

// shorter: { index in list: new text }. Anything still too long is clipped; lists of short picks are capped.
export function fitPatch(type, patch, cur = {}, { tidy, list = overlong(type, patch, cur, { tidy }), shorter = {} } = {}) {
  let out = { ...patch };
  list.forEach((x, n) => {
    const s = plain(shorter[n]);
    out = setAt(out, x.path, clip(s || x.value, x.limit));
  });
  for (const f of fieldsOf(type)) {
    if (f.t !== 'tags' || !Array.isArray(out[f.k])) continue;
    const { items } = limitOf(type, f.k, f), mine = tidy ? [] : cur[f.k] || [];
    const uniq = [...new Map(out[f.k].map((x) => [String(x).trim().toLowerCase(), x])).values()].filter(Boolean);
    out[f.k] = items ? uniq.slice(0, Math.max(items, mine.length)) : uniq;
  }
  // "Tall" is no height.
  if (type === 'character' && plain(out.height) && out.height !== cur.height) { const d = { ...cur, ...out }; out.height = realHeight(out.height, { age: d.age, gender: d.gender, seed: `${d.hair || ''}${d.concept || ''}` }); }
  return out;
}
