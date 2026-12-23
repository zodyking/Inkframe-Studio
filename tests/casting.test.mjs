import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-casting-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { writeStory, planUnits, writeSummary } = await import('../server/ai/story.mjs');
const { castBook, standing, trails } = await import('../shared/casting.js');
const { castFor, roster } = await import('../shared/story.js');
const { readExtra, extrasOf, extraLines, speakerName } = await import('../shared/filler.js');
const { framePrompt } = await import('../shared/compile.js');
const { motionPrompt, gridPrompt } = await import('../shared/shots.js');
const { clipLines, scriptText } = await import('../shared/director.js');
const { splitTurns } = await import('../shared/grammar.js');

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

const s = Series.create('T', { story: 'S', arcs: [{ id: 'a1', name: 'Rise', summary: 'up' }] });
const mk = (type, name, data) => Entities.create(s.id, type, name, data);
const clan = mk('faction', 'Ash Clan', { kind: 'Clan' });
const mio = mk('character', 'Mio Sato', { role: 'Protagonist', goals: 'Avenge Father', backstory: 'Her father burned the archive.', affiliation: [clan.id], arcs: [{ id: 'x', name: 'The Debt', detail: 'She pays it back.', unlock: { manga: 6 } }] });
const ren = mk('character', 'Ren Kuro', { role: 'Antagonist', fears: 'Fire', relations: [{ id: 'r', target: mio.id, is: 'Rival' }] });
const late = mk('character', 'Lady Voss', { role: 'Mentor', entrance: { manga: 5 }, summary: 'Runs the harbor.' });
const bo = mk('character', 'Bo Guardson', { role: 'Background', occupation: 'Gate guard' });
const c1 = mk('chapter', 'One', { number: 1, synopsis: 'Mio arrives.', cast: [mio.id], changes: [{ id: 'k', who: mio.id, text: 'has lost her sword' }] });
const graph = () => Object.fromEntries(Entities.all(s.id).map((e) => [e.id, e]));

test('planners read each character\'s own record, storyline and place in the story', async () => {
  reply = () => ({ list: [{ title: 'Two', summary: 'Ren strikes.', cast: ['Mio', 'Ren Kuro', 'Lady Voss'], changes: [{ name: 'Ren', now: 'knows her name' }, { name: 'Ghost', now: 'x' }] }] });
  const { units } = await planUnits(s.id, { type: 'chapter', count: 1 }), { user, sys } = seen.at(-1);
  for (const t of ['Avenge Father', 'Her father burned the archive.', 'The Debt: She pays it back. (not known before chapter 6)', 'Ash Clan', 'Fears: Fire', 'Now (since chapter 1): has lost her sword', 'enters in chapter 5']) assert.ok(user.includes(t), t);
  assert.match(user, /FILLER WITH A NAME[^\n]*\nBo Guardson: Gate guard/);
  assert.match(sys, /not everyone has to be in/);
  assert.deepEqual(units[0].data.cast, [mio.id, ren.id], 'nobody enters early');
  assert.deepEqual(units[0].data.changes.map((c) => [c.who, c.text]), [[ren.id, 'knows her name']]);
});

test('planners read automatic relationships, and secrets only from when they are out', () => {
  const x = (id, data) => ({ id, type: 'character', name: id, data }), g = { f: { id: 'f', type: 'faction', name: 'Oak Clan', data: { kind: 'Clan' } }, Aki: x('Aki', { affiliation: ['f'] }), Jun: x('Jun', { affiliation: ['f'] }),
    Dad: x('Dad', { gender: 'Male', relations: [{ id: '1', target: 'Kid', is: 'Father' }] }), Kid: x('Kid', {}), Sis: x('Sis', { gender: 'Female', relations: [{ id: '2', target: 'Kid', is: 'Sister', unlock: { manga: 5 } }] }) };
  const at = (n) => castBook(Object.values(g), g, { track: 'manga', at: n });
  assert.match(at(1), /Also: Clanmate of Jun \(Oak Clan\)/);
  assert.ok(!/Also: Daughter of Dad/.test(at(1)) && /Also: Daughter of Dad/.test(at(5)));
});

test('arcs name who they are about, and a revision that says nothing keeps them', async () => {
  reply = () => ({ story: 'x', arcs: [{ name: 'Rise', summary: 'u', cast: ['Mio Sato', 'Nobody'] }] });
  const { patch } = await writeStory(s.id, {});
  assert.deepEqual(patch.arcs, [{ id: 'a1', name: 'Rise', summary: 'u', cast: [mio.id] }]);
  Series.update(s.id, { data: { ...Series.get(s.id).data, arcs: patch.arcs } });
  reply = () => ({ story: 'x', arcs: [{ name: 'Rise', summary: 'v' }] });
  assert.deepEqual((await writeStory(s.id, { revise: true })).patch.arcs[0].cast, [mio.id]);
});

test('a picked cast survives planning; a recap only lists who was in it', async () => {
  const c = mk('chapter', 'Chapter 3', { number: 3, cast: [ren.id], script: { scenes: [{ id: 'q', summary: 'Mio waits.', beats: [] }] } });
  reply = () => ({ summary: 'x', cast: ['Mio'], changes: [] });
  assert.deepEqual((await writeSummary(s.id, { id: c.id })).patch.cast, [ren.id, mio.id]);
  assert.deepEqual((await writeSummary(s.id, { id: c.id, from: 'script' })).patch.cast, [mio.id]);
  Entities.remove(c.id);
});

test('people who enter later are kept out of scenes and default casts', () => {
  const g = graph(), at4 = { track: 'manga', at: 4 };
  assert.ok(!roster(g, [], at4).includes('Voss') && roster(g, [], { track: 'manga', at: 5 }).includes('Voss'));
  const st = standing(Object.values(g), g, [mio.id, ren.id], at4);
  assert.match(st, /Mio Sato: has lost her sword \(chapter 1\)/);
  assert.match(st, /Ren Kuro: first appearance/);
  assert.match(st, /NOT IN THE STORY YET.*Lady Voss/);
  assert.deepEqual(castFor({ type: 'chapter', data: { number: 2 } }, g), [mio.id, ren.id]);
  assert.equal(trails(Object.values(g), 'manga', 1)[mio.id], undefined);
  assert.equal(castBook([], {}, {}), '');
});

test('each scene is written with the profiles of the people in it', async () => {
  const c = mk('chapter', 'Two', { number: 2, synopsis: 'Mio and Ren meet.' });
  reply = (sys) => (/plan the scenes only/.test(sys) ? { scenes: [{ heading: 'A', summary: 's', cast: ['Ren'], pages: 2 }] } : { scenes: [{ heading: 'A', beats: [{ kind: 'line', speaker: 'Extra: gate guard', text: 'Halt.' }, { kind: 'line', speaker: 'Guard', text: 'Stop!' }, { kind: 'caption', speaker: 'Narrator', text: 'Night.' }, { kind: 'line', speaker: 'Mio & Ren', text: 'No.' }] }] });
  const at = seen.length, { patch } = await draft(s.id, { id: c.id, kind: 'script' });
  const [outline, scene] = seen.slice(at);
  assert.ok(outline.user.includes('## Mio Sato (Protagonist') && outline.user.includes('Fears: Fire'));
  assert.ok(scene.user.includes('## Ren Kuro') && !scene.user.includes('## Mio Sato'));
  // Filler people keep their lines instead of handing them to the narrator or to Bo Guardson.
  assert.deepEqual(patch.script.scenes[0].beats.map((b) => b.speaker), ['extra:gate guard', 'extra:Guard', '', mio.id]);
  Entities.remove(c.id);
});

test('filler people in a storyboard stay out of the cast but are drawn, plain and the same every time', async () => {
  const c = mk('chapter', 'Two', { number: 2, synopsis: 'Mio.' });
  reply = () => ({ pages: [{ panels: [{ action: 'x', cast: ['Mio Sato', 'Extra: old fisherman', 'Zorro'], dialogue: [{ speaker: 'Old fisherman', kind: 'speech', text: 'Aye.' }, { speaker: 'Narrator', kind: 'caption', text: 'Dawn.' }] }] }] });
  const f = (await draft(s.id, { id: c.id, kind: 'pages' })).patch.pages[0].panels[0];
  assert.deepEqual([f.cast.map((x) => x.id), f.extras, f.dialogue.map((d) => d.speaker)], [[mio.id], ['extra:old fisherman'], ['extra:Old fisherman', '']]);
  assert.equal(extrasOf(f).length, 1);
  const p = framePrompt(graph(), { frame: f, point: { track: 'manga', at: 2 } });
  assert.match(p, /Background extra, Old fisherman: .*grey hair/);
  assert.match(p, /Speech balloon from the Old fisherman: "Aye\."/);
  assert.equal(extraLines(f, 2)[0], extraLines(structuredClone(f), 2)[0]);
  Entities.remove(c.id);
});

test('filler lines are spoken in the clip, not by the narrator', () => {
  const f = { id: 'f', cast: [{ id: mio.id }], dialogue: [{ id: '1', speaker: 'extra:gate guard', text: 'Who goes there at this hour of the night, and why?' }, { id: '2', speaker: mio.id, text: 'Nobody you know, so open the gate and let me through.' }, { id: '3', speaker: 'extra:gate guard', text: 'Fine.' }] };
  const e = { type: 'episode', data: { format: 'full', scenes: [{ shots: [f] }] } };
  assert.equal(clipLines(e, f).length, 3);
  assert.match(motionPrompt(graph(), { frame: f, lines: f.dialogue }), /The gate guard says to Mio Sato: "Who goes/);
  const parts = splitTurns(f, (id) => graph()[id]?.name);
  assert.deepEqual(parts.map((x) => x.cast.length), [1, 1, 0]);
  assert.match(gridPrompt(graph(), { list: [parts[2]], medium: 'anime' }), /only the gate guard, no main characters/);
  assert.match(scriptText({ scenes: [{ heading: 'A', beats: [{ kind: 'line', speaker: 'extra:gate guard', text: 'Hi' }] }] }), /GATE GUARD: Hi/);
});

test('made-up names never get in', () => {
  assert.equal(readExtra('Sasuke'), 'extra:stranger');
  assert.equal(readExtra('the shopkeeper'), 'extra:shopkeeper');
  assert.equal(readExtra('Narrator'), ''); assert.equal(readExtra(undefined), '');
  assert.equal(speakerName({}, 'extra:shopkeeper'), 'Shopkeeper');
});

test('writers get the people and the world together, and nothing of the world before it is known', async () => {
  const w = mk('world', 'Known Lands', {}), sun = mk('location', 'Sunscar', { world: w.id, kind: 'Nation', summary: 'Sand.' });
  const reach = mk('location', 'Cinder Reach', { world: w.id, kind: 'Nation', government: 'Regency', ruler: ren.id, tensions: 'The pass is shut.', ties: [{ id: 't', target: sun.id, is: 'At war', detail: 'river tolls' }], scenes: [{ id: '1', name: 'Toll gate', hook: 'A false coin.' }, { id: '2', name: 'Hidden vault', unlock: { manga: 9 } }] });
  const c = mk('chapter', 'Three', { number: 3, synopsis: 'Mio at the gate.' }), at = seen.length;
  reply = (sys) => (/plan the scenes only/.test(sys) ? { scenes: [{ heading: 'A', summary: 's', cast: ['Mio Sato'], pages: 2 }] } : { list: [{ title: 'X', summary: 'Y.', cast: ['Mio'] }], summary: 'Z.', scenes: [{ heading: 'A', beats: [{ kind: 'line', speaker: 'Mio', text: 'No.' }] }] });
  await planUnits(s.id, { type: 'chapter', count: 1 }); await writeSummary(s.id, { id: c.id }); await draft(s.id, { id: c.id, kind: 'script' });
  const [plan, summary, outline, scene] = seen.slice(at).map((x) => x.user);
  for (const [what, user] of Object.entries({ plan, summary, outline, scene })) {
    assert.ok(user.includes('Avenge Father'), `${what}: character`);
    for (const t of ['Ren Kuro', 'The pass is shut.', 'At war with Sunscar (river tolls)', 'Toll gate (A false coin.)']) assert.ok(user.includes(t), `${what}: ${t}`);
    assert.ok(user.includes('Rule: Regency, Ren Kuro.'), `${what}: ruler`);
    assert.ok(!user.includes('Hidden vault'), `${what}: secret`);
  }
  for (const e of [c, reach, sun, w]) Entities.remove(e.id);
});
