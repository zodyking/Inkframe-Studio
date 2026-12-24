// Which voice model speaks where. Instant work is always the instant model; the rest follows Settings, and what is not
// set there follows the engine chosen with the voice.
import { ENGINES, LANGS, cleanVoice, narratorVoice, pitchAt, quickRequest, request, speakable, traitsOf } from './voices.js';
import { VOICES } from './narrator.js';

export const INSTANT = 'kokoro';
// fixed: nothing to choose, someone is waiting to hear it.
export const VOICE_USES = {
  aloud: { label: 'Read aloud and guides', fixed: true },
  draft: { label: 'Voice Studio drafts', fixed: true },
  take: { label: 'Voice Studio final voices' },
  line: { label: 'Narrator, single lines' },
  episode: { label: 'Narrator, whole episodes' },
  motion: { label: 'Narrator, motion comics' },
};
// What a voice is made from decides which engines can speak it. Ready-made Kokoro voices are instant as they are.
export const VOICE_KINDS = { preset: 'Expressive voices', design: 'Designed voices', own: 'Recorded voices' };
export const kindOf = (v) => (v.src === 'preset' && ENGINES[v.model].engine === 'kokoro' ? '' : v.src);
export const enginesFor = (use, kind) => (VOICE_USES[use].fixed ? [INSTANT] : [...(use === 'take' ? [] : [INSTANT]), ...Object.keys(ENGINES).filter((id) => id !== INSTANT && ENGINES[id].use === kind)]);
export function cleanUses(r) {
  const out = {};
  for (const u in VOICE_USES) for (const k in VOICE_KINDS) if (!VOICE_USES[u].fixed && enginesFor(u, k).includes(r?.[u]?.[k])) (out[u] ||= {})[k] = r[u][k];
  return out;
}
// The engine Settings asks for, if it can speak this voice in its language. Empty: the voice's own.
export function pinned(voice, use, uses) {
  const v = cleanVoice(voice), kind = kindOf(v), m = kind && (VOICE_USES[use].fixed ? INSTANT : cleanUses(uses)[use]?.[kind]);
  return m && ENGINES[m].langs.includes(v.lang) ? m : '';
}

// A ready-made voice close to one that is slower to speak. hz: how high its recording speaks, when that was measured.
export function standIn(voice, hz) {
  const v = cleanVoice(voice), note = v.src === 'preset' ? VOICES.find((x) => x.id === v.preset)?.note || '' : '', gender = hz ? (hz < 165 ? 'Male' : 'Female') : v.traits.gender;
  const t = { ...(v.src === 'design' ? v.traits : { ...traitsOf({ data: { voiceDesc: note } }), ...(v.src === 'own' ? { gender, age: 'Adult', pitch: hz ? pitchAt(hz, { gender, age: 'Adult' }) : v.traits.pitch } : {}), pace: 'Natural', accent: v.was ? v.traits.accent : '' }), lang: LANGS[v.lang] };
  const { hz: _, ...near } = quickRequest(t, v.name); // tuning each line by itself would make the voice drift
  return { ...near, pace: v.src === 'design' ? near.pace : v.pace, fx: v.fx };
}
// What Voicebox is asked for when this voice speaks there. hz: a function, only asked when a recording needs a stand-in.
export function requestFor(voice, use, uses, hz) {
  const v = cleanVoice(voice), fixed = VOICE_USES[use].fixed, m = pinned(v, use, uses);
  if (kindOf(v) && (fixed || m === INSTANT)) return standIn(v, v.src === 'own' ? hz?.(v) : 0);
  return request(m ? { ...v, model: m } : v);
}
export const narratorFor = (series, use, uses, hz) => requestFor(narratorVoice(series), use, uses, hz);
