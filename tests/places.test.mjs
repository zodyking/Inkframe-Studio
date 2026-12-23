import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-places-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { writePlaces, toDraw, parseRead } = await import('../server/ai/atlas.mjs');
const { attach } = await import('../server/ai/media.mjs');
const { undo } = await import('../server/ai/agent.mjs');
const { mergeFields } = await import('../shared/merge.js');

const asked = []; let skip = '';
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content); let out = {};
    if (/worldbuilder/.test(sys)) {
      asked.push(usr);
      const names = [...usr.split('WRITE THESE:')[1].matchAll(/^- (.+?) \(/gm)].map((m) => m[1]).filter((n) => { if (n !== skip) return true; skip = ''; return false; });
      out = { places: names.map((name) => ({ name, summary: 'New words', climate: 'Dry', ties: [{ target: 'Reed', is: 'at war', detail: 'Tolls' }, { target: 'Nowhere', is: 'Allied' }, { target: name, is: 'Allied' }], scenes: [{ name: 'Gate', view: 'edge', time: 'Teatime', look: 'A gate', hook: 'A stranger' }] })) };
    }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());
const sid = Series.create('T').id, world = Entities.create(sid, 'world', 'W', { source: 'Reed Saga' }).id;
const ash = Entities.create(sid, 'location', 'Ash', { world, kind: 'Nation', summary: 'Mine.' }), reed = Entities.create(sid, 'location', 'Reed', { world, kind: 'Nation' });
const gate = Entities.create(sid, 'location', 'Ashgate', { parent: ash.id, kind: 'City' });
const graph = () => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));

test('places are written without touching what is there, and undo takes it back', async () => {
  skip = 'Reed';
  const r = await writePlaces(sid, { world }, { step() {} });
  assert.deepEqual([r.ok, r.failed], [3, 0]); // Reed was left out once and asked for again
  const a = Entities.get(ash.id).data;
  assert.equal(a.summary, 'Mine.'); assert.equal(a.climate, 'Dry');
  assert.deepEqual(a.ties.map((t) => [t.target, t.is]), [[reed.id, 'At war']]); // unknown places and itself dropped
  assert.deepEqual([a.scenes[0].view, a.scenes[0].time], ['Edge', 'Day']); assert.ok(a.scenes[0].id);
  assert.equal(Entities.get(gate.id).data.ties?.length || 0, 0); // ties are between nations
  assert.ok(asked[0].includes('PLACES'));
  undo(r.changes);
  assert.ok(!Entities.get(ash.id).data.climate); assert.equal(Entities.get(ash.id).data.summary, 'Mine.');
});

test('a scene keeps its takes, newest first, and is not drawn twice', () => {
  Entities.update(gate.id, { data: { ...Entities.get(gate.id).data, scenes: [{ id: 's1', name: 'Gate' }, { id: 's2', name: 'Yard' }] } });
  assert.deepEqual(toDraw(graph(), { world, scenes: true }).map((x) => x.place), ['s1', 's2']);
  attach({ id: gate.id, place: 's1' }, 'one'); attach({ id: gate.id, place: 's1' }, 'two');
  assert.deepEqual(Entities.get(gate.id).data.scenes[0].image.map((x) => x.asset), ['two', 'one']);
  assert.deepEqual(toDraw(graph(), { world, scenes: true }).map((x) => x.place), ['s2']);
  assert.ok(!toDraw(graph(), { world }).some((x) => x.id === gate.id)); // its scene stands in for the picture
});

test('a picture that arrives while the scene is being typed is kept', () => {
  const e = (scenes) => ({ name: 'Gate', data: { scenes } });
  const out = mergeFields({ scenes: [{ id: 's', name: 'Gate' }] }, e([{ id: 's', name: 'Gate', image: [{ asset: 'x' }] }]), e([{ id: 's', name: 'Gate', hook: 'typed' }]));
  assert.deepEqual(out.data.scenes, [{ id: 's', name: 'Gate', hook: 'typed', image: [{ asset: 'x' }] }]);
});

test('an answer read from part of a map lands in that part', () => {
  const r = parseRead({ text: 'Here you go:\n```json\n{"places":[{"name":"Mill","kind":"Village","x":0.5,"y":0.5}]}\n```', box: { x: 0.5, y: 0, w: 0.5, h: 0.5 } });
  assert.deepEqual(r.places[0].pin, { x: 0.75, y: 0.25 });
  assert.throws(() => parseRead({ text: 'I cannot see it' }));
});
