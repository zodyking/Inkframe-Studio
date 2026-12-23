// How a voice is described: the same few words for a character's voice (spoken by the video AI) and for a voice made in
// the Voice Studio (spoken by Voicebox). Every scale runs from one end to the other, so it can be drawn and dragged.
import { VOICES, OWN_MODEL, naturalOf } from './narrator.js';

export const GENDERS = ['Male', 'Female', 'Androgynous'];
export const AGES = ['Child', 'Teen', 'Young adult', 'Adult', 'Middle-aged', 'Elderly'];
export const PITCHES = ['Very low', 'Low', 'Medium-low', 'Medium', 'Medium-high', 'High', 'Very high'];
export const PACES = ['Very slow', 'Slow', 'Measured', 'Natural', 'Quick', 'Fast', 'Very fast'];
// Around the tone wheel. Neighbours blend, opposites pull apart.
export const TONES = ['Warm', 'Rich', 'Gravelly', 'Husky', 'Breathy', 'Soft', 'Bright', 'Nasal', 'Crisp', 'Sharp'];
const AMOUNT = ['', 'Slightly ', '', 'Very ']; // 1..3
export const LANGS = { en: 'English', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', ru: 'Russian', hi: 'Hindi', ar: 'Arabic', he: 'Hebrew', tr: 'Turkish', pl: 'Polish', nl: 'Dutch', sv: 'Swedish', da: 'Danish', no: 'Norwegian', fi: 'Finnish', el: 'Greek', ms: 'Malay', sw: 'Swahili' };
export const codeOf = (name) => Object.keys(LANGS).find((k) => LANGS[k] === name) || 'en';
export const ACCENTS = {
  English: ['Neutral American', 'Southern American', 'New York', 'Midwestern', 'African American', 'British RP', 'Cockney', 'Northern English', 'Scottish', 'Irish', 'Welsh', 'Australian', 'New Zealand', 'Canadian', 'South African', 'Nigerian', 'Jamaican', 'Indian'],
  'From another language': ['Japanese', 'Korean', 'Chinese', 'French', 'German', 'Italian', 'Spanish', 'Mexican', 'Brazilian', 'Portuguese', 'Russian', 'Arabic', 'Turkish', 'Greek', 'Scandinavian', 'Dutch', 'Polish', 'Filipino'],
  Japanese: ['Standard Tokyo', 'Kansai', 'Hiroshima', 'Hakata', 'Tohoku', 'Okinawan', 'Old samurai speech'],
  Character: ['Old-fashioned noble', 'Rough street', 'Rural', 'Military clipped', 'Robotic', 'Otherworldly'],
};

// What each step of the pitch scale is called for that kind of voice, and about where it sits.
const TYPE = {
  Male: ['deep bass', 'bass-baritone', 'baritone', 'light baritone', 'tenor', 'high tenor', 'countertenor'],
  Female: ['deep contralto', 'contralto', 'low mezzo-soprano', 'mezzo-soprano', 'light mezzo-soprano', 'soprano', 'high soprano'],
  Androgynous: ['deep', 'low', 'low-middle', 'middle', 'light', 'high', 'very high'],
};
const HZ = { Male: [78, 92, 106, 122, 142, 168, 200], Female: [148, 166, 184, 204, 228, 260, 300], Androgynous: [118, 134, 150, 167, 188, 214, 244] };
const YOUNG = { Child: 1.3, Teen: 1.08 };
export const hzOf = (t) => Math.round(HZ[t.gender || 'Androgynous'][Math.max(0, PITCHES.indexOf(t.pitch))] * (YOUNG[t.age] || 1));
// The step of the scale a measured pitch falls on.
export const pitchAt = (hz, t) => PITCHES.reduce((best, p) => (Math.abs(Math.log(hzOf({ ...t, pitch: p }) / hz)) < Math.abs(Math.log(hzOf({ ...t, pitch: best }) / hz)) ? p : best), 'Medium');

// ---------- Tone: "Very husky" <-> { Husky: 3 } ----------
export function toneMap(list) {
  const out = {}, other = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const m = String(raw).trim().match(/^(slightly |a little |very )?(.+)$/i), name = m && TONES.find((t) => t.toLowerCase() === m[2].toLowerCase());
    if (name) out[name] = /^very/i.test(m[1] || '') ? 3 : m[1] ? 1 : 2; else if (String(raw).trim()) other.push(String(raw).trim());
  }
  return { on: out, other };
}
export const toneList = ({ on, other = [] }) => [...TONES.filter((t) => on[t]).map((t) => { const w = AMOUNT[on[t]] + t; return w[0] + w.slice(1).toLowerCase(); }), ...other];

// ---------- Reading a voice out of plain words ----------
const has = (text, words) => words.some((w) => new RegExp(`(?<![\\w-])(?:${w})(?![\\w-])`, 'i').test(text));
const first = (text, table) => table.find(([, words]) => has(text, words))?.[0] || '';
const SAYS = {
  gender: [['Androgynous', ['androgynous', 'gender-neutral', 'genderless', 'non-?binary']], ['Female', ['woman', 'female', 'girl', 'feminine', 'lady', 'contralto', 'alto', 'mezzo(?:-soprano)?', 'soprano']], ['Male', ['man', 'male', 'boy', 'masculine', 'baritone', 'bass', 'tenor']]],
  age: [['Child', ['child(?:like|ish)?', 'little (?:girl|boy)', 'kid']], ['Teen', ['teen(?:age|aged|ager)?s?', 'adolescent']], ['Elderly', ['elderly', 'ancient', 'old (?:man|woman)', 'aged']], ['Middle-aged', ['middle-aged', 'mature', 'weathered']], ['Young adult', ['young', 'youthful']]],
  pitch: [['Very low', ['very (?:deep|low)', 'bass', 'rumbl(?:e|ing)', 'cavernous']], ['Low', ['deep', 'low', 'bass-baritone', 'contralto']], ['Medium-low', ['baritone', 'alto', 'low-pitched']], ['Very high', ['very high', 'squeaky', 'shrill', 'piping']], ['High', ['high', 'high-pitched', 'soprano']], ['Medium-high', ['bright', 'light', 'tenor']]],
  pace: [['Very slow', ['very slow(?:ly)?', 'glacial']], ['Slow', ['slow(?:ly)?', 'unhurried', 'drawl(?:ing)?', 'languid']], ['Measured', ['measured', 'deliberate', 'steady', 'precise', 'calm']], ['Very fast', ['very fast', 'rapid-fire', 'breakneck']], ['Fast', ['fast', 'rapid']], ['Quick', ['quick', 'brisk', 'hurried', 'lively']]],
};
const TONE_SAYS = { Warm: ['warm', 'hearty', 'cheerful'], Rich: ['rich', 'resonant', 'booming', 'full', 'velvety'], Gravelly: ['gravelly', 'growl(?:y|ing)?', 'rough', 'weathered'], Husky: ['husky', 'raspy', 'hoarse', 'smoky'], Breathy: ['breathy', 'airy', 'whispery'], Soft: ['soft', 'gentle', 'quiet', 'smooth'], Bright: ['bright', 'sunny', 'clear', 'ringing'], Nasal: ['nasal', 'reedy'], Crisp: ['crisp', 'precise', 'dry', 'clipped'], Sharp: ['sharp', 'harsh', 'cold', 'commanding', 'steely'] };

function ageFrom(v) {
  const s = String(v || ''), said = first(s, SAYS.age); if (said) return said;
  if (/\b(immortal|ageless)\b/i.test(s)) return 'Adult';
  const n = +(s.match(/\d+/)?.[0] || 0); if (!n) return '';
  return n < 13 ? 'Child' : n < 20 ? 'Teen' : n < 30 ? 'Young adult' : n < 45 ? 'Adult' : n < 62 ? 'Middle-aged' : n < 120 ? 'Elderly' : 'Adult'; // centuries old rarely sounds it
}
// Nobody filled in a gender: the way the story talks about them says it.
function pronounOf(d) {
  const t = [d.summary, d.concept, d.backstory].filter(Boolean).join(' '), n = (re) => (t.match(re) || []).length, he = n(/\b(he|his|him)\b/gi), she = n(/\b(she|her|hers)\b/gi);
  return he > she ? 'Male' : she > he ? 'Female' : '';
}
const FIELD = { gender: 'voiceGender', age: 'voiceAge', pitch: 'voicePitch', pace: 'voicePace', accent: 'voiceAccent', lang: 'voiceLang', tone: 'voiceTone', note: 'voiceDesc' };
export const fieldFor = (k) => FIELD[k];
const pick = (list, v) => list.find((x) => x.toLowerCase() === String(v || '').trim().toLowerCase()) || '';

// A character's whole voice. What isn't set comes from the character: gender, age, build and the words already written.
export function traitsOf(c) {
  const d = c?.data || {}, words = String(d.voiceDesc || ''), set = {};
  const gender = pick(GENDERS, d.voiceGender) || (set.gender = { Male: 'Male', Female: 'Female', 'Non-binary': 'Androgynous', Genderless: 'Androgynous' }[d.gender] || first(words, SAYS.gender) || pronounOf(d) || 'Androgynous');
  const age = pick(AGES, d.voiceAge) || (set.age = ageFrom(d.age) || first(words, SAYS.age) || 'Adult');
  const big = /\b(huge|massive|giant|towering|hulking|burly|heavy|broad|muscular)\b/i.test(`${d.build || ''} ${d.species || ''}`);
  const pitch = pick(PITCHES, d.voicePitch) || (set.pitch = first(words, SAYS.pitch) || (big ? 'Low' : 'Medium'));
  const pace = pick(PACES, d.voicePace) || (set.pace = first(words, SAYS.pace) || 'Natural');
  const tone = d.voiceTone?.length ? d.voiceTone : (set.tone = TONES.filter((t) => has(words, TONE_SAYS[t])).slice(0, 4));
  return { gender, age, pitch, pace, tone, accent: String(d.voiceAccent || '').trim(), lang: String(d.voiceLang || '').trim(), note: words.trim(), auto: Object.keys(set) };
}

const WHO = {
  Child: { Male: 'a young boy', Female: 'a young girl', Androgynous: 'a child' }, Teen: { Male: 'a teenage boy', Female: 'a teenage girl', Androgynous: 'an androgynous teenager' },
  'Young adult': { Male: 'a man in his twenties', Female: 'a woman in her twenties', Androgynous: 'an androgynous young adult' }, Adult: { Male: 'a man in his thirties', Female: 'a woman in her thirties', Androgynous: 'an androgynous adult' },
  'Middle-aged': { Male: 'a man in his fifties', Female: 'a woman in her fifties', Androgynous: 'an androgynous middle-aged person' }, Elderly: { Male: 'an elderly man', Female: 'an elderly woman', Androgynous: 'an androgynous elderly person' },
};
// The voice in one exact sentence. The same traits always give the same words, which is what keeps a voice the same.
export function describe(t) {
  const step = Math.max(0, PITCHES.indexOf(t.pitch)), type = TYPE[t.gender]?.[step] || TYPE.Androgynous[step], young = t.age === 'Child' || t.age === 'Teen';
  const pitch = young || t.gender === 'Androgynous' ? `${t.pitch.toLowerCase()} pitch${young ? ' for their age' : ''}` : `${t.pitch.toLowerCase()} pitch (${type})`;
  const accent = t.accent ? `${t.accent}${/accent|speech|dialect/i.test(t.accent) ? '' : ' accent'}` : 'neutral accent', tone = (t.tone || []).map((x) => x.toLowerCase());
  const note = String(t.note || '').trim().replace(/\s+/g, ' ').replace(/[.;,]+$/, '');
  return [`The voice of ${WHO[t.age]?.[t.gender] || WHO.Adult.Androgynous}`, pitch, accent, t.lang && `speaking ${t.lang}`, `${t.pace.toLowerCase()} pace`, tone.length && `${tone.join(', ')} tone`].filter(Boolean).join(', ') + (note ? `. ${note}` : '');
}
// For lists and chips.
export const brief = (t) => [t.age, { Male: 'male', Female: 'female', Androgynous: 'androgynous' }[t.gender], `${t.pitch.toLowerCase()} pitch`, t.accent].filter(Boolean).join(' · ');

// ---------- Voicebox's engines ----------
const TEN = ['en', 'ja', 'ko', 'zh', 'es', 'fr', 'de', 'it', 'pt', 'ru'], ALL = Object.keys(LANGS);
// act: follows directions ("whisper it"). tags: [laugh] and friends. use: what it makes a voice from.
export const ENGINES = {
  kokoro: { name: 'Kokoro', use: 'preset', engine: 'kokoro', repo: 'hexgrad/Kokoro-82M', langs: ['en', 'ja', 'zh', 'es', 'fr', 'it', 'pt', 'hi'], note: 'Instant', speed: 5 },
  'qwen-custom-voice-0.6B': { name: 'Qwen Actors, small', use: 'preset', engine: 'qwen_custom_voice', size: '0.6B', repo: 'Qwen/Qwen3-TTS-12Hz-0.6B-CustomVoice', langs: TEN, act: true, note: 'Acts on direction', speed: 3 },
  'qwen-custom-voice-1.7B': { name: 'Qwen Actors', use: 'preset', engine: 'qwen_custom_voice', size: '1.7B', repo: 'Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice', langs: TEN, act: true, note: 'Acts on direction', speed: 2 },
  'qwen-voice-design-1.7B': { name: 'Qwen Designer', use: 'design', engine: 'qwen_voice_design', size: '1.7B', repo: 'Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', langs: TEN, act: true, note: 'Makes a voice from its description', speed: 2 },
  'qwen-tts-0.6B': { name: 'Qwen Clone, small', use: 'own', engine: 'qwen', size: '0.6B', repo: 'Qwen/Qwen3-TTS-12Hz-0.6B-Base', langs: TEN, note: 'Best all-round copy', speed: 3 },
  'qwen-tts-1.7B': { name: 'Qwen Clone', use: 'own', engine: 'qwen', size: '1.7B', repo: 'Qwen/Qwen3-TTS-12Hz-1.7B-Base', langs: TEN, note: 'Closest copy', speed: 2 },
  'chatterbox-tts': { name: 'Chatterbox', use: 'own', engine: 'chatterbox', repo: 'ResembleAI/chatterbox', langs: ALL, note: 'Copies across languages', speed: 2 },
  'chatterbox-turbo': { name: 'Chatterbox Turbo', use: 'own', engine: 'chatterbox_turbo', repo: 'ResembleAI/chatterbox-turbo', langs: ['en'], tags: true, note: 'Laughs, sighs and gasps', speed: 3 },
  luxtts: { name: 'LuxTTS', use: 'own', engine: 'luxtts', repo: 'YatharthS/LuxTTS', langs: ['en'], note: 'Fastest copy', speed: 4 },
  'tada-1b': { name: 'TADA', use: 'own', engine: 'tada', size: '1B', repo: 'HumeAI/tada-1b', langs: ['en'], note: 'Natural long reads', speed: 2 },
  'tada-3b-ml': { name: 'TADA, large', use: 'own', engine: 'tada', size: '3B', repo: 'HumeAI/tada-3b-ml', langs: ['en', 'ar', 'zh', 'de', 'es', 'fr', 'it', 'ja', 'pl', 'pt'], note: 'Needs a strong graphics card', speed: 1 },
  omnivoice: { name: 'OmniVoice', use: 'own', engine: 'omnivoice', repo: 'k2-fsa/OmniVoice', langs: ALL, note: 'Not for commercial work', personal: true, speed: 2 },
};
export const DESIGNER = 'qwen-voice-design-1.7B';
export const TAGS = ['laugh', 'chuckle', 'gasp', 'sigh', 'cough', 'groan', 'sniff', 'shush', 'clear throat', 'whispering', 'happy', 'angry', 'crying', 'fear', 'surprised', 'sarcastic', 'dramatic', 'narration'];
export const MOODS = [['Calm', 'Calm and composed'], ['Happy', 'Happy, smiling while speaking'], ['Excited', 'Excited and breathless'], ['Sad', 'Sad, close to tears'], ['Angry', 'Angry, barely held back'], ['Afraid', 'Afraid, voice trembling'], ['Whisper', 'Whispering, close to the ear'], ['Shout', 'Shouting across a battlefield'], ['Tender', 'Tender and intimate'], ['Mocking', 'Mocking, amused at them'], ['Solemn', 'Solemn, like an old legend'], ['Exhausted', 'Exhausted, out of breath']];

// ---------- Effects (Voicebox's own, with its limits) ----------
const P = (k, label, min, max, step, def, unit = '') => ({ k, label, min, max, step, def, unit });
export const EFFECTS = {
  pitch_shift: { name: 'Pitch', params: [P('semitones', 'Shift', -12, 12, 0.5, 0, ' st')] },
  highpass: { name: 'Low cut', params: [P('cutoff_frequency_hz', 'Below', 20, 8000, 1, 80, ' Hz')] },
  lowpass: { name: 'High cut', params: [P('cutoff_frequency_hz', 'Above', 200, 20000, 1, 8000, ' Hz')] },
  compressor: { name: 'Compressor', params: [P('threshold_db', 'Threshold', -60, 0, 0.5, -20, ' dB'), P('ratio', 'Ratio', 1, 20, 0.1, 4, ':1'), P('attack_ms', 'Attack', 0.1, 100, 0.1, 10, ' ms'), P('release_ms', 'Release', 10, 1000, 1, 100, ' ms')] },
  chorus: { name: 'Chorus', params: [P('rate_hz', 'Rate', 0.01, 20, 0.01, 1, ' Hz'), P('depth', 'Depth', 0, 1, 0.01, 0.5), P('feedback', 'Feedback', 0, 0.95, 0.01, 0), P('centre_delay_ms', 'Delay', 0.5, 50, 0.1, 7, ' ms'), P('mix', 'Mix', 0, 1, 0.01, 0.5)] },
  delay: { name: 'Echo', params: [P('delay_seconds', 'Time', 0.01, 2, 0.01, 0.3, ' s'), P('feedback', 'Repeats', 0, 0.95, 0.01, 0.3), P('mix', 'Mix', 0, 1, 0.01, 0.3)] },
  reverb: { name: 'Room', params: [P('room_size', 'Size', 0, 1, 0.01, 0.5), P('damping', 'Damping', 0, 1, 0.01, 0.5), P('wet_level', 'Wet', 0, 1, 0.01, 0.33), P('dry_level', 'Dry', 0, 1, 0.01, 0.4), P('width', 'Width', 0, 1, 0.01, 1)] },
  gain: { name: 'Volume', params: [P('gain_db', 'Level', -40, 40, 0.5, 0, ' dB')] },
};
export const effect = (type, params = {}) => ({ type, enabled: true, params: { ...Object.fromEntries(EFFECTS[type].params.map((p) => [p.k, p.def])), ...params } });
export const FX_PRESETS = [
  ['Radio', [effect('highpass', { cutoff_frequency_hz: 300 }), effect('lowpass', { cutoff_frequency_hz: 3500 }), effect('compressor', { threshold_db: -15, ratio: 6, attack_ms: 5, release_ms: 50 }), effect('gain', { gain_db: 6 })]],
  ['Robot', [effect('chorus', { rate_hz: 0.2, depth: 1, feedback: 0.35, centre_delay_ms: 7, mix: 0.5 })]],
  ['Echo chamber', [effect('reverb', { room_size: 0.85, damping: 0.3, wet_level: 0.45, dry_level: 0.55 }), effect('delay', { delay_seconds: 0.25, feedback: 0.3, mix: 0.2 })]],
  ['Deep voice', [effect('pitch_shift', { semitones: -3 }), effect('lowpass', { cutoff_frequency_hz: 6000 }), effect('compressor', { threshold_db: -18, ratio: 3, attack_ms: 10, release_ms: 150 })]],
  ['Inner thought', [effect('highpass', { cutoff_frequency_hz: 140 }), effect('reverb', { room_size: 0.35, damping: 0.7, wet_level: 0.22, dry_level: 0.6 })]],
  ['Phone', [effect('highpass', { cutoff_frequency_hz: 420 }), effect('lowpass', { cutoff_frequency_hz: 2900 }), effect('gain', { gain_db: 4 })]],
  ['Demon', [effect('pitch_shift', { semitones: -5 }), effect('chorus', { rate_hz: 0.6, depth: 0.35, feedback: 0.2, centre_delay_ms: 14, mix: 0.4 }), effect('reverb', { room_size: 0.7, damping: 0.4, wet_level: 0.3, dry_level: 0.6 })]],
  ['Spirit', [effect('pitch_shift', { semitones: 2 }), effect('chorus', { rate_hz: 0.4, depth: 0.3, feedback: 0, centre_delay_ms: 20, mix: 0.45 }), effect('reverb', { room_size: 0.9, damping: 0.2, wet_level: 0.5, dry_level: 0.4 })]],
  ['Mask', [effect('lowpass', { cutoff_frequency_hz: 2400 }), effect('compressor', { threshold_db: -22, ratio: 5 }), effect('gain', { gain_db: 3 })]],
];
export const cleanFx = (fx) => (Array.isArray(fx) ? fx : []).filter((x) => EFFECTS[x?.type]).slice(0, 12).map((x) => ({ type: x.type, enabled: x.enabled !== false, params: Object.fromEntries(EFFECTS[x.type].params.map((p) => [p.k, Math.min(p.max, Math.max(p.min, Number.isFinite(+x.params?.[p.k]) && x.params?.[p.k] != null ? +x.params[p.k] : p.def))])) }));

// ---------- Voices made in the studio: series.data.voices ----------
// { id, name, src: 'design' | 'preset' | 'own', traits, preset, samples: [{ asset, text }], model, lang, style, pace, fx, seed, was }
// The narrator is one of them: series.data.narrator.voiceId = 'v:<id>'. Older series keep their choice there directly.
export const NEUTRAL = { gender: 'Male', age: 'Adult', pitch: 'Medium-low', pace: 'Natural', tone: ['Warm'], accent: '', lang: 'English', note: '' };
const inList = (x) => VOICES.find((v) => v.id === x);
const clamp = (n, a, b, d) => (Number.isFinite(+n) && n != null && n !== '' ? Math.min(b, Math.max(a, +n)) : d);
export function cleanVoice(v) {
  const t = { ...NEUTRAL, ...(v?.traits || {}) }, samples = (Array.isArray(v?.samples) ? v.samples : []).filter((s) => s?.asset);
  const src = ['design', 'preset', 'own'].includes(v?.src) ? v.src : 'preset', preset = inList(v?.preset) ? v.preset : VOICES[0].id;
  const fits = (m) => ENGINES[m]?.use === src && (src !== 'preset' || ENGINES[m].engine === ENGINES[inList(preset).model].engine);
  const model = fits(v?.model) ? v.model : src === 'design' ? DESIGNER : src === 'own' ? OWN_MODEL : inList(preset).model;
  const native = src === 'preset' ? codeOf(langOfPreset(preset)) : codeOf(t.lang), lang = ENGINES[model].langs.includes(v?.lang) ? v.lang : ENGINES[model].langs.includes(native) ? native : 'en';
  return { ...v, id: v?.id || 'narrator', name: String(v?.name || 'Voice'), src, preset, samples, model, lang, traits: { gender: pick(GENDERS, t.gender) || 'Male', age: pick(AGES, t.age) || 'Adult', pitch: pick(PITCHES, t.pitch) || 'Medium', pace: pick(PACES, t.pace) || 'Natural', tone: Array.isArray(t.tone) ? t.tone : [], accent: String(t.accent || ''), lang: String(t.lang || ''), note: String(t.note || '') }, style: String(v?.style || ''), pace: clamp(v?.pace, 0.5, 2, 1), fx: cleanFx(v?.fx), seed: Math.round(clamp(v?.seed, 0, 2 ** 31 - 1, 7)) };
}
export const langOfPreset = (id) => (inList(id)?.lang || 'English').replace(/^Expressive (\w+).*/, '$1');
// Can it speak yet? A recording needs its words.
export const speakable = (v) => v.src !== 'own' || v.samples.some((s) => s.text?.trim());

export function narratorVoice(series) {
  const n = series?.data?.narrator || {}, made = String(n.voiceId || '').startsWith('v:') && (series.data.voices || []).find((v) => v?.id === n.voiceId.slice(2));
  if (made) return cleanVoice(made);
  if (n.voiceId === 'own' && n.own?.asset) return cleanVoice({ id: 'narrator', name: 'Narrator', src: 'own', samples: [n.own], pace: n.pace });
  return cleanVoice({ id: 'narrator', name: 'Narrator', src: 'preset', preset: n.voiceId, pace: n.pace });
}
export const isNarrator = (series, v) => narratorVoice(series).id === v.id;
// Every voice of the series, the narrator's first.
export function voicesOf(series) { const n = narratorVoice(series), l = (series?.data?.voices || []).filter((v) => v?.id && v.id !== n.id).map(cleanVoice); return [n, ...l]; }

// ---------- What Voicebox is asked for ----------
export function request(voice) {
  const v = cleanVoice(voice);
  return { model: v.model, lang: v.lang, pace: v.pace, fx: v.fx, seed: v.seed, style: ENGINES[v.model].act ? v.style : '', ...(v.src === 'design' ? { prompt: describe({ ...v.traits, lang: '' }) } : v.src === 'own' ? { samples: v.samples.filter((s) => s.text?.trim()) } : { preset: v.preset }) };
}
// A described voice heard at once: the nearest ready-made voice, tuned to the pitch asked for. The real thing takes the Designer.
const NEAR = { British: 'British', Cockney: 'British', 'Northern English': 'British', Scottish: 'British', Irish: 'British', Welsh: 'British', Australian: 'British', 'New Zealand': 'British', 'South African': 'British', Mexican: 'Spanish', Brazilian: 'Portuguese', Indian: 'Hindi' };
export function quickRequest(t, key = '') {
  const word = String(t.accent || '').trim(), near = Object.keys(NEAR).find((k) => word.startsWith(k)), base = near ? NEAR[near] : ['Japanese', 'Spanish', 'French', 'Italian', 'Portuguese', 'Chinese'].find((l) => word.startsWith(l)) || 'American';
  const spoken = t.lang && ENGINES.kokoro.langs.includes(codeOf(t.lang)) ? t.lang : 'English', want = t.gender === 'Female' || (t.gender === 'Androgynous' && t.age !== 'Elderly') ? 'woman' : 'man';
  const all = VOICES.filter((v) => v.model === 'kokoro' && v.name !== 'Santa'), sort = (v) => (new RegExp(`\\b${want}$`, 'i').test(v.note) ? 0 : 1);
  const pool = all.filter((v) => (spoken !== 'English' ? v.lang === spoken : v.lang === 'English' ? v.note.startsWith(base) : v.lang === base)).sort((a, b) => sort(a) - sort(b)), off = (v) => Math.abs(12 * Math.log2(hzOf(t) / naturalOf(v.id)));
  // Of the right kind of voices, those that need the least retuning. Which one of them depends on who it is for.
  const fit = pool.filter((v) => sort(v) === sort(pool[0])), least = Math.min(...fit.map(off)), same = fit.filter((v) => off(v) < Math.max(3, least + 0.5));
  const n = [...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7), v = same[n % same.length];
  return { model: 'kokoro', preset: v.id, lang: codeOf(spoken), pace: [0.75, 0.85, 0.93, 1, 1.1, 1.2, 1.35][Math.max(0, PACES.indexOf(t.pace))], fx: [], seed: 7, style: '', hz: hzOf(t) };
}
// A request from the page, checked before anything is spoken.
export function cleanRequest(r) {
  const e = ENGINES[r?.model]; if (!e) return null;
  const base = { model: r.model, lang: e.langs.includes(r.lang) ? r.lang : 'en', pace: clamp(r.pace, 0.5, 2, 1), fx: cleanFx(r.fx), seed: Math.round(clamp(r.seed, 0, 2 ** 31 - 1, 7)), style: String(r.style || '').slice(0, 300), ...(r.hz ? { hz: clamp(r.hz, 60, 450, 0) } : {}) };
  if (e.use === 'preset') return ENGINES[inList(r.preset)?.model]?.engine === e.engine ? { ...base, preset: r.preset } : null;
  if (e.use === 'design') return r.prompt?.trim?.() ? { ...base, prompt: r.prompt.trim() } : null;
  return { ...base, samples: (Array.isArray(r.samples) ? r.samples : []).filter((s) => s?.asset && s.text?.trim?.()).map((s) => ({ asset: s.asset, text: s.text })) };
}
