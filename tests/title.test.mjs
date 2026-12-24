import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';
import { studio } from './lib/studio.mjs';

const root = mkdtempSync(join(tmpdir(), 'ink-title-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Assets, Secrets, Series, Settings, Wipe } = await import('../server/db.mjs');
const { drawTitle } = await import('../server/ai/titleart.mjs');
const T = await import('../shared/title.js');

let says = [], full = false;
const flat = PNG.sync.write((() => { const p = new PNG({ width: 60, height: 40 }); for (let i = 0; i < 2400; i++) p.data.set([(i * 37) % 256, (i * 91) % 256, (i * 13) % 256, 255], i * 4); return p; })());
const ai = await studio({ answer: (sys, usr) => (/^Read the lettering/.test(usr) && says.length ? { text: says.shift() } : null), picture: () => (full ? { b64_json: flat.toString('base64') } : null) });
test.after(() => ai.close());
Settings.set('providers', { openrouter: { base: ai.base } }); Secrets.set('key:openrouter', 'test');
const sid = Series.create('Salt Memory', { genre: ['Mystery'], logline: 'A girl finds a memory.' }).id, now = () => Series.get(sid);

test('the title is drawn from the name, trimmed and kept on the series', async () => {
  const r = await drawTitle(sid, { notes: 'cracked glass' });
  assert.match(ai.images.at(-1), /says exactly "Salt Memory"/); assert.match(ai.images.at(-1), /cracked glass/i); assert.match(ai.images.at(-1), /green #00FF00 background/);
  assert.equal(T.titleOf(now()), r.take.asset); const pic = PNG.sync.read(Buffer.from(Assets.b64(r.take.asset), 'base64')); assert.ok(pic.width < 240 && pic.height < 100, 'no empty room around it');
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
