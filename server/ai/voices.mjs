// Writes the voices of characters: every trait on its own field, clearly different from one another.
import { Entities, Series, tx } from '../db.mjs';
import { chat, safeJSON } from './providers.mjs';
import { ACCENTS, AGES, GENDERS, PACES, PITCHES, TONES, describe, toneList, toneMap, traitsOf } from '../../shared/voices.js';

const str = (v) => (typeof v === 'string' ? v.trim() : '');
const pick = (list, v) => list.find((x) => x.toLowerCase() === str(v).toLowerCase()) || '';
export const VOICE_FIELDS = ['voiceGender', 'voiceAge', 'voicePitch', 'voicePace', 'voiceTone', 'voiceAccent', 'voiceDesc'];
export const unvoiced = (c) => VOICE_FIELDS.some((k) => k !== 'voiceAccent' && !(Array.isArray(c.data[k]) ? c.data[k].length : str(c.data[k])));

// What the user set stays. more: they asked for it, so a short description is written out further.
export async function writeVoices(sid, { ids, more, task = 'quick' }, { signal, step = () => {} } = {}) {
  const all = Entities.byType(sid, 'character'), list = all.filter((c) => (ids ? ids.includes(c.id) : unvoiced(c))), g = Object.fromEntries(Entities.all(sid).map((x) => [x.id, x]));
  const names = (v) => (Array.isArray(v) ? v : [v]).map((x) => g[x]?.name || (typeof x === 'string' && !g[x] && x.length < 40 ? x : '')).filter(Boolean).join(', ');
  const s = Series.get(sid), changes = []; let done = 0;
  step({ total: list.length, done: 0 });
  for (let i = 0; i < list.length; i += 8) {
    const part = list.slice(i, i + 8), others = all.filter((c) => !part.includes(c) && str(c.data.voiceDesc)).slice(0, 12);
    const about = (c) => { const d = c.data; return `${c.name}: ${[d.gender, d.age && `age ${d.age}`, d.species, d.build, d.occupation, d.role, names(d.origin) && `from ${names(d.origin)}`, names(d.affiliation), (d.traits || []).join(', '), d.speech && `speaks ${d.speech}`, d.summary].filter(Boolean).join('; ')}\n  Voice so far: ${VOICE_FIELDS.filter((k) => (Array.isArray(d[k]) ? d[k].length : d[k])).map((k) => `${k}=${[].concat(d[k]).join(', ')}`).join(' | ') || 'nothing'}`; };
    const r = await chat({ task, json: true, signal, maxTokens: 4000,
      system: `You cast voices for the anime series ${s.name}. Decide each character's voice so exactly that a voice actor would sound the same every time, and so that no two characters could be mixed up with eyes closed. Fit their gender, age, body, origin and temperament. Keep everything already decided about a voice.\nReply with JSON only: {"voices":[{"name":"","voiceGender":"${GENDERS.join('|')}","voiceAge":"${AGES.join('|')} (how old they sound)","voicePitch":"${PITCHES.join('|')}","voicePace":"${PACES.join('|')}","voiceTone":["2-4 of ${TONES.join(', ')}, each may start with Slightly or Very"],"voiceAccent":"one accent, such as ${Object.values(ACCENTS).flat().filter((x, n) => !(n % 6)).join(', ')}; people from the same place share one","voiceDesc":"8-18 words on texture, rhythm, habits and how feeling shows${more ? ', building on what is written without losing any of it' : ''}. No name, gender, age, pitch or accent"}]}`,
      messages: [{ role: 'user', content: `${part.map(about).join('\n')}${others.length ? `\n\nVoices already cast, to stay clear of:\n${others.map((c) => `${c.name}: ${describe(traitsOf(c))}`).join('\n')}` : ''}` }] });
    if (signal?.aborted) return { ok: done, changes };
    const got = safeJSON(r.text.replace(/^```(json)?|```\s*$/g, ''))?.voices || [];
    tx(() => { for (const [n, c] of part.entries()) {
      const v = got.find((x) => str(x?.name).toLowerCase() === c.name.toLowerCase()) || (got.length === part.length ? got[n] : null), cur = v && Entities.get(c.id); if (!cur) continue;
      const tone = toneMap(v.voiceTone), new_ = { voiceGender: pick(GENDERS, v.voiceGender), voiceAge: pick(AGES, v.voiceAge), voicePitch: pick(PITCHES, v.voicePitch), voicePace: pick(PACES, v.voicePace), voiceTone: toneList({ on: tone.on }).slice(0, 4), voiceAccent: str(v.voiceAccent).slice(0, 60), voiceDesc: str(v.voiceDesc).slice(0, 300) };
      const add = Object.fromEntries(Object.entries(new_).filter(([k, x]) => x.length && (!cur.data[k]?.length || (more && k === 'voiceDesc' && x.length > cur.data[k].length))));
      if (!Object.keys(add).length) continue;
      Entities.update(c.id, { data: { ...cur.data, ...add } }, { source: 'ai' }); changes.push({ id: c.id }); done++;
    } });
    step({ done: Math.min(list.length, i + 8), note: `${Math.min(list.length, i + 8)} of ${list.length}` });
  }
  if (list.length && !done) throw new Error('The AI returned no voices. Try again, or pick another model in Settings.');
  return { ok: done, changes };
}
