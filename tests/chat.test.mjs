import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-chat-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { runAgent } = await import('../server/ai/agent.mjs');

let system = '';
const srv = createServer((req, res) => {
  const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (!parts.length) return res.end(JSON.stringify({ data: [{ id: 'writer' }] }));
    system = JSON.parse(Buffer.concat(parts)).messages[0].content;
    res.end(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}` } });
Secrets.set('key:openrouter', 'k');
Settings.set('routing', { mode: 'balanced', tasks: { agent: { provider: 'openrouter', model: 'writer' } } });
test.after(() => srv.close());

const say = (seriesId, focus) => runAgent({ seriesId, focus, messages: [{ role: 'user', content: 'Which series is open?' }], emit: () => {} });

test('the chat is told which series is open, and only that one', async () => {
  const a = Series.create('Harbor Tales', { logline: 'Divers at sea.' }), b = Series.create('Leaf Legends', { logline: 'Young ninja.', genre: ['Shonen'], tone: 'Hopeful' });
  Entities.create(a.id, 'character', 'Lily', {}); Entities.create(b.id, 'character', 'Ren', {});
  await say(b.id, { view: 'home' });
  assert.match(system, /OPEN SERIES: "Leaf Legends"/);
  assert.match(system, /Young ninja\. Genre: Shonen\. Tone: Hopeful\./);
  assert.match(system, /Ren \[/);
  assert.doesNotMatch(system, /Harbor Tales|Lily \[/);
  assert.match(system, /No single record is open, only the series "Leaf Legends"/);
});

test('a deleted series is an error, not a chat about nothing', async () => {
  await assert.rejects(say('gone', {}), /no longer exists/);
});
