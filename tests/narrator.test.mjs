import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'ink-voice-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_RETRY_MS = '1';
// Voicebox, standing in: the parts of its API the app uses, with models that have to be downloaded first.
const seen = { speech: [], downloads: [], profiles: [], samples: 0 }, have = new Set(); let broken = '', flaky = 2, active = 0, most = 0;
const server = createServer(async (q, r) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const raw = Buffer.concat(chunks), body = /json/.test(q.headers['content-type'] || '') ? JSON.parse(raw) : raw, send = (x, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(x)); };
  if (q.url === '/health') return send({ status: 'healthy' });
  if (q.url === '/models/status') return send({ models: ['kokoro', 'qwen-tts-0.6B', 'qwen-custom-voice-1.7B'].map((m) => ({ model_name: m, downloaded: have.has(m), downloading: false })) });
  if (q.url === '/models/download') { seen.downloads.push(body.model_name); if (flaky) { flaky--; broken = 'Connection error'; } else if (/^Conn/.test(broken)) broken = ''; if (!broken) have.add(body.model_name); return send({}); }
  if (q.url === '/models/download/cancel') return send({});
  if (q.url === '/tasks/active') return send({ downloads: broken ? [{ model_name: seen.downloads.at(-1), status: 'error', error: broken }] : [] });
  if (q.url === '/profiles' && q.method === 'GET') return send(seen.profiles);
  if (q.url === '/profiles') { const p = { id: `p${seen.profiles.length}`, sample_count: 0, ...body }; seen.profiles.push(p); return send(p); }
  if (/samples$/.test(q.url)) { seen.samples++; seen.profiles.at(-1).sample_count = 1; assert.match(raw.toString('latin1'), /name="reference_text"\r\n\r\nHello from me/); return send({}); }
  if (q.url === '/v1/audio/speech') {
    const model = body.voice.startsWith('qwen') ? 'qwen-custom-voice-1.7B' : body.voice.startsWith('p') ? body.model : 'kokoro';
    if (!have.has(model)) return send({ error: { message: 'not downloaded', code: 'model_not_downloaded' } }, 400);
    seen.speech.push(body); most = Math.max(most, ++active); await new Promise((f) => setTimeout(f, 20)); active--;
    r.writeHead(200, { 'content-type': 'audio/wav' }); return r.end('RIFFwave');
  }
  send({}, 404);
}).listen(0, '127.0.0.1');
await new Promise((f) => server.once('listening', f)); test.after(() => server.close());

const V = await import('../server/ai/voicebox.mjs'), { Series, Assets } = await import('../server/db.mjs');
const { narratorOf, VOICES, SAMPLES, MODELS } = await import('../shared/narrator.js'), G = await import('../shared/grammar.js'), { applyOps } = await import('../shared/editor.js');
const of = (narrator) => narratorOf({ data: { narrator } });

test('nothing speaks until the narrator is set up, and the error says where', async () => {
  assert.equal(V.status().ready, false);
  await assert.rejects(V.speak({ text: 'Hi', narrator: of() }), (e) => e.code === 'no_voicebox' && /Voices page/.test(e.message));
  process.env.INKFRAME_VOICEBOX = `http://127.0.0.1:${server.address().port}`;
  const notes = []; assert.equal((await V.setup({ step: (p) => notes.push(p) })).ready, true);
  assert.deepEqual(seen.downloads, ['kokoro', 'kokoro', 'kokoro'], 'a dropped connection is tried again'); assert.equal(notes.at(-1).done, notes.at(-1).total);
});
test('lines are read one at a time in the chosen voice and pace; delivery only goes where it is understood', async () => {
  const r = await Promise.all([V.speak({ text: 'One', direction: 'softly', narrator: of({ voiceId: 'kokoro:bf_emma', pace: 0.8 }) }), V.speak({ text: 'Two', narrator: of() })]);
  assert.equal(r[0].mime, 'audio/wav'); assert.equal(r[0].cost, 0); assert.equal(most, 1);
  assert.deepEqual(seen.speech.map((b) => [b.input, b.voice, b.speed, b.instructions]), [['One', 'kokoro:bf_emma', 0.8, undefined], ['Two', 'kokoro:bm_george', 1, undefined]]);
  await V.speak({ text: 'Three', direction: 'softly', narrator: of({ voiceId: 'qwen_custom_voice:Ryan' }) });
  assert.equal(seen.downloads.at(-1), 'qwen-custom-voice-1.7B', 'fetched on first use'); assert.equal(seen.speech.at(-1).instructions, 'softly'); assert.ok(V.status().models.includes('qwen-custom-voice-1.7B'));
});
test('a recording becomes one saved voice, and a failed download says why without blocking the next line', async () => {
  const s = Series.create('S', {}), a = Assets.add(s.id, { kind: 'audio', mime: 'audio/wav', buf: Buffer.from('RIFFme'), name: 'me' }).id, mine = of({ voiceId: 'own', own: { asset: a, text: 'Hello from me' } });
  broken = 'no disk space'; await assert.rejects(V.speak({ text: 'x', narrator: mine }), /no disk space/); broken = '';
  await V.speak({ text: 'x', narrator: mine }); await V.speak({ text: 'y', narrator: mine });
  assert.equal(seen.profiles.length, 1); assert.equal(seen.samples, 1); assert.equal(seen.speech.at(-1).model, 'qwen-tts-0.6B'); assert.equal(seen.speech.at(-1).voice, 'p0');
});
test('voices saved before Voicebox, or without words for a recording, fall back to the first voice', () => {
  assert.equal(of({ voiceId: 'Puck' }).voiceId, VOICES[0].id); assert.equal(of({ voiceId: 'own', own: { asset: 'a', text: ' ' } }).own, null); assert.equal(of({ pace: 9 }).pace, 1.3);
  assert.equal(new Set(VOICES.map((v) => v.id)).size, VOICES.length); assert.ok(VOICES.every((v) => MODELS[v.model]));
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
  assert.ok(VOICES.every((v) => SAMPLES[v.lang] || /^Expressive/.test(v.lang)));
});
