import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-story-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { writeStory, planUnits, writeSummary } = await import('../server/ai/story.mjs');
const { stageState, writtenFrom, approve } = await import('../shared/director.js');
const { storyContext, castFor } = await import('../shared/story.js');

const seen = []; let reply;
const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
  const m = JSON.parse(b).messages; seen.push({ sys: m[0].content, user: m[1].content });
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply(m[0].content)) }, finish_reason: 'stop' }], usage: {} }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
after(() => srv.close());
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });

const s = Series.create('T', { logline: 'keep me', audience: 'Seinen', story: 'STORY-BODY', arcs: [{ id: 'a1', name: 'Rise', summary: 'up' }, { id: 'a2', name: 'Fall', summary: 'down' }] });
const mk = (type, name, data) => Entities.create(s.id, type, name, data);
const kai = mk('character', 'Kai Venn', { role: 'Rival', summary: 'A warden' });
const mio = mk('character', 'Mio Sato', { role: 'Protagonist', summary: 'A diver' });
const c1 = mk('chapter', 'First', { number: 1, synopsis: 'old plan', arc: 'a1', hook: 'a door opens', script: { scenes: [{ id: 'x', summary: 'Mio really wins.', beats: [] }] } });
const c2 = mk('chapter', 'Chapter 2', { number: 2 });
const c4 = mk('chapter', 'Fourth', { number: 4, synopsis: 'The far shore.' });

test('revising the story keeps arc ids and never replaces a filled premise', async () => {
  reply = () => ({ logline: 'new', tone: 'Dark', story: 'New story', arcs: [{ name: 'Middle', summary: 'm' }, { name: 'rise', summary: 'better' }] });
  const { patch } = await writeStory(s.id, { revise: true, instruction: 'darker' });
  assert.equal(patch.logline, undefined);
  assert.equal(patch.tone, 'Dark');
  assert.equal(patch.arcs[1].id, 'a1');
  assert.notEqual(patch.arcs[0].id, 'a1');
  assert.match(seen.at(-1).user, /STORY-BODY[\s\S]*First: Mio really wins/);
});

test('planning adds after the last chapter and resolves arcs and cast', async () => {
  reply = () => ({ list: [{ title: 'Deep', summary: 'Mio dives.', moments: ['1. She dives'], hook: 'h', cast: ['Mio', 'Nobody'], arc: 'fall' }, { title: 'B', summary: 'B.' }] });
  const { units } = await planUnits(s.id, { type: 'chapter', count: 2 });
  assert.deepEqual(units.map((u) => u.number), [5, 6]);
  assert.deepEqual(units[0].data, { synopsis: 'Mio dives.', moments: ['She dives'], hook: 'h', cast: [mio.id], arc: 'a2' });
});

test('planning fills blank chapters at the end first', async () => {
  const blank = mk('chapter', 'Chapter 5', { number: 5 });
  const { units } = await planUnits(s.id, { type: 'chapter', count: 2 });
  assert.deepEqual(units.map((u) => [u.id, u.number]), [[blank.id, 5], [undefined, 6]]);
  Entities.remove(blank.id);
});

test('episodes are planned from the chapters', async () => {
  reply = () => ({ list: [{ title: 'E', summary: 'E.', adapts: [1, 99] }] });
  const { units } = await planUnits(s.id, { type: 'episode', count: 1 });
  assert.deepEqual(units[0].data.adapts, [c1.id]);
  assert.equal(units[0].number, 1);
});

test('a chapter knows what came before, what comes next, and who exists', async () => {
  reply = () => ({ title: 'Two', summary: 'Kai returns.', moments: [], hook: '', cast: [] });
  const r = await writeSummary(s.id, { id: c2.id });
  assert.equal(r.name, 'Two');
  const u = seen.at(-1).user;
  for (const t of ['STORY-BODY', 'Mio really wins.', 'ended on: a door opens', 'The far shore.', 'Kai Venn', 'Mio Sato']) assert.ok(u.includes(t), t);
  assert.match(seen.at(-1).sys, /Audience: Seinen/);
});

test('the outline sees the whole story; scenes only get their neighbours', async () => {
  Entities.update(c2.id, { data: { number: 2, synopsis: 'Kai returns.', moments: ['He knocks'] } });
  reply = (sys) => (/plan the scenes only/.test(sys) ? { scenes: [{ heading: 'A', summary: 's', pages: 2 }] } : { scenes: [{ heading: 'A', beats: [{ kind: 'action', text: 't' }] }] });
  const at = seen.length;
  await draft(s.id, { id: c2.id, kind: 'script' });
  const [outline, scene] = seen.slice(at);
  assert.ok(outline.user.includes('STORY-BODY') && !scene.user.includes('STORY-BODY'));
  for (const x of [outline, scene]) assert.ok(x.user.includes('Mio really wins.') && x.user.includes('- He knocks') && x.user.includes('Kai Venn'));
});

test('cast comes from the plan, by first name too, else the leads', () => {
  const g = Object.fromEntries([kai, mio].map((x) => [x.id, x])), ch = (d) => ({ type: 'chapter', data: d });
  assert.deepEqual(castFor(ch({ synopsis: 'Then Kai, alone.' }), g), [kai.id]);
  assert.deepEqual(castFor(ch({ synopsis: 'Kaiju attack', cast: [mio.id, 'gone'] }), g), [mio.id]);
  assert.equal(castFor(ch({}), g).length, 2);
});

test('a changed summary marks the script out of date without locking later steps', () => {
  let e = { type: 'chapter', data: { synopsis: 'a', script: { scenes: [{ id: 's', beats: [] }] } } };
  e.data.stages = writtenFrom(e); e.data.stages = approve(e, 'script');
  assert.equal(stageState(e).script.status, 'approved');
  e = { ...e, data: { ...e.data, synopsis: 'b' } };
  assert.equal(stageState(e).script.status, 'stale');
  assert.equal(stageState(e).board.open, true);
  e.data.stages = writtenFrom(e);
  assert.equal(stageState(e).script.status, 'approved');
});

test('no story yet gives no empty headings', () => assert.equal(storyContext({ data: {} }, [], c2), ''));
