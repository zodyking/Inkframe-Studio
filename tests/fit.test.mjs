import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitPatch, overlong, limitOf } from '../shared/fit.js';
import { fieldsOf } from '../shared/schema.js';

const n = (s) => s.split(/\s+/).length;

test('personality is one or two words, catchphrases two to five, whatever the model sends', () => {
  const long = 'Fiercely and endlessly loyal to the few people she has let into her life';
  const p = fitPatch('character', { traits: [long, 'Brave: always first in', 'Dry', 'dry', 'Warm', 'Bold', 'Shy', 'Odd', 'Calm'], goals: 'To find out what really happened to her mother.', fears: 'The idea of being forgotten by everyone', likes: [long], dislikes: [long], speech: 'Short, clipped sentences with dry humor', catchphrases: ["I won't stop until the sea gives her back to me!"] });
  for (const k of ['goals', 'fears', 'speech']) assert.ok(n(p[k]) <= 2 && p[k], `${k}: ${p[k]}`);
  for (const k of ['traits', 'likes', 'dislikes']) for (const x of p[k]) assert.ok(n(x) <= 2, x);
  assert.equal(p.traits.length, 6); assert.equal(p.traits[1], 'Brave');
  for (const x of p.catchphrases) assert.ok(n(x) <= 5, x);
});

test('the shorter wording is used when it fits, and cut when it does not', () => {
  const patch = { goals: 'To avenge her father no matter what', fears: 'Losing the last person she loves' };
  assert.equal(overlong('character', patch).length, 2);
  const p = fitPatch('character', patch, {}, { shorter: { 0: 'Avenge Father', 1: 'Still far too long an answer' } });
  assert.equal(p.goals, 'Avenge Father'); assert.ok(n(p.fears) <= 2);
});

test('typed text is left alone unless a draft is being tidied', () => {
  const cur = { goals: 'Bring the whole crew home alive', summary: 'One. Two. Three. Four. Five.', outfits: [{ id: 'o', description: 'A. B. C. D.' }] };
  assert.deepEqual(overlong('character', cur, cur), []);
  assert.deepEqual(overlong('character', cur, cur, { tidy: true }).map((x) => x.path[0]), ['goals']);
});

test('prose is held to its sentences and every short field has a limit', () => {
  assert.equal(fitPatch('character', { summary: 'One day. Two "days!" Three? Four.' }).summary, 'One day. Two "days!" Three?');
  for (const f of fieldsOf('character').filter((x) => ['text', 'long', 'tags'].includes(x.t) && !x.manual)) { const l = limitOf('character', f.k, f); assert.ok(l.words || l.sentences, f.k); }
});

test('a height is always a number', () => {
  const h = (height, d = {}) => fitPatch('character', { height, ...d }).height;
  for (const x of ['Tall', 'average', 'Taller than most']) assert.match(h(x, { gender: 'Male', age: '30' }), /^1[78]\d cm \(\d'\d+"\)$/);
  assert.match(h('Tall', { age: '8' }), /^13\d cm/); assert.equal(h("5'10\""), "178 cm (5'10\")"); assert.equal(fitPatch('character', { height: 'Tall' }, { height: 'Tall' }).height, 'Tall', 'what the user typed stays');
});
