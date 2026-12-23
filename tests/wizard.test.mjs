import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-wizard-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { pitchSeries } = await import('../server/ai/pitch.mjs');
const { LINES, STEPS, beatsText, cleanPitch, doorOf } = await import('../shared/wizard.js');
const { nextUp } = await import('../shared/workflow.js');

const asked = [], replies = [];
const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  res.setHeader('content-type', 'application/json');
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
  const [sys, usr] = JSON.parse(b).messages.map((m) => m.content); asked.push({ sys, usr });
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(replies.shift() || {}) }, finish_reason: 'stop' }], usage: {} }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } }); Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());

const full = { logline: 'A diver finds next week.', genre: ['Mystery'], tone: 'Tense', audience: 'shonen', titles: ['"Salt"', 'Bell', 'Bell'], world: { name: 'Reach', about: 'Drowned.', shape: 'ARCHIPELAGO', climate: 'swampy' }, cast: [{ name: 'Iri', role: 'protagonist', gender: 'female', age: 16, concept: 'Dives.' }, { name: 'iri' }, { role: 'Ally' }, 'x'], story: { opening: 'A', turn: 'B', ending: 'C' } };

test('a proposal is cleaned before anything is shown', () => {
  const p = cleanPitch(full);
  assert.deepEqual(p.titles, ['Salt', 'Bell']); assert.equal(p.audience, 'Shonen');
  assert.equal(p.world.shape, 'archipelago'); assert.equal(p.world.climate, 'temperate');
  assert.deepEqual(p.cast, [{ name: 'Iri', role: 'Protagonist', gender: 'Female', age: '16', concept: 'Dives.' }]);
  for (const bad of [null, 'x', [], { titles: 5, cast: {}, world: 'x', story: [] }]) assert.deepEqual(cleanPitch(bad), {});
});

test('one idea proposes every step, and a bad reply is asked again', async () => {
  const sid = Series.create('Untitled series', { wizard: { idea: 'A diver' } }).id;
  replies.push({ titles: ['Only'] }, full);
  const { pitch } = await pitchSeries(sid, { idea: 'A diver finds tomorrow' });
  assert.deepEqual(Object.keys(pitch).sort(), ['audience', 'cast', 'genre', 'logline', 'story', 'titles', 'tone', 'world']);
  assert.match(asked.at(-1).usr, /A diver finds tomorrow/); assert.equal(Entities.all(sid).length, 0);
});

test('other ideas for one part fit what was chosen and never repeat', async () => {
  const sid = Series.create('Salt', { logline: 'A diver finds next week.', wizard: { idea: 'A diver', world: { name: 'Reach', about: 'Drowned.' }, cast: [{ name: 'Old', role: 'Ally', auto: true }, { name: 'Mine', role: 'Rival', concept: 'Loud' }] } }).id;
  replies.push(full);
  const { pitch } = await pitchSeries(sid, { only: 'cast', avoid: ['Old'] }), { sys, usr } = asked.at(-1);
  assert.deepEqual(Object.keys(pitch), ['cast']); assert.ok(!sys.includes('"titles"'));
  assert.match(usr, /Reach/); assert.match(usr, /Mine \(Rival\): Loud/); assert.match(usr, /do not repeat: Old/); assert.ok(!usr.includes('Old (Ally)'));
});

test('home offers to finish the setup until it is done or skipped', () => {
  assert.equal(nextUp({ data: { wizard: { step: 'cast' } } }, {})[0].view, 'start');
  for (const data of [{ wizard: { done: true } }, {}]) assert.notEqual(nextUp({ data }, {})[0].view, 'start');
});

test('every step has a line, every line a recording', () => {
  for (const s of STEPS) assert.ok(LINES[s.id], s.id);
  for (const id of Object.keys(LINES)) assert.ok(existsSync(new URL(`../web/public/guide/${id}.mp3`, import.meta.url)), id);
  assert.equal(beatsText({ opening: 'A', ending: 'C' }), 'A\n\nC');
});

test('a series opens on the wizard until it is set up', () => {
  const at = (data, counts = {}) => doorOf({ data, counts });
  assert.equal(at({ wizard: {} }), 'start');
  assert.equal(at({ wizard: { step: 'cast' } }, { character: 2 }), 'start');
  assert.equal(at({ wizard: { done: true } }), 'home');
  assert.equal(at({}), 'start');
  assert.equal(at({ logline: 'A diver.' }), 'home');
  assert.equal(at({}, { chapter: 1 }), 'home');
});
