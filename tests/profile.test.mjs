import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-profile-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, wordRelations } = await import('../server/db.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const { missingSections, nameTaken } = await import('../shared/profile.js');

// A local model answering each request with the fields it was asked for.
let fail = '', onAsk; const asked = [];
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content);
    asked.push({ sys, usr }); onAsk?.();
    if (fail && sys.includes(fail)) { res.statusCode = 500; return res.end('{"error":{"message":"overloaded"}}'); }
    const all = { name: `Lily ${asked.length}`, role: 'Protagonist', gender: 'Female', age: '15', summary: 'A diver.', origin: '', pronunciation: 'nope', traits: ['Bold'], goals: 'Win', speech: 'Fast', build: 'Slim', hair: 'Black', eyes: 'Grey', outfits: [{ name: 'Coat', description: 'Long' }], abilities: [{ name: 'Dive' }], backstory: 'Born at sea.', arcs: [{ name: 'Fall' }], voiceDesc: 'Bright', voiceId: 'made-up', relations: [{ target: 'Mark', is: 'Daughter', detail: 'Close' }, { target: 'Nobody', is: 'Rival' }] };
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(Object.fromEntries(Object.entries(all).filter(([k]) => k === 'name' || k === 'pronunciation' || k === 'voiceId' || sys.includes(`"${k}":`)))) }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { custom: { enabled: true, base: `http://127.0.0.1:${srv.address().port}/v1` } });
Settings.set('routing', { mode: 'balanced', write: { provider: 'custom', model: 'local' } });
test.after(() => srv.close());
const sid = Series.create('T').id;
Entities.create(sid, 'location', 'Aldport');
const mark = Entities.create(sid, 'character', 'Mark', { gender: 'Male' });
const ctx = { signal: undefined, step() {} };

test('a new character gets a whole profile, keeps what was typed, and links to the cast', async () => {
  const c = Entities.create(sid, 'character', 'Untitled', { age: '17' });
  onAsk = () => { onAsk = null; const cur = Entities.get(c.id); Entities.update(c.id, { data: { ...cur.data, goals: 'Typed meanwhile' } }); };
  const r = await writeProfile(sid, { id: c.id, concept: 'A diver' }, ctx);
  const d = Entities.get(c.id);
  assert.deepEqual([r.ok, r.failed], [4, 0]);
  assert.equal(d.name, 'Lily 1'); // named once, not again by every section
  assert.equal(d.data.age, '17'); assert.equal(d.data.goals, 'Typed meanwhile');
  assert.ok(!d.data.origin && !d.data.voiceId && !d.data.pronunciation && !d.data.arcs);
  assert.deepEqual(missingSections(d), []);
  assert.deepEqual(d.data.relations.map((x) => [x.target, x.is]), [[mark.id, 'Daughter']]);
  assert.deepEqual(Entities.get(mark.id).data.relations.map((x) => [x.target, x.is]), [[c.id, 'Father']]);
  assert.ok(asked[0].usr.includes('Existing locations: Aldport'));
  assert.ok(asked.at(-1).usr.includes('Mark (Male)'));
});

test('one failed part does not lose the others', async () => {
  const c = Entities.create(sid, 'character', 'Bo');
  fail = '"Appearance, Outfits"';
  const r = await writeProfile(sid, { id: c.id }, ctx);
  fail = '';
  assert.deepEqual([r.ok, r.failed], [3, 1]);
  const d = Entities.get(c.id);
  assert.equal(d.name, 'Bo'); assert.deepEqual(missingSections(d), ['look', 'outfits']);
  asked.length = 0;
  await writeProfile(sid, { id: c.id }, ctx);
  assert.equal(asked.length, 1); assert.deepEqual(missingSections(Entities.get(c.id)), []);
});

test('a relationship given at creation reaches the other character', () => {
  const c = Entities.create(sid, 'character', 'Ann', { gender: 'Female', relations: [{ id: 'q', target: mark.id, is: 'Sister' }] });
  assert.equal(c.linked[0].id, mark.id);
  assert.ok(Entities.get(mark.id).data.relations.some((r) => r.target === c.id && r.is === 'Brother'));
});

test('relationships saved by earlier versions keep their wording on both pages', () => {
  const a = Entities.create(sid, 'character', 'Old A', { gender: 'Female' }), b = Entities.create(sid, 'character', 'Old B', {});
  Entities.put({ ...a, data: { gender: 'Female', relations: [{ id: 'r', target: b.id, kind: 'Father' }] } });
  Entities.put({ ...b, data: { relations: [{ id: 'm', target: a.id, kind: 'Daughter', mirror: true }] } });
  wordRelations();
  assert.equal(Entities.get(a.id).data.relations[0].is, 'Daughter');
  assert.equal(Entities.get(b.id).data.relations[0].is, 'Father');
});

test('duplicate names are caught', () => {
  assert.ok(nameTaken(' mark ', [mark])); assert.ok(!nameTaken('Mark', [mark], mark.id)); assert.ok(!nameTaken('Untitled', [{ id: 1, name: 'Untitled' }]));
});
