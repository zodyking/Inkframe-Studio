import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awake, boostIds, giftAt, giftDue, giftLines, giftsOf, lit, paramsWith, statsWith, withGift } from '../shared/gifts.js';
import { entityBlock, framePrompt, sceneContext } from '../shared/compile.js';
import { gridPrompt } from '../shared/shots.js';
import { castBook, standing } from '../shared/casting.js';
import { normalizeData } from '../shared/schema.js';
import { keepWritten } from '../shared/expand.js';
import { audit } from '../shared/audit.js';

const world = () => {
  const g = {}, E = (id, type, name, data = {}) => (g[id] = { id, type, name, data, created: 1 });
  E('spd', 'param', 'Speed', { kind: 'stat', scope: 'series', order: 0 }); E('str', 'param', 'Strength', { kind: 'stat', scope: 'series', order: 1 });
  E('blood', 'param', 'Bloodline', { kind: 'one', scope: 'series', options: ['Ember Eye'] }); E('nat', 'param', 'Nature', { kind: 'many', scope: 'series', options: ['Fire', 'Wind'] });
  E('eye', 'power', 'Ember Eye', { kind: 'Bloodline', effect: 'Reads movement before it happens.', limits: 'Burns stamina', gained: 'Loss', visual: 'Irises turn ember red', factions: ['ash'], boosts: { spd: 20 }, params: { blood: 'Ember Eye', nat: ['Fire'] },
    stages: [{ id: 's1', name: 'One ring' }, { id: 's2', name: 'Two rings', description: 'Sees through lies.', visual: 'Two black rings on red', boosts: { spd: 30, str: 10 } }] });
  E('ash', 'faction', 'Ash Clan', { gifts: ['eye'] }); E('branch', 'faction', 'Ash Branch', { parent: 'ash' });
  E('goro', 'character', 'Goro Ash', { role: 'Protagonist', affiliation: ['branch'], stats: { spd: 60, str: 95 }, params: { nat: ['Wind'] } });
  E('mio', 'character', 'Mio Ash', { role: 'Rival', affiliation: ['ash'] }); E('rin', 'character', 'Rin Vale', { role: 'Ally' });
  return { g, E };
};
const at = (n, track = 'manga') => ({ track, at: n });
const woke = (g) => { g.goro.data.gifts = [{ id: 'a', power: 'eye', stage: '', unlock: { manga: 5 }, detail: 'His brother falls' }, { id: 'b', power: 'eye', stage: 'Two rings', unlock: { manga: 9 } }]; };

test('a member of a clan does not have its ability until it awakens', () => {
  const { g } = world();
  assert.deepEqual(giftsOf(g.goro, g).map((x) => [x.p.name, x.from.name]), [['Ember Eye', 'Ash Clan']], 'a branch belongs to the clan'); assert.deepEqual(giftsOf(g.rin, g), []);
  assert.deepEqual(awake(g.goro, g), []); assert.match(giftLines(g.goro, g)[0], /not awakened, they cannot use it/);
  woke(g);
  assert.deepEqual([4, 5, 8, 9].map((n) => { const [x] = giftsOf(g.goro, g), s = giftAt(x, g, at(n)); return [s.on, s.stage]; }), [[false, ''], [true, ''], [true, ''], [true, 'Two rings']]);
  assert.equal(giftAt(giftsOf(g.goro, g)[0], g, at(50, 'anime')).on, false, 'the anime has not adapted that chapter');
  assert.match(giftLines(g.goro, g, at(2))[0], /set by the author to awaken in chapter 5, never before: His brother falls/);
  assert.deepEqual([giftDue(g.goro, g, at(5)), giftDue(g.goro, g, at(9)), giftDue(g.goro, g, at(6))], [['awakens Ember Eye: His brother falls'], ['Ember Eye reaches a new stage Two rings'], []]);
  g.goro.data = withGift(g.goro, g.eye, 'none'); assert.deepEqual([awake(g.goro, g), g.goro.data.traitsOff, g.goro.data.gifts], [[], ['eye'], []]); assert.match(giftLines(g.goro, g)[0], /never will/);
  g.goro.data = withGift(g.goro, g.eye, 'awake'); assert.deepEqual([awake(g.goro, g).length, g.goro.data.traitsOff], [1, []]);
  g.rin.data = withGift(g.rin, g.eye, 'awake'); assert.equal(awake(g.rin, g)[0].from, null, 'somebody from outside can carry it');
});

test('what is already written counts: users, abilities and events of the story', () => {
  const { g, E } = world();
  g.eye.data.users = ['mio']; assert.equal(awake(g.mio, g, at(1)).length, 1);
  g.goro.data.abilities = [{ id: 'x', name: 'ember eye', unlock: { manga: 3 } }]; assert.deepEqual([awake(g.goro, g, at(2)).length, awake(g.goro, g, at(3)).length], [0, 1]); g.goro.data.abilities = [];
  E('c4', 'chapter', 'Four', { number: 4, changes: [{ id: 'z', who: 'goro', text: 'His Ember Eye opens', event: 'Awakens power' }] }); E('c7', 'chapter', 'Seven', { number: 7, changes: [{ id: 'y', who: 'goro', text: 'The Ember Eye goes dark', event: 'Loses power' }] });
  assert.deepEqual([3, 4, 6, 7].map((n) => awake(g.goro, g, at(n)).length), [0, 1, 1, 0]);
});

test('it raises stats only while in use, and brings its parameters', () => {
  const { g } = world(); woke(g);
  const [now] = awake(g.goro, g, at(5)), [later] = awake(g.goro, g, at(9));
  assert.deepEqual([now, later].map((x) => statsWith(g.goro, g, undefined, x).map((s) => s.value)), [[80, 95], [90, 100]]);
  assert.deepEqual(statsWith(g.mio, g, undefined, now).map((s) => s.value), [null, null], 'nobody is rated by it');
  assert.deepEqual(paramsWith(g.goro, g, at(4)).map((x) => [x.p.name, x.value]), [['Nature', ['Wind']]]);
  assert.deepEqual(paramsWith(g.goro, g, at(5)).map((x) => [x.p.name, x.value]), [['Bloodline', 'Ember Eye'], ['Nature', ['Wind', 'Fire']]]);
  g.goro.data.params.blood = 'Mixed'; assert.equal(paramsWith(g.goro, g).find((x) => x.p.id === 'blood').value, 'Mixed');
  assert.deepEqual(boostIds({ Speed: '15', Magic: 9, Strength: 900 }, (n) => Object.values(g).find((x) => x.name === n)), { spd: 15, str: 60 });
});

test('writers get where everybody stands, and the rule', () => {
  const { g } = world(); woke(g); const all = Object.values(g), series = { name: 'T', data: {} };
  const book = castBook(all, g, { series, track: 'manga', at: 9 });
  assert.match(book, /Ember Eye \(runs in Ash Clan\): awakened, stage Two rings\. Reads movement before it happens\. Sees through lies\. Cost: Burns stamina\. Stats while in use: Speed 90, Strength 100/); assert.match(book, /Mio Ash[^]*not awakened/); assert.match(book, /SPECIAL ABILITIES run in a group/);
  assert.match(standing(all, g, ['goro'], at(5)), /HAPPENS IN THIS CHAPTER[^]*Goro Ash: awakens Ember Eye/);
  assert.ok(!/SPECIAL ABILITIES/.test(sceneContext(g, { series, cast: [{ id: 'rin' }], point: at(5) })));
  assert.ok(!/Known in their group/.test(entityBlock(g.goro, g, { focus: 'all' })), 'said once'); assert.match(entityBlock(g.eye, g, { focus: 'all' }), /Stats while in use: Speed \+20/);
});

test('it is drawn while in use, on whoever has it by then', () => {
  const { g } = world(); woke(g);
  const draw = (n, frame) => framePrompt(g, { series: { data: {} }, frame, point: at(n) }), f = { action: 'His Ember Eye flares', cast: [{ id: 'goro' }] };
  assert.match(draw(9, f), /Two black rings on red/i); assert.match(draw(5, f), /Irises turn ember red/i); assert.ok(!/Irises|rings on red/i.test(draw(4, f))); assert.ok(!/Irises|rings on red/i.test(draw(9, { ...f, action: 'He smiles' })));
  g.mio.data.gifts = [{ id: 'm', power: 'eye', unlock: {} }]; const two = [{ id: 'goro' }, { id: 'mio' }];
  assert.deepEqual(lit(g, two, "Goro's Ember Eye opens", at(9)).map((c) => c.abilities?.length || 0), [1, 0]); assert.deepEqual(lit(g, two, 'An Ember Eye opens', at(9)).map((c) => c.abilities?.length || 0), [0, 0]);
  const grid = gridPrompt(g, { series: { data: {} }, medium: 'manga', point: at(9), list: [f, { action: 'He walks', cast: [{ id: 'goro' }] }, { action: 'Rain', cast: [] }] });
  assert.match(grid, /Picture 1[^\n]*using Ember Eye: Two black rings/); assert.ok(!/Picture 2[^\n]*using/.test(grid));
});

test('records keep their shape, and an AI draft leaves the points somebody set', () => {
  assert.deepEqual(normalizeData('power', { boosts: { a: 500 }, params: [], stages: [{ id: 'x', name: 'One', boosts: { a: '7' } }] }), { boosts: { a: 100 }, params: {}, stages: [{ id: 'x', name: 'One', boosts: { a: 7 } }] });
  const sec = { fields: [{ k: 'boosts', t: 'stats' }] }; assert.deepEqual(keepWritten({ data: { boosts: { a: 5 } } }, sec, { boosts: { a: 30, b: 10 } }).boosts, { a: 5, b: 10 });
});

test('Checks finds the ability used too early', () => {
  const { g, E } = world(); woke(g);
  E('c3', 'chapter', 'Three', { number: 3, pages: [{ id: 'p', panels: [{ id: 'f', action: 'His Ember Eye flares', cast: [{ id: 'goro' }] }] }] });
  const hits = () => audit({ data: {} }, g).filter((f) => f.id.startsWith('gift:')); assert.equal(hits()[0].detail, 'It only awakens in chapter 5'); assert.match(hits()[0].text, /Goro Ash uses Ember Eye in/);
  g.c3.data.number = 6; assert.deepEqual(hits(), []);
});
