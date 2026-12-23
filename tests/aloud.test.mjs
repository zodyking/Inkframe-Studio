import test from 'node:test'; import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fakeVoicebox } from './fake-voicebox.mjs';
import { aloudVoice, keepsUp, pieces, say, split } from '../shared/aloud.js';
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
test('the voice: ready-made voices read themselves, slow ones get a close stand-in unless asked for exactly', () => {
  const of = (voice) => ({ data: { narrator: { voiceId: 'v:a' }, voices: [{ id: 'a', name: 'A', ...voice }] } });
  assert.deepEqual([aloudVoice({ data: {} }).preset, aloudVoice({ data: {} }).quick], ['kokoro:bm_george', false]);
  const own = of({ src: 'own', samples: [{ asset: 'x', text: 'Hi' }], pace: 1.2, traits: { gender: 'Male' } });
  assert.equal(keepsUp(own.data.voices[0]), false);
  const q = aloudVoice(own, { hz: 215 }); assert.equal(q.model, 'kokoro'); assert.equal(q.quick, true); assert.equal(q.pace, 1.2); assert.match(q.preset, /[a-z]f_/); assert.ok(!('hz' in q));
  assert.match(aloudVoice(own, { hz: 95 }).preset, /[a-z]m_/);
  assert.equal(aloudVoice(own, { exact: true }).samples.length, 1); assert.equal(aloudVoice(own, { card: 'cuda' }).quick, false);
  assert.equal(aloudVoice(of({ src: 'own', samples: [] }), { exact: true }).model, 'kokoro');
  assert.match(aloudVoice(of({ src: 'design', traits: { gender: 'Female', lang: 'Japanese' }, lang: 'ja' })).preset, /jf_/);
});

const dir = mkdtempSync(join(tmpdir(), 'ink-aloud-')); process.env.INKFRAME_HOME = join(dir, 'home'); process.env.INKFRAME_STATE = join(dir, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_VOICEBOX = 'http://vb';
test('server: refuses before setup, then speaks once and remembers', async () => {
  const lines = [], wav = () => new Response(writeWav({ rate: 24000, data: new Float32Array(2400) })), vb = fakeVoicebox(lines, wav), real = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => vb(String(u).replace('http://vb', ''), o.body && typeof o.body === 'string' ? JSON.parse(o.body) : undefined, o.method);
  try {
    const { aloud, readerVoice } = await import('../server/ai/aloud.mjs'), { Series } = await import('../server/db.mjs'), V = await import('../server/ai/voicebox.mjs');
    const s = Series.create('Read', {});
    await assert.rejects(aloud(s.id, { text: 'Hello.' }), (e) => e.code === 'no_voicebox' && e.status === 409);
    await V.fetchModel('kokoro'); assert.equal(readerVoice(s.id).preset, 'kokoro:bm_george');
    const a = await aloud(s.id, { text: 'Hello.' }), b = await aloud(s.id, { text: 'Hello.' }); assert.equal(a, b); assert.equal(lines.length, 1); assert.equal(lines[0].text, '[Hello](/həlˈQ/).', 'George is British');
    Series.update(s.id, { data: { ...Series.get(s.id).data, narrator: { voiceId: 'v:x' }, voices: [{ id: 'x', name: 'X', src: 'design', traits: { gender: 'Male', accent: 'Scottish', pace: 'Slow' } }] } });
    const c = await aloud(s.id, { text: 'Hello.' }); assert.match(lines[1].text, /^\[Hello\]\(\/h.*oː\/\)/); assert.ok(c.length > a.length * 1.25, 'a slow narrator reads slowly'); lines.length = 1;
    const ac = new AbortController(); ac.abort(); await assert.rejects(async () => aloud(s.id, { text: 'Gone.' }, ac.signal)); assert.equal(lines.length, 1);
    await assert.rejects(aloud(s.id, { text: ' ' }), /Nothing/);
  } finally { globalThis.fetch = real; }
});
