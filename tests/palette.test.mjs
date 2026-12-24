import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeData, fieldOf, TYPES } from '../shared/schema.js';
import { changeColors, colorFacts, fillColors, isMono, missingParts, rename, signatureHex } from '../shared/palette.js';
import { framePrompt } from '../shared/compile.js';
import { characterJob } from '../shared/charprompt.js';
import { gridPrompt } from '../shared/shots.js';
import { canWrite, keepWritten } from '../shared/expand.js';
import { renameIn, renamer } from '../shared/rename.js';
import { guardDraft } from '../shared/seen.js';

const parts = (d) => d.palette.map((c) => [c.part, c.hex, c.name]);
const old = { hair: 'Long platinum blond ponytail', eyes: 'Pale blue, pupil-less', skin: 'Fair', palette: [
  { hex: '#E6D9A8', name: 'Yamanaka Blond' }, { hex: '#7f3f98', name: 'Clan Violet' }, { hex: '#4a4f5a', name: 'Slate Grey' }, { hex: '#a9bcd0', name: 'Pale Mist Blue' }, { hex: '#2e2933', name: 'Ink Charcoal' }] };
const LOCKS = [{ part: 'Hair', hex: '#e6d9a8', name: 'Yamanaka Blond' }, { part: 'Eyes', hex: '#a9bcd0', name: 'Pale Blue' }, { part: 'Skin', hex: '#f6dcc8', name: 'Fair' }];
const aki = (extra = {}) => ({ id: 'a', name: 'Aki', type: 'character', data: { hair: 'Long blond', palette: LOCKS, ...extra } });

test('old signature colors move to hair and eyes, and none is lost', () => {
  const d = normalizeData('character', old);
  assert.deepEqual(parts(d), [['Hair', '#e6d9a8', 'Yamanaka Blond'], ['Eyes', '#a9bcd0', 'Pale Mist Blue'], ['', '#7f3f98', 'Clan Violet'], ['', '#4a4f5a', 'Slate Grey'], ['', '#2e2933', 'Ink Charcoal']]);
  assert.deepEqual(normalizeData('character', d), d);
  assert.deepEqual(missingParts(d), ['Skin']);
});

test('names that say the body part win, clothes never become a body color', () => {
  const d = normalizeData('character', { skin: 'Weathered tan', eyes: 'grey-blue', palette: [{ hex: '#d4b48c', name: 'tan vest' }, { hex: '#b3262c', name: 'crimson hair' }, { hex: '#4f9a6e', name: 'green eyes' }, { hex: '#1c2541', name: 'synod blue' }] });
  assert.deepEqual(parts(d), [['Hair', '#b3262c', 'crimson'], ['Eyes', '#4f9a6e', 'green'], ['', '#d4b48c', 'tan vest'], ['', '#1c2541', 'synod blue']]);
});

test('AI replies: part names are cleaned up, short and missing hexes are filled', () => {
  const d = normalizeData('character', { palette: [{ part: 'skin tone', name: 'Fair' }, { part: 'Eye', hex: '#ABC', name: 'Ice' }, { part: 'hair', hex: '#112233', name: 'Ink' }, { part: 'Hair', hex: '#000000', name: 'Twice' }] });
  assert.deepEqual(parts(d), [['Hair', '#112233', 'Ink'], ['Eyes', '#aabbcc', 'Ice'], ['Skin', '#f6dcc8', 'Fair'], ['', '#000000', 'Twice']]);
});

test('filling adds open parts only; a requested change touches only the parts it names', () => {
  const cur = [LOCKS[0], { part: '', hex: '#7f3f98', name: 'Clan Violet' }];
  const next = [{ part: 'Hair', hex: '#000000', name: 'Black' }, LOCKS[1], { part: 'Marks', hex: '#7f3f98', name: 'Violet' }];
  assert.deepEqual(fillColors(cur, next).map((c) => [c.part, c.hex]), [['Hair', '#e6d9a8'], ['Eyes', '#a9bcd0'], ['Marks', '#7f3f98']]);
  assert.deepEqual(changeColors(LOCKS, [next[0]]).map((c) => [c.part, c.hex]), [['Hair', '#000000'], ['Eyes', '#a9bcd0'], ['Skin', '#f6dcc8']]);
  const split = [LOCKS[0], { part: 'Left eye', hex: '#ff0000', name: '' }, { part: 'Right eye', hex: '#0000ff', name: '' }];
  assert.ok(!fillColors(split, LOCKS).some((c) => c.part === 'Eyes'));
  const f = fieldOf('character', 'palette'), look = TYPES.character.sections.find((s) => s.id === 'look');
  assert.ok(canWrite(f, [LOCKS[0]]) && !canWrite(f, LOCKS));
  const e = aki({ palette: [LOCKS[0]], views: [{ slot: 'Front', asset: 'x' }] });
  for (const [asked, seen] of [[false, true], [true, false], [true, true]]) {
    const out = guardDraft(e, look, keepWritten(e, look, { palette: [next[0], LOCKS[1]] }, { asked }), { seen });
    assert.equal(out.palette[0].hex, asked && seen ? '#000000' : '#e6d9a8');
    assert.equal(out.palette[1].part, 'Eyes');
  }
});

test('every drawing gets the exact colors', () => {
  const g = { a: aki({ forms: [{ id: 'f', name: 'Gold Form', appearance: 'Hair turns gold' }] }) }, frame = { shot: 'Wide', action: 'Aki runs', cast: [{ id: 'a' }] };
  const all = [framePrompt(g, { frame, medium: 'anime' }), framePrompt(g, { frame, medium: 'manga', color: true }), gridPrompt(g, { list: [frame, frame, frame], medium: 'anime' }),
    ...['Front', 'Sheet', 'Expressions'].map((slot) => characterJob(g.a, g, null, { slot }).prompt)];
  for (const p of all) for (const x of ['hair Yamanaka Blond #e6d9a8', 'eyes Pale Blue #a9bcd0', 'skin Fair #f6dcc8']) assert.ok(p.includes(x), `${x} in ${p}`);
  assert.match(framePrompt(g, { frame: { ...frame, cast: [{ id: 'a', form: 'Gold Form' }] }, medium: 'anime' }), /only Gold Form may change them/i);
  assert.match(characterJob(aki({ views: [{ slot: 'Front', asset: 'x' }] }), g, null, { slot: 'Back' }).prompt, /the locked colors win/);
  assert.ok(!/locked color/i.test(characterJob(g.a, g, null, { part: { list: 'outfits', item: { name: 'Coat', description: 'blue coat' } } }).prompt));
});

test('black and white manga locks tones, not hues', () => {
  assert.match(framePrompt({ a: aki() }, { frame: { cast: [{ id: 'a' }], action: 'Aki runs' }, medium: 'manga' }), /#e6d9a8/);
  const p = framePrompt({ a: aki() }, { series: { data: { mangaInk: 'bw' } }, frame: { cast: [{ id: 'a' }], action: 'Aki runs' }, medium: 'manga' });
  assert.match(p, /locked tones.*hair Yamanaka Blond \(light grey\)/);
  assert.ok(!p.includes('#e6d9a8'));
  assert.ok(isMono('Black and white, heavy ink') && !isMono('Full color painted pages'));
});

test('small helpers', () => {
  assert.equal(rename('Yamanaka Blond', '#e2d29a', 'Hair'), 'Yamanaka Blond');
  assert.equal(rename('Yamanaka Blond', '#1d1b1f', 'Hair'), 'Black');
  assert.equal(signatureHex({ palette: [LOCKS[2], LOCKS[1]] }), '#a9bcd0');
  assert.deepEqual(colorFacts({}), []);
});

test('renaming a character never recolors anyone', () => {
  const data = { eyes: 'Violet', summary: 'He trained with Violet.', palette: [{ part: 'Eyes', hex: '#7f4cc0', name: 'Violet' }, { part: 'Aura', hex: '#7f4cc0', name: 'Pale Violet' }] };
  const out = renameIn(data, renamer('Violet', 'Nova'));
  assert.equal(out.summary, 'He trained with Nova.');
  assert.equal(out.eyes, 'Violet'); assert.equal(out.palette, data.palette);
  assert.equal(renameIn(data, renamer('Aura', 'Mira')).palette, data.palette);
  const own = renameIn({ palette: [{ part: 'Hair', hex: '#e6d9a8', name: 'Yamanaka Blond' }] }, renamer('Akira Yamanaka', 'Akira Sato'));
  assert.deepEqual(own.palette, [{ part: 'Hair', hex: '#e6d9a8', name: 'Sato Blond' }]);
});
