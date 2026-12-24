// How English words sound, American and British. The dictionary is Misaki's, by hexgrad (Apache 2.0).
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { accented } from '../../shared/accents.js';

let words;
const load = () => (words ||= new Map(gunzipSync(readFileSync(new URL('../data/words.txt.gz', import.meta.url))).toString().split('\n').map((l) => { const [w, us, gb] = l.split(' '); return [w, [us, gb || us]]; })));
const LITTLE = { a: 'ɐ', an: 'ɐn', the: 'ðə', to: 'tə', of: 'əv', and: 'ənd', for: ['fəɹ', 'fə'], from: 'fɹəm', at: 'ət', as: 'əz', was: ['wəz', 'wəz'], but: 'bʌt', that: ['ðæt', 'ðat'] };
// Endings the dictionary leaves out: towers, burned, burning, Akira's.
function ending(w, i) {
  const at = (s) => { const x = words.get(s)?.[i]; return x || ''; }, soft = (s) => /[ptkfθ]$/.test(s), hiss = (s) => /[szʃʒʧʤ]$/.test(s);
  const s = w.match(/^(.+?)('s|s)$/); if (s) { const b = at(s[1]) || (s[1].endsWith('e') ? at(s[1].slice(0, -1)) : ''); if (b) return b + (hiss(b) ? 'ɪz' : soft(b) ? 's' : 'z'); }
  const d = w.match(/^(.+)ed$/); if (d) { const b = at(d[1]) || at(`${d[1]}e`) || at(d[1].slice(0, -1)); if (b) return b + (/[td]$/.test(b) ? 'ɪd' : soft(b) || /[sʃʧ]$/.test(b) ? 't' : 'd'); }
  const g = w.match(/^(.+)ing$/); if (g) { const b = at(g[1]) || at(`${g[1]}e`) || at(g[1].slice(0, -1)); if (b) return `${b}ɪŋ`; }
  return '';
}
export function soundsOf(w) {
  load(); const l = LITTLE[w]; if (l) return Array.isArray(l) ? l : [l, l];
  const x = words.get(w), us = x?.[0] || ending(w, 0), gb = (x?.[1] !== x?.[0] || x?.[0] ? x?.[1] : '') || ending(w, 1);
  return us || gb ? [us || gb, gb || us] : null;
}
export const inAccent = (text, name, strength) => accented(text, name, soundsOf, strength);
