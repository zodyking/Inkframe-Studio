import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filtersFor, applyFilters, usable, NONE } from '../shared/filters.js';
import { TYPES } from '../shared/schema.js';

const id = (n) => String(n).padStart(16, '0');
const E = (n, type, name, data = {}) => ({ id: id(n), type, name, data, created: n, updated: 100 - n });
const list = [
  E(1, 'faction', 'Uchiha Clan', { kind: 'Clan' }), E(2, 'faction', 'Harbor Guard', { kind: 'Army' }),
  E(3, 'character', 'Aki', { role: 'Protagonist', affiliation: [id(1)], age: '12', height: '150 cm' }),
  E(4, 'character', 'Bo', { role: 'Supporting', affiliation: [id(1), id(2)], age: '40', height: '190 cm', summary: 'Keeps bees' }),
  E(5, 'character', 'Cy', { role: 'Supporting', height: '5\'10"' }),
  E(6, 'chapter', 'One', { number: 2, arc: 'a', synopsis: 'x', cast: [id(3)] }), E(7, 'chapter', 'Two', { number: 10 }),
  E(8, 'param', 'Chakra', { kind: 'one', scope: 'series', options: ['Fire', 'Wind'] }),
];
list[2].data.params = { [id(8)]: 'Fire' };
const ents = Object.fromEntries(list.map((e) => [e.id, e])), series = { data: { arcs: [{ id: 'a', name: 'First' }] } };
const chars = list.filter((e) => e.type === 'character'), run = (type, state, all = list.filter((e) => e.type === type)) => { const spec = filtersFor(type, { ents, series }); return { spec, ...applyFilters(all, spec, state, ents) }; };
const names = (r) => r.list.map((e) => e.name).join('');

test('picks in one filter widen it, picks in two narrow the list', () => {
  assert.equal(names(run('character', { picks: { role: ['Protagonist', 'Supporting'] } })), 'AkiBoCy');
  assert.equal(names(run('character', { picks: { role: ['Supporting'], affiliation: [id(1)] } })), 'Bo');
  assert.equal(names(run('character', { picks: { affiliation: [NONE] } })), 'Cy');
  assert.equal(names(run('character', { picks: { in: [id(6)] } })), 'Aki');
});

test('counts say what choosing an option would show', () => {
  const r = run('character', { picks: { role: ['Supporting'] } });
  assert.deepEqual(r.options.affiliation.map((o) => [o.label, o.n]), [['Harbor Guard', 1], ['Uchiha Clan', 1], ['Not set', 1]]);
  assert.deepEqual(r.options.role.map((o) => [o.label, o.n]), [['Protagonist', 1], ['Supporting', 2]]);
});

test('sorts read heights and numbers, and leave blanks last both ways', () => {
  assert.equal(names(run('character', { sort: 'height' })), 'BoCyAki');
  assert.equal(names(run('character', { sort: 'age' })), 'AkiBoCy');
  assert.equal(names(run('character', { sort: 'age', down: true })), 'BoAkiCy');
  assert.equal(names(run('character', { sort: 'main' })), 'AkiBoCy');
  assert.equal(names(run('chapter', {})), 'OneTwo');
});

test('search reaches the text of a record and the names it links to', () => {
  assert.equal(names(run('character', { q: 'bees' })), 'Bo');
  assert.equal(names(run('character', { q: 'uchiha' })), 'AkiBo');
});

test('groups follow the field, and someone in two groups is in both', () => {
  const r = run('character', { group: 'affiliation' });
  assert.deepEqual(r.groups.map((g) => [g.label, g.list.map((e) => e.name).join('')]), [['Harbor Guard', 'Bo'], ['Uchiha Clan', 'AkiBo'], ['Not set', 'Cy']]);
});

test('smart parameters become filters', () => {
  assert.equal(names(run('character', { picks: { [`param:${id(8)}`]: ['Fire'] } })), 'Aki');
});

test('only filters that split the list are shown', () => {
  const r = run('character', {}), shown = usable(r.spec, r.options, {}).map((f) => f.k);
  assert.ok(shown.includes('role') && shown.includes('affiliation') && !shown.includes('status') && !shown.includes('species'));
});

test('every record type has filters and sorts without being listed anywhere', () => {
  for (const type of [...Object.keys(TYPES), 'chapter', 'episode']) {
    const all = [E(20, type, 'X', {}), E(21, type, 'Y', {})], r = run(type, {}, all);
    assert.equal(r.list.length, 2, type); assert.ok(r.spec.sorts.length > 2, type);
  }
  const a = [{ id: id(1), name: 'pic', created: Date.now(), data: { model: 'm' } }];
  assert.equal(run('asset', { picks: { maker: ['m'] } }, a).list.length, 1);
});
