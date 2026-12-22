import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeData } from '../shared/schema.js';
import { mergeFields } from '../shared/merge.js';

test('AI-shaped character data is coerced to schema shapes', () => {
  const d = normalizeData('character', {
    aliases: 'Red Fang, The Courier', age: 17, affiliation: 'f1', origin: { id: 'l1' },
    hair: { color: 'red', style: 'spiky' }, palette: ['#ff0000', 'crimson', { hex: '#00ff00', name: 'green' }],
    outfits: 'School uniform', traits: ['bold', 3], abilities: [{ name: 'Flame', colors: 'x' }, null],
    relations: { target: 'c2', kind: 'Rival' }, custom: { keep: true },
  });
  assert.deepEqual(d.aliases, ['Red Fang', 'The Courier']);
  assert.equal(d.age, '17');
  assert.deepEqual(d.affiliation, ['f1']);
  assert.equal(d.origin, 'l1');
  assert.equal(d.hair, 'red; spiky');
  assert.deepEqual(d.palette.map((c) => c.hex), ['#b3262c', '#ff0000', '#00ff00']);
  assert.equal(d.outfits[0].name, 'School uniform');
  assert.ok(d.outfits[0].id);
  assert.deepEqual(d.traits, ['bold', '3']);
  assert.equal(d.abilities.length, 1);
  assert.equal(d.relations[0].target, 'c2');
  assert.deepEqual(d.custom, { keep: true });
});

test('valid data passes through unchanged', () => {
  const data = { aliases: ['Kai'], palette: [{ part: 'Hair', hex: '#112233', name: 'ink' }], outfits: [{ id: 'o1', name: 'Coat', colors: [], image: [] }], views: [{ slot: 'Front', asset: 'a1' }] };
  assert.deepEqual(normalizeData('character', data), data);
  assert.deepEqual(normalizeData('chapter', { pages: [1] }), { pages: [1] });
});

test('normalizing is stable, so startup repair runs once per record', () => {
  const once = normalizeData('character', { aliases: 'A, B', outfits: ['Coat'], palette: ['red'], relations: [{ target: 'x' }], hair: { c: 1 } });
  assert.equal(JSON.stringify(normalizeData('character', once)), JSON.stringify(once));
});

test('a hex written inside a color name becomes the swatch', () => {
  const d = normalizeData('character', { palette: ['Charcoal black (#242429) – haori', { name: 'Ink #1B1B20', hex: '#888888' }, { name: 'Gold #ffcc00', hex: '#123456' }] });
  assert.deepEqual(d.palette.map((c) => [c.name, c.hex]), [['Charcoal black – haori', '#242429'], ['Ink', '#1b1b20'], ['Gold #ffcc00', '#123456']]);
});

test('edits made while the AI saves other fields are both kept', () => {
  const base = { hair: 'Red', goals: '' };
  const m = mergeFields(base, { id: 'c', name: 'Aki', updated: 2, data: { hair: 'Red', goals: 'Win', age: '16' } }, { id: 'c', name: 'Untitled', updated: 1, data: { hair: 'Blue', goals: '' } });
  assert.deepEqual(m, { id: 'c', name: 'Aki', updated: 2, data: { hair: 'Blue', goals: 'Win', age: '16' } });
});
