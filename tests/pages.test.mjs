import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, PAGE, MAX_PANELS, panelsOf, layPages, pickLayout, layoutsFor, orderOf, spreads, shapeLines } from '../shared/pages.js';
import { soundOf } from '../shared/onoma.js';
import { framePrompt } from '../shared/compile.js';
import { frameAspect } from '../shared/director.js';

const all = Object.values(LAYOUTS);
const inside = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const cells = Array.from({ length: 40 * 56 }, (_, i) => [((i % 40) + 0.5) * (PAGE.w / 40), (Math.floor(i / 40) + 0.5) * (PAGE.h / 56)]);

test('every panel pattern is a sound page', () => {
  for (const l of all) {
    const ps = panelsOf({ layout: l.id }), flat = ps.filter((p) => !p.top);
    assert.equal(ps.length, l.n, l.id);
    for (const p of ps) {
      assert.ok(p.area > 0.025, `${l.id}: a panel of ${p.area}`);
      assert.ok(p.box.x > -0.1 && p.box.y > -0.1 && p.box.x + p.box.w < PAGE.w + 0.1 && p.box.y + p.box.h < PAGE.h + 0.1, `${l.id} leaves the page`);
    }
    for (const [x, y] of cells) assert.ok(flat.filter((p) => inside(p.pts, x, y)).length < 2, `${l.id}: panels overlap at ${x}, ${y}`);
    // Something small on top never hides most of a panel below it.
    for (const p of flat) { const mine = cells.filter(([x, y]) => inside(p.pts, x, y)); assert.ok(mine.filter(([x, y]) => ps.some((q) => q.top && inside(q.pts, x, y))).length < mine.length * 0.45, `${l.id} hides a panel`); }
  }
});

test('there are many patterns and no two are alike', () => {
  const fresh = all.filter((l) => !l.old && !l.strip); assert.ok(fresh.length > 70);
  for (let n = 2; n <= MAX_PANELS; n++) assert.ok(layoutsFor(n).filter((l) => !l.old && !l.strip).length >= 5, `${n} panels`);
  const map = (l) => { const ps = panelsOf({ layout: l.id }), top = ps.findIndex((p) => p.top); return cells.map(([x, y]) => { const hit = ps.findIndex((p) => p.top && inside(p.pts, x, y)); return hit >= 0 || top < 0 ? (hit >= 0 ? hit : ps.findIndex((p) => inside(p.pts, x, y))) : ps.findIndex((p) => !p.top && inside(p.pts, x, y)); }); };
  const maps = fresh.map((l) => [l, map(l)]);
  for (const [a, x] of maps.filter(([l]) => l.n > 2)) for (const [b, y] of maps) if (a.id < b.id && a.n === b.n) assert.ok(x.filter((v, i) => v === y[i]).length < cells.length * 0.93, `${a.id} and ${b.id} look the same`);
});

test('a book that reads right to left mirrors its panels', () => {
  const a = panelsOf({ layout: '5-corner' }), b = panelsOf({ layout: '5-corner' }, 'rtl');
  a.forEach((p, i) => { assert.ok(Math.abs(p.box.x + p.box.w - (PAGE.w - b[i].box.x)) < 0.01); assert.equal(p.box.y, b[i].box.y); });
  assert.ok(b[0].box.x > b[1].box.x);
  assert.equal(orderOf({ data: { reading: 'rtl' } }), 'rtl'); assert.equal(orderOf({ data: {} }), 'ltr'); assert.equal(orderOf({ data: { reading: 'nonsense' } }), 'ltr');
  assert.equal(orderOf({ data: { reading: 'rtl' } }, { data: { format: 'webtoon' } }), 'scroll');
  assert.deepEqual(spreads(4), [[null, 0], [1, 2], [3, null]]);
});

const panel = (id, more) => ({ id, shot: 'Medium', action: 'They wait', dialogue: [], ...more });
const page = (id, n, more) => ({ id, panels: Array.from({ length: n }, (_, i) => panel(`${id}${i}`)), ...more });
test('pages get patterns that differ, fit and favor the big moment', () => {
  const out = layPages(Array.from({ length: 10 }, (_, i) => page(`p${i}`, 5)));
  assert.ok(new Set(out.map((p) => p.layout)).size >= 9); assert.ok(out.every((p) => LAYOUTS[p.layout].n === 5 && !LAYOUTS[p.layout].old));
  assert.equal(layPages([page('k', 4, { layout: '4-zig' })])[0].layout, '4-zig');
  assert.notEqual(layPages([page('k', 6, { layout: '4-zig' })])[0].layout, '4-zig'); // would hide two panels
  const big = pickLayout({ ...page('f', 4), focus: 4 }), areas = panelsOf({ layout: big }).map((p) => p.area); assert.equal(Math.max(...areas), areas[3]);
  const split = layPages([page('m', 11)]); assert.deepEqual(split.map((p) => p.panels.length), [6, 5]); assert.equal(new Set(split.map((p) => p.id)).size, 2);
  assert.equal(layPages([page('w', 4)], { vertical: true })[0].layout, '4-strip');
  assert.ok(LAYOUTS[layPages([page('e', 0)])[0].layout]);
});

test('drawn art keeps close to the shape it was drawn in', () => {
  const p = page('a', 3, { layout: '3-spine' }); p.panels.forEach((f) => { f.image = 'x'; });
  const was = panelsOf(p), ar = (x) => x.box.w / x.box.h, worst = (id) => Math.max(...panelsOf({ layout: id }).map((x, i) => Math.abs(Math.log(ar(x) / ar(was[i])))));
  const pool = layoutsFor(3).filter((l) => !l.old && !l.strip && l.id !== '3-spine').map((l) => worst(l.id)).sort((a, b) => a - b);
  assert.ok(worst(pickLayout(p, { not: '3-spine' })) <= pool[2]);
});

test('the artist is told how a panel is cut and which way the page reads', () => {
  const e = { type: 'chapter', data: { pages: [{ id: 'p', layout: '2-iris', panels: [panel('a'), panel('b')] }, { id: 'q', layout: '3-slats', panels: [panel('c'), panel('d'), panel('e')] }] } }, [p, q] = e.data.pages;
  assert.match(shapeLines(e, p.panels[0], 'ltr').join(), /lower right .*plain/); assert.match(shapeLines(e, p.panels[0], 'rtl').join(), /lower left .*plain/);
  assert.match(shapeLines(e, p.panels[1]).join(), /circle/); assert.match(shapeLines(e, q.panels[0]).join(), /slant/);
  assert.equal(frameAspect(e, q.panels[1]), '9:16'); assert.equal(frameAspect(e, p.panels[0]), '2:3');
  const frame = panel('t', { dialogue: [{ kind: 'speech', text: 'You are early.' }, { kind: 'speech', text: 'I did not sleep.' }] });
  assert.match(framePrompt({}, { frame, rtl: true }), /right to left/); assert.match(framePrompt({}, { frame }), /left to right/);
});

test('a described sound is lettered as a sound or left out', () => {
  const draw = (text) => framePrompt({}, { frame: panel('s', { dialogue: [{ kind: 'sfx', text }] }) });
  for (const [from, to] of [['Organ. Voices sing.', 'VWOOOM'], ['VOICES... SING...', ''], ['The door creaks open', 'CREAK'], ['a loud CRASH from the kitchen', 'CRASH'], ['Rain on the roof', 'SHAAAA'], ['SFX: Footsteps', 'TAP TAP'], ['The rhythm of a hymn', ''], ['Silence', ''], ['', '']]) assert.equal(soundOf(from), to, from);
  for (const own of ['BOOOOM!!', 'fwoosh', 'tap tap', 'KRA-KOOM!', 'Ba-dump... ba-dump', 'ドドド', 'Shhhk']) assert.equal(soundOf(own), own);
  assert.match(draw('Organ. Voices sing.'), /"VWOOOM"/); assert.doesNotMatch(draw('Organ. Voices sing.'), /organ|voices/i);
  assert.match(draw('Voices sing'), /No text, no speech balloons, no sound effects/); assert.doesNotMatch(draw('Voices sing'), /voices/i);
});
