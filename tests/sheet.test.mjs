import test from 'node:test';
import assert from 'node:assert/strict';
import { backgroundMask, findCuts, contentBox, keyOut, splitViews } from '../shared/sheet.js';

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

test('an unattended split needs six real views', () => {
  const six = [[10, 40], [60, 90], [110, 140], [160, 190], [210, 240], [262, 320, 30]];
  assert.deepEqual(splitViews(sheet(330, 120, six)).map((v) => v.slot), ['Front', 'Left', 'Right', 'Three-quarter', 'Back', 'Close-up']);
  assert.equal(splitViews(sheet(330, 120, six.slice(0, 4))), null, 'four figures are not cut into six');
  assert.equal(splitViews(sheet(330, 120, [[2, 5, 80], ...six.slice(1)])), null, 'a stray piece is not a view');
  assert.equal(splitViews(sheet(330, 120, [])), null);
});
