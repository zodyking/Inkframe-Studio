import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { studio, MEET, PERSON } from './lib/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-creator-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Assets, Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { editSheet, getCreator, makeCharacter, meet, restart } = await import('../server/ai/creator.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const { SAID, fitSheet, wholeSheet, briefOf, cleanSheet, openers } = await import('../shared/creator.js');

let broken = null, own = null;
const ai = await studio({ fail: (b, url) => broken?.(b, url), answer: (sys, usr) => own?.(sys, usr) });
test.after(() => ai.close());
Settings.set('providers', { openrouter: { base: ai.base } }); Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
const world = () => {
  const sid = Series.create('Salt Memory', { logline: 'A memory from next week.' }).id, add = (t, n, d) => Entities.create(sid, t, n, d).id;
  return { sid, iri: add('character', 'Iri Vantell', { role: 'Protagonist', gender: 'Female' }), oshen: add('character', 'Oshen Daur', { role: 'Ally', gender: 'Male' }), lune: add('character', 'Mother Lune', { role: 'Antagonist' }), group: add('faction', 'Archive Clerks', {}), tower: add('location', 'Deep Tower', {}) };
};
const talkTo = async (sid) => { for (let i = 0; i < 12 && !getCreator(sid).enough; i++) await meet(sid, { text: `Answer ${i}` }); return meet(sid, { act: 'sheet' }); };

test('the first ways in come from the story as it stands', () => {
  const { sid } = world(), s = getCreator(sid);
  assert.equal(s.turns[0].text, SAID['c-who']); assert.deepEqual(getCreator(sid), s, 'reading it twice changes nothing');
  assert.match(s.turns[0].choices.join('|'), /Iri Vantell would give up.*Mother Lune who wants out.*Archive Clerks threw out/);
  assert.ok(openers([]).length >= 3);
});

test('a few questions, a page to agree on, then a record with everything that was agreed', async () => {
  const w = world(); await meet(w.sid, { text: 'A clerk who burns memories' });
  assert.match(ai.log.at(-1).sys, /Oshen Daur \(Ally, Male\)/); assert.equal(getCreator(w.sid).turns.at(-1).decides, 'want');
  let s = await talkTo(w.sid);
  assert.ok(s.turns.filter((t) => t.kind === 'ask').length <= MEET.length + 1); assert.equal(s.turns.at(-1).kind, 'sheet');
  assert.deepEqual(s.sheet.relations, [{ target: 'Oshen Daur', is: 'Ally' }], 'nobody who is not in the cast');
  assert.ok(!s.sheet.names.includes('Iri Vantell'));
  s = await meet(w.sid, { act: 'sheet', text: 'Much older' }); assert.equal(s.sheet.age, '61'); assert.match(ai.log.at(-1).usr, /CURRENT PAGE[^]*Much older/);
  editSheet(w.sid, { name: 'Corin Ashby', role: 'Mentor' });
  assert.match(briefOf(getCreator(w.sid)), /missing year/);
  const { made } = makeCharacter(w.sid), e = Entities.get(made);
  assert.equal(makeCharacter(w.sid).made, made, 'made once');
  assert.equal(e.name, 'Corin Ashby'); assert.equal(e.data.role, 'Mentor'); assert.deepEqual(e.data.affiliation, [w.group]); assert.equal(e.data.origin, w.tower); assert.equal(e.data.relations[0].target, w.oshen); assert.equal(e.data.summary, PERSON.concept); assert.equal(e.data.concept, PERSON.look); assert.equal(e.data.hair, 'Long white hair');
  assert.match(e.data.height, /^\d+ cm \(\d'\d+"\)$/); assert.equal(e.data.fighting, PERSON.way); assert.equal(e.data.abilities[0].name, 'Ash reading'); assert.equal(e.data.abilities[0].limits, 'Once per page');
  assert.equal(Entities.get(e.data.gear[0]).name, 'Bone paper knife'); assert.equal(Entities.get(e.data.gear[0]).data.owner, made); assert.deepEqual(Object.values(e.data.stats).sort(), [12, 35, 88]);
  await writeProfile(w.sid, { id: made, concept: briefOf(getCreator(w.sid)) }, { signal: new AbortController().signal, step() {} });
  const after = Entities.get(made); assert.equal(after.data.summary, PERSON.concept); assert.ok(after.data.backstory && after.data.hair);
  assert.ok(ai.log.some((l) => /missing year/.test(l.usr + l.sys) && /backstory/.test(l.sys)), 'the writer is told what was settled');
  assert.equal(restart(w.sid).made, ''); assert.ok(Entities.get(made));
});

test('stopping early, a failed answer and a deleted character', async () => {
  const w = world(); broken = () => [500, 'down'];
  await assert.rejects(meet(w.sid, { text: 'One' })); assert.equal(getCreator(w.sid).turns.at(-1).text, 'One'); broken = null;
  assert.equal((await meet(w.sid, { act: 'retry' })).turns.length, 3);
  await assert.rejects(meet(w.sid, { act: 'sheet' }), /Answer the questions/);
  await meet(w.sid, { act: 'enough' }); broken = () => [500, 'down']; await assert.rejects(meet(w.sid, { act: 'sheet' })); broken = null;
  assert.ok((await meet(w.sid, { act: 'retry' })).sheet); assert.match(ai.log.at(-1).usr, /LEFT TO YOU:/);
  // A change that got no reply is tried again as a change.
  broken = () => [500, 'down']; await assert.rejects(meet(w.sid, { act: 'sheet', text: 'Older' })); broken = null;
  assert.equal((await meet(w.sid, { act: 'retry' })).sheet.age, '61');
  const { made } = makeCharacter(w.sid); Entities.remove(made); assert.equal(getCreator(w.sid).turns.length, 1);
});

test('a name somebody has is sent back, and never made twice', async () => {
  const w = world(), n = ai.log.length; await meet(w.sid, { text: 'x' }); await meet(w.sid, { act: 'enough' });
  own = (sys, usr) => (/on a page/.test(sys) && !/not used/.test(usr) ? { ...PERSON, name: 'iri vantell' } : null);
  assert.equal((await meet(w.sid, { act: 'sheet' })).sheet.name, PERSON.name); own = null; assert.equal(ai.log.length, n + 4, 'and once for the stats a new series lacks');
  editSheet(w.sid, { name: 'Oshen Daur' }); assert.throws(() => makeCharacter(w.sid), /already exists/);
});

// The clerks are all black-haired with pale blue eyes, and have a uniform.
const clan = () => { const w = world(), f = Entities.get(w.group); Entities.update(w.group, { data: { ...f.data, sharedTraits: [{ id: 'h', name: 'Hair', colors: [{ name: 'Black', hex: '#1c1a1e' }] }, { id: 'e', name: 'Eyes', colors: [{ name: 'Pale blue', hex: '#a8c8e8' }] }] } }); return { ...w, uniform: Entities.create(w.sid, 'uniform', 'Clerk coat', { factions: [w.group], description: 'A long grey coat.' }).id }; };
const upTo = async (sid, n = 14) => { for (let i = 0; i < n && !getCreator(sid).enough && !getCreator(sid).turns.at(-1).uniforms; i++) await meet(sid, { text: `Answer ${i}` }); return getCreator(sid).turns.at(-1); };

test('somebody of a clan has its traits, whatever the AI writes', async () => {
  const w = clan(); await meet(w.sid, { text: 'A clerk' }); assert.match(ai.log.at(-1).sys, /Archive Clerks: Hair Black; Eyes Pale blue/);
  await upTo(w.sid); const look = getCreator(w.sid).turns.find((t) => t.decides === 'look'); assert.match(look.choices[0], /^Black hair over one eye/); assert.equal(look.choices[1], 'A shaved head and one glove missing');
  await meet(w.sid, { act: 'enough' }); let p = (await meet(w.sid, { act: 'sheet' })).sheet;
  assert.equal(p.hair, 'Long black hair over one eye'); assert.equal(p.eyes, 'Narrow, pale blue'); assert.equal(p.look, 'Ink up to both elbows, under black hair.');
  p = editSheet(w.sid, { set: { hair: 'Short blond spikes', height: 'very tall' } }).sheet; assert.equal(p.hair, 'Short black spikes'); assert.match(p.height, /^19\d cm/);
  p = editSheet(w.sid, { age: '70', set: { hair: 'Thin white hair' } }).sheet; assert.equal(p.hair, 'Thin white hair', 'age outranks the clan'); assert.equal(p.palette.length, 1);
  assert.equal(editSheet(w.sid, { age: '20' }).sheet.hair, 'Thin black hair');
  p = editSheet(w.sid, { off: 'h', set: { hair: 'Red braid' } }).sheet; assert.equal(p.hair, 'Red braid', 'the author can make an exception');
  const e = Entities.get(makeCharacter(w.sid).made); assert.deepEqual(e.data.traitsOff, ['h']); assert.equal(e.data.palette.find((c) => c.part === 'Eyes').hex, '#a8c8e8'); assert.ok(!e.data.dress, 'the uniform is still open');
});

test('an exception needs a reason the author gave', async () => {
  const run = async (first) => { const w = clan(); await meet(w.sid, { text: first }); await meet(w.sid, { act: 'enough' }); own = (sys) => (/on a page/.test(sys) ? { ...PERSON, exceptions: [{ trait: 'Hair', why: 'He colors it' }] } : null); const s = await meet(w.sid, { act: 'sheet' }); own = null; return s.sheet.hair; };
  assert.equal(await run('A clerk'), 'Long black hair over one eye'); assert.equal(await run('A clerk who dyed his hair red'), PERSON.hair);
});

test('where the clan has a uniform the author is asked, and nobody is forced into it', async () => {
  const w = clan(); let q = await upTo(w.sid); assert.match(q.text, /has a uniform, the Clerk coat/); assert.equal(q.choices.length, 3); assert.ok(!getCreator(w.sid).enough);
  assert.ok((await meet(w.sid, { text: q.choices[0] })).enough); await meet(w.sid, { act: 'sheet' }); assert.equal(Entities.get(makeCharacter(w.sid).made).data.dress, w.uniform);
  restart(w.sid); q = await upTo(w.sid); await meet(w.sid, { text: q.choices[1] }); q = getCreator(w.sid).turns.at(-1); assert.match(q.text, /different about theirs/); assert.equal(q.choices.length, 3);
  await meet(w.sid, { text: q.choices[1] }); await meet(w.sid, { act: 'sheet' }); editSheet(w.sid, { name: 'Two' });
  let e = Entities.get(makeCharacter(w.sid).made); assert.equal(e.data.dress, w.uniform); assert.equal(e.data.wearStyle, 'The badge is turned inside out'); assert.ok(!e.data.outfitAsk);
  restart(w.sid); await upTo(w.sid); await meet(w.sid, { text: 'Hers has a ripped sleeve' }); assert.match(getCreator(w.sid).settled.wear, /Clerk coat, worn their own way: The left sleeve/);
  restart(w.sid); q = await upTo(w.sid); await meet(w.sid, { text: q.choices[2] }); q = getCreator(w.sid).turns.at(-1); assert.match(q.text, /what do they wear/); await meet(w.sid, { text: q.choices[2] }); await meet(w.sid, { act: 'sheet' }); editSheet(w.sid, { name: 'Three' });
  e = Entities.get(makeCharacter(w.sid).made); assert.equal(e.data.dress, 'own'); assert.ok(!e.data.wearStyle);
});

test('no weapon stays no weapon, and a page from an older version still opens', async () => {
  const w = world(); await meet(w.sid, { act: 'enough' }); own = (sys) => (/on a page/.test(sys) ? { ...PERSON, gear: [{ name: 'None' }], abilities: [] } : null); await meet(w.sid, { act: 'sheet' }); own = null;
  const { made } = makeCharacter(w.sid), n = ai.log.length; await writeProfile(w.sid, { id: made, concept: 'x', gear: false }, { signal: new AbortController().signal, step() {} });
  assert.ok(!Entities.get(made).data.gear?.length); assert.ok(!ai.log.slice(n).some((l) => /"gear":/.test(l.sys)));
  const old = fitSheet(wholeSheet({ name: 'A', concept: 'B', names: [], relations: [], affiliation: '', origin: '', look: 'Tall' }), {}); assert.deepEqual(old.abilities, []); assert.match(old.height, /cm/); assert.match(briefOf({ sheet: { name: 'A', concept: 'B' } }), /Abilities: none/);
});

test('a photo settles how they look and goes on the record', async () => {
  const w = world(), pic = Assets.add(w.sid, { kind: 'image', mime: 'image/png', buf: Buffer.from('x'), name: 'p' }).id;
  assert.throws(() => editSheet(w.sid, { photo: 'nope' })); assert.ok(editSheet(w.sid, { photo: pic }).settled.look); assert.ok(!editSheet(w.sid, { photo: '' }).settled.look); editSheet(w.sid, { photo: pic });
  await meet(w.sid, {}); assert.doesNotMatch(ai.log.at(-1).usr, /STILL OPEN:.*look/);
  await talkTo(w.sid); assert.match(ai.log.at(-1).sys, /photo you cannot see/);
  assert.equal(Entities.get(makeCharacter(w.sid).made).data.likeness[0].asset, pic);
});

test('a page without a person is refused', () => { assert.equal(cleanSheet({ name: 'A' }), null); assert.equal(cleanSheet(null), null); assert.equal(cleanSheet({ name: 'A', concept: 'B', role: 'King' }).role, 'Supporting'); });
test('every fixed line has a recording', () => { for (const id of Object.keys(SAID)) assert.ok(existsSync(new URL(`../web/public/guide/${id}.mp3`, import.meta.url)), id); });

test('a special ability of the clan is asked about, and sleeps unless the author wakes it', async () => {
  const gifted = async (gifts, more) => { const w = clan(), f = Entities.get(w.group), eye = Entities.create(w.sid, 'power', 'Ash Sight', { kind: 'Bloodline', effect: 'Sees what burned.', gained: 'Grief', stages: [{ id: 'a', name: 'First ember' }] }).id;
    Entities.update(w.group, { data: { ...f.data, gifts: [eye] } }); await meet(w.sid, { text: 'A clerk' });
    assert.match(ai.log.at(-1).sys, /Archive Clerks: Ash Sight\. Sees what burned\. Awakens: Grief\. Stages: First ember/); assert.match(ai.log.at(-1).sys, /does not mean having it/);
    await meet(w.sid, { act: 'enough' }); own = (sys) => (/on a page/.test(sys) ? { ...PERSON, ...more, gifts } : null); const s = await meet(w.sid, { act: 'sheet' }); own = null; return { ...w, eye, p: s.sheet }; };
  const quiet = await gifted([]); assert.deepEqual(quiet.p.gifts, [{ name: 'Ash Sight', power: quiet.eye, state: 'dormant', stage: '', how: '' }]); assert.match(briefOf(getCreator(quiet.sid)), /Ash Sight: not awakened/);
  let e = Entities.get(makeCharacter(quiet.sid).made); assert.ok(!e.data.gifts?.length && !e.data.traitsOff?.length);
  const w = await gifted([{ name: 'ash sight', state: 'awake', stage: 'first ember', how: 'His mother burned' }, { name: 'Made up', state: 'awake' }], { abilities: [{ name: 'Ash Sight', description: 'x' }] });
  assert.deepEqual(w.p.gifts, [{ name: 'Ash Sight', power: w.eye, state: 'awake', stage: 'First ember', how: 'His mother burned' }]); assert.deepEqual(w.p.abilities, [], 'not listed twice');
  assert.equal(editSheet(w.sid, { gift: { power: w.eye, state: 'none' } }).sheet.gifts[0].stage, ''); editSheet(w.sid, { gift: { power: w.eye, state: 'awake', stage: 'First ember', how: 'The fire' } });
  e = Entities.get(makeCharacter(w.sid).made); assert.deepEqual(e.data.gifts.map(({ id, ...x }) => x), [{ power: w.eye, stage: 'First ember', unlock: {}, detail: 'The fire' }]);
  const never = await gifted([{ name: 'Ash Sight', state: 'none' }]); assert.deepEqual(Entities.get(makeCharacter(never.sid).made).data.traitsOff, [never.eye]);
});

test('the profile writer wakes it only for somebody it was true for before the story', async () => {
  const w = world(), eye = Entities.create(w.sid, 'power', 'Ash Sight', { stages: [{ id: 'a', name: 'First ember' }] }).id, f = Entities.get(w.group); Entities.update(w.group, { data: { ...f.data, gifts: [eye] } });
  const make = async (awakened, args = {}, role = 'Ally') => { const id = Entities.create(w.sid, 'character', `P${Math.random()}`, { role, affiliation: [w.group] }).id; let asked = false; own = (sys) => (/"awakened"/.test(sys) ? ((asked = true), { gear: [], change: '', awakened }) : null); await writeProfile(w.sid, { id, ...args }, { signal: new AbortController().signal, step() {} }); own = null; return [asked, (Entities.get(id).data.gifts || []).map((x) => [x.stage, x.detail])]; };
  assert.deepEqual(await make([]), [true, []]); assert.deepEqual(await make([{ ability: 'Ash Sight', stage: 'first ember', how: 'War' }, { ability: 'Nonsense' }]), [true, [['First ember', 'War']]]);
  assert.deepEqual(await make([{ ability: 'Ash Sight' }], { gear: false }), [false, []], 'the guide has settled it'); assert.deepEqual(await make([{ ability: 'Ash Sight' }], {}, 'Minor'), [false, []]);
});
