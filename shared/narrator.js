// The narrator: the one voice the app records itself. Characters speak inside their clips.
// series.data.narrator: { voiceId, pace, own: { asset, text } }   voiceId 'own' = the user's recording.
const K = (id, name, note, lang = 'English') => ({ id: `kokoro:${id}`, name, note, lang, model: 'kokoro' });
const Q = (id, name, note, lang = 'English') => ({ id: `qwen_custom_voice:${id}`, name, note, lang, model: 'qwen-custom-voice-1.7B' });

// Voicebox's own voices. The expressive ones follow the delivery written on a line.
export const VOICES = [
  K('bm_george', 'George', 'British, man'), K('bm_fable', 'Fable', 'British, man'), K('bm_lewis', 'Lewis', 'British, man'), K('bm_daniel', 'Daniel', 'British, man'),
  K('bf_emma', 'Emma', 'British, woman'), K('bf_isabella', 'Isabella', 'British, woman'), K('bf_alice', 'Alice', 'British, woman'), K('bf_lily', 'Lily', 'British, woman'),
  K('am_michael', 'Michael', 'American, man'), K('am_fenrir', 'Fenrir', 'American, man'), K('am_onyx', 'Onyx', 'American, man'), K('am_puck', 'Puck', 'American, man'), K('am_echo', 'Echo', 'American, man'), K('am_eric', 'Eric', 'American, man'), K('am_liam', 'Liam', 'American, man'), K('am_adam', 'Adam', 'American, man'),
  K('af_heart', 'Heart', 'American, woman'), K('af_bella', 'Bella', 'American, woman'), K('af_nicole', 'Nicole', 'American, woman'), K('af_sarah', 'Sarah', 'American, woman'), K('af_kore', 'Kore', 'American, woman'), K('af_aoede', 'Aoede', 'American, woman'), K('af_nova', 'Nova', 'American, woman'), K('af_river', 'River', 'American, woman'), K('af_sky', 'Sky', 'American, woman'), K('af_jessica', 'Jessica', 'American, woman'), K('af_alloy', 'Alloy', 'American, woman'),
  K('jm_kumo', 'Kumo', 'Man', 'Japanese'), K('jf_alpha', 'Alpha', 'Woman', 'Japanese'), K('jf_gongitsune', 'Gongitsune', 'Woman', 'Japanese'), K('jf_nezumi', 'Nezumi', 'Woman', 'Japanese'), K('jf_tebukuro', 'Tebukuro', 'Woman', 'Japanese'),
  K('em_alex', 'Alex', 'Man', 'Spanish'), K('ef_dora', 'Dora', 'Woman', 'Spanish'), K('ff_siwis', 'Siwis', 'Woman', 'French'), K('im_nicola', 'Nicola', 'Man', 'Italian'), K('if_sara', 'Sara', 'Woman', 'Italian'), K('pm_alex', 'Alex', 'Man', 'Portuguese'), K('pf_dora', 'Dora', 'Woman', 'Portuguese'),
  K('hm_omega', 'Omega', 'Man', 'Hindi'), K('hf_alpha', 'Alpha', 'Woman', 'Hindi'), K('zm_yunjian', 'Yunjian', 'Man', 'Chinese'), K('zf_xiaoxiao', 'Xiaoxiao', 'Woman', 'Chinese'),
  Q('Ryan', 'Ryan', 'Dynamic man', 'Expressive English, slower'), Q('Aiden', 'Aiden', 'Sunny American man', 'Expressive English, slower'), Q('Ono_Anna', 'Ono Anna', 'Playful woman', 'Expressive Japanese, slower'),
];
// A line to try a voice with, in the language it speaks.
export const SAMPLES = {
  English: 'Long ago, before the towers rose, the sea sang to us.', Japanese: '昔々、塔が建つ前、海は私たちに歌っていました。', Spanish: 'Hace mucho tiempo, antes de las torres, el mar nos cantaba.', French: 'Il y a longtemps, avant les tours, la mer chantait pour nous.',
  Italian: 'Tanto tempo fa, prima delle torri, il mare cantava per noi.', Portuguese: 'Há muito tempo, antes das torres, o mar cantava para nós.', Hindi: 'बहुत समय पहले, मीनारों से पहले, समुद्र हमारे लिए गाता था।', Chinese: '很久以前，在高塔建起之前，大海为我们歌唱。',
};
export const FIRST_VOICE = VOICES[0].id;
// Copies a recording. Kept its words and its pace best of the three tried (tests/live/narrator.mjs).
export const OWN_MODEL = 'qwen-tts-0.6B';
// What each kind of voice downloads the first time it is used, in MB.
export const MODELS = { kokoro: 350, 'qwen-custom-voice-1.7B': 3500, [OWN_MODEL]: 1200 };

// The voice a series narrates with. Anything saved for a voice the app no longer has becomes the first one.
export function narratorOf(series) {
  const n = series?.data?.narrator || {}, own = n.voiceId === 'own' && !!n.own?.asset && !!n.own.text?.trim();
  const voice = own ? null : VOICES.find((v) => v.id === n.voiceId) || VOICES[0];
  return { voiceId: own ? 'own' : voice.id, model: own ? OWN_MODEL : voice.model, name: own ? 'Your recording' : voice.name, pace: Math.min(1.3, Math.max(0.7, +n.pace || 1)), own: own ? n.own : null };
}
