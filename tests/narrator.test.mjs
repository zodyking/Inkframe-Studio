import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pitchOf, readWav, stretch, writeWav } from '../shared/wave.js';
import { EFFECTS, FX_PRESETS, dress, effect, presetFx, strength } from '../shared/sfx.js';
import { SOUNDS } from '../shared/accents.js';
import { inAccent } from '../server/ai/sounds.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-voice-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_RETRY_MS = '1';
// Voicebox, standing in: the parts of its API the app uses, with models that have to be downloaded first.
const sine = (hz, seconds = 1, rate = 24000) => ({ rate, data: Float32Array.from({ length: rate * seconds }, (_, i) => 0.4 * Math.sin((2 * Math.PI * hz * i) / rate) + 0.2 * Math.sin((4 * Math.PI * hz * i) / rate)) });
const tone = Buffer.from(writeWav(sine(120))), states = {}; let crash = '';
const seen = { speech: [], downloads: [], profiles: [], samples: 0, imports: 0, effects: [], cleared: [] }, have = new Set(); let broken = '', flaky = 2, active = 0, most = 0;
const server = createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const raw = Buffer.concat(chunks), body = /json/.test(q.headers['content-type'] || '') ? JSON.parse(raw) : raw, send = (x, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
  if (q.url === '/health') return send({ status: 'healthy' });
  if (q.url === '/models/status') return send({ models: ['kokoro', 'qwen-tts-0.6B', 'qwen-custom-voice-1.7B', 'qwen-voice-design-1.7B', 'chatterbox-tts'].map((m) => ({ model_name: m, downloaded: have.has(m), downloading: false })) });
  if (q.url === '/models/download') { seen.downloads.push(body.model_name); if (flaky) { flaky--; broken = 'Connection error'; } else if (/^Conn/.test(broken)) broken = ''; if (!broken) have.add(body.model_name); return send({}); }
  if (q.url === '/models/download/cancel') return send({});
  if (q.url === '/tasks/active') return send({ downloads: broken ? [{ model_name: seen.downloads.at(-1), status: 'error', error: broken }] : [] });
  if (q.url === '/profiles' && q.method === 'GET') return send(seen.profiles.filter((p) => !p.gone));
  if (q.url === '/profiles') { const p = { id: `p${seen.profiles.length}`, sample_count: 0, ...body }; seen.profiles.push(p); return send(p); }
  if (/^\/profiles\/p\d+$/.test(q.url) && q.method === 'DELETE') { seen.profiles[+q.url.slice(11)].gone = true; return send({}); }
  if (/samples$/.test(q.url)) { seen.samples++; seen.profiles.at(-1).sample_count++; seen.words = raw.toString().match(/name="reference_text"\r\n\r\n(.*)/)?.[1]; return send({}); }
  if (q.url === '/generate') {
    const model = { kokoro: 'kokoro', qwen: `qwen-tts-${body.model_size}`, qwen_custom_voice: `qwen-custom-voice-${body.model_size}`, qwen_voice_design: 'qwen-voice-design-1.7B', chatterbox: 'chatterbox-tts' }[body.engine];
    if (!have.has(model)) return send({ detail: { code: 'speech_missing', message: 'not downloaded' } }, 409);
    seen.speech.push({ ...body, profile: seen.profiles[+body.profile_id.slice(1)] }); most = Math.max(most, ++active); const id = `g${seen.speech.length}`; states[id] = 0; setTimeout(() => { active--; states[id] = 1; }, 20); return send({ id, status: 'generating' });
  }
  if (q.url === '/generate/import') { seen.imports++; return send({ id: `i${seen.imports}` }); }
  if (/^\/effects\/preview/.test(q.url)) { seen.effects.push(body.effects_chain); r.writeHead(200, { 'content-type': 'audio/wav' }); return r.end(tone); }
  if (/^\/history\//.test(q.url)) { const id = q.url.slice(9); if (q.method === 'DELETE') { seen.cleared.push(id); return send({}); } return send({ id, status: states[id] ? (crash ? 'failed' : 'completed') : 'generating', error: crash }); }
  if (/^\/audio\//.test(q.url)) { r.writeHead(200, { 'content-type': 'audio/wav' }); return r.end(tone); }
  send({}, 404);
}).listen(0, '127.0.0.1');
await new Promise((f) => server.once('listening', f)); test.after(() => server.close());

const V = await import('../server/ai/voicebox.mjs'), { Series, Assets } = await import('../server/db.mjs');
const S = await import('../shared/voices.js'), { VOICES, SAMPLES, MODELS } = await import('../shared/narrator.js'), G = await import('../shared/grammar.js'), { applyOps } = await import('../shared/editor.js');
const of = (narrator, voices) => S.request(S.narratorVoice({ data: { narrator, voices } }));

test('nothing speaks until the narrator is set up, and the error says where', async () => {
  assert.equal(V.status().ready, false);
  await assert.rejects(V.speak({ text: 'Hi', voice: of() }), (e) => e.code === 'no_voicebox' && /Voices page/.test(e.message));
  process.env.INKFRAME_VOICEBOX = `http://127.0.0.1:${server.address().port}`;
  const notes = []; assert.equal((await V.setup({ step: (p) => notes.push(p) })).ready, true);
  assert.deepEqual(seen.downloads, ['kokoro', 'kokoro', 'kokoro'], 'a dropped connection is tried again'); assert.equal(notes.at(-1).done, notes.at(-1).total);
});
test('lines are read one at a time in the chosen voice and pace; delivery only goes where it is understood', async () => {
  const r = await Promise.all([V.speak({ text: 'One', direction: 'softly', voice: of({ voiceId: 'kokoro:bf_emma', pace: 0.8 }) }), V.speak({ text: 'Two', voice: of() })]);
  assert.equal(r[0].mime, 'audio/wav'); assert.equal(r[0].cost, 0); assert.equal(most, 1);
  assert.deepEqual(seen.speech.map((b) => [b.text, b.profile.preset_voice_id, b.language, b.instruct]), [['One', 'bf_emma', 'en', undefined], ['[Two](/tˈuː/)', 'bm_george', 'en', undefined]]);
  assert.ok(Math.abs(readWav(r[0].buf).data.length - 30000) < 10, 'slower is longer'); assert.equal(r[1].buf.length, tone.length);
  await V.speak({ text: 'Three', direction: 'softly', voice: of({ voiceId: 'qwen_custom_voice:Ryan' }) });
  assert.equal(seen.downloads.at(-1), 'qwen-custom-voice-1.7B', 'fetched on first use'); assert.equal(seen.speech.at(-1).instruct, 'softly'); assert.ok(V.status().models.includes('qwen-custom-voice-1.7B'));
  assert.equal(seen.cleared.length, 3, 'nothing is left behind in Voicebox');
});
test('a recording becomes one saved voice, and a failed download says why without blocking the next line', async () => {
  const s = Series.create('S', {}), a = Assets.add(s.id, { kind: 'audio', mime: 'audio/wav', buf: Buffer.from('RIFFme'), name: 'me' }).id, mine = of({ voiceId: 'own', own: { asset: a, text: 'Hello from me' } }), n = seen.profiles.length;
  broken = 'no disk space'; await assert.rejects(V.speak({ text: 'x', voice: mine }), /no disk space/); broken = '';
  await V.speak({ text: 'x', voice: mine }); await V.speak({ text: 'y', voice: mine });
  assert.equal(seen.profiles.length, n + 1); assert.equal(seen.samples, 1); assert.equal(seen.words, 'Hello from me'); assert.equal(seen.speech.at(-1).model_size, '0.6B'); assert.equal(seen.speech.at(-1).profile.voice_type, 'cloned');
});
test('a designed voice is spoken from its description, shaped afterwards, and a crash is said plainly', async () => {
  const v = S.cleanVoice({ id: 'a', name: 'Oni', src: 'design', traits: { gender: 'Male', age: 'Elderly', pitch: 'Very low', accent: 'Kansai', tone: ['Very gravelly'], pace: 'Slow' }, seed: 42, style: 'Solemn', fx: [{ type: 'reverb', params: { room_size: 9 } }, { type: 'nope' }] });
  await V.speak({ text: 'Hark', direction: 'whisper', voice: S.request(v) });
  const b = seen.speech.at(-1); assert.equal(b.seed, 42); assert.equal(b.instruct, 'whisper. Solemn'); assert.equal(b.profile.voice_type, 'designed'); assert.match(b.profile.design_prompt, /accent in every word\. An elderly man, very low pitch \(deep bass\)\. very gravelly tone\..*Kansai accent/); assert.doesNotMatch(b.profile.design_prompt, /pace/); assert.ok(b.profile.gone, 'descriptions are not hoarded');
  assert.equal(readWav((await V.speak({ text: 'Hark', voice: { ...S.request(v), fx: [] } })).buf).data.length, Math.ceil(24000 / 0.78), 'slow is what the app makes it, not a wish in the description');
  crash = 'CUDA out of memory'; const err = console.error; console.error = () => {}; await assert.rejects(V.speak({ text: 'x', voice: of() }), /ran out of memory/); console.error = err; crash = '';
  // Heard at once: a ready-made voice that says the accent's own sounds, moved to the pitch asked for.
  const low = await V.speak({ text: 'The water', voice: S.cleanRequest(S.quickRequest({ ...v.traits, pitch: 'Low', accent: 'Scottish' }, 'a')) }); assert.ok(Math.abs(pitchOf(readWav(low.buf)).mid - 92) < 6);
  assert.match(seen.speech.at(-1).text, /\[water\]\(\/wˈɔt.*r\/\)/); assert.equal(seen.speech.at(-1).profile.preset_voice_id[0], 'b');
});
test('pace changes the length and not the pitch, and pitch is measured from the sound', () => {
  for (const hz of [82, 140, 230, 330]) assert.ok(Math.abs(pitchOf(sine(hz)).mid - hz) < hz * 0.02, `${hz}`);
  for (const k of [0.6, 1.4]) { const x = stretch(sine(150, 2), k); assert.ok(Math.abs(x.data.length - 48000 / k) < 2); assert.ok(Math.abs(pitchOf(x).mid - 150) < 4); let m = 0; for (const y of x.data) m = Math.max(m, Math.abs(y)); assert.ok(m < 0.8 && m > 0.4); }
  assert.equal(pitchOf({ rate: 24000, data: new Float32Array(24000) }).mid, 0);
});
test('an accent changes how words sound, and only for a voice that can take it on', () => {
  const said = new Map(Object.keys(SOUNDS).map((k) => [k, inAccent("Long ago, before the towers rose, the sea sang to us. Nobody remembers Akira's thirty burning words.", k)]));
  assert.equal(new Set(said.values()).size, said.size, 'no two accents are the same'); for (const x of said.values()) assert.equal(x.replace(/\[([^\]]+)\]\(\/[^/]+\/\)/g, '$1'), "Long ago, before the towers rose, the sea sang to us. Nobody remembers Akira's thirty burning words.", 'every word is still there');
  assert.ok(Object.values(SOUNDS).every((a) => !a.voices || [...a.voices.m, ...a.voices.f].every((id) => VOICES.some((v) => v.id === `kokoro:${id}`))));
  assert.equal(inAccent('Tea at 9, Zorblax', 'Kansai'), 'Tea at 9, Zorblax'); assert.match(inAccent('Tea at 9, Zorblax', 'German'), / 9, Zorblax$/);
  const ask = (v) => S.request({ src: 'preset', ...v }); assert.equal(ask({ preset: 'kokoro:bm_george' }).accent, 'British RP', 'a British voice sounds British'); assert.equal(ask({ preset: 'kokoro:am_michael', accent: 'Irish' }).accent, 'Irish');
  assert.equal(ask({ preset: 'kokoro:jf_alpha', accent: 'Irish' }).accent, undefined, 'only in English'); assert.equal(ask({ preset: 'qwen_custom_voice:Ryan', accent: 'Irish' }).accent, undefined); assert.equal(S.request({ src: 'own', accent: 'Irish' }).accent, undefined);
  assert.deepEqual(S.PACES.map((pace) => S.request({ src: 'design', traits: { pace } }).pace), S.RATES); assert.deepEqual(S.RATES.map(S.paceAt), S.PACES);
});
test('effects do what they say, keep the voice as loud as it was, and can be weakened', () => {
  const v = sine(140, 2), hz = (fx) => pitchOf(dress(v, { fx })).mid, loud = (x) => Math.sqrt(x.data.slice(4800, 43200).reduce((a, y) => a + y * y, 0) / 38400);
  for (const n of [-7, -3, 4, 8]) assert.ok(Math.abs(12 * Math.log2(hz([effect('pitch_shift', { semitones: n })]) / 140) - n) < 0.4, `${n}`);
  assert.ok(Math.abs(hz([effect('size', { semitones: -4 })]) - 140) < 4, 'a bigger body at the same pitch'); assert.ok(Math.abs(hz([effect('monotone', { hz: 200 })]) - 200) < 5);
  for (const [name, fx] of Object.values(FX_PRESETS).flat()) { const x = dress(v, { fx }); assert.ok(x.data.every((y) => Number.isFinite(y) && Math.abs(y) <= 1), name); assert.ok(x.data.length >= v.data.length); if (!/Behind|Underwater|Phone|Radio|Walkie|Mega|Intercom|Old/.test(name)) assert.ok(Math.abs(20 * Math.log10(loud(x) / loud(v))) < 7, `${name} ${loud(x) / loud(v)}`); assert.deepEqual(strength(fx, 1), S.cleanFx(fx), name); }
  assert.deepEqual(dress(v, { fx: strength([effect('drive'), effect('ring')], 0) }).data.slice(5000, 5005).map((x) => Math.round(x * 100)), v.data.slice(5000, 5005).map((x) => Math.round(x * 100)), 'no strength, no effect');
  assert.ok(dress(v, { fx: [effect('gain', { gain_db: -12 })] }).data.every((y, i) => Math.abs(y - v.data[i] * 0.2512) < 1e-3)); assert.equal(presetFx('Demon')[0].type, 'pitch_shift'); assert.ok(Object.values(EFFECTS).every((x) => x.params.every((p) => p.def >= p.min && p.def <= p.max)));
});
test('older narrator choices still speak, and a studio voice can take over', () => {
  const n = (narrator, voices) => S.narratorVoice({ data: { narrator, voices } });
  assert.equal(n({ voiceId: 'Puck' }).preset, VOICES[0].id); assert.equal(of({ voiceId: 'own', own: { asset: 'a', text: ' ' } }).samples.length, 0); assert.equal(n({ pace: 9 }).pace, 2);
  assert.equal(n({ voiceId: 'v:x' }, [{ id: 'x', name: 'X', src: 'design' }]).name, 'X'); assert.equal(n({ voiceId: 'v:gone' }, []).preset, VOICES[0].id);
  assert.equal(new Set(VOICES.map((v) => v.id)).size, VOICES.length); assert.ok(VOICES.every((v) => MODELS[v.model])); assert.ok(Object.keys(S.ENGINES).every((m) => MODELS[m]));
  assert.equal(of({ voiceId: 'kokoro:jm_kumo' }).lang, 'ja'); assert.equal(S.request({ src: 'preset', preset: 'kokoro:jm_kumo', lang: 'en' }).lang, 'en', 'English with a Japanese voice');
  assert.equal(S.cleanRequest({ model: 'kokoro', preset: 'qwen_custom_voice:Ryan' }), null); assert.equal(S.cleanRequest({ model: 'rm' }), null);
});
test('a character voice always says gender, age, pitch, accent and pace, even when only a mood was written', () => {
  const t = (d) => S.traitsOf({ data: d }), say = (d) => S.describe(t(d));
  assert.match(say({ gender: 'Male', age: '48', voiceDesc: 'Booming, hearty baritone' }), /^The voice of a man in his fifties, medium-low pitch \(baritone\), neutral accent, natural pace, warm, rich tone\. Booming, hearty baritone$/);
  assert.match(say({ gender: 'Female', age: '16' }), /a teenage girl, medium pitch/); assert.match(say({ summary: 'He guards the hill his father left him.', age: '300', build: 'Massive' }), /a man in his thirties, low pitch/);
  assert.match(say({ gender: 'Male', age: '20', voiceGender: 'Female', voiceAge: 'Elderly', voicePitch: 'High', voiceAccent: 'Scottish', voiceLang: 'Japanese', voicePace: 'Fast', voiceTone: ['Very husky'] }), /an elderly woman, high pitch \(soprano\), Scottish accent, speaking Japanese, fast pace, very husky tone/);
  assert.deepEqual(S.toneList(S.toneMap(['very Husky', 'Slightly warm', 'Bright', 'like rain'])), ['Slightly warm', 'Very husky', 'Bright', 'like rain']);
});
test('a speech too long for one clip goes on in the next shot, word for word', () => {
  const text = 'I have waited nine years for this night. Every winter I walked down to the pier alone. You never wrote, not even once. So tell me why I should open that gate for you now.';
  const f = { id: '1', shot: 'Medium', cast: [{ id: 'a' }], dialogue: [{ id: 'd', speaker: 'a', text }] };
  const [s] = G.polish([{ id: 's', shots: [f] }], { name: () => 'Aki' }); assert.ok(s.shots.length > 1);
  assert.equal(s.shots.flatMap((x) => x.dialogue).map((d) => d.text).join(' '), text); assert.equal(s.shots[1].action, 'Aki goes on'); assert.ok(s.shots.every((x) => !G.endless(x)));
  const e = { type: 'episode', data: { format: 'limited', scenes: [{ id: 's', shots: [f] }] } }, [x] = G.reviewScene(e, e.data.scenes[0], 0, () => 'Aki'); assert.equal(x.kind, 'long');
  assert.equal(applyOps(e.data, x.fix.ops).scenes[0].shots.length, s.shots.length);
  assert.equal(G.polish([{ id: 's', shots: [{ ...f, dialogue: [{ ...f.dialogue[0], text: 'word '.repeat(60) }] }] }])[0].shots.length, 1, 'nowhere to break');
});
test('the empty Japanese dictionary is pointed at the one that is there, and crash reports stay off the screen', () => {
  const run = join(root, 'run'), lite = join(run, '_MEI1', 'unidic_lite', 'dicdir'); mkdirSync(lite, { recursive: true }); writeFileSync(join(lite, 'mecabrc'), 'rc'); mkdirSync(join(run, '_MEI1', 'unidic'));
  V.dictionary(run); V.dictionary(run); assert.equal(readFileSync(join(run, '_MEI1', 'unidic', 'dicdir', 'mecabrc'), 'utf8'), 'rc');
  const crash = "Internal error: Failed initializing MeCab. arguments: [b'-r', b'C:\\Users\\Me\\AppData\\Local\\Temp\\_MEI1\\unidic']"; const err = console.error; console.error = () => {}; const said = V.plain(crash, 500); console.error = err;
  assert.doesNotMatch(said, /MeCab|Users/); assert.equal(V.plain('Voice not found', 404), 'Voice not found'); assert.equal(V.plain(null, 502), 'Voicebox error 502');
  assert.ok(VOICES.every((v) => SAMPLES[S.langOfPreset(v.id)]));
});

test('an accent can be light or strong, and a described voice with one is born in that language', async () => {
  const say = (n) => inAccent('The river village', 'Japanese', n); assert.notEqual(say(1), say(2)); assert.notEqual(say(2), say(3)); assert.equal(inAccent('The river village', 'Japanese'), say(2), 'medium unless asked');
  assert.deepEqual(S.strengths('Japanese'), [1, 2, 3]); assert.deepEqual(S.strengths('Scottish'), [], 'only one way: nothing to set');
  const v = (x) => S.cleanVoice({ id: 'x', src: 'preset', preset: 'kokoro:am_michael', accent: 'Japanese', ...x }); assert.equal(S.request(v({ strength: 3 })).strength, 3); assert.equal(S.request(v({ strength: 9 })).strength, 2); assert.equal(S.cleanRequest(S.request(v({ strength: 1 }))).strength, 1);
  const t = { ...S.NEUTRAL, accent: 'Japanese' }; assert.equal(S.homeOf(t).lang, 'ja'); assert.equal(S.homeOf({ ...t, strength: 1 }), null); assert.equal(S.homeOf({ ...t, lang: 'French' }), null); assert.equal(S.homeOf({ ...t, accent: 'Irish' }), null);
  for (const [k, l] of Object.entries(S.HOMES)) { assert.ok(SAMPLES[S.LANGS[l]], k); assert.ok(S.ENGINES[S.DESIGNER].langs.includes(l), k); }
  const sid = Series.create('A', {}).id, kept = [], save = (r, text) => { kept.push(text); return Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: text }).id; }, n = () => seen.speech.length;
  let at = n(); const a = await V.audition({ traits: t, text: 'The gate opens at dawn.', seed: 5, save }), spoken = seen.speech.slice(at);
  assert.equal(spoken[0].language, 'ja'); assert.match(spoken[0].profile.design_prompt, /^A native Japanese speaker/); assert.equal(spoken.at(-1).engine, 'chatterbox'); assert.equal(spoken.at(-1).language, 'en'); assert.equal(spoken.at(-1).text, 'The gate opens at dawn.');
  assert.deepEqual(kept, [SAMPLES.Japanese, 'The gate opens at dawn.']); assert.equal(seen.words, SAMPLES.Japanese); assert.notEqual(a.take, a.ref); assert.equal(a.text, SAMPLES.Japanese);
  at = n(); const b = await V.audition({ traits: S.NEUTRAL, text: 'The gate opens at dawn.', seed: 5, save }); assert.equal(b.take, b.ref); assert.ok(seen.speech.slice(at).every((x) => x.engine === 'qwen_voice_design')); assert.ok(n() - at <= 2, 'at most one more try');
});

test('the page only offers what a model can do', () => {
  assert.ok(S.can('chatterbox-turbo', 'tags')); assert.ok(!S.can('chatterbox-tts', 'tags')); assert.ok(S.can('kokoro', 'accent')); assert.ok(!S.can('kokoro', 'act')); assert.ok(!S.can('qwen-tts-1.7B', 'accent')); assert.ok(S.can('qwen-tts-1.7B', 'copy'));
});
