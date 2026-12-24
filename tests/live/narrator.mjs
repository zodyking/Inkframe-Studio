// Sets up the real narrator from nothing and records a line with it. Downloads about 1 GB, so it is run by hand or
// by the "Narrator" workflow, never by npm test. Usage: node tests/live/narrator.mjs <presets|accents|native-<design|clone|clone17|chatter|actor>-<language>|languages|own|expressive|design|laughs|audition-<accent>|guide|pitches> [output folder]
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// A space in the path, like the real one.
const root = mkdtempSync(join(tmpdir(), 'ink narrator-')); process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'InkFrame Studio'); process.env.INKFRAME_LEGACY = '';
const { presetFx } = await import('../../shared/sfx.js');
const V = await import('../../server/ai/voicebox.mjs'), { VOICES, SAMPLES } = await import('../../shared/narrator.js'), S = await import('../../shared/voices.js'), { pitchOf, readWav } = await import('../../shared/wave.js'), { Series, Assets } = await import('../../server/db.mjs');
const [part = 'presets', out] = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a);
let said = 0;
const s = await V.setup({ step: (p) => { if (p.note !== 'Ready' && Date.now() - said < 5000) return; said = Date.now(); log(`${p.done}/${p.total}`, p.note); } });
assert.equal(s.ready, true); log('kept:', readdirSync(join(process.env.INKFRAME_STATE, 'voicebox')).join(', '));
const seconds = (b) => { const at = b.indexOf('data'); return b.readUInt32LE(at + 4) / b.readUInt32LE(28); };
const loud = (b) => { let m = 0; for (let i = b.indexOf('data') + 8; i + 1 < b.length; i += 2) m = Math.max(m, Math.abs(b.readInt16LE(i))); return m; };
const text = 'Long ago, before the towers rose, the sea sang to us. Nobody remembers the words.', other = 'The gate opens at dawn, and it will not open twice. Bring the lantern, and come alone.';
const words = (t) => t.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
await V.fetchModel('whisper-base');
// Spoken, heard back by Whisper: nearly every word has to be there, at a speed people talk at.
async function record(name, narrator, line = text, lang = 'en', direction = '') {
  // A narrator's settings, or a request of the Voice Studio.
  const a = Date.now(), r = await V.speak({ text: line, direction, voice: narrator.model ? narrator : S.request(S.narratorVoice({ data: { narrator } })) }), took = (Date.now() - a) / 1000, long = seconds(r.buf);
  if (out) writeFileSync(join(out, `${name}.wav`), r.buf);
  const form = new FormData(); form.set('file', new Blob([r.buf], { type: 'audio/wav' }), 'a.wav'); form.set('model', 'base'); form.set('language', lang);
  const heard = (await V.call('/transcribe', { form })).text;
  if (lang !== 'en') { // Other scripts: how many of its letters come back, since words aren't spaced the same way.
    const letters = (t) => [...t.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}]/gu, '')], have = new Set(letters(heard)), part = (t) => letters(t).filter((x) => have.has(x)).length / letters(t).length;
    // Spoken Hindi and Urdu are one language, and Whisper writes down either script.
    const share = Math.max(part(line), lang === 'hi' ? part('بہت سمے پہلے، میناروں سے پہلے، سمندر ہمارے لیے گاتا تھا') : 0);
    log(name, `${long.toFixed(1)}s of sound in ${took.toFixed(1)}s, ${Math.round(share * 100)}% of its letters heard: ${heard}`);
    return { ok: share >= (/ja|zh|hi/.test(lang) ? 0.4 : 0.8) && loud(r.buf) > 3000 && long > 1, name };
  }
  const hz = pitchOf(readWav(r.buf)).mid, said = words(line.replace(/\[.*?\]/g, '')), have = new Set(words(heard)), share = said.filter((w) => have.has(w)).length / said.length;
  log(name, `${long.toFixed(1)}s of sound in ${took.toFixed(1)}s, ${(said.length / long).toFixed(1)} words a second, ${Math.round(share * 100)}% heard, ${Math.round(hz)} Hz: ${heard}`);
  return { buf: r.buf, hz, ok: share >= 0.8 && said.length / long < 4.5 && said.length / long > 1.2 && loud(r.buf) > 3000, name };
}
const all = []; const add = async (...a) => { all.push(await record(...a)); return all.at(-1).buf; };
if (part === 'presets') {
  const george = await add('george', {}), slow = await add('george-slow', { pace: 0.8 }); assert.ok(seconds(slow) > seconds(george) * 1.1, 'pace');
  await add('emma', { voiceId: 'kokoro:bf_emma' });
} else if (part === 'accents') {
  // Words spelled out in sounds have to reach the engine as sounds: heard as the same words, and not as American.
  const plain = S.cleanRequest({ model: 'kokoro', preset: 'kokoro:am_michael', lang: 'en' }), flat = await add('plain', plain);
  for (const accent of ['British RP', 'Scottish', 'Irish', 'Australian', 'Southern American', 'Indian', 'French', 'German', 'Russian', 'Japanese', 'Korean', 'Chinese', 'Italian']) await add(accent, S.cleanRequest(S.quickRequest({ ...S.NEUTRAL, accent }, 'a')));
  assert.notDeepEqual(await add('same-voice', { ...plain, accent: 'Scottish' }), flat, 'the accent changes the sound');
} else if (part.startsWith('audition')) {
  // The way the page makes a voice: one audition, then a new line in the chosen voice.
  const accent = part.split('-')[1] || '', sid = Series.create('Live', {}).id, traits = { ...S.NEUTRAL, accent }, save = (r, said) => Assets.add(sid, { kind: 'audio', mime: r.mime, buf: r.buf, name: said }).id;
  const a = await V.audition({ traits, text, seed: 7, save }), first = pitchOf(readWav(Assets.bytes(a.take))).mid; log('audition', `${Math.round(first)} Hz, asked ${S.hzOf(traits)}`, a.text);
  await add('chosen', S.request(S.cleanVoice({ id: 'x', src: 'own', samples: [{ asset: a.ref, text: a.text }], model: S.copierFor(traits), traits, was: {} })), other);
  if (Math.abs(12 * Math.log2(all.at(-1).hz / first)) > 3) all.at(-1).ok = false; // still the same speaker
} else if (part.startsWith('native')) {
  // Which way of making a voice gives a believable accent? One Japanese speaker of English, made every way there is, and
  // heard twice: as English (is every word there?) and with no language given (is it taken for a Japanese speaker?).
  const how = part.split('-')[1], accent = part.split('-')[2] || 'Japanese', code = S.codeOf(accent), lines = ['I heard the bell last night. Three times it rang, and then the whole village fell silent.', other];
  const sid = Series.create('Live', {}).id, hear = async (buf, lang) => { const f = new FormData(); f.set('file', new Blob([buf], { type: 'audio/wav' }), 'a.wav'); f.set('model', 'base'); if (lang) f.set('language', lang); return (await V.call('/transcribe', { form: f })).text.trim(); };
  const tell = async (name, voice, l = lines) => { for (const [i, line] of l.entries()) { try { const a = Date.now(), r = await V.speak({ text: line, voice }), w = words(line), h = new Set(words(await hear(r.buf, voice.said || 'en'))); if (out) writeFileSync(join(out, `${accent} ${name} ${i}.wav`), r.buf); log('NATIVE', accent, name, i, `${((Date.now() - a) / 1000).toFixed(0)}s for ${seconds(r.buf).toFixed(1)}s, ${Math.round(w.filter((x) => h.has(x)).length / w.length * 100)}% heard, ${Math.round(pitchOf(readWav(r.buf)).mid)} Hz | ${await hear(r.buf)}`); if (!i) tell.last = r.buf; } catch (e) { log('NATIVE', name, 'FAILED', e.message); } } };
  for (const gender of ['Male', 'Female']) {
    const t = { ...S.NEUTRAL, gender, accent }, plain = S.designPrompt({ ...t, accent: '' }), g = gender[0], home = SAMPLES[accent];
    const design = (prompt, lang = 'en') => ({ model: S.DESIGNER, prompt, lang, seed: 7, fx: [], pace: 1, style: '' });
    if (how === 'actor') { for (const id of { Japanese: ['Ono_Anna'], Korean: ['Sohee'] }[accent] || []) if (g === 'F') await tell(`actor ${id}`, { model: 'qwen-custom-voice-0.6B', preset: `qwen_custom_voice:${id}`, lang: 'en', seed: 7, fx: [], pace: 1, style: '' }); continue; }
    if (how === 'design') {
      await tell(`${g} draft`, { ...S.cleanRequest(S.quickRequest(t, 'a')), pace: 1 });
      await tell(`${g} prompt`, design(S.designPrompt(t))); await tell(`${g} prompt, ${code} mode`, design(S.designPrompt(t), code)); await tell(`${g} native ${code} mode`, design(`A native ${accent} speaker. ${plain}`, code)); continue;
    }
    // The voice first speaks its own language, and that recording is what the English copies.
    await V.speak({ text: home, voice: design(`A native ${accent} speaker. ${plain}`, code) }).then((r) => { tell.last = r.buf; }); log('home', g, await hear(tell.last, code));
    const asset = Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf: tell.last, name: g }).id, own = (model, lang) => ({ model, lang, samples: [{ asset, text: home }], seed: 7, fx: [], pace: 1, style: '' });
    if (how === 'clone') { await tell(`${g} clone`, own('qwen-tts-0.6B', 'en')); await tell(`${g} clone, ${code} mode`, own('qwen-tts-0.6B', code)); }
    if (how === 'clone17') await tell(`${g} clone 1.7`, own('qwen-tts-1.7B', 'en'));
    if (how === 'chatter') await tell(`${g} chatterbox`, own('chatterbox-tts', 'en'));
  }
} else if (part === 'languages') {
  for (const [id, lang] of [['jm_kumo', 'ja'], ['jf_alpha', 'ja'], ['ef_dora', 'es'], ['ff_siwis', 'fr'], ['if_sara', 'it'], ['pf_dora', 'pt'], ['hf_alpha', 'hi'], ['zf_xiaoxiao', 'zh']]) {
    const voice = VOICES.find((v) => v.id === `kokoro:${id}`); await add(id, { voiceId: voice.id }, SAMPLES[voice.lang], lang).catch((e) => { log(id, 'FAILED', e.message); all.push({ name: id, ok: false }); });
  }
} else if (part === 'expressive') await add('ryan', { voiceId: 'qwen_custom_voice:Ryan' }, text, 'en', 'Whispering, full of dread');
else if (part === 'design') {
  // The same traits, heard at once and made for real: a deep old man and a bright girl have to end up apart.
  const oni = { gender: 'Male', age: 'Elderly', pitch: 'Very low', pace: 'Slow', tone: ['Very gravelly'], accent: 'British RP', lang: 'English' }, girl = { gender: 'Female', age: 'Teen', pitch: 'High', pace: 'Quick', tone: ['Bright'], accent: 'Neutral American', lang: 'English' };
  for (const [n, t] of Object.entries({ oni, girl })) { await add(`${n}-quick`, S.cleanRequest(S.quickRequest(t, n))); const got = all.at(-1).hz, want = S.hzOf(t); if (Math.abs(12 * Math.log2(got / want)) > 3) { log(n, `asked ${want} Hz, got ${Math.round(got)}`); all.at(-1).ok = false; } }
  for (const [n, t] of Object.entries({ oni, girl })) await add(n, S.request(S.cleanVoice({ id: n, src: 'design', traits: t, seed: 7 })));
  assert.ok(all.at(-1).hz > all.at(-2).hz * 1.4, 'designed voices differ');
  await add('oni-room', S.request(S.cleanVoice({ id: 'x', src: 'preset', preset: 'kokoro:bm_george', fx: presetFx('Inner thought') })));
} else if (part === 'guide') {
  // The wizard's and the welcome's lines, shipped with the app in web/public/guide. Only those without a recording:
  // to record a changed line, delete its mp3 first.
  const lines = { ...(await import('../../shared/wizard.js')).LINES, ...(await import('../../shared/welcome.js')).WELCOME, ...(await import('../../shared/creator.js')).SAID };
  for (const [id, line] of Object.entries(lines)) if (!existsSync(new URL(`../../web/public/guide/${id}.mp3`, import.meta.url))) await add(id, {}, line);
} else if (part === 'pitches') {
  // How high every ready-made Kokoro voice speaks by nature: the table in shared/narrator.js.
  const table = {}; for (const v of VOICES.filter((x) => x.model === 'kokoro')) { const r = await V.speak({ text: SAMPLES[v.lang], voice: S.request(S.cleanVoice({ id: 'x', src: 'preset', preset: v.id })) }); table[v.id.slice(7)] = Math.round(pitchOf(readWav(r.buf)).mid); }
  log('pitches', JSON.stringify(table));
} else if (part === 'laughs') {
  const buf = await add('recording', {}), sid = Series.create('Live', {}).id, asset = Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf, name: 'me' }).id;
  await add('turbo', S.request(S.cleanVoice({ id: 't', src: 'own', samples: [{ asset, text }], model: 'chatterbox-turbo' })), `[chuckle] ${other}`);
  log('listening:', (await V.hear({ asset, lang: 'en' })).text);
}
else {
  // A recording, cloned: here the first voice stands in for the user's.
  const buf = await add('recording', {}), sid = Series.create('Live', {}).id, asset = Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf, name: 'me' }).id;
  await add('own', { voiceId: 'own', own: { asset, text } }, other); await add('own-again', { voiceId: 'own', own: { asset, text } });
}
log('engines:', JSON.stringify((await V.engines()).disk)); await V.stop(); log('stopped'); await V.remove(); assert.equal(V.status().ready, false); log('removed');
assert.deepEqual(all.filter((x) => !x.ok).map((x) => x.name), [], 'not spoken well');
process.exit(0);
