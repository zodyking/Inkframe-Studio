import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heightCm, heightText } from '../shared/height.js';
import { normalizeData } from '../shared/schema.js';
import { riseOf } from '../shared/sheet.js';
import { guessCm, lineupGroups, lineup, frameFor } from '../shared/lineup.js';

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

test('giants keep their true size and do not shrink the rest of the cast', () => {
  const size = (chars) => { const plan = lineup(chars, {}); return { ...Object.fromEntries(plan.people.map((p) => [p.id, p.height])), frame: plan.frame }; };
  const s = size([C('a', { height: '200 cm' }), C('b', { height: '170 cm' }), C('ox', { height: '10 m' }), C('dragon', { height: '40 m' })]);
  assert.deepEqual([s.a, s.b, s.ox, s.dragon, s.frame], [1, 0.85, 5, 20, 1]);
  // More beasts than people: still framed for the people.
  const m = size([C('kid', { height: '1 m' }), C('x', { height: '10 m' }), C('y', { height: '20 m' }), C('z', { height: '30 m' })]);
  assert.deepEqual([m.kid, m.x, m.z, m.frame], [1, 10, 30, 1]);
  assert.equal(size([C('x', { height: '10 m' }), C('y', { height: '12 m' })]).frame, 1, 'only beasts');
  assert.deepEqual(lineup([], {}).people, []);
});

test('the shot opens up only while a giant is in it', () => {
  const plan = lineup([...Array(12)].map((_, i) => C(`p${i}`, { height: `${165 + i} cm`, affiliation: [F(1)] })).concat(C('ape', { height: '9 m', affiliation: [F(2)] }), C('ox', { height: '8 m', affiliation: [F(2)] })), ents);
  const ape = plan.people.find((p) => p.id === 'ape'), l = Math.min(...plan.people.slice(-2).map((p) => p.x - p.width / 2));
  assert.equal(plan.frame, 1, 'framed for the ordinary cast'); assert.ok(ape.height > 5);
  assert.equal(frameFor(plan, 0, l - 0.01), plan.frame);
  assert.equal(frameFor(plan, ape.x - 2, ape.x + 2), ape.height);
  assert.equal(frameFor(plan, ape.x - 0.1, ape.x + 0.1), ape.height, 'also when it is wider than the shot');
  const peek = [ape.x + ape.width * 0.25, ape.x + ape.width * 0.25 + 9]; // a quarter of it in view
  const alone = { ...plan, people: [ape] };
  assert.equal(frameFor(alone, ...peek), plan.frame, 'not yet when only an arm shows');
  assert.equal(frameFor(alone, ...peek, ape.height), ape.height, 'still framed while it leaves');
  const plain = lineup([C('a', { height: '198 cm' }), C('b', { height: '170 cm' }), C('c', { height: '150 cm' })], {});
  assert.equal(plain.frame, 1, 'ordinary differences never move the camera');
});

test('horns and raised blades do not make anybody shorter', () => {
  const W = 60, H = 200, img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) };
  const fill = (x0, x1, y0, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) img.data[(y * W + x) * 4 + 3] = 255; };
  fill(20, 40, 50, H); assert.ok(Math.abs(riseOf(img) - 0.25) < 0.01);
  fill(20, 24, 0, 50); fill(36, 40, 0, 50); assert.ok(Math.abs(riseOf(img) - 0.25) < 0.01, 'two horns');
  fill(20, 40, 0, 50); assert.equal(riseOf(img), 0);
  const { people } = lineup([C('a', { height: '2 m' }), C('b', { height: '2 m' })], {}, () => 0.4, (c) => (c.id === 'a' ? 0.2 : 0));
  const [a, b] = ['a', 'b'].map((id) => people.find((p) => p.id === id));
  assert.deepEqual([a.body, b.body, a.height, b.height], [1, 1, 1.25, 1]);
});

test('heights are written in both units', () => {
  for (const [a, b] of [['171 cm', `171 cm (5'7")`], [`165 cm (5'5")`, `165 cm (5'5")`], [`5'5"`, `165 cm (5'5")`], [`5’5” (165 cm)`, `165 cm (5'5")`], ['1.78 m', `178 cm (5'10")`], ['178', `178 cm (5'10")`], ['6 ft 1 in', `185 cm (6'1")`], ['6 feet tall', `183 cm (6'0")`], ['182.8cm', `183 cm (6'0")`], ['9 m', `900 cm (29'6")`], ['About 152 cm', `About 152 cm (5'0")`], ['170-180 cm', `170-180 cm (5'7"-5'11")`],
    ['178 cm, 190 cm in armor', `178 cm (5'10"), 190 cm in armor`], ['12 m (dragon form)', `1200 cm (39'4") (dragon form)`], ['Tall', 'Tall'], ['3 cm taller than Goro', '3 cm taller than Goro'], ['', '']]) {
    assert.equal(heightText(a), b, a);
    assert.equal(heightText(b), b, `again: ${b}`);
  }
  assert.equal(normalizeData('character', { height: '171 cm' }).height, `171 cm (5'7")`);
});
