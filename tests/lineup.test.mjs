import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heightCm, guessCm, lineupGroups, lineup } from '../shared/lineup.js';

const near = (text, cm) => assert.ok(Math.abs(heightCm(text) - cm) < 1, `${text} -> ${heightCm(text)}, expected ${cm}`);

test('heights are read in whatever unit they were written', () => {
  for (const [t, cm] of [['178 cm', 178], ['178cm (5\'10")', 178], ['1.78 m', 178], ['1,78 m', 178], ['1m78', 178], ['1 m 78', 178], ['2 meters', 200], ['5\'10"', 177.8], ['5’10”', 177.8], ['5′ 10″', 177.8], ['5 ft 10 in', 177.8], ['5-foot-10', 177.8], ['6 ft, 180 lbs', 182.9], ['6 feet', 182.9], ['70 inches', 177.8], ['178', 178], ['1.78', 178], ['5.5', 167.6], ['170-180 cm', 175], ['1,200 cm', 1200], ['12 m', 1200], ['About 152 cm', 152]]) near(t, cm);
  for (const t of ['', null, undefined, 'Tall', '3 cm taller than Goro', 'Two heads shorter than Mark', 'unknown', '0 cm']) assert.equal(heightCm(t), null, String(t));
});

test('a missing height is guessed from age, gender and build', () => {
  assert.ok(guessCm({ age: '8' }) < guessCm({ age: '13' }) && guessCm({ age: '13' }) < guessCm({ age: '30' }));
  assert.ok(guessCm({ gender: 'Female' }) < guessCm({ gender: 'Male' }));
  assert.ok(guessCm({ height: 'Tall' }) > guessCm({}));
  assert.ok(guessCm({ age: '300, looks 10' }) < 150);
  assert.ok(guessCm({ age: 'Newborn baby' }) < 90);
});

const F = (n) => String(n).padStart(16, '0');
const ents = { [F(1)]: { name: 'Ash Clan', data: { kind: 'Clan' } }, [F(2)]: { name: 'The Army', data: { kind: 'Army' } } };
const C = (id, data = {}, name = id) => ({ id, name, data });

test('clans and groups stand together, leads first, loners last', () => {
  const g = lineupGroups([
    C('loner'), C('a1', { affiliation: [F(2), F(1)] }), C('s1', { affiliation: [F(2)] }), C('a2', { affiliation: [F(1)], role: 'Protagonist' }), C('s2', { affiliation: [F(2)] }), C('s3', { affiliation: [F(2)] }),
    C('mum', { relations: [{ target: 'a1', is: 'Mother' }] }), C('foe', { relations: [{ target: 'a1', is: 'Enemy' }] }), C('k1', {}, 'Rei Kato'), C('k2', {}, 'Jun Kato'), C('gone', { affiliation: [F(9)] }),
  ], ents);
  assert.deepEqual(g.map((x) => [x.name, x.members.map((m) => m.id).sort()]), [
    ['Ash Clan', ['a1', 'a2', 'mum']], ['The Army', ['s1', 's2', 's3']], ['', ['k1', 'k2']], ['', ['foe', 'gone', 'loner']]]);
});

test('figures keep true proportions, taller ones stand behind, groups never overlap', () => {
  const chars = [C('tall', { height: '200 cm', affiliation: [F(1)] }), C('kid', { height: '1 m', affiliation: [F(1)] }), C('mid', { height: '150 cm', affiliation: [F(1)] }), C('x', { height: '180 cm', affiliation: [F(2)] }), C('y', { height: '180 cm', affiliation: [F(2)] })];
  const { people, width } = lineup(chars, ents, (c) => (c.id === 'mid' ? 1.5 : 0.4));
  const p = Object.fromEntries(people.map((x) => [x.id, x]));
  assert.equal(p.tall.height, 1); assert.equal(p.kid.height, 0.5); assert.equal(p.mid.height, 0.75);
  assert.ok(p.tall.behind && !p.kid.behind);
  const side = (ids, s) => ids.map((i) => p[i].x + (s * p[i].width) / 2);
  assert.ok(Math.max(...side(['tall', 'kid', 'mid'], 1)) < Math.min(...side(['x', 'y'], -1)));
  assert.ok(Math.min(...side(['tall', 'kid', 'mid'], -1)) >= -1e-9 && Math.max(...side(['x', 'y'], 1)) <= width + 1e-9);
});

test('a colossus does not shrink the rest of the cast', () => {
  const { people } = lineup([C('a', { height: '170 cm' }), C('b', { height: '170 cm' }), C('dragon', { height: '40 m' })], {});
  assert.ok(people.find((x) => x.id === 'a').height > 0.4);
  assert.equal(people.find((x) => x.id === 'dragon').height, 1);
  assert.deepEqual(lineup([], {}).people, []);
});
