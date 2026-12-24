import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fakeVoicebox } from './fake-voicebox.mjs';
import { DESIGNER, ENGINES } from '../shared/voices.js';
import { OWN_MODEL } from '../shared/narrator.js';
import { cleanUses, narratorFor } from '../shared/voiceuse.js';
import { pieces, say, split } from '../shared/aloud.js';
import { writeWav } from '../shared/wave.js';

const parts = (s, n) => split(s, n).map(([a, b]) => s.slice(a, b));
test('pieces: the first is one sentence, later ones hold several, no word is lost', () => {
  const s = 'Goro runs. He does not look back, though the bells are ringing. Dr. Sato waits by the gate! Will she come? ' + 'The long road goes on and on past the hills and the old mill, over the river, through the reeds and the mist, until nobody can say where it began or who first walked it with a lantern in one hand and a sword in the other, singing to keep the dark away. End.';
  const p = parts(s, 90); assert.equal(p[0], 'Goro runs.'); assert.ok(p[1].includes('Dr. Sato waits by the gate!')); assert.ok(p.every((x) => x.length <= 230));
  assert.equal(p.join(' ').replace(/\s+/g, ''), s.replace(/\s+/g, ''));
  assert.deepEqual(parts('昔々、海は歌っていた。塔が建った。', 12), ['昔々、海は歌っていた。', '塔が建った。']);
  assert.deepEqual(parts('x'.repeat(500)).map((x) => x.length), [230, 230, 40]); assert.deepEqual(split(' … '), []); assert.deepEqual(split(''), []);
});
test('what is written becomes what is said', () => {
  assert.equal(say('INT. HARBOR — NIGHT'), 'Interior, HARBOR, NIGHT'); assert.equal(say('Ch. 3 · **Ep. 4**'), 'Chapter 3, Episode 4'); assert.equal(say('EXT./INT. x\n y'), 'Exterior,/Interior, x y');
  const p = pieces([{ text: 'Harbor', pause: 0.5 }, { text: '—' }, { text: 'One. Two.' }]); assert.deepEqual(p.map((x) => [x.block, x.say, x.pause]), [[0, 'Harbor', 0.5], [2, 'One. Two.', 0.35]]);
});
const of = (voice) => ({ data: { narrator: { voiceId: 'v:a' }, voices: [{ id: 'a', name: 'A', ...voice }] } }), own = of({ src: 'own', samples: [{ asset: 'x', text: 'Hi' }], pace: 1.2, traits: { gender: 'Male' } });
test('read aloud is always the instant model, whatever Settings says', () => {
  const uses = { aloud: { own: 'qwen-tts-1.7B' }, draft: { own: 'qwen-tts-1.7B' } }; assert.deepEqual(cleanUses(uses), {});
  assert.equal(narratorFor({ data: {} }, 'aloud').preset, 'kokoro:bm_george');
  const q = narratorFor(own, 'aloud', uses, () => 215); assert.equal(q.model, 'kokoro'); assert.equal(q.pace, 1.2); assert.match(q.preset, /[a-z]f_/); assert.ok(!('hz' in q));
  assert.match(narratorFor(own, 'aloud', uses, () => 95).preset, /[a-z]m_/);
  assert.match(narratorFor(of({ src: 'design', traits: { gender: 'Female', lang: 'Japanese' }, lang: 'ja' }), 'aloud').preset, /jf_/);
  for (const m in ENGINES) assert.equal(narratorFor(of({ src: ENGINES[m].use, model: m, preset: 'qwen_custom_voice:Ryan', lang: 'de', samples: [{ asset: 'x', text: 'Hi' }] }), 'aloud').model, 'kokoro', m);
});
test('each use speaks with the model chosen for it, or the one set on the voice', () => {
  const uses = cleanUses({ take: { own: 'chatterbox-tts', design: 'kokoro' }, episode: { own: 'qwen-tts-1.7B', design: 'kokoro', preset: 'luxtts' }, line: { own: 'luxtts' }, motion: { own: 'kokoro' }, nope: { own: 'kokoro' } });
  assert.deepEqual(uses, { take: { own: 'chatterbox-tts' }, line: { own: 'luxtts' }, episode: { own: 'qwen-tts-1.7B', design: 'kokoro' }, motion: { own: 'kokoro' } });
  const model = (s, use) => narratorFor(s, use, uses, () => 0).model;
  assert.deepEqual(['take', 'line', 'episode', 'motion'].map((u) => model(own, u)), ['chatterbox-tts', 'luxtts', 'qwen-tts-1.7B', 'kokoro']);
  assert.equal(narratorFor(own, 'episode', uses).samples.length, 1); assert.equal(narratorFor(own, 'episode', {}).model, OWN_MODEL);
  const german = of({ src: 'own', samples: [{ asset: 'x', text: 'Hallo' }], lang: 'de', model: 'qwen-tts-0.6B' }), r = narratorFor(german, 'line', uses); assert.deepEqual([r.model, r.lang], ['qwen-tts-0.6B', 'de']); // LuxTTS only speaks English
  const design = of({ src: 'design', traits: {} }); assert.deepEqual([model(design, 'line'), model(design, 'episode')], [DESIGNER, 'kokoro']);
  assert.equal(model({ data: {} }, 'episode'), 'kokoro');
});

const dir = mkdtempSync(join(tmpdir(), 'ink-aloud-')); process.env.INKFRAME_HOME = join(dir, 'home'); process.env.INKFRAME_STATE = join(dir, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_VOICEBOX = 'http://vb';
test('server: refuses before setup, then speaks once and remembers', async () => {
  const lines = [], wav = () => new Response(writeWav({ rate: 24000, data: new Float32Array(2400) })), vb = fakeVoicebox(lines, wav), real = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => vb(String(u).replace('http://vb', ''), o.body && typeof o.body === 'string' ? JSON.parse(o.body) : undefined, o.method);
  try {
    const { aloud } = await import('../server/ai/aloud.mjs'), { Series } = await import('../server/db.mjs'), V = await import('../server/ai/voicebox.mjs'), { narrator } = await import('../server/ai/voiceuse.mjs'), { Settings } = await import('../server/db.mjs');
    const s = Series.create('Read', {});
    await assert.rejects(aloud(s.id, { text: 'Hello.' }), (e) => e.code === 'no_voicebox' && e.status === 409);
    await V.fetchModel('kokoro');
    const a = await aloud(s.id, { text: 'Hello.' }), b = await aloud(s.id, { text: 'Hello.' }); assert.equal(a, b); assert.equal(lines.length, 1); assert.equal(lines[0].text, '[Hello](/həlˈQ/).', 'George is British');
    Series.update(s.id, { data: { ...Series.get(s.id).data, narrator: { voiceId: 'v:x' }, voices: [{ id: 'x', name: 'X', src: 'design', traits: { gender: 'Male', accent: 'Scottish', pace: 'Slow' } }] } });
    const c = await aloud(s.id, { text: 'Hello.' }); assert.match(lines[1].text, /^\[Hello\]\(\/h.*oː\/\)/); assert.ok(c.length > a.length * 1.25, 'a slow narrator reads slowly'); lines.length = 1;
    assert.equal(await aloud(s.id, { text: 'Hello.', guide: true }), a, 'the wizards keep their own voice whatever the series chose'); assert.equal(lines.length, 1);
    Settings.set('voiceUses', { episode: { design: 'kokoro' } }); assert.deepEqual(['aloud', 'line', 'episode'].map((u) => narrator(Series.get(s.id), u).model), ['kokoro', DESIGNER, 'kokoro']);
    const ac = new AbortController(); ac.abort(); await assert.rejects(async () => aloud(s.id, { text: 'Gone.' }, ac.signal)); assert.equal(lines.length, 1);
    await assert.rejects(aloud(s.id, { text: ' ' }), /Nothing/);
  } finally { globalThis.fetch = real; }
});
