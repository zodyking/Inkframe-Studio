import { Entities, Series } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { isId } from '../../shared/schema.js';

const json = (t) => safeJSON(String(t || '').replace(/^```(json)?|```\s*$/g, '').trim());
const clip = (s, n = 240) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

// Names that fit the series, the world and the character's own origin and people.
export async function suggestNames(sid, { id, type = 'character', data = {}, concept = '', hint = '', avoid = [], signal }) {
  const all = Entities.all(sid), g = Object.fromEntries(all.map((e) => [e.id, e]));
  const s = Series.get(sid) || { name: '', data: {} };
  const e = id ? g[id] : null;
  const d = { ...(e?.data || {}), ...data };
  const name = (x) => (isId(x) ? g[x]?.name : x) || '';
  const worlds = all.filter((x) => x.type === 'world').slice(0, 2).map((w) => `${w.name}: ${[w.data.genre?.join?.(', '), w.data.era, w.data.tone, clip(w.data.summary, 160)].filter(Boolean).join('; ')}`);
  const origin = d.origin && g[d.origin];
  const facts = [
    ['Series', `${s.name}. ${[clip(s.data?.logline), s.data?.genre?.join?.(', '), s.data?.tone].filter(Boolean).join(' | ')}`],
    ['World', worlds.join(' / ')],
    ['Origin', origin ? `${origin.name}${origin.data.kind ? ` (${origin.data.kind})` : ''}. ${clip(origin.data.culture || origin.data.summary, 200)}` : name(d.origin)],
    ['Affiliation', (d.affiliation || []).map(name).filter(Boolean).join(', ')],
    ...['role', 'gender', 'age', 'species', 'occupation', 'epithet'].map((k) => [k, d[k]]),
    ['Concept', clip(concept || d.concept || d.summary, 300)],
  ].filter(([, v]) => v && String(v).trim());
  const cast = all.filter((x) => x.type === type && x.id !== id).map((x) => x.name).slice(0, 40);
  const system = `You name ${type === 'character' ? 'characters' : 'things'} for an anime/manga series. Match the naming conventions of the series' setting, the character's origin and people, and the existing cast (language, family-name order, style). Names must be pronounceable, distinctive and not already used. Vary length and feel. Reply with JSON only: {"names":[{"name":"","meaning":"short gloss or empty"}]} with 8 names.`;
  const user = `${facts.map(([k, v]) => `${k[0].toUpperCase() + k.slice(1)}: ${v}`).join('\n')}\nExisting ${type}s: ${cast.join(', ') || 'none'}${e?.name && !/^(new |untitled)/i.test(e.name) ? `\nCurrent name: ${e.name}` : ''}${avoid.length ? `\nAlready suggested, do not repeat: ${avoid.slice(0, 40).join(', ')}` : ''}${hint ? `\nDirection: ${clip(hint, 200)}` : ''}`;
  const r = await chat({ task: 'quick', system, messages: [{ role: 'user', content: user }], json: true, signal, maxTokens: 700 });
  const taken = new Set([...cast, ...avoid].map((x) => x.toLowerCase()));
  const list = (json(r.text).names || []).map((x) => (typeof x === 'string' ? { name: x } : x)).filter((x) => x?.name && typeof x.name === 'string');
  return { names: list.map((x) => ({ name: clip(x.name, 60), meaning: clip(x.meaning, 80) })).filter((x) => x.name && !taken.has(x.name.toLowerCase())).slice(0, 8) };
}

// Used only when spelling rules can't read a name with confidence.
export async function sayName(_sid, { name, signal }) {
  const n = clip(name, 80);
  if (!n) return { text: '', ipa: '' };
  const system = 'Give how a fictional character name is pronounced. Respell for English readers with hyphenated syllables, stressed syllable in CAPS (e.g. "ih-LIZ-uh-bith"), plus IPA without slashes. Reply with JSON only: {"text":"","ipa":""}';
  const r = await chat({ task: 'quick', system, messages: [{ role: 'user', content: n }], json: true, signal, maxTokens: 120 });
  const o = json(r.text);
  return { text: clip(o.text, 120), ipa: clip(o.ipa, 120).replace(/^\/|\/$/g, '') };
}
