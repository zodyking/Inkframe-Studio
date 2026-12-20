import test from 'node:test';
import assert from 'node:assert/strict';
import { mirrorRelations, inverseKind } from '../shared/relations.js';

const ch = (id, relations = []) => ({ id, type: 'character', name: id, data: { relations } });
const world = (...list) => { const m = Object.fromEntries(list.map((x) => [x.id, x])); return (id) => m[id]; };

test('a new relationship appears on the other character', () => {
  const a0 = ch('a'), a1 = ch('a', [{ id: 'r1', target: 'b', kind: 'Mentor', detail: 'Taught her the blade' }]);
  const [u] = mirrorRelations(a0, a1, world(a1, ch('b')));
  assert.equal(u.id, 'b');
  assert.equal(u.relations[0].target, 'a'); assert.equal(u.relations[0].kind, 'Student'); assert.ok(u.relations[0].mirror);
});

test('written-by-hand other side is left alone', () => {
  const a1 = ch('a', [{ id: 'r1', target: 'b', kind: 'Rival' }]);
  assert.deepEqual(mirrorRelations(ch('a'), a1, world(a1, ch('b', [{ id: 'x', target: 'a', kind: 'Friend' }]))), []);
});

test('kind changes and removals follow the mirror', () => {
  const b = ch('b', [{ id: 'm', target: 'a', kind: 'Student', mirror: true }]);
  const a0 = ch('a', [{ id: 'r1', target: 'b', kind: 'Mentor' }]);
  const a1 = ch('a', [{ id: 'r1', target: 'b', kind: 'Superior' }]);
  assert.equal(mirrorRelations(a0, a1, world(a1, b))[0].relations[0].kind, 'Subordinate');
  assert.deepEqual(mirrorRelations(a0, ch('a'), world(b))[0].relations, []);
  assert.equal(inverseKind('Family'), 'Family');
});

test('a mirror the user retyped keeps its kind', () => {
  const b = ch('b', [{ id: 'm', target: 'a', kind: 'Friend', mirror: true }]);
  const a0 = ch('a', [{ id: 'r1', target: 'b', kind: 'Rival' }]), a1 = ch('a', [{ id: 'r1', target: 'b', kind: 'Enemy' }]);
  assert.deepEqual(mirrorRelations(a0, a1, world(a1, b)), []);
});

test('family terms reverse by the other character\'s gender', () => {
  const lily0 = { ...ch('lily'), data: { gender: 'Female', relations: [] } };
  const lily1 = { ...lily0, data: { gender: 'Female', relations: [{ id: 'r', target: 'mark', kind: 'Father' }] } };
  const mark = { ...ch('mark'), data: { gender: 'Male', relations: [] } };
  const [u] = mirrorRelations(lily0, lily1, world(lily1, mark));
  assert.equal(u.relations[0].kind, 'Daughter');
  assert.equal(inverseKind('Aunt', 'male'), 'Nephew');
  assert.equal(inverseKind('Grandmother', ''), 'Grandchild');
  assert.equal(inverseKind('Wife', 'Male'), 'Husband');
  assert.equal(inverseKind('Stepmother', 'girl'), 'Stepdaughter');
});

test('changing gender rewords the other side', () => {
  const mark = { ...ch('mark'), data: { gender: 'Male', relations: [{ id: 'm', target: 'kim', kind: 'Child', mirror: true }] } };
  const kim0 = { ...ch('kim'), data: { gender: '', relations: [{ id: 'r', target: 'mark', kind: 'Father' }] } };
  const kim1 = { ...kim0, data: { ...kim0.data, gender: 'Male' } };
  assert.equal(mirrorRelations(kim0, kim1, world(kim1, mark))[0].relations[0].kind, 'Son');
});
