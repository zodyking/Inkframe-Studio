import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-cast-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { writeCast } = await import('../server/ai/cast.mjs');
const { undo } = await import('../server/ai/agent.mjs');

const asked = []; let skip = '', group = 'Ash';
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content); asked.push({ sys, usr });
    let out = {};
    if (/^You cast/.test(sys)) {
      const n = +(sys.match(/exactly (\d+)/)?.[1] || 3), from = (usr.match(/Ren \d+/g) || []).length;
      out = { affiliation: group, characters: [...(from ? [] : [{ name: 'Kaito' }]), ...Array.from({ length: n }, (_, i) => ({ name: `Ren ${from + i + 1}`, gender: 'male', age: 20 + i, role: 'nobody', concept: 'A gate guard.', relations: i === 1 ? [{ target: `Ren ${from + 1}`, is: 'Brother' }] : i === 2 ? [{ target: `Ren ${from + 1}`, is: 'Gate soul' }] : [] }))].slice(0, n) };
    } else if (/^You write characters/.test(sys)) {
      const names = [...usr.matchAll(/^- (.+?):/gm)].map((m) => m[1]).filter((n) => { if (n !== skip) return true; skip = ''; return false; });
      out = { characters: names.map((name) => ({ name, role: 'Protagonist', summary: 'Stands at a gate.', hair: 'Black', eyes: 'Dark', build: 'Average', traits: ['Dull and always slightly tired'], goals: 'Nap', speech: 'Flat', backstory: 'Grew up nearby.', voiceDesc: 'Quiet', outfits: [{ name: 'Uniform' }, { name: 'Festival robe' }], abilities: [{ name: 'Basic spear' }] })) };
    } else if (/^Shorten/.test(sys)) out = Object.fromEntries([...usr.matchAll(/^(\d+)\./gm)].map((m) => [m[1], 'Tired']));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());
const sid = Series.create('T').id;
const ash = Entities.create(sid, 'faction', 'Ash Clan', { summary: 'Fire keepers.' });
Entities.create(sid, 'character', 'Kaito', { affiliation: [ash.id], hair: 'White ash' });
const ctx = { step() {} };
const cast = () => Entities.byType(sid, 'character').filter((c) => c.name !== 'Kaito');

test('one brief makes the asked number of distinct, plain characters in the existing clan', async () => {
  skip = 'Ren 3';
  const r = await writeCast(sid, { prompt: 'weak filler ash clan members', count: 7 }, ctx);
  const list = cast();
  assert.deepEqual([r.made, r.ok, r.failed, list.length], [7, 7, 0, 7]); // Kaito was taken, Ren 3 was left out once
  assert.equal(new Set(list.map((c) => c.name)).size, 7);
  for (const c of list) { assert.equal(c.data.role, 'Background'); assert.equal(c.data.gender, 'Male'); assert.deepEqual(c.data.affiliation, [ash.id]); assert.deepEqual(c.data.traits, ['Tired']); assert.equal(c.data.outfits.length, 1); assert.ok(!c.data.abilities?.length); }
  assert.equal(Entities.byType(sid, 'faction').length, 1);
  assert.equal(asked.filter((x) => /^Shorten/.test(x.sys)).length <= 3, true); // shortened together, not one by one
  assert.ok(asked.some((x) => x.usr.includes('Fire keepers.') && x.usr.includes('White ash')));
  const a = list.find((c) => c.name === 'Ren 1'), b = list.find((c) => c.name === 'Ren 2');
  assert.equal(b.data.relations[0].is, 'Brother'); assert.equal(a.data.relations[0].target, b.id);
  assert.ok(!JSON.stringify(list).includes('Gate soul')); // not on the relationship list
  assert.ok(asked.some((x) => /^You cast/.test(x.sys) && x.sys.includes('|Clanmate|')));
});

test('undo removes everyone and the clan made for them, nothing else', async () => {
  const before = Entities.all(sid).map((x) => x.id).sort();
  group = 'Reed Clan';
  const r = await writeCast(sid, { prompt: 'three reed clan farmers' }, ctx);
  assert.equal(r.made, 3);
  assert.equal(Entities.byType(sid, 'faction').find((x) => x.name === 'Reed Clan').data.kind, 'Clan');
  undo(r.changes);
  assert.deepEqual(Entities.all(sid).map((x) => x.id).sort(), before);
});

test('an empty brief is refused', async () => { await assert.rejects(writeCast(sid, { prompt: ' ' }, ctx), /Describe/); });
