import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { studio, PLAN, TALK } from './lib/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-wizard-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Assets, Series, Entities, Settings, Secrets, Wipe } = await import('../server/db.mjs');
const { Jobs } = await import('../server/jobs.mjs');
const { choose, decisionsText, editPlan, getSetup, interview, makePlan, quote, saveSetup } = await import('../server/ai/setup.mjs');
const { build, decide } = await import('../server/ai/build.mjs');
const { LINES, NEEDS, PHASES, cleanPlan, cleanTurn, doorOf, headcount, offered, progressOf } = await import('../shared/wizard.js');
const { nextUp } = await import('../shared/workflow.js');
const { styleRef } = await import('../shared/style.js');
const { coverOf } = await import('../shared/cover.js');
const { titleOf } = await import('../shared/title.js');
const { frames } = await import('../shared/director.js');

let broken = null, open = null;
const ai = await studio({ fail: (b, url) => broken?.(b, url), consult: (usr) => open?.(usr) });
test.after(() => ai.close());
Settings.set('providers', { openrouter: { base: ai.base } }); Secrets.set('key:openrouter', 'test');
const text = { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } }, art = { image: { provider: 'openrouter', model: 'openai/gpt-image-2' } };
const ctx = (ac = new AbortController()) => { const seen = []; return { signal: ac.signal, step: (p) => seen.push(p), seen, ac }; };
const talkTo = async (sid, medium) => {
  await interview(sid, { text: 'A girl finds a memory of the end of the world.' });
  for (let i = 0; i < 20 && !getSetup(sid).enough; i++) await interview(sid, { text: `Answer ${i}` });
  await choose(sid, { pick: 'look', value: 'action' }); await choose(sid, { pick: 'medium', value: medium });
  await makePlan(sid);
};
const start = (routing) => { Settings.set('routing', routing); return Series.create('Untitled series', { wizard: {} }).id; };

test('the interview asks one thing at a time, keeps a brief and stops when it knows enough', async () => {
  const sid = start(text);
  assert.equal(getSetup(sid).turns[0].text, LINES.premise);
  let s = await interview(sid, { text: 'A girl finds a memory of the end of the world.' });
  assert.equal(s.turns.length, 3); assert.equal(s.turns[2].decides, 'question'); assert.equal(s.turns[2].choices.length, 3); assert.match(s.brief.premise, /one week old/);
  const early = progressOf(s); await interview(sid, { act: 'decide' });
  assert.match(ai.log.at(-1).usr, /Author: You decide\./); assert.match(ai.log.at(-1).usr, /BRIEF SO FAR:\nPremise: Iri/); assert.match(ai.log.at(-1).usr, /ALREADY SETTLED:\n- hook: Iri/); assert.doesNotMatch(ai.log.at(-1).usr, /STILL OPEN:.*hook/);
  assert.ok(progressOf(getSetup(sid)) > early);
  for (let i = 0; i < 12 && !getSetup(sid).enough; i++) await interview(sid, { text: 'Yes' });
  s = getSetup(sid); assert.ok(s.enough); assert.equal(s.turns.at(-1).kind, 'look');
  assert.ok(ai.log.at(-1).usr.split('\n').filter((l) => /^(You|Author):/.test(l)).length <= 6, 'only the newest talk is sent again');
});

test('a question that settles nothing is asked for again, told why', async () => {
  const sid = start(text), real = TALK[0][0], n = ai.log.length; TALK[0][0] = 'mood';
  const s = await interview(sid, { text: 'A girl finds a memory.' }); TALK[0][0] = real;
  assert.equal(ai.log.length, n + 2); assert.match(ai.log.at(-1).usr, /Your last reply was not used\. "decides"/); assert.equal(s.turns.at(-1).kind, 'ask');
  // Whatever the author leaves open is handed to the plan.
  await interview(sid, { act: 'enough' }); await choose(sid, { pick: 'look', value: 'action' }); await choose(sid, { pick: 'medium', value: 'chapter' }); await makePlan(sid);
  assert.match(ai.log.at(-1).usr, /SETTLED BY THE AUTHOR:\n- hook/); assert.match(ai.log.at(-1).usr, /LEFT TO YOU[^]*the lead stands|LEFT TO YOU[^]*working against the lead/);
});

test('a failed answer is kept and sent again once, and the author can stop the questions', async () => {
  const sid = start(text); broken = () => [500, 'down'];
  await assert.rejects(interview(sid, { text: 'One' })); assert.equal(getSetup(sid).turns.at(-1).text, 'One'); broken = null;
  let s = await interview(sid, { act: 'retry' }); assert.deepEqual(s.turns.map((t) => t.who), ['ai', 'me', 'ai']);
  s = await interview(sid, { act: 'enough' }); assert.ok(s.enough); assert.equal(s.turns.at(-1).kind, 'look');
  await assert.rejects(choose(sid, { pick: 'medium', value: 'film' })); await assert.rejects(makePlan(sid), /Answer the questions/);
});

test('replies and plans from the model are checked before they are shown', () => {
  assert.equal(cleanTurn(null), null); assert.match(cleanTurn({ reply: 'Hm' }).why, /still open/);
  const t = cleanTurn({ question: 'What does Iri lose?', decides: 'cost', settled: { hook: 'She finds a memory.', evil: 'xxxxxxxx', want: 'no' }, choices: ['a', 'a', '', 'b'], brief: { evil: 'x' }, enough: true });
  assert.deepEqual([t.known.premise, t.known.lead, t.topic, t.choices, t.brief, t.enough, t.why], [0.5, 0, 'rules', ['a', 'b'], {}, false, undefined]);
  // A question has to settle something still open, and nothing is asked twice.
  const why = (o, more) => cleanTurn({ question: 'What does Iri lose when she sells a memory?', decides: 'cost', choices: ['a', 'b'], ...o }, more).why;
  assert.equal(why({}), undefined); assert.match(why({ decides: 'favorite color' }), /still open: hook/); assert.match(why({}, { settled: { cost: 'She forgets it.' } }), /still open/); assert.match(why({}, { asked: ['When Iri sells a memory, what does she lose?'] }), /already asked/); assert.match(why({ choices: [] }), /choices/); assert.match(why({ question: '' }), /still open/);
  assert.ok(cleanTurn({ settled: Object.fromEntries(NEEDS.map((x) => [x.id, 'Decided by the author.'])) }).enough);
  for (const bad of [null, {}, { ...PLAN, cast: [] }, { ...PLAN, nations: 'x' }]) assert.equal(cleanPlan(bad), null);
  const p = cleanPlan({ ...PLAN, items: [{ name: 'Knife', kind: 'weapon' }, { name: 'knife' }, 'x'] });
  assert.deepEqual(p.items.map((x) => x.kind), ['Weapon']); assert.deepEqual(headcount(p).at(-1), ['Filler', 3]); assert.deepEqual(headcount(p)[0], ['Protagonist', 1]);
});

test('without an image service everything is written and nothing is drawn', async () => {
  const sid = start({ ...text, image: { provider: 'chatgpt' } }); await talkTo(sid, 'chapter');
  assert.deepEqual(await quote(sid), { pictures: false });
  const n = ai.images.length, from = ai.log.length, c = ctx(), r = await build(sid, {}, c), s = getSetup(sid), of = (t) => Entities.byType(sid, t);
  assert.equal(r.type, 'chapter'); assert.equal(s.build.state, 'done'); assert.equal(progressOf(s), 1); assert.match(s.build.recap.text, /^In the dark under the sea/); assert.deepEqual(s.build.recap.cues.map((x) => x[1]), ['blackout', 'quake', 'slam', 'wave', 'zoom']); assert.equal(ai.images.length, n);
  const now = Series.get(sid); assert.equal(now.name, 'Salt Memory'); assert.match(now.data.story, /a week old/); assert.equal(now.data.arcs.length, 2); assert.ok(now.data.artStyle);
  assert.equal(of('location').length, 4); assert.ok(of('location').every((l) => l.data.history && l.data.scenes.length && l.data.pin)); assert.equal(of('map').length, 1);
  assert.deepEqual(of('character').map((x) => x.name), ['Aunt Bibi', 'Cael Morrow', 'Doctor Sel', 'Ferro Vane', 'Iri Vantell', 'Mother Lune', 'Oshen Daur', 'Tam Reed']);
  const face = (n) => of('character').find((x) => x.name === n).data; assert.deepEqual([face('Ferro Vane').entrance, face('Tam Reed').entrance, face('Aunt Bibi').arcs[0].detail], [{ manga: 3 }, undefined, 'She is losing her sight and tells nobody.']);
  assert.ok(of('character').every((x) => !x.data.forms?.length && !x.data.abilities?.length), 'nobody gets a power by default');
  assert.equal(ai.log.slice(from).filter((x) => /^You write characters/.test(x.sys)).length, 1, 'the people around the leads share one request');
  for (const x of of('character')) assert.ok(x.data.backstory && x.data.hair && x.data.outfits.length === 1, x.name);
  assert.deepEqual(of('param').map((p) => [p.name, p.data.kind]), [['Diving', 'stat'], ['Memory', 'stat'], ['Nerve', 'stat']]); assert.ok(of('character').filter((x) => x.data.role !== 'Minor').every((x) => Object.keys(x.data.stats).length === 3), 'everyone who stays has their stats');
  const guild = of('faction')[0].data; assert.deepEqual([Entities.get(guild.leader).name, Entities.get(guild.base).name], ['Oshen Daur', 'Bell Market']);
  const iri = of('character').find((x) => x.name === 'Iri Vantell'); assert.equal(iri.data.affiliation[0], of('faction')[0].id); assert.equal(Entities.get(iri.data.origin).name, 'Hollow Bay');
  assert.equal(Entities.get(of('item').find((x) => x.name === 'The Low Bell').data.owner).name, 'Iri Vantell');
  for (const t of ['faction', 'power', 'creature', 'lore']) assert.equal(of(t).length, 1, t);
  const [ch] = of('chapter'); assert.equal(ch.name, 'One Week Old'); assert.equal(ch.data.script.scenes.length, 2); assert.ok(ch.data.pages.length); assert.equal(ch.data.cast.length, 3);
  assert.ok(!PHASES.find((p) => p.pictures && s.build.done[p.id]));
});

test('with one, every record and every panel is drawn, and no clip is made', async () => {
  const sid = start({ ...text, ...art }); await talkTo(sid, 'episode');
  const q = await quote(sid); assert.ok(q.cost > 0 && q.count > 20);
  await build(sid, {}, ctx()); const s = getSetup(sid), of = (t) => Entities.byType(sid, t);
  assert.equal(s.build.state, 'done', s.build.error);
  const light = PLAN.recurring.map((x) => x.name); for (const x of of('character')) assert.equal((x.data.views?.length || 0) > 5, !light.includes(x.name), x.name);
  for (const t of ['item', 'power', 'creature', 'world']) for (const x of of(t)) assert.ok(x.data.images?.length, `${t} ${x.name}`);
  assert.ok(of('faction')[0].data.crest.length); assert.ok(of('location').every((l) => l.data.scenes[0].image?.length)); assert.ok(Series.get(sid).data.styleArt.anime.asset); assert.ok(titleOf(Series.get(sid)), 'the book has its title'); assert.ok(coverOf(Series.get(sid)), 'and its cover');
  const shots = frames(of('episode')[0]).map((x) => x.f); assert.ok(shots.length && shots.every((f) => f.image && !f.video));
});

test('a build stops for a decision, carries the answer on, and picks up where it was', async () => {
  const sid = start({ ...text, image: { provider: 'chatgpt' } }); await talkTo(sid, 'chapter');
  open = (usr) => /full profiles/.test(usr) && { text: 'Does Iri know Mother Lune?', choices: ['Never met', 'She is her mother'] };
  assert.ok((await build(sid, {}, ctx())).waiting);
  let s = getSetup(sid); assert.equal(s.build.state, 'waiting'); assert.equal(s.turns.at(-1).text, 'Does Iri know Mother Lune?'); await assert.rejects(build(sid, {}, ctx()), /Answer/);
  decide(sid, 'She is her mother'); open = null; const from = ai.log.length, count = Entities.all(sid).length;
  // Stopped by the user in the middle of the characters.
  const c = ctx(); c.step = (p) => { if (/Mother Lune/.test(p.note || '')) c.ac.abort(); };
  await assert.rejects(build(sid, {}, c)); assert.equal(getSetup(sid).build.state, 'paused'); assert.equal(getSetup(sid).build.done.cast, undefined);
  await build(sid, {}, ctx()); s = getSetup(sid); assert.equal(s.build.state, 'done');
  assert.ok(ai.log.slice(from).some((x) => /Fill the/.test(x.sys) && /She is her mother/.test(x.usr))); assert.ok(!ai.log.slice(from).some((x) => /Write the story script/.test(x.sys)), 'nothing is made twice');
  assert.equal(Entities.byType(sid, 'character').length, 8); assert.ok(Entities.all(sid).length >= count);
});

test('out of credit stops at once and says why; one bad picture does not', async () => {
  const sid = start({ ...text, ...art }); await talkTo(sid, 'chapter');
  broken = (b, url) => url.endsWith('/images') && [402, 'Insufficient credits']; await assert.rejects(build(sid, {}, ctx()), /credits/);
  assert.equal(getSetup(sid).build.state, 'failed'); assert.match(getSetup(sid).build.error, /credits/);
  broken = (b, url) => url.endsWith('/images') && /Lantern Eel/.test(b.prompt) && [400, 'refused'];
  assert.ok((await build(sid, {}, ctx())).partly); let s = getSetup(sid); assert.equal(s.build.state, 'partly'); assert.ok(s.build.done.board); assert.ok(!s.build.done.codex);
  broken = null; await build(sid, {}, ctx()); assert.equal(getSetup(sid).build.state, 'done'); assert.equal(Entities.byType(sid, 'chapter').length, 1);
});

test('the plan can be changed by asking and by hand', async () => {
  const sid = start(text); await talkTo(sid, 'chapter');
  assert.equal((await makePlan(sid, { change: 'Call it Low Bell' })).plan.title, 'Low Bell'); assert.match(ai.log.at(-1).usr, /everything else kept as it is: Call it Low Bell/);
  const s = editPlan(sid, { title: 'Bell', size: 30, drop: { part: 'cast', name: 'Cael Morrow' } }); assert.deepEqual([s.plan.title, s.size, s.plan.cast.length], ['Bell', 30, 3]);
  Series.remove(sid); assert.equal(Settings.get(`setup:${sid}`), undefined);
});

test('home offers to finish the setup until it is done or skipped', () => {
  assert.equal(nextUp({ data: { wizard: { step: 'cast' } } }, {})[0].view, 'start');
  for (const data of [{ wizard: { done: true } }, {}]) assert.notEqual(nextUp({ data }, {})[0].view, 'start');
});

test('the look can be sample art, words, or both, and guides every picture', async () => {
  const sid = start({ ...text, ...art }), pic = (n) => Assets.add(sid, { kind: 'image', mime: 'image/png', buf: Buffer.from(`png${n}`), name: `${n}` }).id, ids = [pic(1), pic(2)];
  await interview(sid, { act: 'enough' }); const n = ai.log.length;
  await assert.rejects(choose(sid, { pick: 'look', value: '', assets: ['nothing'] }), /Choose a style/);
  const s = await choose(sid, { pick: 'look', value: '', assets: ids }), d = Series.get(sid).data;
  assert.equal(ai.log.length, n + 1); assert.equal(ai.log.at(-1).pictures, 2); assert.match(d.artStyle, /wet brush/); assert.equal(d.coloring, 'teal, rust, bone');
  assert.deepEqual(s.turns.at(-2).pics, ids); assert.equal(s.turns.at(-2).text, 'Salt ink'); assert.equal(s.turns.at(-1).kind, 'medium');
  for (const slot of ['anime', 'manga']) { assert.equal(styleRef(d, slot).asset, ids[0]); assert.equal(d.styleArt[slot].takes.length, 2); }
  // Nobody to look at them: the pictures still guide, next to the author's own words.
  broken = () => [500, 'down']; await choose(sid, { pick: 'look', value: 'Like old ink', assets: [ids[1]] }); broken = null;
  const now = Series.get(sid).data; assert.equal(now.artStyle, 'Like old ink'); assert.equal(styleRef(now, 'manga').asset, ids[1]);
  // A picture of another series is not taken.
  const other = Series.create('Other', {}).id; await assert.rejects(choose(other, { pick: 'look', value: '', assets: ids }), /Choose a style/);
});

test('cues are taken out of what is shown and kept beside it', async () => {
  const sid = start(text), s = await interview(sid, { text: 'A girl finds a memory.' }), t = s.turns.at(-1);
  assert.match(t.text, /^The world ended a week/); assert.deepEqual(t.cues.text, [[10, 'quake']]);
});

test('every fixed line has a recording', () => { for (const id of Object.keys(LINES)) assert.ok(existsSync(new URL(`../web/public/guide/${id}.mp3`, import.meta.url)), id); });

test('a series opens on the wizard until it is set up', () => {
  const at = (data, counts = {}) => doorOf({ data, counts });
  assert.equal(at({ wizard: {} }), 'start');
  assert.equal(at({ wizard: { step: 'cast' } }, { character: 2 }), 'start');
  assert.equal(at({ wizard: { done: true } }), 'home');
  assert.equal(at({}), 'start');
  assert.equal(at({ logline: 'A diver.' }), 'home');
  assert.equal(at({}, { chapter: 1 }), 'home');
});

test('an answer by letter reaches the AI with the wording of the choices', async () => {
  const sid = start(text); let s = await interview(sid, { text: 'its both option A & C', shown: ['A thief', 'A twin', 'A flood'] });
  assert.match(ai.log.at(-1).usr, /\[Choices shown: A\. A thief B\. A twin C\. A flood\]\nAuthor: its both option A & C/); assert.match(ai.log.at(-1).sys, /lettered A, B, C, D/);
  const [a, b, c] = s.turns.at(-1).choices; s = await interview(sid, { text: `B and C` });
  assert.ok(ai.log.at(-1).usr.includes(`[Choices shown: A. ${a} B. ${b} C. ${c}]\nAuthor: B and C`));
  // Choices picked on the page arrive in full, so they are not listed twice.
  const two = s.turns.at(-1).choices.slice(0, 2).join('\n'); await interview(sid, { text: two });
  assert.ok(ai.log.at(-1).usr.includes(`Author: ${two}`)); assert.equal(offered(['x', 'y'], 'x\ny'), ''); assert.match(offered(['x', 'y'], 'x\nbut not B'), /B\. y/);
  // The same goes for a question the build stops for.
  saveSetup(sid, (x) => { x.build = { state: 'waiting' }; x.turns.push({ id: 'q', who: 'ai', kind: 'question', text: 'Who opens the gate?', choices: ['Iri', 'Oshen'] }); });
  decide(sid, 'the second one'); assert.match(decisionsText(getSetup(sid)), /Who opens the gate\? \[Choices shown: A\. Iri B\. Oshen\] the second one/);
});

test('cancelling mid-build leaves nothing behind', async () => {
  const sid = start({ ...text, ...art }); await talkTo(sid, 'chapter');
  let going; const job = Jobs.submit({ sid, kind: 'build', lane: 'build' }, (x) => (going = build(sid, {}, x)));
  while (!Assets.list(sid).length) await new Promise((r) => setTimeout(r, 5));
  Wipe.series(sid); await going.catch(() => {});
  while (Jobs.get(job.id).state === 'running') await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(!Series.get(sid)); assert.deepEqual([Assets.list(sid), Entities.all(sid), Settings.get(`setup:${sid}`) ?? null], [[], [], null]);
});
