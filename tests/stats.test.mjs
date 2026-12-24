import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-stats-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');
const { rateCast, suggestStats } = await import('../server/ai/stats.mjs');
const { along, corner, kept, scaleOf, shown, statList, statText, statsAt, statsFor, unrated } = await import('../shared/stats.js');
const { paramList, paramFacts, normalizeParam } = await import('../shared/params.js');
const { castBook, standing } = await import('../shared/casting.js');
const { sceneContext, entityBlock } = await import('../shared/compile.js');
const { audit } = await import('../shared/audit.js');
const { normalizeData } = await import('../shared/schema.js');

const seen = []; let reply;
const srv = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
  if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
  const x = JSON.parse(b).messages; seen.push({ sys: x[0].content, user: x[1].content });
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply()) }, finish_reason: 'stop' }], usage: {} }));
}); });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
after(() => srv.close());
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } });
Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } });

const s = Series.create('T', {}), mk = (type, name, data = {}) => Entities.create(s.id, type, name, data);
const clan = mk('faction', 'Ash Clan');
const stat = (name, order, more = {}) => mk('param', name, { kind: 'stat', order, ...more });
const nin = stat('Ninjutsu', 1, { meaning: 'Techniques that shape energy' }), str = stat('Strength', 0), eye = stat('Ash Eye', 2, { scope: 'faction', target: clan.id });
const mio = mk('character', 'Mio Sato', { role: 'Protagonist', affiliation: [clan.id], stats: { [str.id]: 40, [nin.id]: 55 }, growth: [{ id: 'g', unlock: { manga: 5 }, stats: { [nin.id]: 80 }, detail: 'Opens the gate' }] });
const ren = mk('character', 'Ren Kuro', { role: 'Rival' });
const c5 = mk('chapter', 'Five', { number: 5 }); mk('episode', 'Two', { number: 2, adapts: [c5.id] });
const graph = () => Object.fromEntries(Entities.all(s.id).map((e) => [e.id, e]));
const vals = (c, point) => statsAt(c, graph(), point).map((x) => x.value);

test('each series has its own stats, in its own order, and some belong to one clan', () => {
  const g = graph();
  assert.deepEqual(statList(g).map((p) => p.name), ['Strength', 'Ninjutsu', 'Ash Eye']);
  assert.deepEqual(statsFor(g[mio.id], g).length, 3); assert.deepEqual(statsFor(g[ren.id], g).map((p) => p.name), ['Strength', 'Ninjutsu']);
  assert.deepEqual([paramList(g).length, paramFacts(g[mio.id], g).length], [0, 0], 'stats stay out of the parameters');
  assert.equal(normalizeParam({ kind: 'stat' }).kind, 'stat');
});

test('growth counts from its chapter on, and in the episode that adapts it', () => {
  assert.deepEqual(vals(mio, { track: 'manga', at: 4 }), [40, 55, null]);
  assert.deepEqual(vals(mio, { track: 'manga', at: 5 }), [40, 80, null]);
  assert.deepEqual([vals(mio, { track: 'anime', at: 1 })[1], vals(mio, { track: 'anime', at: 2 })[1], vals(mio)[1]], [55, 80, 80]);
});

test('values survive a change of scale and odd input', () => {
  assert.equal(scaleOf({}), 10);
  for (const [scale, n] of [[5, 3.5], [10, 6.5], [100, 73]]) assert.equal(shown(kept(n, scale), scale), n);
  assert.deepEqual(normalizeData('character', { stats: { a: '140', b: null, c: 'x', d: -3 } }).stats, { a: 100, d: 0 });
  assert.deepEqual(normalizeData('character', { stats: 'strong' }).stats, {});
  const [x, y] = corner(2, 6, 70, 130); assert.equal(along(2, 6, x, y, 130), 70);
});

test('writers get the stats of that chapter before abilities, with the rule for fights', () => {
  const g = graph(), all = Object.values(g); g[mio.id].data.abilities = [{ id: 'a', name: 'Gate Break' }];
  const book = castBook(all, g, { track: 'manga', at: 3 });
  assert.match(book, /Stats: Strength 40, Ninjutsu 55\nCan: Gate Break/); assert.match(book, /decided by STATS first/); assert.match(book, /Ninjutsu: Techniques that shape energy/);
  const ctx = sceneContext(g, { series: s, cast: [{ id: mio.id }], point: { track: 'manga', at: 6 } });
  assert.match(ctx, /Stats: Strength 40, Ninjutsu 80/); assert.ok(ctx.indexOf('Stats: ') < ctx.indexOf('Gate Break')); assert.match(ctx, /decided by STATS first/);
  assert.match(standing(all, g, [mio.id], { track: 'manga', at: 5 }), /HAPPENS IN THIS CHAPTER[^\n]*\nMio Sato: Ninjutsu 55 to 80 \(Opens the gate\)/);
  assert.ok(!/STATS/.test(sceneContext(g, { series: s, cast: [{ id: ren.id }] })), 'nobody rated, nothing said');
  assert.ok(!/Stats/.test(entityBlock(g[mio.id], g, { focus: 'visual' })));
});

test('rating fills blanks against the rest of the cast and never touches what was typed', async () => {
  // Long lists end in "14 more", so what counts is that one more thing is missing.
  const more = (g) => +audit(s, g).find((f) => f.id === `gaps:${ren.id}`).detail.match(/(\d+) more/)[1], bare = Object.fromEntries(Object.entries(graph()).filter(([, e]) => e.type !== 'param'));
  assert.equal(more(graph()) - more(bare), 1);
  reply = () => ({ characters: [{ name: 'Mio Sato', stats: { Strength: 99, Ninjutsu: 99, 'Ash Eye': 70 } }, { name: 'Ren Kuro', stats: { strength: 130, Ninjutsu: '62', 'Ash Eye': 50, Luck: 9 } }] });
  const r = await rateCast(s.id);
  assert.deepEqual([r.ok, r.failed], [2, 0]);
  const g = graph(); assert.deepEqual(g[mio.id].data.stats, { [str.id]: 40, [nin.id]: 55, [eye.id]: 70 });
  assert.deepEqual(g[ren.id].data.stats, { [str.id]: 100, [nin.id]: 62 }, 'no stat of a clan they are not in');
  assert.match(seen.at(-1).user, /Fixed by the author[^\n]*Strength 40, Ninjutsu 55/);
  assert.equal(unrated(g[ren.id], g).length, 0);
  assert.equal((await rateCast(s.id)).ok, 0, 'everybody has numbers: nothing asked');
});

test('the Stats tab drafts one character, shown who is already rated', async () => {
  const zed = mk('character', 'Zed', {});
  reply = () => ({ characters: [{ name: 'Zed', stats: { Strength: 20 } }] });
  const r = await draft(s.id, { id: zed.id, kind: 'section', section: 'stats' });
  assert.deepEqual(r.patch, { stats: { [str.id]: 20 } });
  assert.match(seen.at(-1).user, /ALREADY RATED:\nMio Sato: Strength 40, Ninjutsu 55, Ash Eye 70\nRen Kuro/);
  reply = () => ({ characters: [] });
  await assert.rejects(draft(s.id, { id: zed.id, kind: 'section', section: 'stats' }), /no usable stats/);
  assert.equal(statText(graph()[zed.id], graph()), '');
});

test('suggested stats come from the story, each once', async () => {
  mk('world', 'Aru', { powerSystem: 'People burn tide to move water.' });
  reply = () => ({ stats: [{ name: 'Tide', meaning: 'Energy held' }, { name: 'tide' }, { name: '' }, { name: 'Speed', meaning: 'Movement' }] });
  assert.deepEqual((await suggestStats(s.id)).stats.map((x) => x.name), ['Tide', 'Speed']);
  assert.match(seen.at(-1).user, /People burn tide/);
});
