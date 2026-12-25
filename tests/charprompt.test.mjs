import test from 'node:test';
import assert from 'node:assert/strict';
import { characterJob, hasArt, hasLook } from '../shared/charprompt.js';

const series = { name: 'Tidebound', data: { logline: 'A diver hunts sunken gods', genre: ['Fantasy'], tone: 'wistful', artStyle: 'soft cel shading', coloring: 'sea-glass accents', negative: 'extra fingers' } };
const char = (views = [], extra = {}) => ({ id: 'c1', type: 'character', name: 'Mira', data: { hair: 'teal bob', concept: 'wiry diver, scarred hands', views, forms: [{ id: 'f1', name: 'Abyss form', appearance: 'glowing gill lines' }], ...extra } });

test('sheet prompt carries series look, canon and transparency', () => {
  const j = characterJob(char(), {}, series, { slot: 'Sheet' });
  for (const s of ['Tidebound', 'A diver hunts sunken gods', 'Fantasy', 'soft cel shading', 'sea-glass accents', 'teal bob', 'wiry diver', 'transparent background', 'extra fingers', 'six separate panels', '5. Back:', '6. Close-up:', 'do not skip the back view']) assert.ok(j.prompt.includes(s), s);
  assert.equal(j.aspect, '3:2'); assert.equal(j.resolution, '2K'); assert.equal(j.transparent, true); assert.deepEqual(j.refs, []);
  assert.ok(!j.prompt.includes('Abyss form'), 'forms stay out of base sheet');
});

test('concept brief is not repeated once saved', () => {
  const j = characterJob(char(), {}, series, { slot: 'Sheet', brief: 'wiry diver, scarred hands' });
  assert.equal(j.prompt.split('wiry diver').length, 2);
});

test('missing view uses the front view as reference and the brief', () => {
  const j = characterJob(char([{ slot: 'Front', asset: 'a1' }]), {}, series, { slot: 'Back', brief: 'harpoon slung across back' });
  assert.deepEqual(j.refs, ['a1']);
  assert.ok(j.prompt.includes('harpoon slung') && j.prompt.includes('approved Front design'));
  assert.ok(hasArt(char([{ slot: 'Front', asset: 'a1' }])) && !hasArt(char()));
});

test('transformation prompt uses the unsaved item and the base design', () => {
  const item = { name: 'Storm form', appearance: 'white hair, crackling eyes' };
  const j = characterJob(char([{ slot: 'Front', asset: 'a1' }]), {}, series, { part: { list: 'forms', index: 5, item }, brief: 'lightning cape' });
  for (const s of ['transformation design', 'Storm form', 'crackling eyes', 'lightning cape', 'transparent background']) assert.ok(j.prompt.includes(s), s);
  assert.deepEqual(j.refs, ['a1']);
});

test('written appearance counts as a brief', () => {
  assert.equal(hasLook({ data: {} }), false);
  assert.equal(hasLook({ data: { hair: 'teal bob' } }), true);
  const g = { name: 'Genbei', type: 'character', data: { build: 'gaunt', face: 'angular', eyes: 'deep-set', skin: 'ashen', marks: 'age lines', palette: [{ hex: '#111111' }], outfits: [{ name: 'Robes', description: 'indigo kimono' }] } };
  const j = characterJob(g, {}, series, { slot: 'Sheet' });
  for (const s of ['gaunt', 'angular', 'deep-set', 'ashen', 'age lines', '#111111', 'indigo kimono']) assert.ok(j.prompt.includes(s), s);
});

test('views are neutral; expression sheet is head shots from neutral plus chibi', () => {
  for (const slot of ['Sheet', 'Front', 'Close-up']) assert.ok(characterJob(char(), {}, series, { slot }).prompt.includes('Neutral expression'), slot);
  const j = characterJob(char([{ slot: 'Front', asset: 'a1' }]), {}, series, { slot: 'Expressions' });
  assert.ok(!j.prompt.includes('Neutral expression,'));
  for (const s of ['close-up head shots only', 'starting with neutral: neutral, happy', 'scared', 'chibi']) assert.ok(j.prompt.includes(s), s);
  assert.equal(j.aspect, '3:2');
});

test('expression sheet draws from the face close-up when there is one', () => {
  const j = characterJob(char([{ slot: 'Front', asset: 'a1' }, { slot: 'Close-up', asset: 'c1' }]), {}, series, { slot: 'Expressions' });
  assert.deepEqual(j.refs, ['c1']);
  assert.ok(j.prompt.includes('approved Close-up design'));
  assert.deepEqual(characterJob(char([{ slot: 'Front', asset: 'a1' }]), {}, series, { slot: 'Expressions' }).refs, ['a1']);
});

test('design instructions are injected once, tidied, before the background line', () => {
  const j = characterJob(char([{ slot: 'Front', asset: 'a1' }]), {}, series, { slot: 'Left', notes: '  holding a harpoon\nhood up.  ' });
  assert.ok(j.prompt.includes('Design instructions (follow these over the defaults above): holding a harpoon; hood up.'));
  assert.ok(j.prompt.indexOf('Design instructions') < j.prompt.indexOf('Background:'));
  assert.ok(!characterJob(char(), {}, series, { slot: 'Sheet', notes: '  ' }).prompt.includes('Design instructions'));
});

test('hex written in color names is used once; trailing periods do not double up', () => {
  const e = char([], { outfits: [{ id: 'o1', name: 'Robes', colors: [{ name: 'Charcoal black (#242429) – haori', hex: '#888888' }] }] });
  const j = characterJob(e, {}, { ...series, data: { ...series.data, coloring: 'muted greens.', negative: 'gore, lore limits.' } }, { slot: 'Sheet' });
  assert.ok(!j.prompt.includes('#888888'), 'placeholder hex left out');
  assert.ok(!j.prompt.includes('..'), 'no double period');
  assert.ok(j.prompt.includes('lore limits, text'));
});

test('bodies longer than they are tall get a wider canvas and are never squeezed', () => {
  const horse = { name: 'Yoru', type: 'character', data: { species: 'Horse', hair: 'blue mane' } }, job = (e, slot) => characterJob(e, {}, series, { slot });
  assert.deepEqual(['Front', 'Left', 'Three-quarter', 'Close-up'].map((s) => job(horse, s).aspect), ['1:1', '3:2', '3:2', '1:1']);
  assert.equal(job(char(), 'Left').aspect, '2:3'); assert.ok(!job(char(), 'Left').prompt.includes('real proportions'));
  for (const s of ['Sheet', 'Left']) assert.ok(job(horse, s).prompt.includes('never shortened, squeezed'), s);
  assert.ok(job(horse, 'Sheet').prompt.includes('two rows of three'));
});
