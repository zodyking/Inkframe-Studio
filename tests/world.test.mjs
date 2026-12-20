import test from 'node:test';
import assert from 'node:assert/strict';
import { voronoi, divide, contains, area, centroid, regionAt } from '../web/src/lib/regions.js';
import { heightField, isLand, toLand, DEFAULTS } from '../web/src/lib/mapgen.js';
import { normalizePlan } from '../server/ai/worldplan.mjs';

const pins = [{ x: 0.2, y: 0.3 }, { x: 0.7, y: 0.3 }, { x: 0.5, y: 0.8 }];

test('voronoi cells tile the map', () => {
  const cells = voronoi(pins);
  const total = cells.reduce((s, c) => s + area(c), 0);
  assert.ok(Math.abs(total - 1) < 1e-6, `total area ${total}`);
  cells.forEach((c, i) => assert.ok(contains(c, pins[i])));
});

test('organic borders keep each pin inside its own region', () => {
  const out = divide(pins.map((p, i) => ({ id: 'r' + i, pin: p })), null, 42);
  out.forEach((r, i) => {
    assert.ok(r.area.length > 20, 'border is subdivided');
    assert.ok(contains(r.area, pins[i]));
    pins.forEach((p, j) => j !== i && assert.ok(!contains(r.area, p)));
  });
});

test('regionAt picks the innermost region', () => {
  const outer = { id: 'a', data: { area: [[0, 0], [1, 0], [1, 1], [0, 1]] } };
  const inner = { id: 'b', data: { parent: 'a', area: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]] } };
  const ents = { a: outer, b: inner };
  assert.equal(regionAt([outer, inner], { x: 0.5, y: 0.5 }, ents).id, 'b');
  assert.equal(regionAt([outer, inner], { x: 0.1, y: 0.1 }, ents).id, 'a');
  const c = centroid(inner.data.area);
  assert.ok(Math.abs(c.x - 0.5) < 1e-9 && Math.abs(c.y - 0.5) < 1e-9);
});

test('toLand moves sea points onto land', () => {
  const p = { ...DEFAULTS, seed: 7, sea: 0.56 };
  heightField(p);
  const sea = { x: 0.02, y: 0.04 };
  const q = toLand(p, sea);
  assert.ok(isLand(p, q.x, q.y));
});

test('normalizePlan clamps and fills model output', () => {
  const plan = normalizePlan({ map: { shape: 'RING', sea: 3, climate: 'weird' }, regions: [{ name: 'Aster', kind: 'nation', x: 2, color: 'red', places: [{ name: 'Port', kind: 'Metropolis', y: -1 }, { foo: 1 }] }, { kind: 'Nation' }] });
  assert.equal(plan.map.shape, 'ring');
  assert.equal(plan.map.sea, 0.66);
  assert.equal(plan.map.climate, 'temperate');
  assert.equal(plan.regions.length, 1);
  assert.equal(plan.regions[0].kind, 'Nation');
  assert.equal(plan.regions[0].color, undefined);
  assert.equal(plan.regions[0].x, 0.95);
  assert.deepEqual(plan.regions[0].places.map((p) => [p.name, p.kind, p.y]), [['Port', 'City', 0.04]]);
});
