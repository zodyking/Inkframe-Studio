import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

const root = mkdtempSync(join(tmpdir(), 'ink-spend-')), home = join(root, 'home');
process.env.INKFRAME_HOME = home; process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { db, Series, Entities, Secrets, Settings, Usage, Wipe, VAULT } = await import('../server/db.mjs');
const { Jobs } = await import('../server/jobs.mjs');
const { bill } = await import('../server/meter.mjs');
const P = await import('../server/ai/providers.mjs');
const { spending, wallet } = await import('../server/ai/spending.mjs');
const { columns, count, lasts, money, runway } = await import('../shared/spend.js');

// OpenRouter as it looked in December 2026, cut down to what decides a pick.
const text = (id, created, more) => ({ id, name: id, created, architecture: { output_modalities: ['text'], input_modalities: ['text', 'image'] }, supported_parameters: ['reasoning', 'max_tokens'], ...more });
const quality = { type: 'enum', values: ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] };
const catalog = {
  text: [text('openai/gpt-6.3-astra', 90), text('openai/gpt-6.2-astra', 80), text('openai/gpt-6.2-astra-pro', 95), text('openai/gpt-6.2-cyber', 99), text('openai/gpt-6.2-sol', 80), text('openai/gpt-6.2-sol-pro', 85), text('openai/gpt-6.1-sol', 60), text('openai/gpt-6.1-terra', 70), text('openai/gpt-6-luna', 50), text('anthropic/claude-sonnet-5.5', 97), { ...text('google/gemini-3.8-flash', 40), architecture: { output_modalities: ['text'], input_modalities: ['text', 'image', 'video', 'audio'] } }],
  image: [{ id: 'openai/gpt-image-2', created: 1, supported_parameters: { quality: { values: ['auto', 'low', 'medium', 'high'] } } }, ...['2.5', '2.6'].flatMap((v, i) => ['sunburst', 'flare'].map((k) => ({ id: `openai/gpt-image-${v}-${k}`, created: 10 + i, supported_parameters: { quality, aspect_ratio: { values: ['1:1', '16:9'] } } }))), { id: 'google/gemini-nano-banana-3', created: 50 }],
};
const sent = []; let account = { total_credits: 50, total_usage: 30 }, key = { limit: null, limit_remaining: null, usage_daily: 1, usage_weekly: 2, usage_monthly: 9 }, answer;
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), body = opt.body ? JSON.parse(opt.body) : null, json = (b, status = 200, headers = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } });
  if (u.endsWith('/images/models')) return json({ data: catalog.image });
  if (u.endsWith('/models')) return json({ data: catalog.text });
  if (u.includes('/models')) return json({ data: [] });
  if (u.endsWith('/credits')) return account ? json({ data: account }) : json({ error: { message: 'no' } }, 403);
  if (u.endsWith('/key')) return key ? json({ data: key }) : json({ error: { message: 'no' } }, 401);
  sent.push(body);
  const own = answer?.(body); if (own) return json({ error: { message: own[1] } }, own[0]);
  if (u.endsWith('/images')) return json({ data: [{ b64_json: 'AA' }], usage: { cost: 0.04, prompt_tokens: 100, completion_tokens: 1700 } });
  return json({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1000, completion_tokens: 50, cost: 0.002, prompt_tokens_details: { cached_tokens: 400 } } });
};
Secrets.set('key:openrouter', 'sk-test');
const model = async (task) => (await P.route(task)).model;
const mode = (m, more) => Settings.set('routing', { mode: m, ...more });

test('automatic picks are OpenAI\'s newest, and the best picture model on every level but the cheapest', async () => {
  mode('best'); assert.deepEqual([await model('write'), await model('agent'), await model('quick')], ['openai/gpt-6.3-astra', 'openai/gpt-6.3-astra', 'openai/gpt-6.2-sol']);
  assert.deepEqual([await model('image'), (await P.route('imagePanel')).quality], ['openai/gpt-image-2.6-sunburst', 'xhigh']);
  mode('balanced'); assert.deepEqual([await model('scriptScenes'), await model('check'), await model('names')], ['openai/gpt-6.2-sol', 'openai/gpt-6.1-terra', 'openai/gpt-6-luna']);
  assert.deepEqual([await model('imageChar'), (await P.route('imageChar')).quality], ['openai/gpt-image-2.6-sunburst', 'high']);
  mode('cheap'); assert.deepEqual([await model('write'), await model('image')], ['openai/gpt-6-luna', 'openai/gpt-image-2.6-flare']);
});

test('a new release is picked up when it goes on sale; a pick of the user\'s own stays', async () => {
  const was = { ...catalog };
  catalog.text = [text('openai/gpt-7-sol', 200), ...was.text]; catalog.image = [{ id: 'openai/gpt-image-3-sunburst', created: 200 }, ...was.image];
  await P.listModels('openrouter', true, 'text'); await P.listModels('openrouter', true, 'image');
  mode('balanced', { imageChar: { provider: 'openrouter', model: 'google/gemini-nano-banana-3' } });
  assert.deepEqual([await model('write'), await model('image'), await model('imageChar')], ['openai/gpt-7-sol', 'openai/gpt-image-3-sunburst', 'google/gemini-nano-banana-3']);
  assert.ok(!('quality' in await P.route('imageChar')));
  Object.assign(catalog, was); await P.listModels('openrouter', true, 'text'); await P.listModels('openrouter', true, 'image');
});

test('thinking gets room of its own, JSON is asked for by name, and a low balance shrinks only the room', async () => {
  mode('balanced'); sent.length = 0;
  await P.chat({ task: 'write', system: 'Write.', messages: [{ role: 'user', content: 'Hi' }], json: true, maxTokens: 1000 });
  assert.deepEqual([sent[0].max_tokens, sent[0].reasoning], [13000, { effort: 'medium' }]); assert.match(sent[0].messages[0].content, /JSON/);
  answer = (b) => b.max_tokens > 5000 && [402, 'This request requires more credits, or fewer max_tokens. You requested up to 13000 tokens, but can only afford 3000.'];
  await P.chat({ task: 'write', messages: [{ role: 'user', content: 'Hi' }], maxTokens: 1000 }); assert.equal(sent.at(-1).max_tokens, 3000);
  await assert.rejects(P.chat({ task: 'write', messages: [{ role: 'user', content: 'Hi' }], maxTokens: 4000 }), { code: 'no_credit' });
  answer = null; mode('balanced', { write: { provider: 'openrouter', model: 'openai/gpt-6.1-sol' } });
  await P.chat({ task: 'write', messages: [{ role: 'user', content: 'Hi' }], maxTokens: 1000 }); assert.ok(!('reasoning' in sent.at(-1)));
});

test('a grid asks OpenAI for pixels, and does without when they are refused', async () => {
  mode('balanced'); sent.length = 0;
  await P.image({ prompt: 'p', aspect: '16:9', resolution: '2K' }); assert.deepEqual([sent[0].size, sent[0].aspect_ratio, sent[0].quality], ['2560x1440', undefined, 'high']);
  answer = (b) => b.size && [400, 'size not supported'];
  await P.image({ prompt: 'p', aspect: '16:9', resolution: '2K' }); assert.deepEqual([sent.at(-1).size, sent.at(-1).aspect_ratio], [undefined, '16:9']); answer = null;
});

test('every request is billed to the work, record and series that asked for it', async () => {
  db.exec('DELETE FROM usage'); mode('balanced');
  const s = Series.create('Salt'), other = Series.create('Other'), e = Entities.create(s.id, 'character', 'Iri', {});
  const told = []; Usage.onSpend = (c) => told.push(c);
  const run = (sid, spec, work) => new Promise((ok) => { const j = Jobs.submit({ sid, kind: 'x', ...spec }, work); const t = setInterval(() => { const x = Jobs.get(j.id); if (x.state === 'done' || x.state === 'error') { clearInterval(t); ok(x); } }, 5); });
  const say = () => P.chat({ task: 'records', messages: [{ role: 'user', content: 'x' }] });
  const [a] = await Promise.all([run(s.id, { label: 'Profile · Iri', target: { id: e.id } }, async () => { await say(); await say(); await P.image({ task: 'imageChar', prompt: 'p' }); }), run(other.id, { label: 'Elsewhere' }, say)]);
  assert.ok(Math.abs(a.cost - 0.044) < 1e-9); assert.equal(told.length, 4);
  await bill({ sid: s.id, work: 'chat1', label: 'Assistant' }, () => P.chat({ task: 'agent', messages: [{ role: 'user', content: 'x' }] }));

  const r = spending({ range: 'today', sid: s.id });
  assert.equal(r.total.calls, 4); assert.ok(Math.abs(r.total.cost - 0.046) < 1e-9); assert.deepEqual([r.total.tin, r.total.cached], [3100, 1200]);
  assert.deepEqual(r.by.work.map((x) => [x.name, x.id === e.id]), [['Iri', true], ['Assistant chat', false]]);
  assert.deepEqual(r.kinds.filter((k) => k.calls).map((k) => [k.id, k.calls]), [['text', 3], ['image', 1]]);
  const p = r.receipts.find((x) => x.name === 'Profile · Iri'); assert.deepEqual([p.calls, p.models.length, p.id], [3, 2, e.id]);
  assert.ok(Math.abs(r.bars.reduce((n, b) => n + b.total, 0) - r.spent) < 1e-9);
  assert.equal(spending({ range: 'today', kind: 'image' }).total.calls, 1); assert.equal(spending({ range: 'today' }).total.calls, 5);
  assert.equal(spending({ range: 'today', to: r.bars[0].from }).total.calls, 0);

  // A deleted record or series takes its name along. The money stays.
  Wipe.record(e.id); assert.ok(!JSON.stringify(spending({ range: 'today' })).includes('Iri'));
  Wipe.series(s.id); const after = spending({ range: 'today' }); assert.equal(after.total.calls, 5); assert.ok(after.by.work.some((x) => x.name === 'Deleted series'));
  assert.ok(!Buffer.from(new DatabaseSync(VAULT, { readOnly: true }).prepare('SELECT label FROM usage WHERE label IS NOT NULL').get().label).includes('Elsewhere'), 'labels are sealed');
});

test('the balance: full after a top-up, capped by the key, honest when it is hidden', async () => {
  let w = await wallet(true); assert.deepEqual([w.left, w.full, w.low, w.days], [20, 20, false, null]);
  account = { total_credits: 50, total_usage: 45 }; w = await wallet(true); assert.deepEqual([w.left, w.full], [5, 20]);
  account = { total_credits: 60, total_usage: 45 }; w = await wallet(true); assert.deepEqual([w.left, w.full], [15, 15]);
  key = { ...key, limit: 10, limit_remaining: 0.5, limit_reset: 'monthly' }; w = await wallet(true); assert.deepEqual([w.left, w.low, w.capped], [0.5, true, { limit: 10, reset: 'monthly' }]);
  account = null; key = { ...key, limit: null, limit_remaining: null }; w = await wallet(true); assert.deepEqual([w.left, w.key.month, w.low], [null, 9, false]);
  key = null; w = await wallet(true); assert.equal(w.stale, true);
  Secrets.set('key:openrouter', 'sk-bad'); w = await wallet(true); assert.match(w.error, /doesn't know this key/);
  Secrets.set('key:openrouter', ''); assert.deepEqual(await wallet(), { connected: false });
});

test('ranges, pace and figures', () => {
  const now = +new Date(2026, 11, 24, 9, 30);
  for (const [id, n] of [['today', 24], ['week', 7], ['month', 30], ['year', 12]]) { const c = columns(id, now); assert.equal(c.length, n); assert.ok(c.every((x, i) => !i || x.from === c[i - 1].to)); assert.ok(c[0].from <= now && c.at(-1).to > now); }
  assert.deepEqual([runway(10, 2), runway(10, 0), runway(null, 2)], [5, null, null]); assert.equal(lasts(12), 'About 12 days left');
  assert.deepEqual([0, 0.0004, 0.0421, 3.456, 1234.5].map(money), ['$0', '<$0.001', '$0.042', '$3.46', '$1,234.50']); assert.deepEqual([12, 1234, 45678, 999600, 2.4e6].map(count), ['12', '1.2K', '46K', '1M', '2.4M']);
});
