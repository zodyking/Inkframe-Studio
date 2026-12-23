import test from 'node:test';
import assert from 'node:assert/strict';
import { mirrorRelations, inverseOf, worded, normalizeRelations, relationChoices, relationText, roleOf, theirSide, RELATION_KINDS, listed, keepToList } from '../shared/relations.js';
import { normalizeData } from '../shared/schema.js';

const ch = (id, relations = [], gender) => ({ id, type: 'character', name: id, data: { relations, ...(gender ? { gender } : {}) } });
const world = (...list) => { const m = Object.fromEntries(list.map((x) => [x.id, x])); return (id) => m[id]; };

test('Lily is the daughter of Mark, so Mark is the father of Lily', () => {
  const lily = ch('lily', [{ id: 'r', target: 'mark', is: 'Daughter' }], 'Female');
  const [u] = mirrorRelations(ch('lily', [], 'Female'), lily, world(lily, ch('mark', [], 'Male')));
  assert.equal(u.id, 'mark');
  assert.equal(u.relations[0].is, 'Father'); assert.equal(u.relations[0].target, 'lily'); assert.equal(u.relations[0].of, 'r');
  assert.equal(relationText(lily.data.relations[0], 'Lily', 'Mark'), "Lily is Mark's daughter");
});

test('every word has one meaning, a reverse, and reverses back', () => {
  for (const w of RELATION_KINDS) {
    const back = inverseOf(w);
    assert.ok(roleOf(w) && roleOf(back), w);
    assert.equal(roleOf(inverseOf(back)), roleOf(w), w);
  }
  const all = relationChoices('').map((x) => x.word);
  assert.equal(new Set(all.map((x) => x.toLowerCase())).size, all.length);
  assert.equal(inverseOf('Nephew', 'female'), 'Aunt');
  assert.equal(inverseOf('Aunt'), 'Nephew or niece');
  assert.equal(worded('Son', 'Female'), 'Daughter'); assert.equal(worded('Son', ''), 'Son'); assert.equal(worded('Son', 'Non-binary'), 'Child');
});

test('changing either side changes the other; removing either removes both', () => {
  const a = ch('a', [{ id: 'r', target: 'b', is: 'Student' }]), b = ch('b', [{ id: 'm', target: 'a', is: 'Mentor', of: 'r', detail: 'Strict' }]);
  const a1 = ch('a', [{ id: 'r', target: 'b', is: 'Subordinate' }]);
  const [u] = mirrorRelations(a, a1, world(a1, b));
  assert.equal(u.relations[0].is, 'Superior'); assert.equal(u.relations[0].detail, 'Strict');
  const b1 = ch('b', [{ id: 'm', target: 'a', is: 'Boss', of: 'r', detail: 'Strict' }]);
  assert.equal(mirrorRelations(b, b1, world(a, b1))[0].relations[0].is, 'Underling');
  assert.deepEqual(mirrorRelations(a, ch('a'), world(b))[0].relations, []);
  assert.deepEqual(mirrorRelations(b, ch('b'), world(a))[0].relations, []);
});

test('two characters can share several relationships', () => {
  const a0 = ch('a', [{ id: 'r', target: 'b', is: 'Brother' }], 'Male'), b0 = ch('b', [{ id: 'm', target: 'a', is: 'Sister', of: 'r' }], 'Female');
  const a1 = ch('a', [...a0.data.relations, { id: 's', target: 'b', is: 'Rival' }], 'Male');
  const [u] = mirrorRelations(a0, a1, world(a1, b0));
  assert.deepEqual(u.relations.map((r) => r.is), ['Sister', 'Rival']);
  const b1 = ch('b', u.relations, 'Female');
  assert.deepEqual(mirrorRelations(a1, a0, world(a0, b1))[0].relations.map((r) => r.is), ['Sister']);
});

test('moving a relationship to someone else moves the other side', () => {
  const a0 = ch('a', [{ id: 'r', target: 'b', is: 'Friend' }]), a1 = ch('a', [{ id: 'r', target: 'c', is: 'Friend' }]);
  const out = mirrorRelations(a0, a1, world(a1, ch('b', [{ id: 'm', target: 'a', is: 'Friend', of: 'r' }]), ch('c')));
  assert.deepEqual(Object.fromEntries(out.map((x) => [x.id, x.relations.length])), { b: 0, c: 1 });
});

test('a rewrite with new ids keeps the other side and its details', () => {
  const a0 = ch('a', [{ id: 'r', target: 'b', is: 'Student' }]), b = ch('b', [{ id: 'm', target: 'a', is: 'Mentor', of: 'r', detail: 'Strict' }]);
  const a1 = ch('a', [{ id: 'new', target: 'b', is: 'Student' }]);
  const [u] = mirrorRelations(a0, a1, world(a1, b));
  assert.equal(u.relations.length, 1); assert.equal(u.relations[0].detail, 'Strict'); assert.equal(u.relations[0].of, 'new');
});

test('sides written by hand pair up when they agree', () => {
  const b = ch('b', [{ id: 'x', target: 'a', is: 'Mentor' }]);
  const a1 = ch('a', [{ id: 'r', target: 'b', is: 'Student' }]);
  assert.equal(mirrorRelations(ch('a'), a1, world(a1, b))[0].relations.length, 1);
});

test('own words carry both sides', () => {
  const a1 = ch('a', [{ id: 'r', target: 'b', is: 'Drift partner', they: 'Pilot' }]);
  const [u] = mirrorRelations(ch('a'), a1, world(a1, ch('b')));
  assert.equal(u.relations[0].is, 'Pilot'); assert.equal(u.relations[0].they, 'Drift partner');
  const blank = ch('a', [{ id: 'r', target: 'b', is: 'Drift partner' }]);
  const m = mirrorRelations(ch('a'), blank, world(blank, ch('b')))[0].relations[0];
  assert.equal(relationText(m, 'B', 'A'), "A is B's drift partner");
});

test('nothing is written until the relationship is chosen', () => {
  const a1 = ch('a', [{ id: 'r', target: 'b' }]), a2 = ch('a', [{ id: 'r', target: 'b', is: 'Rival' }]);
  assert.deepEqual(mirrorRelations(ch('a'), a1, world(a1, ch('b'))), []);
  assert.equal(mirrorRelations(a1, a2, world(a2, ch('b')))[0].relations[0].is, 'Rival');
});

test('saved relationships keep their meaning', () => {
  // Before v1.16: on Lily, kind "Father" said that Mark is her father.
  const lily = normalizeData('character', { gender: 'Female', relations: [{ id: 'r', target: 'mark', kind: 'Father', detail: 'Distant' }] });
  assert.equal(lily.relations[0].is, 'Daughter'); assert.equal(lily.relations[0].detail, 'Distant'); assert.ok(!('kind' in lily.relations[0]));
  assert.equal(theirSide(lily.relations[0], ''), 'Father');
  const mark = normalizeRelations([{ id: 'm', target: 'lily', kind: 'Daughter', mirror: true }], 'Male');
  assert.equal(mark[0].is, 'Father');
  const own = normalizeRelations([{ id: 'x', target: 'b', kind: 'Drift partner' }], 'Male')[0];
  assert.equal(relationText(own, 'A', 'B'), "B is A's drift partner");
  assert.deepEqual(normalizeData('character', lily), lily);
  // The two old sides are recognised as one relationship.
  const a = { ...ch('lily'), data: lily }, b = ch('mark', mark, 'Male');
  assert.deepEqual(mirrorRelations(a, { ...a, data: { ...lily, relations: [] } }, world(b))[0].relations, []);
});

test('changing gender rewords the character\'s own side', () => {
  assert.equal(normalizeData('character', { gender: 'Male', relations: [{ id: 'r', target: 'x', is: 'Daughter' }] }).relations[0].is, 'Son');
});

test('an AI is held to the list and to the words the user added', () => {
  const own = [{ is: 'Drift leader', they: 'Drift partner' }];
  assert.deepEqual(listed('sister', 'Male'), { is: 'Brother' });
  assert.deepEqual(listed('Step-dad', 'Male'), { is: 'Stepfather', note: 'Step-dad' });
  assert.deepEqual(listed('Overprotective older brother', 'Male'), { is: 'Older brother', note: 'Overprotective older brother' });
  assert.deepEqual(listed('Mentor and friend', ''), { is: 'Mentor', note: 'Mentor and friend' });
  assert.deepEqual(listed('drift partner', '', own), { is: 'Drift partner', they: 'Drift leader' });
  for (const w of ['Drift partner', "Father's killer", 'Soul anchor']) assert.equal(listed(w, '')?.is, w === 'Drift partner' ? 'Partner' : undefined, w);
  const missed = [], cur = [{ id: 'a', target: 'x', is: 'Moon twin soul' }];
  const out = keepToList([{ id: 'a', target: 'x', is: 'Moon twin soul' }, { id: 'n', target: 'y', is: 'Soul anchor' }, { id: 'm', target: 'z', is: 'Trusted ally', they: 'Boss' }], cur, '', [], missed);
  assert.deepEqual(out.map((r) => [r.target, r.is, r.detail]), [['x', 'Moon twin soul', undefined], ['z', 'Ally', 'Trusted ally']]); // what was saved stays
  assert.ok(!('they' in out[1])); assert.deepEqual(missed, ['Soul anchor']);
});
