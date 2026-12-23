import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'ink-route-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Secrets, Settings } = await import('../server/db.mjs');
const P = await import('../server/ai/providers.mjs');

// Stub OpenRouter: text catalog with batch variants and an expired model, image and video catalogs.
const calls = [];
globalThis.fetch = async (url, opt = {}) => {
  calls.push({ url: String(url), body: opt.body ? JSON.parse(opt.body) : null });
  const u = String(url);
  const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  if (u.endsWith('/images/models')) return json({ data: [{ id: 'google/gemini-2.5-flash-image', name: 'Nano Banana', supported_parameters: { aspect_ratio: { type: 'enum', values: ['1:1', '2:3', '16:9'] }, input_references: { type: 'range', min: 0, max: 2 } } }, { id: 'openai/gpt-image-2', name: 'GPT Image 2', supported_parameters: { background: { type: 'enum', values: ['auto', 'transparent'] } } }] });
  if (u.endsWith('/videos/models')) return json({ data: [{ id: 'google/veo-3.1', name: 'Veo 3.1', supported_durations: [4, 6, 8], supported_aspect_ratios: ['16:9', '9:16'] }] });
  if (u.endsWith('/models')) return json({ data: [
    { id: 'anthropic/claude-sonnet-5.5', name: 'Sonnet', architecture: { output_modalities: ['text'] } },
    { id: 'anthropic/claude-sonnet-5.5:batch', name: 'Sonnet (batch)', architecture: { output_modalities: ['text'] } },
    { id: 'google/gemini-3.5-flash-lite:batch', name: 'Lite (batch)', architecture: { output_modalities: ['text'] } },
    { id: 'google/gemini-3.5-flash-lite', name: 'Lite', architecture: { output_modalities: ['text'] } },
    { id: 'old/model', name: 'Old', expiration_date: '2020-01-01', architecture: { output_modalities: ['text'] } },
  ] });
  if (u.endsWith('/images')) return json({ data: [{ b64_json: Buffer.from('png').toString('base64'), media_type: 'image/png' }] });
  return new Response('{}', { status: 404 });
};
Secrets.set('key:openrouter', 'sk-test');

test('model lists hold only callable models for the task', async () => {
  const text = (await P.listModels('openrouter', true, 'text')).map((m) => m.id);
  assert.deepEqual(text.sort(), ['anthropic/claude-sonnet-5.5', 'google/gemini-3.5-flash-lite']);
  assert.deepEqual((await P.listModels('openrouter', true, 'image')).map((m) => m.id).sort(), ['google/gemini-2.5-flash-image', 'openai/gpt-image-2']);
  assert.deepEqual((await P.listModels('openrouter', true, 'video')).map((m) => m.id), ['google/veo-3.1']);
});

test('automatic routing never lands on a batch-only variant', async () => {
  Settings.set('routing', { mode: 'cheap' });
  assert.equal((await P.route('quick')).model, 'google/gemini-3.5-flash-lite');
  Settings.set('routing', { mode: 'balanced' });
  assert.equal((await P.route('write')).model, 'anthropic/claude-sonnet-5.5');
});

test('bulk tasks follow the single task until pinned; stale pins fall back', async () => {
  Settings.set('routing', { mode: 'balanced', image: { provider: 'openrouter', model: 'openai/gpt-image-2' } });
  assert.equal((await P.route('imageBulk')).model, 'openai/gpt-image-2');
  Settings.set('routing', { mode: 'balanced', image: { provider: 'openrouter', model: 'openai/gpt-image-2' }, imageBulk: { provider: 'openrouter', model: 'gone/model' } });
  assert.equal((await P.route('imageBulk')).model, 'google/gemini-2.5-flash-image');
  assert.equal((await P.route('video')).model, 'google/veo-3.1');
});

test('OpenRouter image request uses input_references and a supported aspect', async () => {
  Settings.set('routing', { mode: 'balanced', image: { provider: 'openrouter', model: 'google/gemini-2.5-flash-image' } });
  const r = await P.image({ prompt: 'p', refs: [{ mime: 'image/png', b64: 'AA' }, { mime: 'image/png', b64: 'BB' }, { mime: 'image/png', b64: 'CC' }], aspect: '3:4' });
  const body = calls.filter((c) => c.url.endsWith('/images')).at(-1).body;
  assert.equal(body.aspect_ratio, '2:3');
  assert.equal(body.input_references.length, 2);
  assert.equal(body.input_references[0].image_url.url, 'data:image/png;base64,AA');
  assert.equal(r.images[0].mime, 'image/png');
});

test('a saved :batch pick is never sent; lists group by maker', async () => {
  Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'anthropic/claude-sonnet-5.5:batch' } });
  assert.equal((await P.route('write')).model, 'anthropic/claude-sonnet-5.5');
  assert.equal(P.cleanRouting({ quick: { provider: 'openrouter', model: 'openai/gpt-6.3-astra:batch' } }).quick.model, 'openai/gpt-6.3-astra');
  assert.equal(P.cleanModel('meta/llama-4:free'), 'meta/llama-4:free');
  const list = await P.listModels('openrouter', true, 'text');
  assert.deepEqual(list.map((m) => m.maker), [...list.map((m) => m.maker)].sort());
});

test('settings and voices saved for a removed connection move to the ones left', async () => {
  assert.deepEqual(Object.keys(P.PROVIDERS).sort(), ['chatgpt', 'openrouter']);
  const old = { mode: 'balanced', write: { provider: 'anthropic', model: 'claude-opus-5-5', temperature: '0.7' }, image: { provider: 'fal', model: 'x' }, quick: { provider: 'ollama' } };
  assert.deepEqual(P.cleanRouting(old), { mode: 'balanced', write: { temperature: '0.7' } });
  Settings.set('routing', old);
  assert.deepEqual(await P.route('scriptScenes'), { provider: 'openrouter', model: 'anthropic/claude-sonnet-5.5', mode: 'balanced' });
  assert.equal(P.tuning('write').temperature, 0.7);
  assert.equal((await P.route('imageChar')).provider, 'openrouter');
  const stub = globalThis.fetch, spoken = [];
  globalThis.fetch = async (url, opt = {}) => {
    if (String(url).includes('output_modalities=speech')) return Response.json({ data: [{ id: 'google/gemini-3.8-flash-tts', name: 'TTS', supported_voices: ['Kore', 'Puck', 'Leda', 'Orus'] }] });
    if (String(url).endsWith('/audio/speech')) { spoken.push(JSON.parse(opt.body).voice); return new Response(Buffer.alloc(8), { headers: { 'content-type': 'audio/pcm' } }); }
    return stub(url, opt);
  };
  for (const [provider, voiceId] of [['gemini', 'Puck'], ['elevenlabs', 'abcA'], ['elevenlabs', 'abcB'], ['elevenlabs', 'abcA']]) assert.equal((await P.speak({ text: 'hi', provider, voiceId })).provider, 'openrouter');
  globalThis.fetch = stub;
  assert.equal(spoken[0], 'Puck'); assert.notEqual(spoken[1], spoken[2]); assert.equal(spoken[1], spoken[3]);
});
