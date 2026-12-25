// ChatGPT and OpenRouter side by side: who does what, and what happens when the ChatGPT plan runs out for the day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'ink-plan-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Secrets, Settings } = await import('../server/db.mjs');
const P = await import('../server/ai/providers.mjs');

// A signed-in ChatGPT account, and both services answered from here.
mkdirSync(join(root, 'state', 'account'), { recursive: true, mode: 0o700 });
writeFileSync(join(root, 'state', 'account', 'chatgpt-auth.json'), JSON.stringify({ version: 2, activeProfileId: 'p', pendingRegistrations: [], profiles: [{ version: 1, id: 'p', label: 'Me', clientId: 'test', status: 'connected', scopes: ['chatgpt.tokens.use.direct'], savedAt: new Date().toISOString(), identity: {}, credentials: { accessToken: 'test', expiresAt: Date.now() + 864e5 } }] }), { mode: 0o600 });
let spent = false;
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url) => {
  const u = String(url.url || url);
  if (u.startsWith('https://api.openai.com/')) {
    if (u.endsWith('/models')) return json({ models: [{ slug: 'gpt-6.2-sol', display_name: 'Sol', visibility: 'list' }] });
    if (spent) return json({ error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Limit' } }, 429);
    const events = [{ type: 'response.output_text.delta', delta: 'from the plan' }, { type: 'response.completed', response: { id: 'r', status: 'completed', output: [] } }];
    return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
  }
  if (u.endsWith('/images/models')) return json({ data: [{ id: 'openai/gpt-image-2', name: 'Image' }] });
  if (u.endsWith('/videos/models')) return json({ data: [{ id: 'google/veo-3.1', name: 'Veo' }] });
  if (u.endsWith('/models')) return json({ data: [{ id: 'openai/gpt-6.2-sol', name: 'Sol', architecture: { output_modalities: ['text'], input_modalities: ['text', 'image'] } }] });
  return json({ choices: [{ message: { content: 'from OpenRouter' } }] });
};
Secrets.set('key:openrouter', 'sk-test');
const by = async (...a) => (await P.route(...a))?.provider, hello = [{ role: 'user', content: 'Hello' }];

test('with both connected, the plan does the writing and OpenRouter whatever needs eyes or hands', async () => {
  Settings.set('routing', { mode: 'balanced' });
  for (const t of ['agent', 'interview', 'scriptScenes', 'storyPlan', 'records', 'names']) assert.equal(await by(t), 'chatgpt', t);
  for (const t of ['check', 'mapread', 'blocking', 'auditPlot', 'imageChar', 'video']) assert.equal(await by(t), 'openrouter', t);
  assert.equal(await by('records', {}, true), 'openrouter', 'a record with pictures');
  assert.equal((await P.chat({ task: 'write', messages: hello })).text, 'from the plan');
  assert.equal((await P.chat({ task: 'agent', messages: [{ role: 'user', content: 'Look', images: ['data:image/png;base64,AA'] }] })).text, 'from OpenRouter');
});

test('the best quality and your own picks stay as they are', async () => {
  Settings.set('routing', { mode: 'best' }); assert.equal(await by('write'), 'openrouter');
  Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter' } }); assert.equal(await by('scriptScenes'), 'openrouter');
});

test('when the plan is used up OpenRouter carries on, unless the task was given to ChatGPT', async () => {
  spent = true;
  try {
    Settings.set('routing', { mode: 'balanced' }); assert.equal((await P.chat({ task: 'write', messages: hello })).text, 'from OpenRouter');
    Settings.set('routing', { mode: 'balanced', write: { provider: 'chatgpt' } }); await assert.rejects(P.chat({ task: 'write', messages: hello }), /limit has been reached/);
  } finally { spent = false; Settings.set('routing', { mode: 'balanced' }); }
});

test('ChatGPT alone does all the writing and no pictures', async () => {
  Secrets.set('key:openrouter', '');
  for (const t of ['agent', 'write', 'blocking']) assert.equal(await by(t), 'chatgpt', t);
  for (const t of ['imageChar', 'video']) assert.equal(await by(t), undefined, t);
});
