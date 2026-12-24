import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { allTraits, proseFit, traitFacts, traitRule, traitState, traitsFor, withTraits } from '../shared/kin.js';
import { framePrompt } from '../shared/compile.js';
import { characterJob } from '../shared/charprompt.js';

const E = (id, type, name, data = {}) => ({ id, type, name, data });
const blond = { name: 'Blond', hex: '#e6cf8b' }, plat = { name: 'Platinum', hex: '#f2ecd8' }, blue = { name: 'Pale blue', hex: '#a8c8e8' };
const graph = (aki = {}) => Object.fromEntries([
  E('fire', 'location', 'Land of Fire', { sharedTraits: [{ id: 'n1', name: 'Skin', colors: [{ name: 'Tan', hex: '#c99a6b' }] }, { id: 'n2', name: 'Hair', colors: [{ name: 'Black', hex: '#1c1a1e' }] }] }),
  E('yam', 'faction', 'Yamanaka Clan', { sharedTraits: [{ id: 't1', name: 'hair', colors: [blond, plat], detail: 'tied high' }, { id: 't2', name: 'Eyes', colors: [blue], detail: 'no pupils' }, { id: 't3', name: 'Fangs', detail: 'small upper fangs' }] }),
  E('aki', 'character', 'Aki', { affiliation: ['yam'], origin: 'fire', ...aki })].map((x) => [x.id, x]));

test('traits come from clan and nation, the nearest group first, and exceptions are left out', () => {
  const g = graph();
  assert.deepEqual(traitsFor(g.aki, g).map((t) => `${t.part}/${t.from.name}`), ['Hair/Yamanaka Clan', 'Eyes/Yamanaka Clan', 'Fangs/Yamanaka Clan', 'Skin/Land of Fire']);
  g.aki.data.traitsOff = ['t1'];
  assert.equal(traitsFor(g.aki, g).find((t) => t.part === 'Hair').from.name, 'Land of Fire'); assert.ok(allTraits(g.aki, g).find((t) => t.id === 't1').off);
});

test('panels and sheets carry what the clan fixes, and a color of their own wins', () => {
  const g = graph(), panel = () => framePrompt(g, { frame: { cast: [{ id: 'aki' }], action: 'Aki waits' }, medium: 'anime' });
  assert.match(panel(), /hair (Blond #e6cf8b|Platinum #f2ecd8), tied high/); assert.match(panel(), /small upper fangs/); assert.equal(panel(), panel());
  assert.match(characterJob(g.aki, g, null, { slot: 'Sheet' }).prompt, /no pupils/);
  g.aki.data.palette = [{ part: 'Hair', hex: '#c0282d', name: 'Red' }];
  assert.doesNotMatch(panel(), /Blond|Platinum/); assert.match(panel(), /hair Red #c0282d/); assert.match(panel(), /tied high/);
  assert.equal(traitState(g.aki.data, traitsFor(g.aki, g)[0]), 'differs'); assert.doesNotMatch(traitRule(g.aki, g), /Blond/);
  g.aki.data = { hair: 'Black bob' }; assert.deepEqual(traitFacts(g.aki, g), []);
});

test('matching locks an allowed color and rewrites the description', () => {
  const g = graph({ hair: 'Long, dark red ponytail with soft waves', palette: [{ part: 'Hair', hex: '#c0282d', name: 'Red' }, { part: 'Marks', hex: '#000000', name: 'Black' }] });
  const d = withTraits(g.aki, g, { only: 't1' }), hair = d.palette.find((c) => c.part === 'Hair');
  assert.ok([blond.hex, plat.hex].includes(hair.hex)); assert.equal(d.hair, `Long, ${hair.name.toLowerCase()} ponytail with soft waves`); assert.equal(d.palette.length, 2);
  assert.equal(withTraits({ ...g.aki, data: d }, g, { only: 't1' }).hair, d.hair);
  assert.equal(withTraits(graph({ hair: 'Platinum braid' }).aki, g).palette.find((c) => c.part === 'Hair').name, 'Platinum');
  assert.deepEqual(withTraits(g.aki, g, { keep: new Set(['Hair']) }).palette.find((c) => c.part === 'Hair').name, 'Red');
});

test('age and blindness outrank the clan, youth does not', () => {
  const at = (d) => { const g = graph(d); return withTraits(g.aki, g); };
  assert.equal(at({ age: '71', hair: 'White bun' }).hair, 'White bun'); assert.match(at({ age: '17', hair: 'Slate gray bun' }).hair, /^(Blond|Platinum) bun$/); assert.match(at({ age: '71', hair: 'Red bun' }).hair, /^(Blond|Platinum) bun$/);
  assert.equal(at({ eyes: 'Milky, blind' }).eyes, 'Milky, blind'); assert.match(traitRule(graph({ age: '60' }).aki, graph()), /gone gray/); assert.doesNotMatch(traitRule(graph({ age: '20' }).aki, graph()), /gone gray/);
});
test('running text follows the locked colors, clothes do not', () => {
  const g = graph(), a = { ...g.aki, data: { ...g.aki.data, palette: [{ part: 'Hair', ...blond }] } };
  assert.equal(proseFit('A red-haired girl in a red coat, red coat and black hair, her hair tied', a, g), 'A blond-haired girl in a red coat, red coat and blond hair, her hair tied');
  assert.equal(proseFit('Platinum hair', a, g, true), 'Platinum hair');
});

const root = mkdtempSync(join(tmpdir(), 'ink-kin-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { writeCast } = await import('../server/ai/cast.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const asked = []; let reply;
const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
  const [sys, usr] = JSON.parse(b).messages.map((m) => m.content); asked.push(sys + usr);
  res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply(sys, usr)) }, finish_reason: 'stop' }], usage: {} }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());

test('new members come out with the clan traits even when the model ignores them', async () => {
  const sid = Series.create('T').id, clan = Entities.create(sid, 'faction', 'Ash Clan', { sharedTraits: [{ id: 'a', name: 'Hair', colors: [blond] }, { id: 'b', name: 'Marks', detail: 'ash sigil on the brow' }] });
  reply = (sys) => (/^You cast/.test(sys) ? { affiliation: 'Ash Clan', characters: [{ name: 'Ren' }] } : { characters: [{ name: 'Ren', summary: 'S.', traits: ['Calm'], hair: 'Short red hair', palette: [{ part: 'Hair', hex: '#c0282d', name: 'Red' }] }] });
  await writeCast(sid, { prompt: 'an ash clan guard', count: 1 }, { step() {} });
  const ren = Entities.get(Entities.findByName(sid, 'character', 'Ren')).data;
  assert.equal(ren.palette.find((c) => c.part === 'Hair').hex, blond.hex); assert.equal(ren.hair, 'Short blond hair'); assert.match(asked.at(-1), /shares these traits, and each of them must have them: Hair: Blond #e6cf8b; Marks: ash sigil/);

  const kei = Entities.create(sid, 'character', 'Kei', { affiliation: [clan.id], eyes: 'Grey' });
  reply = (sys) => Object.fromEntries(Object.entries({ role: 'Ally', gender: 'Male', age: '12', summary: 'S.', traits: ['Calm'], hair: 'Black', build: 'Slim', palette: [{ part: 'Hair', hex: '#1c1a1e', name: 'Black' }, { part: 'Eyes', hex: '#8a8d91', name: 'Grey' }], outfits: [{ name: 'Coat' }] }).filter(([k]) => sys.includes(`"${k}":`)));
  await writeProfile(sid, { id: kei.id, concept: 'a boy' }, { step() {} });
  const d = Entities.get(kei.id).data; assert.equal(d.hair, 'Blond'); assert.equal(d.palette.find((c) => c.part === 'Hair').hex, blond.hex); assert.equal(d.eyes, 'Grey'); assert.equal(d.outfits.length, 1);
});
