import test from 'node:test';
import assert from 'node:assert/strict';
import { backgroundMask, findCuts, contentBox, keyOut, layOut, spaceHeads, splitViews } from '../shared/sheet.js';

// White sheet with dark figures at the given column ranges; each figure has a white "eye" inside.
function sheet(w, h, figs, alpha = false) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(alpha ? [0, 0, 0, 0] : [250, 250, 250, 255], i * 4);
  for (const [a, b, top = 10] of figs) for (let y = top; y < h - 10; y++) for (let x = a; x < b; x++) data.set([40, 50, 90, 255], (y * w + x) * 4);
  for (const [a, b, top = 10] of figs) { const x = (a + b) >> 1, y = top + 5; data.set([255, 255, 255, 255], (y * w + x) * 4); }
  return { data, width: w, height: h };
}
const figs = [[10, 40], [60, 90], [110, 140], [160, 190], [215, 235, 60]];

test('finds five figures on an opaque sheet and keeps white inside them', () => {
  const img = sheet(250, 120, figs);
  const m = backgroundMask(img);
  assert.equal(m.transparent, false);
  const cuts = findCuts(m.bg, 250, 120, 5);
  assert.equal(cuts.length, 6);
  figs.forEach(([a, b], i) => assert.ok(cuts[i] * 250 <= a && cuts[i + 1] * 250 >= b, `segment ${i}`));
  assert.equal(m.bg[15 * 250 + 25], 0, 'interior white is not background');
  const box = contentBox(m.bg, 250, 120, Math.round(cuts[4] * 250), 250, 0);
  assert.deepEqual(box, { x: 215, y: 60, w: 20, h: 50 });
  keyOut(img, m.bg, m.color);
  assert.equal(img.data[3], 0);
  assert.equal(img.data[(50 * 250 + 25) * 4 + 3], 255);
});

test('uses alpha on transparent sheets and merges extra blobs down to the count', () => {
  const img = sheet(250, 120, [[10, 20], [24, 40], ...figs.slice(1)], true);
  const m = backgroundMask(img);
  assert.equal(m.transparent, true);
  assert.equal(findCuts(m.bg, 250, 120, 5).length, 6);
});

test('falls back to even cuts when nothing is found', () => {
  const img = sheet(100, 50, []);
  assert.deepEqual(findCuts(backgroundMask(img).bg, 100, 50, 4), [0, 0.25, 0.5, 0.75, 1]);
});

test('splits a six-panel sheet with a wider close-up at the end', () => {
  const six = [[10, 40], [60, 90], [110, 140], [160, 190], [210, 240], [262, 320, 30]];
  const m = backgroundMask(sheet(330, 120, six));
  const cuts = findCuts(m.bg, 330, 120, 6);
  assert.equal(cuts.length, 7);
  six.forEach(([a, b], i) => assert.ok(cuts[i] * 330 <= a && cuts[i + 1] * 330 >= b, `segment ${i}`));
});

test('splits six views when panels nearly touch, touch, and carry faint specks', () => {
  // Front, Left, Right | Three-quarter 4px from Back | Back touching Close-up; specks in the gaps.
  const six = [[10, 60], [80, 120], [140, 190], [210, 270], [274, 334], [334, 450, 30]];
  const w = 460, h = 200;
  const img = sheet(w, h, six, true);
  for (const x of [70, 130, 200]) img.data.set([0, 0, 0, 255], (100 * w + x) * 4);
  const m = backgroundMask(img);
  const cuts = findCuts(m.bg, w, h, 6);
  assert.equal(cuts.length, 7);
  six.forEach(([a, b], i) => assert.ok(cuts[i] * w <= a + 2 && cuts[i + 1] * w >= b - 2, `segment ${i}: ${cuts.map((c) => Math.round(c * w))}`));
});

const six = [[10, 40], [60, 90], [110, 140], [160, 190], [210, 240], [262, 320, 30]];
const NAMES = ['Front', 'Left', 'Right', 'Three-quarter', 'Back', 'Close-up'];
const box = (img, x0, y0, x1, y1, t = 2) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x < x0 + t || x > x1 - t || y < y0 + t || y > y1 - t) img.data.set([60, 60, 60, 255], (y * img.width + x) * 4); return img; };
const slots = (img) => { const r = splitViews(img); return [r.found, r.views.map((v) => v.slot)]; };

test('an unattended split finds six views, also with divider lines or panel frames', () => {
  assert.deepEqual(slots(sheet(330, 120, six)), [6, NAMES]);
  const lined = sheet(330, 120, six); for (const x of [50, 100, 150, 200, 250]) box(lined, x, 0, x + 1, 119);
  assert.deepEqual(slots(lined), [6, NAMES]);
  const framed = sheet(330, 120, six); [0, 50, 100, 150, 200, 250].forEach((x, i, a) => box(framed, x + 2, 2, (a[i + 1] || 328) - 2, 117));
  const r = splitViews(framed); assert.equal(r.found, 6); assert.ok(r.views[0].img.width < 42, 'the frame is not part of the view');
});

test('views that share a column, or stand in two rows, still come apart', () => {
  // Back's arm reaches over the close-up's shoulder without touching it.
  const over = sheet(330, 120, six); for (let y = 12; y < 18; y++) for (let x = 240; x < 275; x++) over.data.set([40, 50, 90, 255], (y * 330 + x) * 4);
  assert.deepEqual(slots(over), [6, NAMES]);
  const rows = sheet(160, 250, []); for (const top of [10, 135]) for (const l of [10, 60, 110]) for (let y = top; y < top + 100; y++) for (let x = l; x < l + 30 + (top > 100 ? 5 : 0); x++) rows.data.set([40, 50, 90, 255], (y * 160 + x) * 4);
  const r = splitViews(rows); assert.equal(r.found, 6); assert.ok(r.views[3].img.width > r.views[2].img.width, 'top row first');
});

test('a drawing with another number of views gives only its Front', () => {
  assert.deepEqual(slots(sheet(330, 120, six.slice(0, 4))), [4, ['Front']]);
  assert.deepEqual(slots(sheet(330, 120, [])), [0, []]);
});

// Rectangles [x, y, w, h] on white.
const boxes = (w, h, list) => { const img = sheet(w, h, []); for (const [l, t, bw, bh] of list) for (let y = t; y < t + bh; y++) for (let x = l; x < l + bw; x++) img.data.set([40, 50, 90, 255], (y * w + x) * 4); return img; };
// Runs of columns that hold something.
const runs = (img) => { const out = []; for (let x = 0, on = 0; x < img.width; x++) { let any = 0; for (let y = 0; y < img.height; y++) if (img.data[(y * img.width + x) * 4 + 3] > 24) any = 1; if (any && !on) out.push([x, x]); if (any) out.at(-1)[1] = x; on = any; } return out.map(([a, b]) => [a, b - a + 1]); };

test('a horse drawn in two rows becomes one row: one height, true widths, the same gaps', () => {
  // Front and back narrow, sides longer than tall, the back smaller than the rest.
  const row = layOut(boxes(500, 260, [[40, 20, 40, 100], [150, 20, 130, 100], [320, 20, 130, 100], [20, 140, 100, 100], [200, 160, 32, 80], [350, 160, 80, 80]]));
  const r = runs(row), gaps = r.slice(1).map(([x], i) => x - r[i][0] - r[i][1]);
  assert.deepEqual(r.map((x) => x[1]), [40, 130, 130, 100, 40, 100]); assert.equal(new Set(gaps).size, 1); assert.equal(row.height, 100 + gaps[0] * 2);
  assert.deepEqual(slots(row), [6, NAMES], 'and splits again');
});

test('views that touch their neighbour in a two-row sheet still come apart; a sheet with views missing is kept as drawn', () => {
  const two = [[20, 20, 60, 100], [120, 20, 60, 100], [220, 20, 60, 100], [20, 140, 60, 100], [120, 140, 60, 100], [220, 140, 60, 100]];
  assert.ok(layOut(boxes(300, 260, [...two, [80, 60, 40, 3]])));
  assert.equal(layOut(boxes(300, 260, two.slice(0, 5))), null);
});

test('expressions are spaced out evenly, also when hair joins the heads', () => {
  const heads = [0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4, 5].map((c) => [10 + c * 62, 10 + r * 80, 60, 70])), hair = [0, 1, 2].flatMap((r) => [0, 1, 2, 3, 4].map((c) => [70 + c * 62, 30 + r * 80, 2, 4]));
  for (const list of [heads, [...heads, ...hair.slice(0, 2)], [...heads, ...hair]]) {
    const r = runs(spaceHeads(boxes(400, 260, list))), gaps = r.slice(1).map(([x], i) => x - r[i][0] - r[i][1]);
    assert.equal(r.length, 6); assert.ok(Math.min(...gaps) >= 8, gaps.join());
  }
  assert.equal(spaceHeads(boxes(400, 260, [[10, 10, 370, 230]])), null, 'one big drawing is left alone');
});
