import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-audit-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets, Audits, Wipe } = await import('../server/db.mjs');
const { auditSeries, due } = await import('../server/ai/audit.mjs');
const { flags, applyFix, isChore, plainKind, isGear } = await import('../shared/audit.js');

let reply = () => ({ flags: [] }), fail = false; const asked = [];
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content), plot = /continuity editor/.test(sys);
    asked.push({ plot, usr });
    if (fail) { res.statusCode = 500; return res.end('{"error":{"message":"overloaded"}}'); }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(reply(plot, usr)) }, finish_reason: 'stop' }], usage: { cost: 0.001 } }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } }); Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', quick: { provider: 'openrouter', model: 'local' }, check: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());
const ctx = { step() {} };
const graph = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const see = (sid) => flags(Series.get(sid), graph(sid), Audits.get(sid));
const has = (sid, id) => see(sid).open.find((f) => f.id.startsWith(id));
const put = (id, data) => Entities.update(id, { data: { ...Entities.get(id).data, ...data } });

test('everyday names are told from powers and weapons', () => {
  for (const n of ['Cooking', 'Basic Cooking', 'Running errands', 'Washing the dishes']) assert.ok(isChore(n), n);
  for (const n of ['Water Walking', 'Breaker Draw', 'Fire Dancing', 'Sword Dancing', 'Skill', '']) assert.ok(!isChore(n), n);
  assert.equal(plainKind('Old photo'), 'Document'); assert.equal(plainKind('Lunch'), 'Consumable'); assert.equal(plainKind('Red scarf'), ''); assert.equal(plainKind('Map of Storms'), '');
  assert.ok(isGear({ data: { kind: 'Weapon' } }) && isGear({ data: {} }) && !isGear({ data: { kind: 'Document' } }));
});

test('rules flag misfiled, unfinished and contradicting records, and fixes only change what they say', () => {
  const sid = Series.create('R').id, E = (t, n, d) => Entities.create(sid, t, n, d);
  const clan = E('faction', 'Ash Clan', { kind: 'Clan' }); E('faction', 'The Ash', { kind: 'Clan' });
  const mum = E('character', 'Rin', { age: '20', role: 'Protagonist', abilities: [{ id: 'x1', name: 'Cooking', description: 'Makes rice.' }, { id: 'x2', name: 'Ember Step', description: 'Fire.' }], trivia: [{ id: 't', fact: 'Tall' }] });
  const kid = E('character', 'Bo', { age: '14', role: 'Background', origin: 'aaaaaaaaaaaaaaaa' });
  put(mum.id, { relations: [{ id: 'r', target: kid.id, is: 'Mother' }] });
  const box = E('item', 'Lunch', { kind: 'Weapon', owner: mum.id });
  assert.ok(has(sid, `age:${mum.id}`)); assert.ok(has(sid, 'same:')); assert.ok(has(sid, `lost:${kid.id}:origin`));
  assert.match(has(sid, `gaps:${clan.id}`).detail, /summary/);
  const g = graph(sid), a = has(sid, `ability:${mum.id}:x1`), next = applyFix(a.fix, g)[mum.id];
  assert.deepEqual([next.abilities.map((x) => x.name), next.trivia.map((x) => x.fact)], [['Ember Step'], ['Tall', 'Cooking: Makes rice.']]);
  assert.equal(g[mum.id].data.abilities.length, 2);
  assert.equal(applyFix(has(sid, `kind:${box.id}`).fix, g)[box.id].kind, 'Consumable');
  // Waved through until the entry itself changes.
  Audits.change(sid, (v) => { v.ignored[a.id] = { sig: a.sig, text: a.text, about: a.about }; });
  assert.ok(!has(sid, a.id)); put(mum.id, { gender: 'Female' }); assert.ok(!has(sid, a.id));
  put(mum.id, { abilities: [{ id: 'x1', name: 'Cooking', description: 'Now for ten.' }] }); assert.ok(has(sid, a.id));
});

test('holes in the numbering and the telling show up', () => {
  const sid = Series.create('U').id, E = (n, d) => Entities.create(sid, 'chapter', `Chapter ${n}`, { number: n, ...d });
  const c = Entities.create(sid, 'character', 'Kai', { role: 'Protagonist', entrance: { manga: 4 } });
  E(1, { synopsis: 'It starts.' }); const two = E(2); E(4, { synopsis: 'It ends.', cast: ['bbbbbbbbbbbbbbbb'] }); E(4, {});
  assert.match(has(sid, 'hole:chapter').text, /Chapter 3 is missing/); assert.ok(has(sid, `untold:${two.id}`)); assert.ok(has(sid, 'number:chapter:4')); assert.ok(has(sid, 'ghost:'));
  put(two.id, { synopsis: 'Kai runs.', cast: [c.id] });
  const f = has(sid, `early:${c.id}`); assert.equal(f.group, 'plot');
  assert.deepEqual(applyFix(f.fix, graph(sid))[c.id].entrance, { manga: 2 });
});

test('deaths and entrances are held against the story', () => {
  const sid = Series.create('L').id, E = (t, n, d) => Entities.create(sid, t, n, d);
  const mara = E('character', 'Mara', { role: 'Ally', status: 'Alive', life: [{ id: 'd', event: 'Dies', unlock: { manga: 2 } }] }), old = E('character', 'Old Tam', { status: 'Deceased' }), kai = E('character', 'Kai', { entrance: { manga: 1 } });
  E('faction', 'Ember Guild', { status: 'Active', leader: mara.id });
  E('chapter', 'One', { number: 1, cast: [mara.id] }); E('chapter', 'Two', { number: 2, cast: [mara.id, kai.id] }); assert.ok(!has(sid, 'after:')); // the chapter they die in is fine
  assert.ok(has(sid, `late:${kai.id}`)); assert.ok(has(sid, 'head:')); assert.ok(!has(sid, `when:${old.id}`));
  E('chapter', 'Three', { number: 3, cast: [mara.id, old.id] });
  assert.match(has(sid, `after:${mara.id}:manga`).detail, /Dies in chapter 2, back in chapter 3/); assert.ok(has(sid, `when:${old.id}`));
  put(mara.id, { life: [{ id: 'd', event: 'Dies', unlock: { manga: 2 } }, { id: 'r', event: 'Revived', unlock: { manga: 3 } }, { id: 'x', event: 'Other' }] });
  assert.ok(!has(sid, 'after:')); assert.ok(!has(sid, 'head:')); assert.ok(has(sid, `undated:${mara.id}`));
});

test('the AI reads only what changed, and its flags go once the record is put right', async () => {
  const sid = Series.create('A').id, E = (t, n, d) => Entities.create(sid, t, n, d); asked.length = 0;
  const a = E('character', 'Aki', { role: 'Protagonist', age: '16', occupation: 'Black hair', summary: 'Sixty years old.', abilities: [{ id: 'p1', name: 'Tidy Room', description: 'Keeps it neat.' }] });
  const i = E('item', 'Grandmother\'s ladle', { kind: 'Weapon', summary: 'For soup.' }), b = E('character', 'Ben', { role: 'Ally', age: '30', summary: 'A smith.' });
  E('character', 'Blank', {}); // nothing to read
  const n = (usr, name) => +usr.match(new RegExp(`#(\\d+) ${name}`))[1];
  reply = (plot, usr) => ({ flags: [{ r: n(usr, 'Aki'), k: 'chore', a: 'a1', say: 'Tidying is housework' }, { r: n(usr, 'Aki'), k: 'field', f: ['occupation'], say: 'Aki has a hair color as occupation' }, { r: n(usr, 'Aki'), k: 'conflict', f: ['age', 'summary'], say: 'Aki is 16 and sixty' },
    { r: n(usr, 'Grandmother'), k: 'kind', to: 'tool', say: 'A ladle is for soup' }, { r: 99, k: 'chore', a: 'a1' }, { r: n(usr, 'Ben'), k: 'kind', to: 'Nonsense' }, { r: n(usr, 'Ben'), k: 'conflict', f: ['madeUp'], say: 'x' }] });
  assert.equal(due(sid), 3);
  const r = await auditSeries(sid, {}, ctx);
  assert.deepEqual([r.read, r.failed, asked.length, due(sid)], [3, 0, 1, 0]);
  assert.equal(Audits.get(sid).flags.length, 4); assert.ok(!asked[0].usr.includes('Blank'));
  assert.ok(has(sid, `ability:${a.id}:p1`)); assert.equal(has(sid, `kind:${i.id}`).fix.ops[0].v, 'Tool');
  await auditSeries(sid, {}, ctx); assert.equal(asked.length, 1); // nothing changed, nothing asked
  put(a.id, { occupation: 'Student' }); assert.ok(!has(sid, 'field:')); assert.ok(has(sid, 'conflict:'));
  put(i.id, { kind: 'Tool' }); assert.ok(!has(sid, `kind:${i.id}`));
  put(b.id, { views: [{ slot: 'Front', asset: 'x' }] }); assert.equal(due(sid), 2); // a new picture is not a change to read
  reply = () => ({ flags: [] }); await auditSeries(sid, {}, ctx);
  assert.ok(!asked[1].usr.split('ALSO')[0].includes('Ben')); assert.equal(Audits.get(sid).flags.length, 0);
});

test('a failed check leaves its records due', async () => {
  const sid = Series.create('F').id; Entities.create(sid, 'character', 'Aki', { role: 'Ally', age: '16' });
  fail = true; await assert.rejects(auditSeries(sid, {}, ctx)); fail = false;
  assert.equal(due(sid), 1);
});

test('plot holes stay while they hold, and dismissed ones are not raised again', async () => {
  const sid = Series.create('P').id, E = (n, s) => Entities.create(sid, 'chapter', `Chapter ${n}`, { number: n, synopsis: s });
  const one = E(1, 'Mara dies.'); E(2, 'Mara waves.'); asked.length = 0;
  reply = (plot) => (plot ? { keep: [], flags: [{ at: ['M2', 'M1'], who: ['Mara'], say: 'Mara waves after dying', why: 'She died in chapter 1.', w: 3 }, { at: ['M9'], say: 'nowhere' }] } : { flags: [] });
  await auditSeries(sid, {}, ctx); const [f] = Audits.get(sid).flags; assert.equal(Audits.get(sid).flags.length, 1);
  reply = () => ({ keep: ['p1'], flags: [] }); put(one.id, { synopsis: 'Mara dies at sea.' }); await auditSeries(sid, {}, ctx);
  assert.match(asked.at(-1).usr, /STILL OPEN\np1 Mara waves/); assert.equal(Audits.get(sid).flags[0].id, f.id);
  Audits.change(sid, (v) => { v.ignored[f.id] = { sig: '', text: f.text, about: f.about }; }); assert.ok(!has(sid, f.id));
  put(one.id, { synopsis: 'Mara dies.' }); reply = () => ({ keep: [], flags: [] }); await auditSeries(sid, {}, ctx);
  assert.match(asked.at(-1).usr, /DISMISSED\nMara waves/); assert.equal(Audits.get(sid).flags.length, 0);
});

test('deleting a record or a series takes what the checker noted with it', async () => {
  const sid = Series.create('D').id, a = Entities.create(sid, 'character', 'Secret Name', { role: 'Ally', age: '3' });
  reply = () => ({ flags: [{ r: 1, k: 'conflict', f: ['age', 'role'], say: 'Secret Name is three' }] });
  await auditSeries(sid, {}, ctx); assert.match(JSON.stringify(Audits.get(sid)), /Secret Name/);
  Wipe.record(a.id); assert.doesNotMatch(JSON.stringify(Audits.get(sid)), /Secret Name/);
  Wipe.series(sid); assert.equal(Settings.get(`audit:${sid}`), undefined);
});
