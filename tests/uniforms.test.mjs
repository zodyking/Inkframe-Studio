import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { uniformsFor, wearing, wearersOf, ranksOf, dressed, wardrobeText, withRank, rankChoices, rankKeys, dutyUniform, offersFor, undecided, dressAs, passOffers, belongsTo, outfitGroups } from '../shared/uniforms.js';
import { framePrompt } from '../shared/compile.js';
import { labelledRefs } from '../shared/shots.js';
import { characterJob } from '../shared/charprompt.js';
import { uniformJob } from '../shared/itemprompt.js';
import { missingSections } from '../shared/profile.js';

const E = (id, type, name, data = {}) => ({ id, type, name, data });
// Konoha > Yamanaka Clan; universal ranks as a Smart Parameter, internal ranks on the clan.
const graph = (aki = {}, more = []) => Object.fromEntries([
  E('kon', 'location', 'Konoha', { kind: 'Village', parent: 'fire' }), E('fire', 'location', 'Land of Fire', { kind: 'Nation' }),
  E('leaf', 'faction', 'Leaf Corps', { kind: 'Army' }),
  E('yam', 'faction', 'Yamanaka Clan', { parent: 'leaf', emblem: 'A white bush clover', ranks: [{ id: 'elder1', name: 'Elder', insignia: 'gold cord' }, { id: 'kin1', name: 'Kin' }] }),
  E('rank', 'param', 'Rank', { kind: 'one', scope: 'series', options: ['Jonin', 'Genin'] }),
  E('vest', 'uniform', 'Jonin Vest', { places: ['fire'], ranks: ['Jonin'], occasion: 'On duty', description: 'Green flak vest over navy', images: [{ asset: 'VEST' }] }),
  E('gen', 'uniform', 'Genin Kit', { ranks: ['genin'], description: 'Blue tunic' }),
  E('robe', 'uniform', 'Clan Robe', { factions: ['yam'], description: 'Purple robe' }),
  E('sash', 'uniform', 'Elder Robe', { factions: ['yam'], ranks: ['elder1'], occasion: 'Ceremony', description: 'Black robe' }),
  E('loose', 'uniform', 'Unassigned', { description: 'x' }),
  E('aki', 'character', 'Aki', { origin: 'kon', affiliation: ['yam'], params: { rank: 'Jonin' }, views: [{ slot: 'Front', asset: 'AKI' }], ...aki }), ...more].map((x) => [x.id, x]));
const names = (l) => l.map((u) => u.name);

test('uniforms follow from clan, nation and rank, most specific first', () => {
  const g = graph();
  assert.deepEqual(names(uniformsFor(g.aki, g)), ['Jonin Vest', 'Clan Robe']);
  g.aki.data.params.rank = 'Genin';
  assert.deepEqual(names(uniformsFor(g.aki, g)), ['Genin Kit', 'Clan Robe']); // promoted or demoted, the clothes change with the rank
  g.aki.data.standing = { yam: 'elder1' };
  assert.deepEqual(names(uniformsFor(g.aki, g)), ['Elder Robe', 'Genin Kit', 'Clan Robe']);
  assert.deepEqual(ranksOf(g.aki, g).map((r) => r.name), ['Genin', 'Elder']);
  assert.deepEqual(wearersOf(g.loose, g), []);
});

test('a group above the clan shares its uniform, a stranger gets none, loops are harmless', () => {
  const g = graph({ origin: '', params: {} }, [E('corps', 'uniform', 'Corps Coat', { factions: ['leaf'] }), E('zed', 'character', 'Zed')]);
  g.leaf.data.parent = 'yam';
  assert.deepEqual(names(uniformsFor(g.aki, g)), ['Clan Robe', 'Corps Coat']);
  assert.deepEqual(uniformsFor(g.zed, g), []); assert.equal(wearing(g.zed, g), null);
});

test('nobody is put in a uniform until the user picks one', () => {
  const g = graph(), on = (o) => wearing(g.aki, g, o)?.name;
  assert.equal(on(), undefined); assert.equal(wardrobeText(g, ['aki']), '');
  assert.ok(undecided(g.aki, g)); assert.deepEqual(names(offersFor(g.aki, g)), ['Jonin Vest', 'Clan Robe']);
  g.aki.data.outfits = [{ id: 'o', name: 'Traveler' }];
  assert.equal(on(), 'Traveler');
  assert.equal(on({ outfit: 'vest' }), 'Jonin Vest'); assert.equal(on({ outfit: 'clan robe' }), 'Clan Robe'); assert.equal(on({ outfit: 'gone' }), 'Traveler');
  g.vest.data.occasion = 'Everyday'; assert.equal(on(), 'Traveler');
  g.aki.data.uniforms = ['vest']; g.aki.data.dress = 'own'; assert.equal(on(), 'Traveler');
  g.aki.data.dress = 'robe'; assert.equal(on(), 'Clan Robe');
  g.robe.data.unlock = { manga: 5 }; assert.equal(on({ point: { track: 'manga', at: 2 } }), 'Traveler');
});

test('one answer dresses a whole group, by rank, and is not asked again', () => {
  const g = graph({}, [E('gin', 'character', 'Gin', { affiliation: ['yam'], params: { rank: 'Genin' } }), E('zed', 'character', 'Zed')]);
  const all = outfitGroups([g.aki, g.gin], g); assert.deepEqual(all.map((x) => x.name), ['Yamanaka Clan', 'Land of Fire', 'Other uniforms']);
  const picks = ['vest', 'gen'], out = [g.aki, g.gin, g.zed].map((c) => dressAs(c, picks, g, ['robe', 'sash']));
  assert.deepEqual(out.map((d) => d.dress), ['vest', 'gen', 'vest']);
  g.aki.data = out[0]; assert.deepEqual(offersFor(g.aki, g), []); assert.deepEqual(wearersOf(g.vest, g), [g.aki]);
  const own = dressAs(g.gin, [], g); assert.equal(own.dress, 'own'); g.gin.data = own; assert.ok(!undecided(g.gin, g)); assert.equal(dutyUniform(g.gin, g), null);
  g.gin.data = { ...own, params: { rank: 'Jonin' }, origin: 'kon' }; assert.deepEqual(names(offersFor(g.gin, g)), ['Jonin Vest']); // promoted: asked about the new one only
  g.gin.data = passOffers(g.gin, g); assert.deepEqual(offersFor(g.gin, g), []);
});

test('a prompt that names a clan or nation shows its outfits', () => {
  const g = graph(), shows = (t) => outfitGroups([belongsTo(t, g)], g).flatMap((x) => names(x.items)).sort();
  assert.deepEqual(shows('two weak yamanaka clan guards'), ['Clan Robe', 'Elder Robe']); assert.deepEqual(shows('Six Yamanaka from Konoha'), ['Clan Robe', 'Elder Robe', 'Jonin Vest']);
  assert.deepEqual(shows('a tall baker'), []);
});

test('panels describe the uniform and send its picture with the face', () => {
  const g = graph({ dress: 'vest', standing: { yam: 'elder1' }, wearStyle: 'sleeves torn off' }), f = { cast: [{ id: 'aki' }], action: 'Aki waits' };
  const p = framePrompt(g, { frame: f, medium: 'anime' });
  assert.match(p, /Green flak vest over navy/); assert.match(p, /sleeves torn off/); assert.doesNotMatch(p, /Purple robe|gold cord/);
  assert.match(framePrompt(g, { frame: { ...f, action: 'Aki kneels in the Elder Robe' }, medium: 'anime' }), /Black robe.*gold cord/);
  assert.equal(dressed(g, { cast: [{ id: 'aki', outfit: 'robe' }], action: 'the Elder Robe' })[0].outfit, 'robe');
  const refs = labelledRefs(g, [f]);
  assert.deepEqual(refs.map((r) => r.asset), ['AKI', 'VEST']);
  assert.match(refs[0].note, /instead of the clothes shown/); assert.match(refs[1].note, /worn by Aki/);
  const two = labelledRefs({ ...g, bo: { ...g.aki, id: 'bo', name: 'Bo', data: { ...g.aki.data, views: [{ slot: 'Front', asset: 'BO' }] } } }, [{ cast: [{ id: 'aki' }, { id: 'bo' }] }]);
  assert.deepEqual(two.map((r) => r.asset), ['AKI', 'BO', 'VEST']); assert.match(two[2].note, /Aki and Bo/);
});

test('character sheets are drawn in the uniform; the uniform is drawn with nobody in it', () => {
  const g = graph({ views: [], hair: 'blond', dress: 'vest' });
  const j = characterJob(g.aki, g, null, { slot: 'Sheet' });
  assert.deepEqual(j.refs, ['VEST']); assert.match(j.prompt, /The attached image is the Jonin Vest uniform/); assert.match(j.prompt, /Green flak vest/);
  assert.match(characterJob(g.aki, g, null, { slot: 'Sheet', outfit: 'robe' }).prompt, /Purple robe/);
  const u = uniformJob(g.sash, g, null);
  assert.match(u.prompt, /Elder rank of Yamanaka Clan/); assert.match(u.prompt, /white bush clover/); assert.match(u.prompt, /no person/); assert.match(u.prompt, /back view/);
});

test('ranks by name, wherever they live', () => {
  const g = graph();
  assert.deepEqual(rankChoices(g).map((r) => `${r.name}/${r.from}`), ['Jonin/Rank', 'Genin/Rank', 'Elder/Yamanaka Clan', 'Kin/Yamanaka Clan']);
  assert.deepEqual(withRank(g.aki, 'genin', g).params, { rank: 'Genin' });
  assert.deepEqual(withRank(g.aki, 'elder', g).standing, { yam: 'elder1' });
  assert.equal(withRank(g.aki, 'Hokage', g), null);
  assert.deepEqual(rankKeys(['Elder', 'Jonin'], ['yam'], g), ['elder1', 'Jonin']);
  g.aki.data = dressAs(g.aki, ['vest', 'robe'], g);
  assert.ok(missingSections(g.aki).includes('outfits')); assert.ok(!missingSections(g.aki, { dressed: !!dutyUniform(g.aki, g) }).includes('outfits'));
  assert.match(wardrobeText(g, ['aki']), /Aki: "Jonin Vest" \(uniform, on duty, default\); "Clan Robe"/);
});

// ---- With the database and a local model ----
const root = mkdtempSync(join(tmpdir(), 'ink-uni-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { writeCast } = await import('../server/ai/cast.mjs');
const { finishDressed } = await import('../server/ai/dress.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const asked = []; let reply = () => ({});
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content); asked.push({ sys, usr });
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply(sys, usr)) }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());

const setup = () => {
  const sid = Series.create('T').id, make = (t, n, d) => Entities.create(sid, t, n, d);
  const rank = make('param', 'Rank', { kind: 'one', scope: 'series', options: ['Jonin', 'Genin'] });
  const clan = make('faction', 'Ash Clan', { ranks: [{ id: 'elder01', name: 'Elder' }] });
  const kit = make('uniform', 'Genin Kit', { factions: [clan.id], ranks: ['Genin'], description: 'Blue tunic', occasion: 'On duty' });
  const robe = make('uniform', 'Ash Robe', { factions: [clan.id], ranks: ['elder01'], occasion: 'Ceremony' });
  return { sid, make, rank, clan, kit, robe };
};

test('storyboards dress people by name, and a revision sees who was there', async () => {
  const { sid, make, clan, rank, kit } = setup();
  const aki = make('character', 'Aki', { affiliation: [clan.id], params: { [rank.id]: 'Genin' }, uniforms: [kit.id], dress: 'own', outfits: [{ id: 'o', name: 'Pajamas' }] });
  const ch = make('chapter', 'One', { number: 1, synopsis: 'Aki wakes.', pages: [] });
  reply = () => ({ pages: [{ panels: [{ action: 'a', cast: [{ name: 'Aki', outfit: 'genin kit' }] }, { action: 'b', cast: ['Aki'] }, { action: 'c', cast: [{ name: 'Aki', outfit: 'Ash Robe' }, { name: 'Nobody' }] }, { action: 'd', cast: [{ name: 'Aki', outfit: 'pajamas' }] }] }] });
  const r = await draft(sid, { id: ch.id, kind: 'pages' });
  assert.deepEqual(r.patch.pages[0].panels.map((p) => p.cast), [[{ id: aki.id, outfit: kit.id }], [{ id: aki.id }], [{ id: aki.id }], [{ id: aki.id, outfit: 'Pajamas' }]]);
  assert.match(asked.at(-1).usr, /WARDROBE:\nAki: "Pajamas" \(own clothes, default\); "Genin Kit"/);
  Entities.update(ch.id, { data: { ...ch.data, pages: r.patch.pages } });
  await draft(sid, { id: ch.id, kind: 'pages', revise: true, instruction: 'more' });
  assert.match(asked.at(-1).usr, /"cast":\[\{"name":"Aki","outfit":"Genin Kit"\}\]/);
});

test('several new members get their rank and the uniform picked for them instead of invented clothes', async () => {
  const { sid, kit } = setup();
  reply = (sys, usr) => (/^You cast/.test(sys) ? { affiliation: 'Ash Clan', characters: [{ name: 'Ren', age: 12, rank: 'genin', concept: 'x' }, { name: 'Old Mo', age: 80, rank: 'Elder', concept: 'y' }] }
    : { characters: ['Ren', 'Old Mo'].map((name) => ({ name, summary: 'S.', traits: ['Calm'], outfits: [{ name: 'Invented coat' }] })) });
  await writeCast(sid, { prompt: 'two ash clan members', count: 2, outfits: [kit.id] }, { step() {} });
  const [ren, mo] = ['Ren', 'Old Mo'].map((n) => Entities.get(Entities.findByName(sid, 'character', n)));
  assert.ok(!ren.data.outfits?.length); assert.equal(Object.values(ren.data.params)[0], 'Genin');
  assert.deepEqual(Object.values(mo.data.standing), ['elder01']); assert.deepEqual([ren.data.dress, mo.data.dress], [kit.id, kit.id]);
  assert.ok(asked.at(-1).usr.includes('wears the "Genin Kit" uniform'));
});

test('several members made without an answer wait for one, together', async () => {
  const { sid, kit, clan } = setup();
  reply = (sys) => (/^You cast/.test(sys) ? { affiliation: 'Ash Clan', characters: [{ name: 'Ren', age: 12, rank: 'genin' }, { name: 'Kai', age: 13, rank: 'genin' }] }
    : /"characters"/.test(sys) ? { characters: ['Ren', 'Kai'].map((name) => ({ name, summary: 'S.', traits: ['Calm'], outfits: [{ name: 'Invented coat' }] })) } : { outfits: [{ name: 'Plain robe', description: 'Grey.' }] });
  const r = await writeCast(sid, { prompt: 'two of them', count: 2 }, { step() {} }), get = () => r.waiting.map((id) => Entities.get(id).data);
  assert.equal(r.waiting.length, 2); assert.ok(get().every((d) => !d.outfits?.length && !d.dress && d.outfitAsk.batch === r.waiting[0]));
  await finishDressed(sid, { ids: [r.waiting[0]], uniforms: [kit.id] }, { step() {} });
  await finishDressed(sid, { ids: [r.waiting[1]], uniforms: [] }, { step() {} });
  const [a, b] = get(); assert.equal(a.dress, kit.id); assert.ok(!a.outfits?.length && !a.outfitAsk); assert.equal(b.dress, 'own'); assert.equal(b.outfits[0].name, 'Plain robe');
});

test('a new character settles their rank before the look, and is not dressed before the user answers', async () => {
  const { sid, make, clan, rank, kit } = setup();
  const c = make('character', 'Kei', { affiliation: [clan.id], age: '12' });
  reply = (sys) => Object.fromEntries(Object.entries({ role: 'Ally', gender: 'Male', summary: 'S.', traits: ['Calm'], hair: 'Red', build: 'Slim', eyes: 'Grey', outfits: [{ name: 'Coat' }], params: { Rank: 'Genin' }, standing: { 'Ash Clan': 'elder' } }).filter(([k]) => sys.includes(`"${k}":`)));
  const r = await writeProfile(sid, { id: c.id, concept: 'a boy' }, { step() {} });
  let d = Entities.get(c.id).data;
  assert.equal(d.params[rank.id], 'Genin'); assert.deepEqual(d.standing, { [clan.id]: 'elder01' });
  assert.ok(r.ask && d.outfitAsk && !d.outfits?.length); assert.equal(d.hair, 'Red');
  await finishDressed(sid, { ids: [c.id], uniforms: [kit.id] }, { step() {} });
  d = Entities.get(c.id).data; assert.equal(d.dress, kit.id); assert.ok(!d.outfits?.length);
});

test('writing a uniform keeps only ranks that exist', async () => {
  const { sid, make, clan } = setup();
  const u = make('uniform', 'New', { factions: [clan.id] });
  reply = () => ({ occasion: 'Battle', ranks: ['Elder', 'Jonin', 'Wizard'], description: 'Red coat.' });
  const { patch } = await draft(sid, { id: u.id, kind: 'section', section: 'core+look', instruction: 'x' });
  assert.deepEqual(patch.ranks, ['elder01', 'Jonin']); assert.equal(patch.description, 'Red coat.');
});
