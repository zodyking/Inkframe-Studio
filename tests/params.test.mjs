import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paramsFor, paramFacts, paramValue, withOptions, normalizeParam, findParam } from '../shared/params.js';
import { entityBlock } from '../shared/compile.js';
import { normalizeData, kindFromName, isId } from '../shared/schema.js';

const P = (id, name, data) => ({ id, type: 'param', name, data: normalizeParam(data) });
const g = {
  f1: { id: 'f1', type: 'faction', name: 'Uchiha Clan', data: {} },
  p1: P('p1', 'Chakra nature', { kind: 'many', options: ['Fire', 'Wind'], group: 'Nature type' }),
  p2: P('p2', 'Sharingan', { kind: 'one', scope: 'faction', target: 'f1', options: ['One tomoe'], visual: true }),
  p3: P('p3', 'Curse mark', { kind: 'text', scope: 'character', target: 'c2' }),
  c1: { id: 'c1', type: 'character', name: 'Genbei', data: { affiliation: ['f1'], params: { p1: 'Fire, Lightning', p2: 'One tomoe', p3: 'x' } } },
  c2: { id: 'c2', type: 'character', name: 'Kaede', data: { params: { p3: 'Left shoulder' } } },
};

test('scope decides which characters carry a parameter', () => {
  assert.deepEqual(paramsFor(g.c1, g).map((p) => p.id).sort(), ['p1', 'p2']);
  assert.deepEqual(paramsFor(g.c2, g).map((p) => p.id).sort(), ['p1', 'p3']);
});

test('values follow the parameter kind and new picks become options', () => {
  assert.deepEqual(paramValue(g.p1, 'Fire, Lightning'), ['Fire', 'Lightning']);
  assert.equal(paramValue(g.p2, ['a', 'b']), 'a, b');
  assert.deepEqual(withOptions(g.p1, ['fire', 'Lightning']).options, ['Fire', 'Wind', 'Lightning']);
  assert.equal(findParam(g, 'chakra NATURE').id, 'p1');
  assert.equal(normalizeData('param', { kind: 'bad', scope: 'series', target: 'x' }).kind, 'one');
});

test('parameters reach AI context; only visual ones reach art prompts', () => {
  assert.deepEqual(paramFacts(g.c1, g).map((x) => x.p.name), ['Sharingan', 'Chakra nature']);
  const story = entityBlock(g.c1, g, { focus: 'story' });
  assert.match(story, /Chakra nature: Fire, Lightning/);
  assert.match(story, /Sharingan: One tomoe/);
  assert.doesNotMatch(story, /Curse mark/);
  const art = entityBlock(g.c1, g, { focus: 'visual' });
  assert.match(art, /Sharingan/);
  assert.doesNotMatch(art, /Chakra nature/);
});

test('typed affiliation names keep a kind and are told apart from ids', () => {
  assert.equal(kindFromName('faction', 'Uchiha Clan'), 'Clan');
  assert.equal(kindFromName('faction', 'Leaf Village'), '');
  assert.ok(isId('f5a618859f5e456a'));
  assert.ok(!isId('Uchiha Clan'));
});
