import test from 'node:test';
import assert from 'node:assert/strict';
import { outlines, fillRings, wand, spread, guessWater, cut, nudge, dense, stamp } from '../web/src/lib/trace.js';
import { area, contains } from '../web/src/lib/regions.js';
import { touching, worldBook, placeArt, mockupPrompt, mockupRefs, VIEWS, TIMES } from '../shared/world.js';
import { normalizeRead } from '../server/ai/worldplan.mjs';
import { fieldOf } from '../shared/schema.js';

// A drawn map: blue sea, an island of two nations split by a black line, a third nation of its own color, lettering.
const W = 320, H = 200;
function drawn({ flat } = {}) {
  const data = new Uint8ClampedArray(W * H * 4);
  const put = (x, y, c) => { const i = (y * W + x) * 4; [data[i], data[i + 1], data[i + 2]] = c; data[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const on = ((x - 160) / 120) ** 2 + ((y - 100) / 75) ** 2 < 1, isle = ((x - 292) / 16) ** 2 + ((y - 24) / 14) ** 2 < 1;
    let c = flat ? [250, 250, 250] : [90, 150, 215];
    if (on || isle) c = flat ? [250, 250, 250] : x > 200 && on ? [200, 120, 90] : [225, 210, 160];
    if (flat && Math.abs(Math.hypot((x - 160) / 120, (y - 100) / 75) - 1) < 0.014) c = [20, 20, 20];
    if (on && Math.abs(x - 130 - Math.round(8 * Math.sin(y / 12))) < 1.5) c = [30, 25, 20];
    if (on && y > 94 && y < 104 && x > 60 && x < 100 && x % 6 < 3) c = [40, 30, 30]; // lettering
    put(x, y, c);
  }
  return { data, w: W, h: H };
}
const seeds = [{ id: 1, points: [{ x: 0.27, y: 0.5 }] }, { id: 2, points: [{ x: 0.5, y: 0.5 }] }, { id: 3, points: [{ x: 0.74, y: 0.5 }] }];
const share = (L, id) => L.reduce((n, v) => n + (v === id), 0) / L.length;

test('borders are found from one point per nation, on a colored map and on a line drawing', () => {
  for (const flat of [false, true]) {
    const img = drawn({ flat }), some = flat ? seeds.slice(0, 2) : seeds, water = flat ? [{ x: 0.03, y: 0.05 }, { x: 0.95, y: 0.9 }] : guessWater(img, seeds.flatMap((s) => s.points));
    assert.ok(water.length);
    const L = spread(img, some, { water });
    const id = (x, y) => L[y * W + x];
    assert.equal(id(90, 100), 1); assert.equal(id(180, 60), 2); assert.equal(id(5, 5), 0); assert.equal(id(120, 60), 1); assert.equal(id(145, 150), 2);
    if (!flat) assert.equal(id(230, 100), 3);
    assert.ok(Math.abs(share(L, 0) - (1 - (Math.PI * 120 * 75) / (W * H))) < 0.03, `water ${share(L, 0)}`);
  }
});

test('neighbors get exactly the same line along the border they share', () => {
  const L = spread(drawn(), seeds, { water: guessWater(drawn(), seeds.flatMap((s) => s.points)) }), out = outlines(L, W, H, [1, 2, 3]);
  const [a, b] = [out.get(1)[0], out.get(2)[0]], key = (p) => p.join(), both = a.filter((p) => b.some((q) => key(q) === key(p)));
  assert.ok(both.length > 4, `${both.length} shared points`);
  const inner = a.filter(([x, y]) => x > 0.36 && x < 0.45 && y > 0.25 && y < 0.75);
  assert.ok(inner.length && inner.every((p) => both.includes(p)));
  assert.ok(a.length < 120);
  assert.ok(contains(a, { x: 0.27, y: 0.5 }) && !contains(a, { x: 0.5, y: 0.5 }));
  assert.ok(touching({ area: a }, { area: b }) && !touching({ area: a }, { area: out.get(3)[0] }));
});

test('outlines survive a round trip, keep islands apart and skip holes', () => {
  const L = new Int32Array(100 * 80); fillRings(L, 100, 80, [[[0.1, 0.1], [0.5, 0.1], [0.5, 0.6], [0.1, 0.6]], [[0.7, 0.7], [0.9, 0.7], [0.9, 0.9], [0.7, 0.9]]], 4);
  fillRings(L, 100, 80, [[[0.2, 0.2], [0.3, 0.2], [0.3, 0.3], [0.2, 0.3]]], 0);
  const rings = outlines(L, 100, 80, [4]).get(4);
  assert.equal(rings.length, 2);
  assert.ok(Math.abs(area(rings[0]) - 0.2) < 0.01 && Math.abs(area(rings[1]) - 0.04) < 0.005);
});

test('the wand takes one nation, letters included, and stops at the line', () => {
  const m = wand(drawn(), { x: 0.27, y: 0.5 });
  assert.ok(m[100 * W + 80] && m[98 * W + 62]);
  assert.ok(!m[100 * W + 180] && !m[2 * W + 2]);
});

test('a line across a region cuts it in two; one that ends inside does not', () => {
  const box = () => fillRings(new Int32Array(100 * 100), 100, 100, [[[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]]], 1);
  const L = box(); assert.equal(cut(L, 100, 100, 1, [[0.3, 0], [0.3, 1]], 9), 9);
  assert.equal(L[50 * 100 + 15], 9); assert.equal(L[50 * 100 + 60], 1);
  assert.equal(L.filter((v) => v).length, 6400);
  assert.equal(cut(box(), 100, 100, 1, [[0.3, 0], [0.3, 0.5]], 9), 0);
  const B = stamp(box(), 100, 100, [[0.9, 0.5]], 8, 1); assert.ok(B[50 * 100 + 95]);
});

test('pushing a border moves both neighbors together', () => {
  const at = { x: 0.5, y: 0.5 }, a = dense([[0, 0], [0.5, 0], [0.5, 1], [0, 1]], at, 0.2, 1), b = dense([[1, 0], [0.5, 0], [0.5, 1], [1, 1]], at, 0.2, 1);
  const [p, q] = [a, b].map((r) => nudge(r, at, { x: 0.6, y: 0.5 }, 0.2, 1).filter(([, y]) => y > 0.01 && y < 0.99));
  assert.ok(p.length > 10); assert.deepEqual(p, q); assert.ok(Math.max(...p.map((v) => v[0])) > 0.59);
});

test('a map reading is cleaned up, whatever units the model used, and a close-up lands in its place', () => {
  const r = normalizeRead({ regions: [{ name: 'Fire', kind: 'nation', x: 50, y: 40, more: [{ x: 10, y: 10 }, {}], parent: 'fire' }, { name: '' }, { name: 'Fire', x: 1, y: 1 }], places: [{ name: 'Leaf', kind: 'Hamlet', x: 60, y: 50, parent: 'FIRE' }, { name: 'Nowhere' }], water: [{ x: 2, y: 2 }] }, { x: 0.5, y: 0, w: 0.5, h: 1 });
  assert.deepEqual(r.regions.map((x) => [x.name, x.kind, x.pin.x, x.pin.y, x.more.length, x.parent]), [['Fire', 'Nation', 0.75, 0.4, 1, '']]);
  assert.deepEqual(r.places.map((x) => [x.name, x.kind, x.pin.x, x.parent]), [['Leaf', 'City', 0.8, 'Fire']]);
  assert.equal(r.water[0].x, 0.51);
});

const loc = (id, name, data) => ({ id, type: 'location', name, data });
const g = Object.fromEntries([
  { id: 'w', type: 'world', name: 'Terra', data: { era: 'Feudal' } },
  loc('f', 'Fire', { kind: 'Nation', world: 'w', area: [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], government: 'Daimyo', climate: 'Mild', tensions: 'Wants the river.', ties: [{ target: 's', is: 'At war', detail: 'over the river' }], images: [{ asset: 'fire' }] }),
  loc('s', 'Sand', { kind: 'Nation', world: 'w', area: [[0.5, 0], [1, 0], [1, 1], [0.5, 1]] }),
  loc('l', 'Leaf', { kind: 'Village', parent: 'f', summary: 'Hidden in trees.', scenes: [{ id: 'a', name: 'Main gate', time: 'Dusk', view: 'Edge', look: 'Red gate.', hook: 'A stranger arrives.', image: [{ asset: 'gate' }] }] }),
].map((e) => [e.id, e]));

test('writers get who borders, rules and opposes whom, and the scenes of each place', () => {
  const t = worldBook(g);
  assert.match(t, /Fire \(Nation\).*Rule: Daimyo.*Wants the river.*At war with Sand \(over the river\).*Borders Sand/);
  assert.match(t, / {2}- Leaf \(Village\): Hidden in trees\. Scenes: Main gate \(A stranger arrives\.\)/);
  assert.ok(worldBook(g, { max: 200 }).length < 330 && /Fire/.test(worldBook(g, { max: 200 })));
});

test('a shot uses the picture of the scene it names, and a new picture follows the ones already drawn', () => {
  assert.equal(placeArt(g.l, { text: 'They meet at the main gate' }), 'gate');
  assert.equal(placeArt({ data: { images: [{ asset: 'day' }, { asset: 'night', time: 'Night' }] } }, { time: 'Late night' }), 'night');
  assert.equal(placeArt(g.s, {}), '');
  const p = mockupPrompt(g, { series: { data: {} }, loc: g.l, scene: g.l.data.scenes[0] });
  assert.match(p, /Main gate, in Leaf \(village in Fire\)/); assert.match(p, /climate of Fire: Mild/); assert.match(p, /sunset/); assert.match(p, /No people/);
  assert.equal(mockupRefs(g, { ...g.l, data: { parent: 'f' } })[0].asset, 'fire');
  const of = fieldOf('location', 'scenes').of; assert.deepEqual(of.find((x) => x.k === 'view').opts, VIEWS.map((v) => v.id)); assert.deepEqual(of.find((x) => x.k === 'time').opts, TIMES);
});
