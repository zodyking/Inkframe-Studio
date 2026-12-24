import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';

const root = mkdtempSync(join(tmpdir(), 'ink-breaks-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Settings, Secrets, Audits, Wipe } = await import('../server/db.mjs');
const { auditSeries, due } = await import('../server/ai/audit.mjs');
const { settle } = await import('../server/ai/ripple.mjs');
const { flags, applyFix, goTo } = await import('../shared/audit.js');
const { impact } = await import('../shared/breaks.js');
const { withSeries } = await import('../shared/ripple.js');

let reply = () => ({ flags: [] }); const asked = [];
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'local' }] }));
    const [sys, usr] = JSON.parse(b).messages.map((m) => m.content), change = /just changed something/.test(sys);
    if (change) asked.push(usr);
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(change ? reply(usr) : { flags: [] }) }, finish_reason: 'stop' }], usage: { cost: 0.001 } }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } }); Secrets.set('key:openrouter', 'test');
Settings.set('routing', { mode: 'balanced', quick: { provider: 'openrouter', model: 'local' }, check: { provider: 'openrouter', model: 'local' } });
test.after(() => srv.close());
const ctx = { step() {} };

const graph = (sid) => Object.fromEntries(Entities.all(sid).map((e) => [e.id, e]));
const put = (id, data) => Entities.update(id, { data: { ...Entities.get(id).data, ...data } });
const look = (sid) => { const s = Series.get(sid), ents = graph(sid), state = Audits.get(sid), edits = impact(s, ents, Audits.facts(sid).of, { read: state.read, goTo }); return { edits, open: flags(s, ents, { ...state, edits }).open.filter((f) => f.change) }; };
const says = (sid) => look(sid).open.map((f) => `${f.where}: ${f.text}`).sort();
const fixAll = (sid) => { const g = withSeries(Series.get(sid), graph(sid)), next = applyFix({ ops: look(sid).open.flatMap((f) => f.fix?.ops || []) }, g); for (const id in next) id === 'series' ? Series.update(id === 'series' ? sid : id, { data: next[id] }) : Entities.update(id, { data: next[id] }); };
const beat = (id, speaker, text) => ({ id, kind: speaker ? 'line' : 'action', speaker, text });

function world(name) {
  const sid = Series.create(name).id, E = (t, n, d) => Entities.create(sid, t, n, d);
  const clan = E('faction', 'Ash Clan', { kind: 'Clan', summary: 'Fire keepers.' });
  const rin = E('character', 'Rin Sato', { gender: 'Female', role: 'Protagonist', age: '19', backstory: 'Raised by her brother Kai Mori near the lighthouse.' });
  const kai = E('character', 'Kai Mori', { gender: 'Male', role: 'Ally', age: '16', hair: 'Short black hair', occupation: 'Fisherman', affiliation: [clan.id], backstory: 'Lit the lighthouse the night their parents drowned.', abilities: [{ id: 'a1', name: 'Ember Step', description: 'Runs on fire.' }, { id: 'a2', name: 'Gale Palm', description: 'Pushes air.' }], relations: [{ id: 'r', target: rin.id, is: 'Brother' }] });
  const one = E('chapter', 'One', { number: 1, cast: [rin.id, kai.id], synopsis: 'Kai is 16 years old and sails with Rin. The Ash Clan watches.', script: { scenes: [
    { id: 's1', heading: 'Pier', summary: 'Rin waits.', beats: [beat('b1', rin.id, 'My brother is late again.'), beat('b2', '', 'Kai pushes his black hair back.'), beat('b3', kai.id, 'Ember Step!')] },
    { id: 's2', heading: 'Tower', summary: 'The keeper talks.', beats: [beat('b4', '', 'A stranger tells of the lighthouse and the drowned parents.')] }] } });
  const two = E('episode', 'Two', { number: 2, cast: [kai.id], synopsis: 'Kai the fisherman comes home.', script: { scenes: [{ id: 's3', summary: 'Harbor.', beats: [beat('b5', kai.id, 'I am back.')] }] } });
  settle(sid);
  return { sid, clan, rin, kai, one, two };
}

test('an edit is held against every chapter, episode and page, with no AI', () => {
  const { sid, clan, rin, kai, one, two } = world('W');
  assert.deepEqual(look(sid).edits, []);
  put(kai.id, { age: '21' }); assert.deepEqual(says(sid), ['Chapter 1, One, summary: Says Kai Mori is 16, now 21']);
  fixAll(sid); assert.match(Entities.get(one.id).data.synopsis, /^Kai is 21 years old/); assert.deepEqual(says(sid), []);
  put(kai.id, { hair: 'Short red hair' }); let [f] = look(sid).open;
  assert.deepEqual([f.where, f.fix.to, f.at.item], ['Chapter 1, One, scene 1', 'Kai pushes his red hair back.', 's1']);
  put(kai.id, { hair: 'Short black hair' }); assert.deepEqual(says(sid), []); // put back
  put(kai.id, { occupation: 'Smith' }); assert.equal(look(sid).open[0].fix.to, 'Kai the smith comes home.'); put(kai.id, { occupation: 'Fisherman' });
  put(kai.id, { abilities: [{ id: 'a1', name: 'Cinder Step', description: 'Runs on fire.' }, { id: 'a2', name: 'Gale Palm', description: 'Pushes air.' }] });
  assert.match(says(sid)[0], /scene 1: Ember Step is now Cinder Step/); fixAll(sid); assert.equal(Entities.get(one.id).data.script.scenes[0].beats[2].text, 'Cinder Step!'); settle(sid);
  put(kai.id, { abilities: [] }); assert.match(says(sid)[0], /Kai Mori no longer has/);
  put(kai.id, { abilities: Entities.get(kai.id).data.abilities }); settle(sid);
  Entities.update(clan.id, { name: 'Cinder Clan' }); assert.ok(says(sid).includes('Chapter 1, One, summary: Ash Clan is now Cinder Clan'));
  assert.ok(rin && two);
});

test('ties and deaths reach the lines that rely on them', () => {
  const { sid, rin, kai, two } = world('T');
  put(kai.id, { relations: [{ id: 'r', target: rin.id, is: 'Cousin' }] });
  const l = look(sid); assert.equal(l.edits.length, 1); // told once, though both records changed
  assert.deepEqual(says(sid), ["Chapter 1, One, scene 1: Kai Mori is no longer Rin Sato's brother", "Rin Sato, backstory: Kai Mori is no longer Rin Sato's brother"]);
  fixAll(sid); assert.match(Entities.get(rin.id).data.backstory, /her cousin Kai/); assert.deepEqual(says(sid), []);
  put(kai.id, { life: [{ id: 'd', event: 'Dies', unlock: { anime: 1 } }] });
  assert.ok(says(sid).includes('Episode 2, Two, scene 1: Kai Mori is here, but died in episode 1')); assert.ok(!says(sid).some((x) => /Chapter/.test(x)));
  const all = flags(Series.get(sid), graph(sid), { edits: look(sid).edits }).open; assert.ok(!all.some((f) => f.id.startsWith('after:'))); assert.ok(two);
});

test('a later awakening finds the chapters that already show the ability', () => {
  const { sid, clan, kai } = world('G'), p = Entities.create(sid, 'power', 'Ashen Eye', { kind: 'Bloodline', summary: 'Sees heat.' });
  put(clan.id, { gifts: [p.id] }); put(kai.id, { gifts: [{ id: 'g', power: p.id, unlock: { manga: 1 } }] });
  Entities.create(sid, 'chapter', 'Three', { number: 3, synopsis: 'Kai opens his Ashen Eye.' }); settle(sid); assert.deepEqual(says(sid), []);
  put(kai.id, { gifts: [{ id: 'g', power: p.id, unlock: { manga: 5 } }] });
  assert.deepEqual(says(sid), ['Chapter 3, Three, summary: Kai Mori has Ashen Eye here, but it only awakens in chapter 5']);
});

test('names that merely share a word are left alone', () => {
  const { sid, kai, rin } = world('N');
  Entities.create(sid, 'chapter', 'Three', { number: 3, synopsis: 'Rin buys 16 fish. Her black hat blows off. An old fisherman laughs.' }); settle(sid);
  put(kai.id, { age: '21', hair: 'Red hair' }); assert.ok(!says(sid).some((x) => /Three/.test(x))); assert.ok(rin);
});

test('the AI reads only what the code could not judge, once, and its flags hold the edit open', async () => {
  const { sid, kai } = world('A'); await auditSeries(sid, {}, ctx); asked.length = 0;
  put(kai.id, { age: '21', backstory: 'Grew up at sea and never saw land.' });
  const strong = look(sid).edits[0].maybe.filter((m) => m.strong).map((m) => m.p.where); assert.ok(strong.includes('Chapter 1, One, scene 2'));
  assert.ok(due(sid) > 0);
  reply = (usr) => { const p = usr.match(/(p\d+) \[Chapter 1, One, scene 2\]/)[1]; return { flags: [{ c: 'c1', p, say: 'The lighthouse night never happened', w: 3, old: 'the lighthouse', new: 'the open sea' }, { c: 'c1', p: 'p99', say: 'x' }] }; };
  const r = await auditSeries(sid, {}, ctx);
  assert.equal(asked.length, 1); assert.match(asked[0], /BEFORE Lit the lighthouse/); assert.ok(!asked[0].includes('16 years old')); // the code had that one
  assert.deepEqual(r.broke.map((x) => [x.name, x.places]), [['Kai Mori', 1]]); assert.equal(look(sid).open.length, 2);
  await auditSeries(sid, {}, ctx); assert.equal(asked.length, 1); assert.equal(due(sid), 0);
  settle(sid, { ai: true }); assert.equal(look(sid).open.length, 2);
  // Waved through, the edit is over and the record as it is now is the starting point.
  for (const f of look(sid).open) Audits.change(sid, (v) => { v.ignored[f.id] = { sig: f.sig, text: f.text, about: f.about }; });
  settle(sid, { ai: true }); assert.deepEqual(look(sid).edits, []); assert.equal(Audits.get(sid).flags.filter((f) => f.change).length, 0); assert.deepEqual(Audits.get(sid).ignored, {});
});

test('putting a place right starts nothing new, and deleting wipes what was noted', () => {
  const { sid, kai, rin } = world('Q');
  put(kai.id, { relations: [] }); put(rin.id, { backstory: 'Raised alone.' });
  settle(sid, { quiet: [`${rin.id}|backstory`] }); assert.ok(!look(sid).edits.some((c) => c.about === rin.id));
  Wipe.record(kai.id); assert.ok(!Audits.facts(sid).of[kai.id]);
  Wipe.series(sid); assert.equal(Settings.get(`facts:${sid}`), undefined);
});
