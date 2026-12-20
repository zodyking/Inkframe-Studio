// Name pronunciation from spelling. Romanized Japanese is read exactly (mora by mora);
// anything else gets a best-effort English reading flagged as unsure so the app can ask AI.
// pronounce('Goro Akabane') -> { text: 'goh-roh ah-kah-bah-neh', ipa: 'ɡoɾo akabane', sure: true }

const LONG = { ā: 'a', â: 'a', ī: 'i', î: 'i', ū: 'u', û: 'u', ē: 'e', ê: 'e', ō: 'o', ô: 'o' };
const ONSETS = ['sh', 'ch', 'ts', 'ky', 'gy', 'ny', 'hy', 'by', 'py', 'my', 'ry', 'j', 'f', 'k', 'g', 's', 'z', 't', 'd', 'n', 'h', 'b', 'p', 'm', 'y', 'r', 'w'];
const VOW = 'aiueo';
const SAY_V = { a: 'ah', i: 'ee', u: 'oo', e: 'eh', o: 'oh' };
const SAY_CLOSED = { a: 'ah', i: 'i', u: 'oo', e: 'e', o: 'o' };
const IPA_V = { a: 'a', i: 'i', u: 'ɯ', e: 'e', o: 'o' };
const IPA_C = { sh: 'ɕ', ch: 'tɕ', ts: 'ts', j: 'dʑ', f: 'ɸ', g: 'ɡ', y: 'j', r: 'ɾ', ky: 'kʲ', gy: 'ɡʲ', ny: 'ɲ', hy: 'ç', by: 'bʲ', py: 'pʲ', my: 'mʲ', ry: 'ɾʲ' };
const ipaC = (c, v) => (c === 'h' && v === 'i' ? 'ç' : c === 'h' && v === 'u' ? 'ɸ' : c === 's' && v === 'i' ? 'ɕ' : c === 'z' && v === 'i' ? 'dʑ' : c === 't' && v === 'u' ? 'ts' : IPA_C[c] ?? c);

// Split one lowercase word into morae: { c: onset, v: vowel, long } | { n: 1 } | { q: consonant }.
function morae(w) {
  const out = [];
  let i = 0;
  while (i < w.length) {
    const ch = w[i];
    if (LONG[ch]) { out.push({ c: '', v: LONG[ch], long: 1 }); i++; continue; }
    if (VOW.includes(ch)) { out.push({ c: '', v: ch }); i++; continue; }
    if (ch === "'" || ch === '’') { i++; continue; }
    if (ch === 'n' && !isV(w[i + 1]) && w[i + 1] !== 'y') { out.push({ n: 1 }); i++; continue; }
    if (ch === 'm' && 'bpm'.includes(w[i + 1] || '-')) { out.push({ n: 1 }); i++; continue; }
    if (ch === w[i + 1] && ch !== 'n' || ch === 't' && w[i + 1] === 'c' && w[i + 2] === 'h' || ch === 's' && w[i + 1] === 's' ) { out.push({ q: ch }); i++; continue; }
    const c = ONSETS.find((o) => w.startsWith(o, i) && isV(w[i + o.length]));
    if (!c) return null;
    const v = w[i + c.length];
    if (c === 'y' && 'ie'.includes(v) || c === 'w' && 'iue'.includes(v)) return null;
    out.push({ c, v: LONG[v] || v, long: LONG[v] ? 1 : 0 });
    i += c.length + 1;
  }
  return out;
}
const isV = (ch) => !!ch && (VOW.includes(ch) || !!LONG[ch]);

// Fold vowel pairs that read as one sound (ou, oo, ei, ai, ii, uu, aa) into the syllable before.
function syllables(m) {
  const out = [];
  for (const x of m) {
    const p = out[out.length - 1];
    if (x.v && !x.c && p?.v && !p.long && !p.diph) {
      if (x.v === p.v || p.v === 'o' && x.v === 'u') { p.long = 1; continue; }
      if (p.v === 'e' && x.v === 'i') { p.diph = 'ay'; p.long = 1; continue; }
      if (p.v === 'a' && x.v === 'i') { p.diph = 'eye'; p.ipa = 'ai'; continue; }
    }
    if (x.n || x.q) { if (p && !p.coda) { p.coda = x; continue; } if (x.n && !p) { out.push({ c: '', v: '', coda: x }); continue; } }
    out.push({ ...x });
  }
  return out;
}

const japaneseLike = (w) => !(/^[^aeiou]*[aiou][^aeiou]e$/.test(w) && w.length === 4);

function readJapanese(word) {
  const w = word.normalize('NFC').toLowerCase();
  if (!/^[a-zāâīîūûēêōô'’]+$/.test(w) || !japaneseLike(w)) return null;
  const m = morae(w);
  if (!m || !m.some((x) => x.v)) return null;
  const syl = syllables(m);
  const next = (i) => syl[i + 1]?.c || '';
  const say = syl.map((s, i) => {
    let t = s.diph ? (s.c ? s.c + (s.diph === 'eye' ? 'ye' : s.diph) : s.diph) : s.c + (s.v ? (s.coda && !s.long ? SAY_CLOSED : SAY_V)[s.v] : '');
    if (s.c === 'y' && s.diph === 'eye') t = 'yai';
    if (s.coda?.n) t += 'n';
    if (s.coda?.q) t += next(i)[0] === 'c' ? 't' : next(i)[0] || s.coda.q;
    return t;
  }).join('-');
  const ipa = syl.map((s, i) => {
    let t = s.c ? ipaC(s.c, s.v) : '';
    t += s.ipa || (s.v ? IPA_V[s.v] : '') + (s.long ? 'ː' : '');
    if (s.coda?.n) { const c = next(i)[0]; t += !c ? 'ɴ' : 'pbm'.includes(c) ? 'm' : 'kg'.includes(c) ? 'ŋ' : 'n'; }
    if (s.coda?.q) { const n = syl[i + 1]; t += n ? ipaC(n.c, n.v)[0] : ''; }
    return t;
  }).join('');
  return { say, ipa };
}

// English-style fallback: rough syllables, stress on the first of two or the third from last.
const EN_V = [['eau', 'oh'], ['augh', 'aw'], ['ough', 'oh'], ['ai', 'ay'], ['ay', 'ay'], ['ee', 'ee'], ['ea', 'ee'], ['oo', 'oo'], ['ou', 'ow'], ['ow', 'oh'], ['oi', 'oy'], ['oy', 'oy'], ['au', 'aw'], ['aw', 'aw'], ['ie', 'ee'], ['ei', 'ay'], ['ey', 'ay'], ['oa', 'oh'], ['ue', 'oo'], ['ew', 'oo']];
const EN_C = [['tch', 'ch'], ['sch', 'sk'], ['ch', 'ch'], ['sh', 'sh'], ['th', 'th'], ['ph', 'f'], ['ck', 'k'], ['qu', 'kw'], ['wh', 'w'], ['gh', ''], ['x', 'ks'], ['j', 'j']];
const LONG_EN = { a: 'ay', e: 'ee', i: 'eye', o: 'oh', u: 'oo', y: 'eye' };
const SHORT_EN = { a: 'a', e: 'eh', i: 'ih', o: 'o', u: 'uh', y: 'ih' };
const WEAK_EN = { a: 'uh', e: 'ih', i: 'ih', o: 'uh', u: 'uh', y: 'ee' };

function readEnglish(word) {
  let w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return null;
  const magic = /[^aeiouy][aeiouy]?[^aeiouy]e$/.test(w) && /[aeiouy]/.test(w.slice(0, -2)) && !/le$/.test(w);
  if (magic || (/[^aeiou]e$/.test(w) && w.length > 3 && !/le$/.test(w))) w = w.slice(0, -1);
  const units = [];
  for (let i = 0; i < w.length;) {
    const c = w[i], n = w[i + 1];
    const vd = EN_V.find(([g]) => w.startsWith(g, i));
    if (vd) { units.push({ v: vd[1], fixed: 1 }); i += vd[0].length; continue; }
    if ('aeiou'.includes(c) || c === 'y' && i > 0 && !'aeiou'.includes(n || '')) { units.push({ v: c }); i++; continue; }
    const cd = EN_C.find(([g]) => w.startsWith(g, i));
    if (cd) { if (cd[1]) units.push({ c: cd[1] }); i += cd[0].length; continue; }
    if (c === n) { i++; continue; }
    units.push({ c: c === 'c' ? ('eiy'.includes(n || '') ? 's' : 'k') : c === 'g' && 'eiy'.includes(n || '') && i === w.length - 2 ? 'j' : c });
    i++;
  }
  const nuc = units.map((u, i) => (u.v ? i : -1)).filter((i) => i >= 0);
  if (!nuc.length) return null;
  const stress = nuc.length === 1 ? 0 : nuc.length === 2 ? 0 : nuc.length - 3;
  const syl = nuc.map(() => ({ on: '', v: null, coda: '' }));
  let k = 0;
  units.forEach((u, i) => {
    if (u.v) { syl[k].v = u; k++; return; }
    if (k === 0) { syl[0].on += u.c; return; }
    if (k === nuc.length) { syl[k - 1].coda += u.c; return; }
    const gap = units.slice(nuc[k - 1] + 1, nuc[k]).length, pos = i - nuc[k - 1] - 1;
    const closeStressed = gap === 1 && k - 1 === stress && nuc.length > 2;
    if (pos < gap - 1 || closeStressed) syl[k - 1].coda += u.c; else syl[k].on += u.c;
  });
  const say = syl.map((s, i) => {
    const u = s.v, open = !s.coda;
    const v = u.fixed ? u.v : i === stress ? (open || (magic && i === syl.length - 1) ? LONG_EN[u.v] : SHORT_EN[u.v]) : open && i === syl.length - 1 && 'iy'.includes(u.v) ? 'ee' : open && i === syl.length - 1 && u.v === 'o' ? 'oh' : WEAK_EN[u.v];
    const t = magic && i === syl.length - 1 && !u.fixed ? s.on + u.v + s.coda + 'e' : s.on + v + s.coda;
    return i === stress && syl.length > 1 ? t.toUpperCase() : t;
  }).join('-');
  return { say };
}

export function pronounce(name) {
  const words = String(name || '').trim().split(/[\s\-–]+/).filter(Boolean);
  if (!words.length) return null;
  const parts = words.map((w) => readJapanese(w) || { ...readEnglish(w), guess: 1 });
  if (parts.some((p) => !p.say)) return null;
  const sure = parts.every((p) => !p.guess);
  return { text: parts.map((p) => p.say).join(' '), ipa: sure ? parts.map((p) => p.ipa).join(' ') : '', sure };
}
