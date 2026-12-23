// Reading a page aloud: text into short pieces, so the first words are heard while the rest is still being made,
// and the voice that can keep up with a listener on this PC.
import { ENGINES, LANGS, cleanVoice, narratorVoice, pitchAt, quickRequest, request, speakable, traitsOf } from './voices.js';
import { VOICES } from './narrator.js';

const FIRST = 90, MOST = 230; // letters in the opening piece and in the ones after it
const END = /[.!?…]+["'”’)\]]*(?=\s|$)|[。！？]+[」』”）]*/g, SOFT = /[,;:](?=\s)|\s[–—-](?=\s)|[、，；：]/g;
const SHORT = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|vs|No|Ch|Ep|Vol|e\.g|i\.e|INT|EXT|[A-Z])\.$/;
const cuts = (s, re) => [...s.matchAll(re)].map((m) => m.index + m[0].length);

// Where to cut a text of one paragraph: [[from, to]], covering every word. most: letters allowed in the first piece.
export function split(text, first = MOST) {
  const s = String(text ?? ''), out = []; let from = 0, room = first;
  const ends = cuts(s, END).filter((i) => !SHORT.test(s.slice(0, i))), soft = cuts(s, SOFT);
  const add = (to) => { if (/[\p{L}\p{N}]/u.test(s.slice(from, to))) { out.push([from, to]); room = MOST; } else if (out.length) out.at(-1)[1] = to; from = to; };
  while (from < s.length) {
    while (/\s/.test(s[from])) from++;
    if (from >= s.length) break;
    if (s.length - from <= room && (room === MOST || !ends.some((i) => i > from && i < s.length))) { add(s.length); break; }
    // As many whole sentences as fit, or one if the listener is waiting for the first words.
    const fit = ends.filter((i) => i > from && i - from <= room), at = room < MOST ? fit[0] : fit.at(-1);
    const half = at || soft.filter((i) => i > from + 20 && i - from <= room).at(-1), space = half || s.lastIndexOf(' ', from + room);
    add(space > from ? space : Math.min(s.length, from + room));
  }
  return out.map(([a, b]) => { while (b > a && /\s/.test(s[b - 1])) b--; return [a, b]; });
}

// What is written into what is said.
export const say = (s) => String(s ?? '').replace(/\s+/g, ' ')
  .replace(/\bINT\.?\s*\/\s*EXT\b\.?/g, 'Interior and exterior,').replace(/\bINT\./g, 'Interior,').replace(/\bEXT\./g, 'Exterior,')
  .replace(/\b(Ch|Ep|Vol)\.\s*(?=\d)/gi, (m, w) => ({ ch: 'Chapter ', ep: 'Episode ', vol: 'Volume ' }[w.toLowerCase()]))
  .replace(/\s*[·•|]\s*/g, ', ').replace(/\s*[—–]\s*/g, ', ').replace(/[*_~#<>]+/g, ' ').replace(/ +([,.!?;:])/g, '$1').replace(/,\s*,/g, ',').replace(/\s+/g, ' ').trim();

// blocks: [{ text, pause }], one per paragraph. Returns [{ block, from, to, say, pause }], pause in seconds after the piece.
export function pieces(blocks) {
  const out = [];
  blocks.forEach((b, block) => {
    const own = split(b.text, out.length ? MOST : FIRST).map(([from, to]) => ({ block, from, to, say: say(b.text.slice(from, to)), pause: 0.08 })).filter((p) => /[\p{L}\p{N}]/u.test(p.say));
    if (own.length) { own.at(-1).pause = b.pause ?? 0.35; out.push(...own); }
  });
  return out;
}

// ---------- The voice ----------
// Ready-made Kokoro voices speak as fast as they are listened to on any PC. The others need a graphics card for that.
export const keepsUp = (voice, card) => ENGINES[cleanVoice(voice).model].speed >= 5 || !!card;
// The narrator as Voicebox should speak them. exact: their own voice, however long it takes; otherwise a voice that keeps
// up, picked to match. hz: how high the narrator's recording speaks, when it has been measured.
export function aloudVoice(series, { exact, card, hz } = {}) {
  const v = narratorVoice(series), own = speakable(v) && (exact || keepsUp(v, card));
  if (own) return { ...request(v), quick: false };
  const note = v.src === 'preset' ? VOICES.find((x) => x.id === v.preset)?.note || '' : '', gender = hz ? (hz < 165 ? 'Male' : 'Female') : v.traits.gender;
  const t = { ...(v.src === 'design' ? v.traits : { ...traitsOf({ data: { voiceDesc: note } }), ...(v.src === 'own' ? { gender, age: 'Adult', pitch: hz ? pitchAt(hz, { gender, age: 'Adult' }) : v.traits.pitch } : {}), pace: 'Natural', accent: v.was ? v.traits.accent : '' }), lang: LANGS[v.lang] };
  const { hz: _, ...near } = quickRequest(t, v.name); // tuning each piece by itself would make the voice drift
  return { ...near, pace: v.src === 'design' ? near.pace : v.pace, fx: v.fx, quick: true };
}
