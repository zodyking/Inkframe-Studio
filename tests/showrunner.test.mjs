import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { studio, PLAN } from './lib/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-show-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { choose, getSetup, interview, makePlan } = await import('../server/ai/setup.mjs');
const { build } = await import('../server/ai/build.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const { fillFaces } = await import('../server/ai/cast.mjs');
const { planUnits } = await import('../server/ai/story.mjs');
const { cleanPlan, planFault } = await import('../shared/wizard.js');
const { CASTING_RULE, castBook } = await import('../shared/casting.js');
const { audit } = await import('../shared/audit.js');
const { cleanFace, faceData, withNewFaces } = await import('../shared/showrunner.js');

let answer = null;
const ai = await studio({ answer: (sys, usr) => answer?.(sys, usr) });
after(() => ai.close());
Settings.set('providers', { openrouter: { base: ai.base } }); Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' }, image: { provider: 'chatgpt' } });
const ctx = { signal: new AbortController().signal, step() {} };
const gifted = PLAN.cast.map((c) => ({ ...c, gift: 'Talks to the sea', change: 'Becomes a wave' }));

test('in an ordinary world the plan keeps no powers, whatever the model sent', () => {
  const p = cleanPlan({ ...PLAN, powered: 'none', cast: gifted, items: [{ name: 'Rosary', kind: 'Relic', special: 'Burns demons' }] });
  assert.deepEqual([p.powers, p.world.powerSystem, p.items[0].special], [[], '', '']); assert.ok(p.cast.every((c) => !c.gift && !c.change));
});

test('where powers are rare only one person can transform, and too many gifts are sent back', () => {
  const p = cleanPlan({ ...PLAN, powered: 'rare', cast: gifted });
  assert.deepEqual(p.cast.map((c) => !!c.change), [true, false, false, false]); assert.match(planFault(p), /Too many/);
  assert.equal(planFault(cleanPlan({ ...PLAN, powered: 'common', cast: gifted })), ''); assert.equal(planFault(cleanPlan(PLAN)), '');
  assert.match(planFault(cleanPlan({ ...PLAN, recurring: [] })), /almost nobody/); assert.match(planFault(cleanPlan({ ...PLAN, extras: [] })), /empty/);
});

test('whoever is in the first story is there from the start, and nobody is listed twice', () => {
  const p = cleanPlan({ ...PLAN, recurring: [...PLAN.recurring, { ...PLAN.recurring[0], name: 'iri vantell' }], first: { ...PLAN.first, cast: ['Iri Vantell', 'Ferro Vane'] } });
  assert.deepEqual(p.recurring.map((x) => [x.name, x.enters]), [['Aunt Bibi', 1], ['Tam Reed', 1], ['Doctor Sel', 1], ['Ferro Vane', 1]]);
});

test('a thin plan is sent back once with the reason; an ordinary world is built without powers', async () => {
  const sid = Series.create('Untitled series', { wizard: {} }).id; let n = 0;
  answer = (sys) => /plan everything the FIRST/.test(sys) && { ...PLAN, powered: 'none', ...(n++ ? {} : { recurring: [] }) };
  await interview(sid, { text: 'A priest hears a confession.' }); await interview(sid, { act: 'enough' }); choose(sid, { pick: 'look', value: 'action' }); choose(sid, { pick: 'medium', value: 'chapter' });
  await makePlan(sid); assert.equal(n, 2); assert.match(ai.log.at(-1).usr, /almost nobody/); assert.equal(getSetup(sid).plan.recurring.length, 4); assert.equal(getSetup(sid).plan.why, undefined);
  const from = ai.log.length; await build(sid, {}, ctx); answer = null;
  assert.equal(getSetup(sid).build.state, 'done'); assert.equal(Entities.byType(sid, 'power').length, 0);
  const asked = ai.log.slice(from); assert.ok(!asked.some((x) => /"forms": \[/.test(x.sys) || /"change":/.test(x.sys)), 'nobody is asked for a transformation');
  const bell = asked.find((x) => /ordinary object without powers/.test(x.usr)); assert.ok(bell && !/"abilities": \[/.test(bell.sys));
});

test('a transformation is written only when the story needs that character to have one', async () => {
  const sid = Series.create('T').id, make = (name, role) => Entities.create(sid, 'character', name, { role, gender: 'Male' }).id;
  const run = async (id, change) => { const from = ai.log.length; answer = (sys) => (/what their part in the story calls for/.test(sys) ? { gear: [], change } : /"forms": \[/.test(sys) && { forms: [{ name: 'Drowned King', trigger: 'Grief' }] }); await writeProfile(sid, { id, stats: false }, ctx); answer = null; return ai.log.slice(from); };
  const priest = make('Brais', 'Protagonist'), king = make('Oro', 'Antagonist'), guard = make('Pim', 'Minor');
  await run(priest, 'None.'); assert.ok(!Entities.get(priest).data.forms?.length && !Entities.get(priest).data.gear?.length);
  const log = await run(king, 'He becomes the sea he drowned in when the wall falls.'); assert.equal(Entities.get(king).data.forms[0].name, 'Drowned King'); assert.ok(log.some((x) => /the one the story needs: He becomes the sea/.test(x.usr)));
  assert.ok(!(await run(guard, 'x')).some((x) => /what their part in the story calls for/.test(x.sys)), 'small parts are never asked about');
});

test('a chapter plan can bring in new people, who are kept out until then', async () => {
  const sid = Series.create('T', { story: 'S' }).id; Entities.create(sid, 'character', 'Mio Sato', { role: 'Protagonist' });
  answer = () => ({ list: [{ title: 'A', summary: 'a', cast: ['Mio Sato'], newcomers: [] }, { title: 'B', summary: 'b', cast: ['Mio Sato', 'Nurse Ada'], newcomers: [{ name: 'Nurse Ada', role: 'Protagonist', gender: 'female', age: 40, concept: 'Runs the night ward.', thread: 'She quits.' }, { name: 'Mio Sato' }] }, { title: 'C', summary: 'c', cast: ['Nurse Ada'] }] });
  const { units } = await planUnits(sid, { type: 'chapter', count: 3 }); answer = null;
  assert.deepEqual(units.map((u) => (u.faces || []).map((f) => f.name)), [[], ['Nurse Ada'], ['Nurse Ada']]);
  assert.match(ai.log.at(-1).sys, /"newcomers"/); assert.doesNotMatch(ai.log.at(-1).sys, /never invent a named character/);
  const f = units[1].faces[0]; assert.deepEqual([f.role, f.gender], ['Supporting', 'Female']);
  const ada = Entities.create(sid, 'character', f.name, faceData(f, 'manga', 2)); assert.deepEqual(ada.data.entrance, { manga: 2 });
  assert.deepEqual(await fillFaces(sid, { ids: [ada.id] }), { ok: 1, failed: 0 }); assert.ok(Entities.get(ada.id).data.hair); assert.equal(Entities.get(ada.id).data.role, 'Supporting');
});

test('people with small parts keep their own story in front of the writers', () => {
  const g = Object.fromEntries([['a', 'Lead', { role: 'Protagonist' }], ['b', 'Tam', { role: 'Minor', occupation: 'Rope seller', arcs: [{ name: 'Own story', detail: 'He sells his first memory.' }], entrance: { manga: 4 } }]].map(([id, name, data]) => [id, { id, type: 'character', name, data }]));
  assert.match(castBook(Object.values(g), g, { track: 'manga', at: 2 }), /Tam: Rope seller\. He sells his first memory\. Enters in chapter 4\./);
  assert.match(CASTING_RULE, /never invent a named character/); assert.match(withNewFaces(CASTING_RULE), /newcomers/); assert.equal(cleanFace({}), null);
});

test('somebody who was only seen once is not unfinished without a drawing', () => {
  const full = { gender: 'Male', age: '30', summary: 's', build: 'b', hair: 'h', eyes: 'e', outfits: [{ id: 'o', name: 'x' }], traits: ['t'], goals: 'g', speech: 's', backstory: 'b', voiceDesc: 'v' };
  const flags = (role, times) => { const g = { a: { id: 'a', type: 'character', name: 'A', data: { ...full, role } }, z: { id: 'z', type: 'character', name: 'Z', data: { ...full, role: 'Minor' } } }; for (let i = 1; i <= times; i++) g[`c${i}`] = { id: `c${i}`, type: 'chapter', name: `C${i}`, data: { number: i, cast: ['a'] } }; return audit({ data: {} }, g).some((f) => f.id === 'gaps:a'); };
  assert.deepEqual([flags('Supporting', 1), flags('Supporting', 3), flags('Ally', 1)], [false, true, true]);
});
