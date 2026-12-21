import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentionables, matchCommands, searchMentions, findMentions, mentionContext } from '../shared/mentions.js';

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
