import { test } from 'node:test';
import assert from 'node:assert/strict';
import { optimizePrompt, sceneContext, entityFacts, framePrompt } from '../shared/compile.js';

const g = {
  a: { id: 'a', type: 'character', name: 'Aki', data: { hair: 'red', eyes: 'gold', goals: 'Find her sister', abilities: [{ name: 'Flare', description: 'fire burst' }, { name: 'Late Power', description: 'secret', unlock: { manga: 9 } }], outfits: [{ name: 'Coat', description: 'long black coat' }, { name: 'Gown', description: 'silk gown' }], relations: [{ target: 'b', kind: 'Rival' }, { target: 'z', kind: 'Friend' }] } },
  b: { id: 'b', type: 'character', name: 'Bo', data: { hair: 'blue' } },
  z: { id: 'z', type: 'character', name: 'Zed', data: { hair: 'green' } },
  l: { id: 'l', type: 'location', name: 'Port', data: { architecture: 'stilt houses', parent: 'n' } },
  n: { id: 'n', type: 'location', name: 'Nation', data: {} },
};

test('optimizer never drops content words', () => {
  const src = 'Please make sure to draw a red, red fox,  very detailed\nred fox\nred fox';
  const r = optimizePrompt(src);
  assert.ok(r.after <= r.before);
  for (const w of ['draw', 'red', 'fox', 'detailed']) assert.ok(r.text.toLowerCase().includes(w));
  assert.ok(!/please/i.test(r.text));
});

test('scene context only includes characters present and their mutual relations', () => {
  const ctx = sceneContext(g, { cast: [{ id: 'a' }, { id: 'b' }], loc: 'l' });
  assert.ok(ctx.includes("Bo is Aki's rival"));
  assert.ok(!ctx.includes('Zed'));
  assert.ok(ctx.includes('Within: Nation'));
});

test('story point hides unrevealed abilities', () => {
  const early = entityFacts(g.a, g, { focus: 'story', point: { track: 'manga', at: 3 } }).map(([, v]) => v).join(' ');
  const late = entityFacts(g.a, g, { focus: 'story', point: { track: 'manga', at: 10 } }).map(([, v]) => v).join(' ');
  assert.ok(!early.includes('Late Power') && late.includes('Late Power'));
});

test('frame prompt uses only the chosen outfit and visual fields', () => {
  const p = framePrompt(g, { frame: { cast: [{ id: 'a', outfit: 'Gown' }], shot: 'Close-up', location: 'l' }, medium: 'anime' });
  assert.ok(p.includes('silk gown') && !p.includes('long black coat'));
  assert.ok(!p.includes('Find her sister'));
  assert.ok(p.includes('stilt houses'));
});

test('panel prompt: one shot, story cast only, lettering follows the series setting', () => {
  const frame = { cast: [{ id: 'a' }], shot: 'Wide', dialogue: [{ speaker: 'a', kind: 'speech', text: 'Stand down.' }] };
  const clean = framePrompt(g, { frame, medium: 'manga' });
  assert.ok(/one single panel/i.test(clean) && /no panel borders/i.test(clean));
  assert.ok(clean.includes(`Only named characters in this shot: ${g.a.name}`));
  assert.ok(/anonymous background extra/i.test(clean) && /existing anime or manga/i.test(clean));
  assert.ok(/no speech balloons/i.test(clean) && !clean.includes('Stand down.'));
  const drawn = framePrompt(g, { frame, medium: 'manga', series: { data: { lettering: 'art' } } });
  assert.ok(drawn.includes('"Stand down."') && !/no speech balloons/i.test(drawn));
  const anime = framePrompt(g, { frame, medium: 'anime', series: { data: { lettering: 'art' } } });
  assert.ok(!anime.includes('Stand down.'));
});
