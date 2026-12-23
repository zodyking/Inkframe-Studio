import test from 'node:test';
import assert from 'node:assert/strict';
import { autoRelations, bondLines, relationsFor } from '../shared/bonds.js';
import { INV, roleOf } from '../shared/relations.js';
import { sceneContext, entityBlock } from '../shared/compile.js';

const rec = (type) => (id, data = {}, name = id) => ({ id, type, name, data });
const ch = rec('character'), fac = rec('faction'), loc = rec('location');
const world = (...l) => Object.fromEntries(l.map((e) => [e.id, e]));
const is = (g, a, b, point) => autoRelations(g[a], g, point).find((r) => r.target === b)?.is;

test('clan members are clanmates until something else is written', () => {
  const aff = { affiliation: ['ash'] }, ash = fac('ash', { kind: 'Clan' }, 'Ash Clan');
  let g = world(ash, ch('Aki', aff), ch('Ren', aff), ch('Zed'));
  assert.equal(is(g, 'Aki', 'Ren'), 'Clanmate'); assert.equal(is(g, 'Ren', 'Aki'), 'Clanmate'); assert.equal(is(g, 'Aki', 'Zed'), undefined);
  // Written on either side, it takes the automatic one's place; an entry with no word yet does not.
  g = world(ash, ch('Aki', { ...aff, relations: [{ id: 'r', target: 'Ren', is: 'Rival' }] }), ch('Ren', aff));
  assert.equal(is(g, 'Aki', 'Ren'), undefined); assert.equal(is(g, 'Ren', 'Aki'), undefined);
  g = world(ash, ch('Aki', { ...aff, relations: [{ id: 'r', target: 'Ren', is: '' }] }), ch('Ren', aff));
  assert.equal(is(g, 'Aki', 'Ren'), 'Clanmate');
  // Hidden from one side, gone from both.
  g = world(ash, ch('Aki', { ...aff, autoOff: ['Ren'] }), ch('Ren', aff));
  assert.equal(is(g, 'Ren', 'Aki'), undefined);
});

test('a secret relationship leaves the automatic one until it is revealed', () => {
  const aff = { affiliation: ['ash'] };
  const g = world(fac('ash', { kind: 'Clan' }), ch('Aki', { ...aff, relations: [{ id: 'r', target: 'Ren', is: 'Secret child', unlock: { manga: 20 } }] }), ch('Ren', aff));
  assert.equal(is(g, 'Aki', 'Ren', { track: 'manga', at: 3 }), 'Clanmate');
  assert.equal(is(g, 'Aki', 'Ren', { track: 'manga', at: 20 }), undefined);
  assert.deepEqual(relationsFor(g.Aki, g, { track: 'manga', at: 20 }).map((r) => r.is), ['Secret child']);
});

test('the kind of group, its leader and its ranks decide the word', () => {
  const two = (f, a = {}, b = {}) => { const g = world(f, ch('a', { affiliation: ['f'], ...a }), ch('b', { affiliation: ['f'], ...b })); return [is(g, 'a', 'b'), is(g, 'b', 'a')]; };
  const f = (kind, name = 'X', more) => fac('f', { kind, ...more }, name);
  assert.deepEqual(two(f('Crew')), ['Crewmate', 'Crewmate']);
  assert.deepEqual(two(f('Army', 'Squad 9')), ['Squadmate', 'Squadmate']);
  assert.deepEqual(two(f('Order')), ['Fellow member', 'Fellow member']);
  assert.deepEqual(two(f('Clan', 'X', { leader: 'a' }), {}, { gender: 'Female' }), ['Clan head', 'Clanswoman']);
  const ranks = [{ id: 'hi', name: 'General' }, { id: 'lo', name: 'Private' }];
  assert.deepEqual(two(f('Army', 'X', { ranks }), { standing: { f: 'lo' } }, { standing: { f: 'hi' } }), ['Subordinate', 'Superior']);
  assert.deepEqual(two(f('Clan', 'X', { ranks }), { standing: { f: 'lo' } }, { standing: { f: 'hi' } }), ['Clanmate', 'Clanmate']);
  assert.deepEqual(two(f('School'), { age: '17' }, { age: '15' }), ['Senpai', 'Kohai']);
  assert.deepEqual(two(f('School'), { age: '16', occupation: 'Student' }, { age: '40', occupation: 'History teacher' }), ['Pupil', 'Teacher']);
});

test('nearer groups win; homes and parameters count too', () => {
  const g = world(fac('leaf', { kind: 'Nation' }), fac('ash', { kind: 'Clan', parent: 'leaf' }), fac('reed', { kind: 'Clan', parent: 'leaf' }), loc('t', { kind: 'Town', ruler: 'e' }), loc('house', { kind: 'Building', parent: 't' }),
    { id: 'p', type: 'param', name: 'Team', data: { kind: 'one', options: [], scope: 'series' } },
    ch('a', { affiliation: ['ash'], params: { p: 'Seven' } }), ch('b', { affiliation: ['ash'] }), ch('c', { affiliation: ['reed'], params: { p: 'seven' } }), ch('d', { origin: 'house', gender: 'Male' }), ch('e', { origin: 't' }), ch('f', { origin: 't' }));
  assert.equal(is(g, 'a', 'b'), 'Clanmate'); assert.equal(is(g, 'b', 'c'), 'Compatriot'); assert.equal(is(g, 'a', 'c'), 'Teammate');
  assert.equal(is(g, 'd', 'f'), 'Fellow townsman'); assert.equal(is(g, 'd', 'e'), 'Citizen');
  assert.ok(!/Compatriot/.test(entityBlock(g.b, g, { focus: 'all' })));
});

test('family and shared people follow from what is written', () => {
  const g = world(fac('ash', { kind: 'Clan' }), ch('mark', { gender: 'Male', affiliation: ['ash'], relations: [{ id: '1', target: 'lily', is: 'Father' }, { id: '2', target: 'tom', is: 'Father' }, { id: '3', target: 'ann', is: 'Brother' }] }),
    ch('lily', { gender: 'Female', affiliation: ['ash'], relations: [{ id: 'r', target: 'mark', is: 'Daughter' }, { id: 's', target: 'gen', is: 'Student' }] }), ch('tom', { affiliation: ['ash'], relations: [{ id: 'k', target: 'kid', is: 'Parent' }] }), ch('ann'), ch('kid', { gender: 'Male' }),
    ch('gen', { relations: [{ id: 'z', target: 'oto', is: 'Master' }] }), ch('oto'), ch('eve', { relations: [{ id: 'q', target: 'ann', is: 'Admirer' }] }), ch('ivy', { relations: [{ id: 'q', target: 'ann', is: 'Suitor' }] }));
  assert.equal(is(g, 'lily', 'tom'), 'Sister'); // closer than clanmates
  assert.equal(is(g, 'lily', 'ann'), 'Niece'); assert.equal(is(g, 'lily', 'kid'), 'Aunt'); assert.equal(is(g, 'kid', 'mark'), 'Grandson'); assert.equal(is(g, 'kid', 'ann'), 'Great-nephew');
  assert.equal(is(g, 'lily', 'oto'), 'Fellow apprentice'); assert.equal(is(g, 'eve', 'ivy'), 'Love rival');
  // Both ends always agree.
  for (const a of Object.values(g).filter((x) => x.type === 'character')) for (const r of autoRelations(a, g)) assert.equal(roleOf(is(g, r.target, a.id)), INV[r.role], `${a.id} ${r.is} ${r.target}`);
});

test('a scene says each automatic relationship once, together', () => {
  const aff = { affiliation: ['ash'] }, ids = ['Aki', 'Ren', 'Sora', 'Yui'];
  const g = world(fac('ash', { kind: 'Clan', leader: 'Yui' }, 'Ash Clan'), ch('Aki', { ...aff, relations: [{ id: 'r', target: 'Ren', is: 'Rival' }] }), ch('Ren', aff), ch('Sora', aff), ch('Yui', aff));
  assert.deepEqual(bondLines(ids, g), ["Aki is Ren's rival", 'Clanmates (Ash Clan): Aki, Sora, Ren', 'Yui, clan head (Ash Clan) of: Aki, Ren, Sora']);
  assert.match(sceneContext(g, { cast: ids.map((id) => ({ id })) }), /## Relationships\nAki is Ren's rival\nClanmates/);
  assert.match(entityBlock(g.Sora, g, { focus: 'all' }), /Automatic relationship: .*Clanmate of Aki, Ren \(Ash Clan\)/);
});

test('a big cast is quick', () => {
  const g = world(fac('ash', { kind: 'Clan' }), ...Array.from({ length: 300 }, (_, i) => ch(`c${i}`, { affiliation: ['ash'], relations: i % 3 ? [{ id: 'r', target: `c${i - 1}`, is: 'Child' }] : [] })));
  const t = Date.now(); autoRelations(g.c0, g); assert.ok(Date.now() - t < 1500);
  console.log('300 characters:', Date.now() - t, 'ms');
});
