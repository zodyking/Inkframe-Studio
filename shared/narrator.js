// The narrator: the one voice the app records itself. Characters speak inside their clips.
// series.data.narrator.voiceId points at one of the series' own voices, see shared/voices.js.
const K = (id, name, note, lang = 'English') => ({ id: `kokoro:${id}`, name, note, lang, model: 'kokoro' });
const Q = (id, name, note, lang = 'English') => ({ id: `qwen_custom_voice:${id}`, name, note, lang, model: 'qwen-custom-voice-1.7B' });

// Voicebox's own voices. The expressive ones follow the delivery written on a line.
export const VOICES = [
  K('bm_george', 'George', 'British, man'), K('bm_fable', 'Fable', 'British, man'), K('bm_lewis', 'Lewis', 'British, man'), K('bm_daniel', 'Daniel', 'British, man'),
  K('bf_emma', 'Emma', 'British, woman'), K('bf_isabella', 'Isabella', 'British, woman'), K('bf_alice', 'Alice', 'British, woman'), K('bf_lily', 'Lily', 'British, woman'),
  K('am_michael', 'Michael', 'American, man'), K('am_fenrir', 'Fenrir', 'American, man'), K('am_onyx', 'Onyx', 'American, man'), K('am_puck', 'Puck', 'American, man'), K('am_echo', 'Echo', 'American, man'), K('am_eric', 'Eric', 'American, man'), K('am_liam', 'Liam', 'American, man'), K('am_adam', 'Adam', 'American, man'),
  K('af_heart', 'Heart', 'American, woman'), K('af_bella', 'Bella', 'American, woman'), K('af_nicole', 'Nicole', 'American, woman'), K('af_sarah', 'Sarah', 'American, woman'), K('af_kore', 'Kore', 'American, woman'), K('af_aoede', 'Aoede', 'American, woman'), K('af_nova', 'Nova', 'American, woman'), K('af_river', 'River', 'American, woman'), K('af_sky', 'Sky', 'American, woman'), K('af_jessica', 'Jessica', 'American, woman'), K('af_alloy', 'Alloy', 'American, woman'),
  K('am_santa', 'Santa', 'American, man'),
  K('jm_kumo', 'Kumo', 'Man', 'Japanese'), K('jf_alpha', 'Alpha', 'Woman', 'Japanese'), K('jf_gongitsune', 'Gongitsune', 'Woman', 'Japanese'), K('jf_nezumi', 'Nezumi', 'Woman', 'Japanese'), K('jf_tebukuro', 'Tebukuro', 'Woman', 'Japanese'),
  K('em_alex', 'Alex', 'Man', 'Spanish'), K('em_santa', 'Santa', 'Man', 'Spanish'), K('ef_dora', 'Dora', 'Woman', 'Spanish'), K('ff_siwis', 'Siwis', 'Woman', 'French'), K('im_nicola', 'Nicola', 'Man', 'Italian'), K('if_sara', 'Sara', 'Woman', 'Italian'), K('pm_alex', 'Alex', 'Man', 'Portuguese'), K('pm_santa', 'Santa', 'Man', 'Portuguese'), K('pf_dora', 'Dora', 'Woman', 'Portuguese'),
  K('hm_omega', 'Omega', 'Man', 'Hindi'), K('hm_psi', 'Psi', 'Man', 'Hindi'), K('hf_alpha', 'Alpha', 'Woman', 'Hindi'), K('hf_beta', 'Beta', 'Woman', 'Hindi'), K('zm_yunjian', 'Yunjian', 'Man', 'Chinese'), K('zm_yunxi', 'Yunxi', 'Man', 'Chinese'), K('zm_yunxia', 'Yunxia', 'Man', 'Chinese'), K('zm_yunyang', 'Yunyang', 'Man', 'Chinese'), K('zf_xiaoxiao', 'Xiaoxiao', 'Woman', 'Chinese'), K('zf_xiaobei', 'Xiaobei', 'Woman', 'Chinese'), K('zf_xiaoni', 'Xiaoni', 'Woman', 'Chinese'), K('zf_xiaoyi', 'Xiaoyi', 'Woman', 'Chinese'),
  Q('Ryan', 'Ryan', 'Dynamic man', 'Expressive English, slower'), Q('Aiden', 'Aiden', 'Sunny American man', 'Expressive English, slower'), Q('Ono_Anna', 'Ono Anna', 'Playful woman', 'Expressive Japanese, slower'),
  Q('Vivian', 'Vivian', 'Bright, edgy young woman', 'Expressive Chinese, slower'), Q('Serena', 'Serena', 'Warm, gentle young woman', 'Expressive Chinese, slower'), Q('Uncle_Fu', 'Uncle Fu', 'Low, mellow older man', 'Expressive Chinese, slower'), Q('Dylan', 'Dylan', 'Youthful Beijing man', 'Expressive Chinese, slower'), Q('Eric', 'Eric', 'Lively, husky Chengdu man', 'Expressive Chinese, slower'), Q('Sohee', 'Sohee', 'Warm, emotional woman', 'Expressive Korean, slower'),
];
// How high each Kokoro voice speaks by nature, in Hz. Measured by tests/live/narrator.mjs pitches.
export const NATURAL = { bm_george: 146, bm_fable: 123, bm_lewis: 87, bm_daniel: 126, bf_emma: 182, bf_isabella: 205, bf_alice: 237, bf_lily: 199, am_michael: 115, am_fenrir: 146, am_onyx: 89, am_puck: 119, am_echo: 110, am_eric: 161, am_liam: 123, am_adam: 123, af_heart: 195, af_bella: 195, af_nicole: 151, af_sarah: 203, af_kore: 155, af_aoede: 178, af_nova: 162, af_river: 184, af_sky: 174, af_jessica: 214, af_alloy: 148, am_santa: 184, jm_kumo: 94, jf_alpha: 273, jf_gongitsune: 243, jf_nezumi: 255, jf_tebukuro: 345, em_alex: 133, em_santa: 138, ef_dora: 181, ff_siwis: 211, im_nicola: 93, if_sara: 221, pm_alex: 142, pm_santa: 132, pf_dora: 184, hm_omega: 127, hm_psi: 136, hf_alpha: 210, hf_beta: 183, zm_yunjian: 120, zm_yunxi: 163, zm_yunxia: 289, zm_yunyang: 114, zf_xiaoxiao: 237, zf_xiaobei: 234, zf_xiaoni: 230, zf_xiaoyi: 296 };
export const naturalOf = (id) => NATURAL[String(id || '').replace('kokoro:', '')] || 0;
// A line to try a voice with, in the language it speaks.
export const SAMPLES = {
  English: 'Long ago, before the towers rose, the sea sang to us.', Japanese: '昔々、塔が建つ前、海は私たちに歌っていました。', Spanish: 'Hace mucho tiempo, antes de las torres, el mar nos cantaba.', French: 'Il y a longtemps, avant les tours, la mer chantait pour nous.',
  Korean: '아주 오래전, 탑이 세워지기 전에, 바다가 우리에게 노래했다.', German: 'Vor langer Zeit, bevor die Türme standen, sang uns das Meer.', Russian: 'Давным-давно, ещё до башен, море пело нам.',
  Italian: 'Tanto tempo fa, prima delle torri, il mare cantava per noi.', Portuguese: 'Há muito tempo, antes das torres, o mar cantava para nós.', Hindi: 'बहुत समय पहले, मीनारों से पहले, समुद्र हमारे लिए गाता था।', Chinese: '很久以前，在高塔建起之前，大海为我们歌唱。',
};
export const FIRST_VOICE = VOICES[0].id;
// Copies a recording. Kept its words and its pace best of the three tried (tests/live/narrator.mjs).
export const OWN_MODEL = 'qwen-tts-0.6B';
// What each engine downloads the first time it is used, in MB.
export const MODELS = { kokoro: 350, 'qwen-custom-voice-1.7B': 4500, 'qwen-custom-voice-0.6B': 2500, 'qwen-voice-design-1.7B': 4500, 'qwen-tts-1.7B': 4500, [OWN_MODEL]: 2500, 'chatterbox-tts': 3200, 'chatterbox-turbo': 4000, luxtts: 300, 'tada-1b': 4000, 'tada-3b-ml': 8000, omnivoice: 3300, 'whisper-base': 290, 'whisper-turbo': 1600 };
