import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES } from '../shared/schema.js';
import { artFor, artRules, guardDraft, guardList, keepPictured, lookArt } from '../shared/seen.js';
import { characterJob, hasLook } from '../shared/charprompt.js';

const sec = (id) => TYPES.character.sections.find((s) => s.id === id);
const outfitsF = sec('outfits').fields[0];
const drawn = (extra = {}) => ({ id: 'c1', type: 'character', name: 'Goro', data: {
  hair: 'spiky red', views: [{ slot: 'Sheet', asset: 'S' }, { slot: 'Close-up', asset: 'C' }, { slot: 'Front', asset: 'F' }],
  outfits: [{ id: 'o1', name: 'Tide coat', description: '', colors: [], image: [{ asset: 'O1' }] }, { id: 'o2', name: 'Sleepwear', description: 'grey pajamas', image: [] }], ...extra } });

test('look art prefers split views, front first', () => {
  assert.deepEqual(lookArt(drawn()), ['F', 'C']);
  assert.deepEqual(lookArt({ type: 'character', data: { views: [{ slot: 'Sheet', asset: 'S' }] } }), ['S']);
});

test('appearance draft is shown the views; outfits draft is shown outfit art', () => {
  assert.deepEqual(artFor(drawn(), sec('look')).map((x) => x.asset), ['F', 'C']);
  assert.deepEqual(artFor(drawn(), sec('outfits')).map((x) => x.asset), ['O1']);
  const rules = artRules(drawn(), sec('outfits'), artFor(drawn(), sec('outfits')), { seen: true });
  assert.match(rules, /Tide coat/); assert.match(rules, /1\. Outfit "Tide coat"/);
});

test('blind writer fills blank appearance but never rewrites it', () => {
  const p = guardDraft(drawn(), sec('look'), { hair: 'long blue', height: '180 cm' }, { seen: false });
  assert.deepEqual(p, { height: '180 cm' });
  const q = guardDraft(drawn(), sec('look'), { hair: 'spiky red, short' }, { seen: true });
  assert.equal(q.hair, 'spiky red, short');
});

test('likeness-only character: appearance fills blanks only', () => {
  const e = { id: 'c2', type: 'character', name: 'Ann', data: { likeness: [{ asset: 'L' }], eyes: 'green' } };
  assert.deepEqual(guardDraft(e, sec('look'), { hair: 'brown', eyes: 'blue' }, { seen: true }), { hair: 'brown' });
  assert.equal(guardDraft(e, sec('core'), { age: '20s' }, { seen: true }).age, '20s');
  assert.ok(artFor(e, sec('core'))[0].likeness);
  assert.ok(hasLook(e));
});

test('pictured outfits are kept, never redesigned; new outfits come without images', () => {
  const cur = drawn().data.outfits;
  const next = [{ id: 'o1', name: 'Tide coat', description: 'navy coat', colors: [{ hex: '#002244', name: 'navy' }] }, { name: 'Festival yukata', description: 'red yukata', image: [{ asset: 'X' }] }];
  const blind = guardList(outfitsF, cur, next, { seen: false });
  assert.equal(blind[0].description, 'navy coat', 'blank filled'); assert.deepEqual(blind[0].image, [{ asset: 'O1' }]);
  assert.equal(blind[1].name, 'Sleepwear', 'dropped items come back');
  assert.equal(blind[2].name, 'Festival yukata'); assert.deepEqual(blind[2].image, []);
  const seen = guardList(outfitsF, cur, next, { seen: true });
  assert.equal(seen[0].description, 'navy coat', 'blank filled from the art');
  const over = guardList(outfitsF, [{ ...cur[0], description: 'teal coat' }], [{ id: 'o1', name: 'Tide coat', description: 'pink dress' }], { seen: true });
  assert.equal(over[0].description, 'teal coat', 'existing description kept');
});

test('assistant edits keep pictured items and their images', () => {
  const cur = drawn().data;
  const out = keepPictured('character', cur, { outfits: [{ name: 'Tide coat', description: 'new' }] });
  assert.deepEqual(out.outfits[0].image, [{ asset: 'O1' }]);
  assert.equal(out.outfits.length, 1);
  const gone = keepPictured('character', cur, { outfits: [] });
  assert.equal(gone.outfits[0].id, 'o1');
});

test('first art is drawn from the likeness photo', () => {
  const e = { id: 'c2', type: 'character', name: 'Ann', data: { likeness: [{ asset: 'L' }] } };
  const j = characterJob(e, {}, { name: 'S', data: {} }, { slot: 'Sheet' });
  assert.deepEqual(j.refs, ['L']); assert.match(j.prompt, /likeness reference/);
  const k = characterJob({ ...e, data: { ...e.data, views: [{ slot: 'Front', asset: 'F' }] } }, {}, { name: 'S', data: {} }, { slot: 'Back' });
  assert.deepEqual(k.refs, ['F']); assert.doesNotMatch(k.prompt, /likeness/);
});
