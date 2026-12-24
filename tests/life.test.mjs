import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-life-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { writeSummary } = await import('../server/ai/story.mjs');
const { lifeOf, statusAt, groupsAt, storyOf } = await import('../shared/life.js');
const { castBook, standing, appearances, introduced } = await import('../shared/casting.js');
const { castFor, roster } = await import('../shared/story.js');
const { entityFacts } = await import('../shared/compile.js');
const { filtersFor } = await import('../shared/filters.js');
const { normalizeData } = await import('../shared/schema.js');

const m = (at) => ({ track: 'manga', at }), a = (at) => ({ track: 'anime', at });
const ch = (data) => ({ id: 'c', type: 'character', name: 'Ren Kuro', data });
const unit = (type, number, data = {}) => ({ id: `${type}${number}`, type, name: `T${number}`, data: { number, ...data } });
const ev = (event, manga, more = {}) => ({ id: event + manga, event, unlock: { manga }, ...more });

test('alive until the chapter they die in, dead after it, alive again once revived', () => {
  const c = ch({ status: 'Alive', life: [ev('Revived', 20), ev('Dies', 12)] }), at = (n, o) => statusAt(c, [c], m(n), o);
  assert.deepEqual([at(11), at(12, { before: true }), at(12), at(19), at(20)], ['Alive', 'Alive', 'Deceased', 'Deceased', 'Alive']);
  assert.equal(statusAt(c, [c]), 'Alive');
});

test('a record that only says how somebody ends up still starts them right', () => {
  assert.equal(statusAt(ch({ status: 'Deceased', life: [ev('Dies', 5)] }), [], m(1)), 'Alive');
  assert.equal(statusAt(ch({ status: 'Deceased', life: [ev('Dies', 5)] }), [], a(1)), 'Alive', 'set for the manga only');
  assert.equal(statusAt(ch({ status: 'Deceased', life: [{ id: 'x', event: 'Dies' }] }), [], m(1)), 'Alive', 'no chapter yet');
  assert.equal(statusAt(ch({ status: 'Deceased', life: [{ id: 'x', event: 'Dies' }] }), []), 'Deceased');
  assert.equal(statusAt(ch({ status: 'Deceased' }), [], m(1)), 'Deceased', 'dead before the story began');
  assert.equal(statusAt(ch({ life: [ev('Revived', 5)] }), [], m(1)), 'Deceased');
  assert.equal(statusAt(ch({}), [], m(1)), '');
});

test('events written in a chapter count, and one told twice stays one', () => {
  const told = unit('chapter', 10, { changes: [{ id: 'k', who: 'c', text: 'falls at the gate', event: 'Dies' }] });
  const c = ch({}); assert.deepEqual(lifeOf(c, [told], 'manga').map((x) => [x.event, x.at, x.unit]), [['Dies', 10, 'chapter10']]);
  c.data.life = [ev('Dies', 12)];
  assert.deepEqual(lifeOf(c, [told], 'manga').map((x) => [x.event, x.at, x.text]), [['Dies', 12, 'falls at the gate']], 'the author\'s own number wins');
  c.data.life = [ev('Dies', 10, { detail: 'Saves Mio.' })];
  assert.equal(storyOf(c, [told]).length, 1);
  c.data.life = [ev('Captured', 2), ev('Freed', 4), ev('Returns', 6)];
  assert.equal(lifeOf(c, [], 'manga').length, 3);
});

test('a death in a chapter carries over to the episode that adapts it', () => {
  const all = [unit('chapter', 12), unit('episode', 7, { adapts: ['chapter12'] })], c = ch({ life: [ev('Dies', 12)] });
  assert.deepEqual([statusAt(c, all, a(6)), statusAt(c, all, a(7))], ['Alive', 'Deceased']);
  c.data.life[0].unlock.anime = 9; assert.equal(statusAt(c, all, a(8)), 'Alive', 'a number set by hand wins');
});

test('groups follow who joined and left', () => {
  const c = ch({ affiliation: ['crew', 'clan'], life: [ev('Joins', 3, { group: 'crew' }), ev('Leaves', 8, { group: 'clan' })] });
  assert.deepEqual([groupsAt(c, [], m(1)), groupsAt(c, [], m(3)), groupsAt(c, [], m(8)), groupsAt(c, [])], [['clan'], ['crew', 'clan'], ['crew'], ['crew']]);
});

test('odd data is cleaned: unknown events in a chapter are dropped, saved ones kept', () => {
  assert.deepEqual(normalizeData('chapter', { changes: [{ id: '1', who: 'c', text: 'x', event: 'dies' }, { id: '2', who: 'c', text: 'y', event: 'Explodes' }] }).changes, [{ id: '1', who: 'c', text: 'x', event: 'Dies' }, { id: '2', who: 'c', text: 'y' }]);
  assert.ok(normalizeData('character', { life: { event: 'Dies' } }).life[0].id);
});

const seen = []; let reply;
const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
  const x = JSON.parse(b).messages; seen.push({ sys: x[0].content, user: x[1].content });
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply()) }, finish_reason: 'stop' }], usage: {} }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
after(() => srv.close());
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
const s = Series.create('T', {}), mk = (type, name, data) => Entities.create(s.id, type, name, data);
const mio = mk('character', 'Mio Sato', { role: 'Protagonist' });
const ren = mk('character', 'Ren Kuro', { role: 'Rival', status: 'Alive', life: [{ id: 'd', event: 'Dies', unlock: { manga: 3 }, who: mio.id, detail: 'Falls at the gate.' }] });
const c1 = mk('chapter', 'One', { number: 1, synopsis: 'Mio meets Ren.', cast: [mio.id, ren.id] });
const c3 = mk('chapter', 'Three', { number: 3, synopsis: 'The gate.' }), c5 = mk('chapter', 'Five', { number: 5, synopsis: 'After.' });
const graph = () => Object.fromEntries(Entities.all(s.id).map((e) => [e.id, e]));

test('writers know who is alive, what this chapter has to show and what is saved for later', () => {
  const g = graph(), all = Object.values(g), st = (n) => standing(all, g, [mio.id, ren.id], m(n));
  assert.match(st(2), /SAVED FOR LATER[^\n]*\nRen Kuro: Dies in chapter 3/);
  assert.match(st(3), /HAPPENS IN THIS CHAPTER[^\n]*\nRen Kuro: Dies \(by or with Mio Sato\): Falls at the gate\./);
  assert.ok(!/NOT AROUND/.test(st(3)));
  assert.match(st(4), /NOT AROUND[^\n]*\nRen Kuro: deceased since chapter 3/);
  assert.match(castBook(all, g, { track: 'manga', at: 2 }), /Set by the author, show it there and never before: Dies in chapter 3/);
  assert.match(castBook(all, g, { track: 'manga', at: 5 }), /## Ren Kuro \(Rival, Deceased\)/);
  assert.match(roster(g, [], m(5)), /Ren Kuro \(Rival, deceased\)/);
  assert.deepEqual(castFor(c5, g), [mio.id], 'the dead are not cast by default');
  const status = (n) => entityFacts(g[ren.id], g, { point: m(n) }).find(([k]) => k === 'Status')[1];
  assert.deepEqual([status(2), status(4)], ['Alive', 'Deceased']);
});

test('first appearance and filters come from the story itself', () => {
  const g = graph(), all = Object.values(g);
  assert.deepEqual([introduced(g[ren.id], all, 'manga'), introduced(g[ren.id], all, 'anime'), appearances(ren.id, all, 'manga').length], [1, 0, 1]);
  const spec = filtersFor('character', { ents: g }), f = spec.facets.filter((x) => x.k === 'status');
  assert.equal(f.length, 1); assert.deepEqual(f[0].of(g[ren.id]), ['Deceased']);
  assert.equal(spec.sorts.find((x) => x.k === 'debutM').of(g[ren.id]), 1);
});

test('a summary records a turning point as an event', async () => {
  reply = () => ({ summary: 'x', cast: ['Mio'], changes: [{ name: 'Mio Sato', now: 'is held by the Synod', event: 'captured' }, { name: 'Mio', now: 'tired', event: 'Naps' }] });
  const { patch } = await writeSummary(s.id, { id: c5.id });
  assert.deepEqual(patch.changes.map((x) => [x.text, x.event]), [['is held by the Synod', 'Captured'], ['tired', undefined]]);
  assert.match(seen.at(-1).user, /NOT AROUND[^\n]*\nRen Kuro/);
});

test('the timeline is read out of the story: real chapters only, nothing twice, nothing lost', async () => {
  reply = () => ({ life: [{ event: 'Dies', in: 'chapter', number: 3, detail: 'again' }, { event: 'Injured', in: 'chapter', number: 1, who: 'Mio Sato', detail: 'Loses an eye.' }, { event: 'Marries', in: 'chapter', number: 99 }, { event: 'Eats lunch', in: 'chapter', number: 1 }] });
  const r = await draft(s.id, { id: ren.id, kind: 'section', section: 'life' });
  assert.deepEqual(r.patch.life.map((x) => [x.event, x.unlock, x.who]), [['Dies', { manga: 3 }, mio.id], ['Injured', { manga: 1 }, mio.id]]);
  assert.match(seen.at(-1).user, /ALREADY RECORDED[^\n]*\nchapter 3: Dies/);
  const lone = mk('character', 'Zed', {});
  await assert.rejects(draft(s.id, { id: lone.id, kind: 'section', section: 'life' }), /not in any written/);
});
