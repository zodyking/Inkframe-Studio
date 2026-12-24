import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';
import { studio } from './lib/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-title-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Assets, Entities, Secrets, Series, Settings, Wipe } = await import('../server/db.mjs');
const { drawCover, drawTitle } = await import('../server/ai/titleart.mjs');
const C = await import('../shared/cover.js');
const T = await import('../shared/title.js');

let says = [], full = false, plan = null, raw = null, cover = null, asked = [];
const flat = PNG.sync.write((() => { const p = new PNG({ width: 60, height: 40 }); for (let i = 0; i < 2400; i++) p.data.set([(i * 37) % 256, (i * 91) % 256, (i * 13) % 256, 255], i * 4); return p; })());
const ai = await studio({ answer: (sys, usr) => (/logo designer/.test(sys) ? (asked.push([sys, usr]), plan) : /art director of a manga publisher/.test(sys) ? (asked.push([sys, usr]), cover) : /^Read the lettering/.test(usr) && says.length ? { text: says.shift() } : null), picture: () => (raw ? { b64_json: raw.toString('base64') } : full ? { b64_json: flat.toString('base64') } : null) });
test.after(() => ai.close());
Settings.set('providers', { openrouter: { base: ai.base } }); Secrets.set('key:openrouter', 'test');
const sid = Series.create('Salt Memory', { genre: ['Mystery'], logline: 'A girl finds a memory.' }).id, now = () => Series.get(sid);

test('the title is drawn from the name, trimmed and kept on the series', async () => {
  const r = await drawTitle(sid, { notes: 'cracked glass' });
  assert.match(ai.images.at(-1), /says exactly "Salt Memory"/); assert.match(ai.images.at(-1), /cracked glass/i); assert.match(ai.images.at(-1), /green #00FF00 background/);
  assert.equal(T.titleOf(now()), r.take.asset); const svg = Buffer.from(Assets.b64(r.take.asset), 'base64').toString(), [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/); assert.ok(w < 240 && h < 100, 'no empty room around it');
});

test('on a green background the holes in letters are taken out too, and the white line stays', () => {
  const w = 100, h = 60, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.max(Math.abs(x - 50), Math.abs(y - 30)); data.set([...(d < 6 || d > 20 ? [4, 250, 6] : d > 17 ? [255, 255, 255] : [200, 30, 30]), 255], (y * w + x) * 4); }
  const c = T.cutTitle({ width: w, height: h, data }), at = (x, y) => [...c.data.slice((y * c.width + x) * 4, (y * c.width + x) * 4 + 4)], m = c.width >> 1;
  assert.ok(c.width < 48); assert.equal(at(m, m)[3], 0, 'hole'); assert.equal(at(m + 12, m)[3], 255); assert.ok(at(m + 18, m).slice(0, 3).every((v) => v === 255), 'white line');
});

test('a misspelled title is drawn once more, and never used when it stays wrong', async () => {
  const n = ai.images.length, was = T.titleOf(now());
  says = ['Salt Memroy', 'SALT MEMORY']; const r = await drawTitle(sid); assert.equal(ai.images.length, n + 2); assert.match(ai.images.at(-1), /misspelled/); assert.equal(T.titleOf(now()), r.take.asset); assert.notEqual(r.take.asset, was);
  says = ['Salt', 'Salt Memroy']; await assert.rejects(drawTitle(sid), /misspelled twice/); assert.equal(T.titleOf(now()), r.take.asset);
  full = true; await assert.rejects(drawTitle(sid), /full picture/); full = false; assert.equal(T.titleOf(now()), r.take.asset);
});

test('a renamed series goes back to type, and back to its title with the old name', () => {
  const art = T.titleOf(now()); Series.update(sid, { name: 'Low Bell' }); assert.equal(T.titleOf(now()), undefined);
  Series.update(sid, { name: 'salt  memory' }); assert.equal(T.titleOf(now()), art);
});

test('titles can be picked and removed, and a deleted picture hands over to the next one', () => {
  const d = now().data, [a, b] = T.titleTakes(d).map((x) => x.asset); assert.ok(a && b);
  assert.equal(T.titleOf({ name: 'Salt Memory', data: { titleArt: T.pickTitle(d.titleArt, b) } }), b);
  assert.equal(T.titleOf({ name: 'Salt Memory', data: { titleArt: T.dropTitle(d.titleArt, a) } }), b);
  assert.deepEqual(T.titleTakes({ titleArt: T.dropTitle(T.dropTitle({ ...d.titleArt, notes: 'ink' }, a), b) }), []);
  Wipe.everywhere(sid, [a]); assert.equal(T.titleOf(now()), b);
});

test('a long name gets a short logo, which is what the spelling is held to', async () => {
  const id = Series.create('Unsaid Amen and the Priest Who Lost His Voice').id, last = () => ai.images.at(-1);
  plan = { title: 'Unsaid Amen', design: 'A blood red slash through the N.' }; says = ['UNSAID AMEN'];
  const r = await drawTitle(id); assert.match(last(), /says exactly "Unsaid Amen"/); assert.match(last(), /blood red slash/); assert.equal(r.take.says, 'Unsaid Amen'); assert.equal(T.titleOf(Series.get(id)), r.take.asset);
  plan = { title: 'Holy War', design: '' }; says = ['UNSAID AMEN']; await drawTitle(id); assert.match(last(), /says exactly "Unsaid Amen"/, 'words from outside the name are not used');
  says = ['LAST PRAYER']; await drawTitle(id, { words: 'Last Prayer' }); assert.match(last(), /says exactly "Last Prayer"/);
  plan = null; const s = Series.get(id); Series.update(id, { name: 'Unsaid Amen', data: { ...s.data, titleArt: T.pickTitle(s.data.titleArt, r.take.asset) } });
  assert.equal(T.titleOf(Series.get(id)), r.take.asset, 'the new name still holds what the logo says');
});

test('names are shortened by rule when no AI is there to pick', () => {
  for (const [name, logo] of [['Salt Memory', 'Salt Memory'], ['Tidebound: The Girl Who Sold Tomorrow', 'Tidebound'], ['The Tower of Endless Quiet Rain', 'Tower'], ['Night – A Very Long Subtitle Goes Here', 'Night'], ['静かな海', '静かな海']]) assert.equal(T.shortTitle(name), logo);
});

test('words and notes stay when a logo is added or removed', () => {
  const one = T.addTitle({ words: 'Amen', notes: 'ink' }, { asset: 'a', of: 'Amen', says: 'Amen' }); assert.equal(one.words, 'Amen'); assert.equal(one.notes, 'ink');
  const none = T.dropTitle(one, 'a'); assert.equal(none.words, 'Amen'); assert.equal(none.asset, undefined);
});

// Lettering-like shapes: a bright ring with a dark outline, smooth edges, clear around and inside.
const ring = (ink) => {
  const w = 240, h = 160, data = new Uint8ClampedArray(w * h * 4), cover = (d) => Math.max(0, Math.min(1, d + 0.5));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot(x - 120, y - 80), out = cover(72 - d) * cover(d - 22), inn = cover(62 - d) * cover(d - 32), c = ink(x, y); data.set([...c.map((v) => v * inn + 20 * (1 - inn)), out * 255], (y * w + x) * 4); }
  return { width: w, height: h, data };
};
test('flat lettering becomes vector shapes, shaded lettering stays a picture', () => {
  const svg = T.vectorTitle(ring(() => [240, 230, 210])); assert.match(svg, /^<svg[^>]+viewBox="0 0 240 160"/); assert.equal(svg.match(/<path/g).length, 2); assert.doesNotMatch(svg, /<image|<script/); assert.ok(svg.length < 6000, 'curves, not steps');
  assert.equal(T.vectorTitle(ring((x, y) => [250, 40 + y * 1.3, x])), null);
});

test('a picture nobody can cut is never used as a logo', async () => {
  const was = T.titleOf(now()); raw = Buffer.from('RIFF0000WEBPVP8 '); await assert.rejects(drawTitle(sid), /can't be cut out/); raw = null; assert.equal(T.titleOf(now()), was);
});

test('designers get the whole story, and nothing already on the shelf', async () => {
  const id = Series.create('Low Bell', { genre: ['Romance'], logline: 'Two bell ringers never meet.', story: '<p>She rings at dawn, he rings at dusk.</p>' }).id;
  Entities.create(id, 'item', 'The Cracked Bell', { summary: 'It only rings for the living.' }); Entities.create(id, 'location', 'Tower Isle', { summary: 'A tower with one stair.' });
  asked = []; plan = { title: 'Low Bell', design: 'Thin pen strokes hang like ropes.', idea: 'thin rope letters, one line, rose and plum' }; says = ['Low Bell', 'Low Bell', 'Salt Memory']; await drawTitle(id);
  assert.match(asked[0][1], /rings at dawn/); assert.match(asked[0][1], /only rings for the living/); assert.match(asked[0][1], /Tower Isle/); assert.match(ai.images.at(-1), /hang like ropes/); assert.doesNotMatch(ai.images.at(-1), /nicks|hooks/, 'no fixed look is added to the design');
  assert.equal(T.titleTakes(Series.get(id).data)[0].idea, plan.idea);
  await drawTitle(id); assert.match(asked[1][0], /Already used[^]*thin rope letters/, 'a redraw is a new idea');
  plan = null; await drawTitle(sid); assert.match(asked[2][0], /Already used[^]*thin rope letters/, 'so is the logo of another series');
});

test('the cover is drawn from its own idea, with the people who are in it', async () => {
  const id = Series.create('Harbor of Glass', { logline: 'A diver sells memories.' }).id, pic = Assets.add(id, { kind: 'image', mime: 'image/png', buf: flat, name: 'front' }).id;
  const add = (name, role) => Entities.create(id, 'character', name, { role, hair: `${name} hair`, views: [{ slot: 'Front', asset: pic }] }).id, lune = add('Mother Lune', 'Antagonist'); add('Iri', 'Protagonist');
  asked = []; cover = { picture: 'Lune seen from straight above, asleep in a drawer of beads.', logo: 'bottom', cast: ['Mother Lune'], idea: 'top view, a drawer of beads, ochre and ink' };
  says = ['Harbor of Glass'];
  const r = await drawCover(id, { logo: true, notes: 'rain' }), p = ai.images.at(-1);
  assert.ok(T.titleOf(Series.get(id)), 'the logo comes along'); assert.ok(r.title.asset); assert.match(asked.at(-1)[1], /title logo that will be on it/);
  assert.match(p, /drawer of beads/); assert.match(p, /bottom third of the page stays calm/); assert.match(p, /Reference image 1: Mother Lune/); assert.doesNotMatch(p, /Iri/); assert.match(p, /rain/i); assert.match(p, /No text of any kind/);
  assert.deepEqual([C.coverOf(Series.get(id)).asset, C.coverOf(Series.get(id)).logo], [r.take.asset, 'bottom']);
  asked = []; const again = await drawCover(id); assert.equal(asked.length, 1, 'the logo is kept'); assert.match(asked[0][0], /Already used[^]*drawer of beads/); assert.equal(C.coverTakes(Series.get(id).data).length, 2);
  Wipe.everywhere(id, [again.take.asset]); assert.equal(C.coverOf(Series.get(id)).asset, r.take.asset); cover = null; assert.ok(lune);
});

test('without a text model the prompt still carries the story, and a cover can be picked and dropped', () => {
  const list = [{ id: 'a', type: 'character', name: 'Iri', data: { role: 'Protagonist', hair: 'Red' } }], s = { name: 'Low Bell', data: { logline: 'Two ringers never meet.' } };
  assert.match(C.coverJob(s, list).prompt, /never meet/); assert.match(C.coverJob(s, list).prompt, /Iri/); assert.match(T.titleJob(s, { list }).prompt, /never meet/);
  const two = C.addCover(C.addCover({ notes: 'fog' }, { asset: 'x', logo: 'top' }), { asset: 'y', logo: 'bottom' }); assert.equal(two.notes, 'fog'); assert.equal(C.coverOf({ data: { coverArt: C.pickCover(two, 'x') } }).asset, 'x');
  const none = C.dropCover(C.dropCover(two, 'x'), 'y'); assert.equal(C.coverOf({ data: { coverArt: none } }), undefined); assert.equal(none.notes, 'fog');
});
