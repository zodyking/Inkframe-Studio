import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-script-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');

// A local OpenAI-compatible model: outline requests get 5 scenes, scene requests get the scenes asked for.
const seen = [];
let mode = 'ok';
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const body = JSON.parse(b); const sys = body.messages[0].content; seen.push({ sys, max: body.max_tokens });
    let content;
    if (mode === 'cut') content = '{"scenes":[{"heading":"A","beats":[{"kind":"act';
    else if (/plan the scenes only/.test(sys)) content = JSON.stringify({ scenes: [1, 2, 3, 4, 5].map((n) => ({ heading: `S${n}`, location: '', time: 'Night', summary: `sum ${n}`, pages: 4 })) });
    else { const nums = sys.match(/Write ONLY scenes? ([\d, ]+) of the outline/)[1].split(',').map((x) => x.trim()); content = JSON.stringify({ scenes: nums.map((n) => ({ heading: `S${n}`, beats: [{ kind: 'action', text: `beat ${n}` }] })) }); }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content }, finish_reason: mode === 'cut' ? 'length' : 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' }, scriptScenes: { parts: 2 } });
const s = Series.create('T', {});
const ch = Entities.create(s.id, 'chapter', 'Ch', { number: 1, synopsis: 'p', targetPages: 20 });

test('a full script is outlined, then written a few scenes per request, in order', async () => {
  const steps = [];
  const r = await draft(s.id, { id: ch.id, kind: 'script', onStep: (x) => steps.push(x) });
  assert.deepEqual(r.patch.script.scenes.map((x) => x.heading), ['S1', 'S2', 'S3', 'S4', 'S5']);
  assert.equal(r.patch.script.scenes[3].beats[0].text, 'beat 4');
  assert.equal(seen.filter((x) => /Write ONLY/.test(x.sys)).length, 3);
  assert.equal(steps.at(-1).done, steps.at(-1).total);
});

test('a cut-off reply is a clear error, not an empty script', async () => {
  mode = 'cut';
  await assert.rejects(draft(s.id, { id: ch.id, kind: 'script' }), /cut off/);
  mode = 'ok'; srv.close();
});
