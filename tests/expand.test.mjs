import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-expand-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { writeText, writeStory, planUnits } = await import('../server/ai/story.mjs');
const { Jobs } = await import('../server/jobs.mjs');
const { keepWritten, sameValue, stampOf, readText, placeText } = await import('../shared/expand.js');
const { TYPES } = await import('../shared/schema.js');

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

const s = Series.create('T', { story: 'STORY-BODY', artStyle: 'Thin lines. Flat color. Big eyes. Soft shade. Clean faces. Warm light.', arcs: [{ id: 'a1', name: 'Rise', summary: 'she leaves home' }] });
const sec = (id) => TYPES.character.sections.find((x) => x.id === id);
const sentences = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} is here.`).join(' ');

test('a filled field is handed over as the idea to expand and is never emptied or cut below what was typed', async () => {
  const typed = sentences(12);
  const c = Entities.create(s.id, 'character', 'Mio', { backstory: typed, goals: 'find mother', role: 'Rival' });
  reply = () => ({ backstory: sentences(14), role: 'Mentor' });
  const r = await draft(s.id, { id: c.id, kind: 'section', section: 'story', only: ['backstory'] });
  assert.match(seen.at(-1).sys, /author's own idea/); assert.match(seen.at(-1).user, /Line 12 is here/);
  assert.equal(r.patch.backstory, sentences(14));
  assert.equal(r.base.backstory, typed);
  reply = () => ({ role: 'Mentor', summary: 'Mio dives.', gender: '', fears: 'Fog' });
  assert.ok(!('fears' in (await draft(s.id, { id: c.id, kind: 'section', section: 'core' })).patch), 'other sections are left out');
  assert.equal((await draft(s.id, { id: c.id, kind: 'section', section: 'core' })).patch.role, undefined);
  assert.equal((await draft(s.id, { id: c.id, kind: 'section', section: 'core', instruction: 'make her the mentor' })).patch.role, 'Mentor');
});

test('lists are built on: items keep their id, details and place, and only a direction can drop one', () => {
  const abilities = sec('abilities').fields.find((f) => f.k === 'abilities').k;
  const e = { type: 'character', data: { [abilities]: [{ id: 'x', name: 'Tide', description: 'pulls', limits: 'tires', unlock: { manga: 3 } }, { id: 'y', name: 'Fog' }], likes: ['the sea', 'apples'] } };
  const next = { [abilities]: [{ name: 'tide', description: 'Pulls the sea back.', limits: '' }, { name: 'New one' }] };
  const out = keepWritten(e, sec('abilities'), next)[abilities];
  assert.deepEqual(out.map((x) => x.name), ['tide', 'Fog', 'New one']);
  assert.deepEqual(out[0], { id: 'x', name: 'tide', description: 'Pulls the sea back.', limits: 'tires', unlock: { manga: 3 } });
  assert.equal(keepWritten(e, sec('abilities'), next, { asked: true })[abilities].length, 2);
  assert.deepEqual(keepWritten(e, sec('mind'), { likes: ['Open sea', 'Storms'] }).likes, ['apples', 'Open sea', 'Storms']);
  assert.ok(!('likes' in keepWritten(e, sec('mind'), { likes: [] }, { asked: true })));
});

test('a drawn character: one picked look field may be expanded blind, a whole section may not touch it', async () => {
  const c = Entities.create(s.id, 'character', 'Kai', { hair: 'spiky red', views: [{ slot: 'Front', asset: 'F' }] });
  reply = () => ({ hair: 'Short, spiky, bright red' });
  assert.equal((await draft(s.id, { id: c.id, kind: 'section', section: 'look', only: ['hair'] })).patch.hair, 'Short, spiky, bright red');
  assert.match(seen.at(-1).sys, /add no visual detail/);
  assert.equal((await draft(s.id, { id: c.id, kind: 'section', section: 'look' })).patch.hair, undefined);
});

test('text outside records: written, expanded and put back in the same place', async () => {
  reply = () => ({ value: sentences(9) });
  const art = await writeText(s.id, { where: { at: 'series', k: 'artStyle' } });
  assert.equal(art.value, sentences(8), 'six typed sentences leave room for two more');
  assert.match(seen.at(-1).user, /CURRENT TEXT:\nThin lines/); assert.doesNotMatch(seen.at(-1).user, /STORY-BODY/);
  const w = { at: 'arc', arc: 'a1', k: 'summary' };
  assert.equal((await writeText(s.id, { where: w })).base, 'she leaves home');
  const d = placeText(w, Series.get(s.id).data, 'new');
  assert.equal(readText(w, { data: d }, {}), 'new'); assert.equal(d.arcs[0].name, 'Rise');
  const ch = Entities.create(s.id, 'chapter', 'Chapter 1', { number: 1, script: { scenes: [{ id: 's1', summary: 'a', beats: [] }, { id: 's2', summary: 'b', beats: [] }] } });
  const at = { at: 'scene', id: ch.id, scene: 's2', k: 'summary' };
  reply = () => ({ value: 'Better.' });
  assert.equal((await writeText(s.id, { where: at })).base, 'b');
  assert.deepEqual(placeText(at, ch.data, 'c').script.scenes.map((x) => x.summary), ['a', 'c']);
  await assert.rejects(writeText(s.id, { where: { ...at, scene: 'gone' } }), /deleted/);
  const file = Entities.create(s.id, 'note', 'Bells', { parent: ch.id, text: '# Rules' });
  assert.equal((await writeText(s.id, { where: { at: 'note', id: file.id, k: 'text' } })).base, '# Rules'); assert.match(seen.at(-1).user, /"Bells"/);
});

test('a redone scene is found by id, and edits made meanwhile show in the fingerprint', async () => {
  const ch = Entities.create(s.id, 'chapter', 'Chapter 2', { number: 2, script: { scenes: [{ id: 's1', summary: 'one', beats: [] }, { id: 's2', summary: 'two', beats: [] }] } });
  reply = () => ({ scenes: [{ heading: 'H', summary: 'x', beats: [] }] });
  const r = await draft(s.id, { id: ch.id, kind: 'script', part: 's2' });
  assert.equal(r.scope, 1); assert.equal(r.scopeId, 's2');
  assert.match(seen.at(-1).sys, /ONLY scene 2/);
  assert.equal(r.base, stampOf(ch.data.script.scenes[1]));
  assert.notEqual(r.base, stampOf({ ...ch.data.script.scenes[1], summary: 'edited' }));
  assert.equal(stampOf({ id: 1 }), stampOf({ id: 1, image: 'art arrived' }));
});

test('planning keeps notes typed on an unplanned chapter, and a story without a direction is expanded', async () => {
  const c = Entities.create(s.id, 'chapter', 'The Drowned Bell', { number: 9, moments: ['a bell rings underwater'] });
  Entities.create(s.id, 'chapter', 'Told', { number: 8, synopsis: 'told' });
  reply = () => ({ list: [{ title: 'Other', summary: 'She hears it.' }] });
  const { units } = await planUnits(s.id, { type: 'chapter', count: 1 });
  assert.equal(units[0].id, c.id); assert.equal(units[0].name, 'The Drowned Bell');
  assert.match(seen.at(-1).user, /AUTHOR'S NOTES:[\s\S]*bell rings underwater/);
  reply = () => ({ story: 'Longer.' });
  const r = await writeStory(s.id, {});
  assert.match(seen.at(-1).user, /STORY-BODY/); assert.match(seen.at(-1).sys, /author's own idea/); assert.equal(r.base.story, 'STORY-BODY');
});

test('finished drafts wait until they are closed', async () => {
  const j = Jobs.submit({ sid: 's', kind: 'draft', lane: 'text', keep: true }, async () => ({ ok: 1 }));
  for (let i = 0; i < 100 && Jobs.get(j.id).state !== 'done'; i++) await new Promise((r) => setTimeout(r, 5));
  Jobs.clear(); assert.ok(Jobs.get(j.id).result);
  Jobs.close(j.id); assert.equal(Jobs.get(j.id).result, null);
  Jobs.clear(); assert.equal(Jobs.get(j.id), undefined);
});

test('blank is blank and key order does not count as an edit', () => {
  assert.ok(sameValue('', null)); assert.ok(sameValue([], undefined)); assert.ok(sameValue([{ a: 1, b: '' }], [{ b: null, a: 1 }]));
  assert.ok(!sameValue('a', 'b'));
});
