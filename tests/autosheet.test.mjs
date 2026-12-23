import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-sheet-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Assets, Settings, Secrets } = await import('../server/db.mjs');
const { writeProfile } = await import('../server/ai/profile.mjs');
const { writeCast } = await import('../server/ai/cast.mjs');
const { drawSheet } = await import('../server/ai/sheets.mjs');
const { SHEET_ORDER } = await import('../shared/charprompt.js');

// Six dark figures on white, each a little wider than the last.
const picture = (figures = 6) => {
  const p = new PNG({ width: 600, height: 200 }); p.data.fill(255);
  for (let f = 0; f < figures; f++) for (let y = 20; y < 180; y++) for (let x = f * 100 + 20; x < f * 100 + 40 + f * 5; x++) p.data.set([30, 30, 60, 255], (y * 600 + x) * 4);
  return PNG.sync.write(p);
};
let reply = picture(), noLook = false; const drawn = [];
const srv = createServer((req, res) => {
  const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => {
    const body = Buffer.concat(parts).toString();
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: req.url.includes('/images/') ? 'openai/gpt-image-2' : 'local' }] }));
    if (req.url.endsWith('/images')) {
      drawn.push(body);
      if (!reply) { res.statusCode = 400; return res.end('{"error":{"message":"out of credit"}}'); }
      return res.end(JSON.stringify({ data: [{ b64_json: reply.toString('base64') }] }));
    }
    const [sys, usr] = JSON.parse(body).messages.map((m) => m.content);
    const look = noLook ? {} : { build: 'Slim', hair: 'Black bob', eyes: 'Grey', outfits: [{ name: 'Harbor coat', description: 'Long blue coat.' }] };
    const all = { name: 'Lily', role: 'Ally', gender: 'Female', age: '15', summary: 'A diver.', traits: ['Bold'], goals: 'Go home', speech: 'Fast', backstory: 'Born at sea.', voiceDesc: 'Bright', forms: [{ name: 'Deep Form' }], gear: [{ name: 'Knife', kind: 'Weapon' }], ...look };
    const names = [...usr.matchAll(/^- (.+?):/gm)].map((m) => m[1]);
    const out = /^You cast/.test(sys) ? { characters: ['Ada', 'Bix', 'Cog', 'Dov', 'Eli'].map((name) => ({ name, concept: 'A guard.' })) } : /^You write characters/.test(sys) ? { characters: names.map((name) => ({ ...all, name })) } : all;
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) }, finish_reason: 'stop' }], usage: {} }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
Settings.set('providers', { openrouter: { base: `${base}/v1` } }); Secrets.set('key:openrouter', 'test');
const text = { mode: 'balanced', write: { provider: 'openrouter', model: 'local' } };
// ChatGPT sign-in can't draw, so a series that leaves art to it has no image service.
Settings.set('routing', { ...text, imageChar: { provider: 'chatgpt' } });
test.after(() => srv.close());
const sid = Series.create('T').id;
const ctx = { step() {} };
const views = (id) => Entities.get(id).data.views || [];
const make = (data = {}) => Entities.create(sid, 'character', 'Lily', data).id;

test('without an image service the text is still written and the prompt is offered', async () => {
  const id = make(), r = await writeProfile(sid, { id, sheet: true }, ctx);
  assert.equal(r.failed, 0); assert.equal(r.copy, true); assert.equal(views(id).length, 0); assert.equal(Entities.get(id).data.hair, 'Black bob');
});

test('a new character is drawn from its written look and split into six trimmed views', async () => {
  Settings.set('routing', { ...text, imageChar: { provider: 'openrouter', model: 'openai/gpt-image-2' } });
  const id = make(), steps = [];
  const r = await writeProfile(sid, { id, sheet: true }, { step: (s) => steps.push(s) });
  assert.deepEqual([r.failed, r.uncut, r.copy], [0, [], false]);
  assert.equal(drawn.length, 1); assert.ok(drawn[0].includes('Black bob') && drawn[0].includes('Harbor coat'));
  assert.deepEqual(views(id).map((v) => v.slot).sort(), ['Sheet', ...SHEET_ORDER].sort());
  const sizes = SHEET_ORDER.map((s) => PNG.sync.read(Assets.bytes(views(id).find((v) => v.slot === s).asset)));
  sizes.forEach((p, i) => { assert.ok(p.width < 70 && p.height < 185); assert.equal(p.data[3], 0); if (i) assert.ok(p.width > sizes[i - 1].width); });
  assert.equal(steps.findLast((s) => s.done).done, steps[0].total);
});

test('filling blanks never draws, and a missing look is never drawn', async () => {
  drawn.length = 0;
  await writeProfile(sid, { id: make() }, ctx);
  noLook = true; const none = await writeProfile(sid, { id: make(), sheet: true }, ctx); noLook = false;
  assert.match(Object.values(none.problems)[0], /appearance was not written/);
  const art = make({ views: [{ slot: 'Front', asset: 'mine' }] }); await writeProfile(sid, { id: art, sheet: true }, ctx);
  assert.equal(drawn.length, 0); assert.deepEqual(views(art).map((v) => v.asset), ['mine']);
});

test('a failed drawing keeps the text, and a sheet that cannot be split is kept whole with the reason', async () => {
  reply = null;
  const a = make(), r = await writeProfile(sid, { id: a, sheet: true }, ctx);
  assert.equal(r.failed, 1); assert.match(r.error, /Character sheet: .*out of credit/); assert.equal(Entities.get(a).data.backstory, 'Born at sea.');
  reply = picture(0);
  const b = make(), s = await writeProfile(sid, { id: b, sheet: true }, ctx);
  assert.deepEqual(views(b).map((v) => v.slot), ['Sheet']); assert.match(s.problems[b], /no clear views/);
  reply = Buffer.from('RIFFxxxxWEBP'); const c = make(), u = await writeProfile(sid, { id: c, sheet: true }, ctx); assert.equal(u.uncut[0].id, c);
  reply = picture(5); const d = make(), f = await writeProfile(sid, { id: d, sheet: true }, ctx);
  assert.deepEqual(views(d).map((v) => v.slot), ['Sheet', 'Front']); assert.match(f.problems[d], /5 clear views instead of 6/);
  reply = picture();
});

test('redoing a sheet replaces the views cut from the old one, unless the new one is incomplete', async () => {
  reply = picture(5); const id = make(); await drawSheet(sid, { id }); const first = views(id).find((v) => v.slot === 'Front').asset;
  reply = picture(); assert.equal((await drawSheet(sid, { id })).split, true);
  const full = views(id).filter((v) => v.slot !== 'Sheet'); assert.equal(full.length, 6); assert.notEqual(full.find((v) => v.slot === 'Front').asset, first);
  reply = picture(5); assert.match((await drawSheet(sid, { id })).why, /5 clear views/); reply = picture();
  assert.deepEqual(views(id).filter((v) => v.slot !== 'Sheet'), full);
});

test('a new sheet does not replace views already there', async () => {
  const id = make({ views: [{ slot: 'Front', asset: 'mine' }] }), r = await drawSheet(sid, { id });
  assert.equal(r.split, false); assert.deepEqual(views(id).map((v) => v.slot), ['Front', 'Sheet']);
});

test('several characters are drawn only when asked, and drawing stops when the service is down', async () => {
  drawn.length = 0;
  const none = await writeCast(sid, { prompt: 'guards', count: 5 }, ctx);
  assert.equal(none.sheets, undefined); assert.equal(drawn.length, 0);
  Entities.byType(sid, 'character').forEach((c) => Entities.remove(c.id));
  const all = await writeCast(sid, { prompt: 'guards', count: 5, sheets: true }, ctx);
  assert.deepEqual([all.ok, all.sheets.ok, all.sheets.failed, drawn.length], [5, 5, 0, 5]);
  assert.ok(Entities.byType(sid, 'character').every((c) => c.data.views.length === 7));
  Entities.byType(sid, 'character').forEach((c) => Entities.remove(c.id)); reply = null; drawn.length = 0;
  const down = await writeCast(sid, { prompt: 'guards', count: 5, sheets: true }, ctx);
  assert.deepEqual([down.ok, down.sheets.failed], [5, 5]); assert.match(down.sheets.error, /out of credit/);
});
