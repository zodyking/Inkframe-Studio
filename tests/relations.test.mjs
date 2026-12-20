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
