import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionables, matchCommands, searchMentions, findMentions, mentionContext, marker, presence } from '../shared/mentions.js';

const g = {
  g1: { id: 'g1', type: 'character', name: 'Goro Akabane', data: { role: 'Protagonist', abilities: [{ name: 'Crimson Fang', type: 'Offensive', description: 'Burning claw strike' }, { name: 'Hidden Art', description: 'secret', unlock: { anime: 9 } }] } },
  g2: { id: 'g2', type: 'character', name: 'Goro', data: { role: 'Minor' } },
  k: { id: 'k', type: 'item', name: 'Ember Blade', data: { kind: 'Weapon', summary: 'A sword that glows' } },
  p: { id: 'p', type: 'location', name: 'Ashport', data: { summary: 'Harbor town' } },
};

test('lists records and sub-items', () => {
  const m = mentionables(g);
  assert.ok(m.some((x) => x.cmd === 'ability' && x.name === 'Crimson Fang' && x.owner === 'Goro Akabane'));
  assert.ok(m.some((x) => x.cmd === 'item' && x.name === 'Ember Blade'));
});

test('commands match by label and alias', () => {
  assert.equal(matchCommands('char')[0].id, 'character');
  assert.ok(matchCommands('weapon').some((c) => c.id === 'item'));
  assert.equal(matchCommands('').length > 5, true);
  assert.deepEqual(searchMentions(mentionables(g), 'fang').map((x) => x.name), ['Crimson Fang']);
});

test('finds longest names without overlaps', () => {
  const hits = findMentions('Goro Akabane draws the Ember Blade in Ashport', g).map((x) => x.name);
  assert.ok(hits.includes('Goro Akabane') && hits.includes('Ember Blade') && hits.includes('Ashport'));
  assert.ok(!hits.includes('Goro'));
  assert.ok(!findMentions('Ashporter', g).length);
});

test('context carries facts and respects reveal points', () => {
  const ctx = mentionContext('Goro Akabane uses Crimson Fang, then Hidden Art', g, { point: { track: 'anime', at: 2 } });
  assert.ok(ctx.includes('Burning claw strike'));
  assert.ok(ctx.includes('Ability of Goro Akabane'));
  assert.ok(!ctx.includes('secret'));
  assert.equal(mentionContext('Goro Akabane', g, { skip: ['g1'] }), '');
});

test('names show in the text by first name and alias, but ordinary words do not', () => {
  const c = (id, name, data = {}) => ({ id, type: 'character', name, data });
  const w = { a: c('a', 'Goro Akabane', { aliases: ['Red Fang'], outfits: [{ name: 'Travel Coat' }] }), b: c('b', 'Kaede Akabane', { outfits: [{ name: 'Travel Coat' }] }), w: c('w', 'Will'), m: c('m', 'Captain Reyes'),
    k: { id: 'k', type: 'item', name: 'Mask', data: {} }, p: { id: 'p', type: 'location', name: 'Ashport', data: {} }, i: { id: 'i', type: 'faction', name: 'The Iron Boar', data: {} }, j: c('j', '五郎') };
  const mark = marker(w), at = (t) => mark(t).map((h) => [t.slice(h.from, h.to), h.m.key]);
  assert.deepEqual(at("Goro's hand. GORO AKABANE! The Red Fang waits in Ashport."), [['Goro', 'a'], ['GORO AKABANE', 'a'], ['Red Fang', 'a'], ['Ashport', 'p']]);
  assert.deepEqual(at('The Akabane house. A captain put on a mask in the ashport.'), []);
  assert.deepEqual(at('Will you come? Will draws. He will not.'), [['Will', 'w']]);
  assert.deepEqual(at('Captain nods. Reyes and the iron boar.'), [['Reyes', 'm'], ['the iron boar', 'i']]);
  assert.deepEqual(at('Kaede folds the Travel Coat.'), [['Kaede', 'b'], ['Travel Coat', 'b:outfits:0']]);
  assert.deepEqual(at('昨日五郎は来た'), [['五郎', 'j']]);
  assert.deepEqual(marker({})('Goro'), []);
});

test('presence counts names, speakers and settings in order', () => {
  const got = presence([{ text: 'Harbor', ids: ['p'] }, { text: 'Ember Blade falls. Goro Akabane runs.' }, { text: 'Stop!', ids: ['g1', 'nobody', undefined] }], marker(g), g);
  assert.deepEqual(got.map((x) => [x.key, x.n]), [['g1', 2], ['p', 1], ['k', 1]]);
  assert.ok(got[0].at[0] < got[0].at[1] && got[0].at[1] < 1 && got[1].at[0] === 0);
});
