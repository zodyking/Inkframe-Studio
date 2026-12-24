import { test } from 'node:test';
import { framePrompt } from '../shared/compile.js';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-style-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Assets, Settings, Secrets } = await import('../server/db.mjs');
const { buildImageJob, drawSample, generateFor } = await import('../server/ai/media.mjs');
const { Wipe } = await import('../server/db.mjs');
const S = await import('../shared/style.js');
const { nextUp } = await import('../shared/workflow.js');

const png = PNG.sync.write(new PNG({ width: 8, height: 8 })), sent = [];
const srv = createServer((req, res) => {
  const parts = []; req.on('data', (c) => parts.push(c)); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'openai/gpt-image-2', supported_parameters: { input_references: { max: 8 } } }] }));
    sent.push(JSON.parse(Buffer.concat(parts).toString()));
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }], usage: { cost: 0.04 } }));
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
test.after(() => srv.close());
Settings.set('providers', { openrouter: { base: `http://127.0.0.1:${srv.address().port}/v1` } }); Secrets.set('key:openrouter', 'test');

const sid = Series.create('Tide', { logline: 'x', artStyle: 'Thick ink outlines', coloring: 'teal and coral', animeStyle: 'Soft cel shading' }).id;
const data = () => Series.get(sid).data, set = (p) => Series.update(sid, { data: { ...data(), ...p } });
const pic = () => Assets.add(sid, { kind: 'image', mime: 'image/png', buf: png }).id;
const hero = Entities.create(sid, 'character', 'Ren', { hair: 'Black' }).id;

test('the sample is the bundled scene redrawn in the written style, and is kept on the series', async () => {
  const r = await drawSample(sid, { slot: 'anime' });
  const b = sent.at(-1);
  assert.match(b.prompt, /Soft cel shading/); assert.match(b.prompt, /Thick ink outlines/); assert.match(b.prompt, /teal and coral/);
  assert.equal(b.input_references.length, 1); assert.match(b.input_references[0].image_url.url, /^data:image\/webp/);
  assert.equal(data().styleArt.anime.asset, r.take.asset); assert.ok(S.isCurrent(data(), 'anime'));
});

test('later pictures carry the sample, told to lend only its look', async () => {
  const sample = data().styleArt.anime.asset;
  const job = buildImageJob(sid, { id: hero, slot: 'Front' });
  assert.equal(job.refs.at(-1).asset, sample); assert.match(job.refs.at(-1).note, /Take nothing it shows/);
  await generateFor(sid, { id: hero, slot: 'Front' });
  assert.match(sent.at(-1).prompt, /Reference image 1: the art style sample/); assert.equal(sent.at(-1).input_references.length, 1);
  // With the approved design attached too, each picture is named apart.
  const back = buildImageJob(sid, { id: hero, slot: 'Back' });
  assert.equal(back.refs.length, 2); assert.equal(back.refs[1].asset, sample); assert.match(back.prompt, /The first attached image is the approved Front design/);
  const place = Entities.create(sid, 'location', 'Harbor', {}).id, power = Entities.create(sid, 'power', 'Surge', {}).id, clan = Entities.create(sid, 'faction', 'Crew', {}).id;
  for (const id of [place, power]) assert.equal(buildImageJob(sid, { id }).refs.at(-1).asset, sample);
  assert.ok(!buildImageJob(sid, { id: clan, slot: 'Emblem' }).refs.some((x) => x.style), 'emblems are flat marks');
});

test('the art style decides whether manga is in color', () => {
  const words = (d) => S.styleWords(d, 'manga').filter(Boolean).join(' | '), clean = S.PRESETS[0], bw = /black and white|screentone/i;
  assert.doesNotMatch(words({}), bw); assert.doesNotMatch(words({ artStyle: 'Soft watercolor', coloring: 'teal and peach' }), bw);
  assert.match(words({ artStyle: 'Soft watercolor', coloring: 'teal and peach' }), /full color.*teal and peach/i);
  assert.match(words({ artStyle: 'Monochrome ink wash' }), /black and white/); assert.match(words({ artStyle: 'Thick ink', mangaStyle: 'Black and white, dry brush.' }), /^Black and white, dry brush/);
  // Finishes that came with a starting point, now or in older versions, never asked for ink.
  for (const p of S.PRESETS) for (const mangaStyle of [p.bw, p.mangaStyle]) { const d = { ...S.presetFields(p), mangaStyle }; assert.equal(S.mangaMono(d), false, p.id); assert.doesNotMatch(words(d), bw); assert.equal(S.presetOf(d), p); assert.equal(words({ ...d, mangaInk: 'bw' }), `${p.bw} | ${p.artStyle}`); }
  assert.equal(S.mangaMono({ artStyle: 'Monochrome', mangaInk: 'color' }), false);
  assert.equal(S.mangaFinish({ mangaStyle: 'Black and white, dry brush, coarse screentones.', mangaInk: 'color' }), 'Dry brush.');
  assert.equal(S.mangaMono({ mangaStyle: 'Full color with light screentones' }), false);
  const f = { cast: [], action: 'Waves' }, prompt = (data) => framePrompt({}, { series: { data }, frame: f });
  assert.doesNotMatch(prompt(S.presetFields(clean)), bw); assert.match(prompt({ ...S.presetFields(clean), mangaInk: 'bw' }), /Black and white/);
});

test('black and white panels use the manga sample, or only the linework of the anime one', () => {
  set({ mangaInk: 'bw' });
  const ch = Entities.create(sid, 'chapter', 'One', { pages: [{ panels: [{ id: 'p', action: 'Waves', cast: [] }] }] }).id;
  const last = () => buildImageJob(sid, { id: ch, frame: 'p0.f0' }).refs.at(-1);
  assert.match(last().note, /another medium.*black and white/);
  const ink = pic(); set({ styleArt: S.addTake(data().styleArt, 'manga', { asset: ink, of: S.styleSig(data(), 'manga') }) });
  assert.equal(last().asset, ink); assert.match(last().note, /Match exactly/);
  const e = Entities.get(ch); Entities.update(ch, { data: { ...e.data, format: 'webtoon' } });
  assert.equal(last().asset, data().styleArt.anime.asset);
});

test('a sample drawn from older words is left out until redrawn or kept', () => {
  set({ coloring: 'grey and rust' });
  assert.deepEqual(S.staleSlots(data()), ['anime'], 'black and white manga does not depend on the colors');
  assert.ok(nextUp(Series.get(sid), {}).some((x) => x.label === 'Update the style sample'));
  assert.match(buildImageJob(sid, { id: hero, slot: 'Front' }).refs.at(-1).note, /another medium/);
  set({ styleArt: S.chooseTake(data(), 'anime', data().styleArt.anime.asset) });
  assert.match(buildImageJob(sid, { id: hero, slot: 'Front' }).refs.at(-1).note, /Match exactly/);
  set({ styleArt: { ...data().styleArt, off: true } });
  assert.equal(buildImageJob(sid, { id: hero, slot: 'Front' }).refs.some((x) => x.style), false);
});

test('takes: newest first, capped, and removing the one in use falls back to the next', () => {
  let art; for (let i = 0; i < 12; i++) art = S.addTake(art, 'anime', { asset: `a${i}`, of: 'w' });
  assert.equal(art.anime.takes.length, 8); assert.equal(art.anime.asset, 'a11');
  assert.equal(S.dropTake(art, 'anime', 'a11').anime.asset, 'a10');
  assert.equal(S.dropTake(S.addTake({}, 'anime', { asset: 'x', of: 'w' }), 'anime', 'x').anime, undefined);
});

test('a starting point is recognised until its words are edited', () => {
  for (const p of S.PRESETS) { const d = S.presetFields(p); assert.equal(S.presetOf(d), p); assert.equal(S.presetOf({ ...d, artStyle: 'mine' }), undefined); }
});

test('deleting the sample on the Media page hands over to the next one', () => {
  const a = pic(), b = pic(), of = S.styleSig(data(), 'anime');
  set({ styleArt: S.addTake(S.addTake({}, 'anime', { asset: a, of }), 'anime', { asset: b, of }) });
  Wipe.everywhere(sid, [b]);
  assert.equal(S.styleRef(data(), 'anime').asset, a); assert.equal(S.takesOf(data(), 'anime').length, 1);
  Wipe.everywhere(sid, [a]);
  assert.equal(S.sampleOf(data(), 'anime'), null); assert.equal(S.styleRef(data(), 'anime'), null);
});
