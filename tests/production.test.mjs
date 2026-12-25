import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeVoicebox } from './fake-voicebox.mjs';
import { writeWav } from '../shared/wave.js';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const root = mkdtempSync(join(tmpdir(), 'ink-prod-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_VOICEBOX = 'http://vb';
const { Series, Entities, Assets, Secrets, Settings, Usage } = await import('../server/db.mjs');
const { cutGrid } = await import('../server/ai/grid.mjs');
const { estimate, spentOn } = await import('../server/ai/costs.mjs');
const director = await import('../server/ai/director.mjs');
const { planJobs } = await import('../shared/director.js');
const B = await import('../shared/budget.js');
const S = await import('../shared/shots.js');

const COLORS = [[200, 30, 30], [30, 160, 40], [40, 60, 200], [210, 180, 30]];
// A 2x2 sheet with textured cells; gutters sit a little off center.
function sheet({ gap = 12, dx = 7, dy = -5, w = 688, h = 384 } = {}) {
  const png = new PNG({ width: w, height: h });
  const cx = w / 2 + dx, cy = h / 2 + dy;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const g = Math.abs(x - cx) < gap / 2 || Math.abs(y - cy) < gap / 2;
    const c = COLORS[(y > cy ? 2 : 0) + (x > cx ? 1 : 0)], t = (x * 7 + y * 13) % 24;
    png.data.set(g ? [255, 255, 255, 255] : [...c.map((v) => v + t), 255], (y * w + x) * 4);
  }
  return png;
}
const px = (buf, fx, fy) => { const p = PNG.sync.read(buf), i = (Math.floor(p.height * fy) * p.width + Math.floor(p.width * fx)) * 4; return [...p.data.subarray(i, i + 3)]; };
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 40);

test('a grid is cut at its real gutters, from PNG or JPEG, with or without a gutter', () => {
  const png = sheet(), jpg = jpeg.encode({ data: png.data, width: png.width, height: png.height }, 95).data;
  for (const file of [{ buf: PNG.sync.write(png), mime: 'image/png' }, { buf: jpg, mime: 'image/jpeg' }, { buf: PNG.sync.write(sheet({ gap: 0, dx: 0, dy: 0 })), mime: 'image/png' }]) {
    const cells = cutGrid(file, '16:9');
    assert.equal(cells.length, 4);
    cells.forEach((c, i) => { for (const [x, y] of [[0.01, 0.01], [0.99, 0.99], [0.5, 0.5]]) assert.ok(near(px(c, x, y), COLORS[i]), `cell ${i}`); const p = PNG.sync.read(c); assert.ok(Math.abs(p.width / p.height - 16 / 9) < 0.02); });
  }
});

test('one picture instead of a grid is refused', () => {
  const p = new PNG({ width: 400, height: 225 });
  for (let i = 0; i < p.data.length; i += 4) p.data.set([(i / 4) % 90, 80, 120, 255], i);
  assert.throws(() => cutGrid({ buf: PNG.sync.write(p), mime: 'image/png' }), (e) => e.code === 'grid');
});

test('catalog prices are read by resolution and sound', () => {
  const skus = { duration_seconds_with_audio: '0.40', duration_seconds_without_audio: '0.20', duration_seconds_with_audio_4k: '0.60' };
  assert.equal(B.skuRate(skus, { res: '720p', sound: true }), 0.4);
  assert.equal(B.skuRate(skus, { res: '720p', sound: false }), 0.2);
  assert.equal(B.skuRate({ duration_seconds_480p: '0.05', duration_seconds_1080p: '0.2' }, { res: '1080p' }), 0.2);
  assert.ok(Math.abs(B.skuRate({ video_tokens: '0.0000035' }, { res: '720p' }) - 0.0756) < 1e-6);
  assert.equal(B.skuRate({ generate: '0.50' }), null);
  assert.equal(B.videoPrice({ id: 'google/veo-3.1-lite' }, { res: '720p', sound: false }), 0.03);
  assert.equal(B.videoPrice({ id: 'who/knows' }), null);
});

test('clips are bought at the shortest length and nearest size on sale', () => {
  assert.equal(B.pickSeconds(2.5, [4, 6, 8]), 4);
  assert.equal(B.pickSeconds(6.5, [4, 6, 8]), 8);
  assert.equal(B.pickSeconds(20, [4, 6, 8]), 8);
  assert.equal(B.pickRes('720p', ['480p', '1080p']), '480p');
  assert.equal(B.pickRes('720p', ['1080p']), '1080p');
});

test('real catalog entries: quality grades, sound-only prices, 768p and models that cannot animate a still', () => {
  assert.equal(B.skuRate({ cents_per_second_output_low_720p: '10', cents_per_second_output_high_720p: '12', cents_per_second_reference_high_720p: '13' }, { res: '720p' }), 0.12);
  assert.equal(B.skuRate({ duration_seconds_with_audio: '0.104256', duration_seconds_with_audio_720p: '0.069504' }, { res: '720p', sound: false }), 0.069504);
  assert.equal(B.pickRes('720p', ['768p', '480p']), '768p');
  const list = [{ id: 'bytedance/seedance-9.0-mini', frames: null, created: 9 }, { id: 'bytedance/seedance-8.0-mini', frames: [], created: 8 }, { id: 'bytedance/seedance-2.0-mini', frames: ['first_frame'], created: 1 }];
  assert.equal(B.pickClipModel('standard', list).id, 'bytedance/seedance-2.0-mini');
});

test('manga panels with lines are drawn alone; wordless ones can share a drawing', () => {
  const panels = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, aspect: '3:2', dialogue: i === 1 || i === 4 ? [{ text: 'Go!' }] : [] }));
  const e = { type: 'chapter', data: { pages: [{ layout: '6', panels }] } };
  const groups = S.gridGroups(e, panels.map((_, i) => `p0.f${i}`), (x) => x.f.aspect);
  assert.deepEqual(groups.map((g) => g.join()).sort(), ['p0.f0,p0.f2,p0.f3,p0.f5', 'p0.f1', 'p0.f4']);
});

test('grids stay inside a scene and leave pairs alone', () => {
  const shots = (n, k) => Array.from({ length: n }, (_, i) => ({ id: `${k}${i}` }));
  const e = { type: 'episode', data: { scenes: [{ shots: shots(7, 'a') }, { shots: shots(2, 'b') }] } };
  const paths = [0, 1, 2, 3, 4, 5, 6].map((i) => `s0.f${i}`).concat('s1.f0', 's1.f1');
  assert.deepEqual(S.gridGroups(e, paths, () => '16:9').map((g) => g.length), [4, 3, 1, 1]);
});

test('clip prompts describe motion, not the drawing', () => {
  const g = { c: { id: 'c', name: 'Nami' } };
  const p = S.motionPrompt(g, { frame: { action: 'She turns', move: 'Push in', dialogue: [{ speaker: 'c', text: 'Go' }] }, sound: true });
  assert.match(p, /She turns/); assert.match(p, /push in/); assert.match(p, /Nami talks/); assert.match(p, /No music/);
});

// ---------- A whole episode against a stand-in OpenRouter ----------
const calls = { image: [], video: [], speech: [], music: [], text: [], sfx: [] };
let gridOk = true, tooBig = false;
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
// Voicebox, standing in.
const wavOf = () => new Response(writeWav({ rate: 24000, data: new Float32Array(2400) }), { headers: { 'content-type': 'audio/wav' } });
const voicebox = fakeVoicebox(calls.speech, wavOf);
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
  if (u.endsWith('/images/models')) return json({ data: [{ id: 'google/gemini-3.1-flash-image', name: 'Flash Image', supported_parameters: { aspect_ratio: { values: ['16:9', '2:3'] }, resolution: { values: ['1K', '2K'] }, input_references: { max: 14 } } }] });
  if (u.endsWith('/videos/models')) return json({ data: [
    { id: 'bytedance/seedance-2.0-mini', name: 'Seedance Mini', supported_durations: [4, 5, 6, 8, 10, 12, 15], supported_resolutions: ['480p', '720p'], supported_frame_images: ['first_frame', 'last_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'] },
    { id: 'google/veo-3.1-lite', name: 'Veo Lite', supported_durations: [4, 6, 8], supported_resolutions: ['720p', '1080p'], supported_frame_images: ['first_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'] }] });
  if (u.includes('output_modalities=speech')) return json({ data: [{ id: 'google/gemini-3.8-flash-tts', name: 'TTS', architecture: { output_modalities: ['speech'] }, supported_voices: [] }, { id: 'bytedance-seed/seed-audio-1-5', name: 'Seed Audio', architecture: { output_modalities: ['speech'] }, supported_voices: ['Tim'] }] });
  if (u.includes('output_modalities=audio')) return json({ data: [{ id: 'google/lyria-4', name: 'Lyria 4', architecture: { output_modalities: ['audio'] } }, { id: 'openai/gpt-audio', name: 'x' }] });
  if (u.endsWith('/images')) {
    calls.image.push(body);
    const two = body.resolution === '2K';
    const buf = PNG.sync.write(two && gridOk ? sheet({ w: 344, h: 192 }) : new PNG({ width: 32, height: 18 }));
    return json({ data: [{ b64_json: buf.toString('base64'), media_type: 'image/png' }], usage: { cost: two ? 0.1 : 0.067 } });
  }
  if (u.endsWith('/videos')) { calls.video.push(body); return json({ id: 'v', polling_url: 'https://x/poll' }); }
  if (u === 'https://x/poll') return json({ status: 'completed', urls: ['https://x/clip.mp4'], usage: { cost: 0.3 } });
  if (u.endsWith('.mp4')) return new Response(Buffer.from('mp4'), { headers: { 'content-type': 'video/mp4' } });
  if (u.startsWith('http://vb/')) return voicebox(u.slice(9), body, opt.method);
  if (u.endsWith('/audio/speech')) { if (/seed-audio/.test(body.model)) { calls.sfx.push(body); return new Response('ID3thud', { headers: { 'content-type': 'audio/mpeg' } }); } return json({}, 404); }
  if (u.endsWith('/chat/completions') && !body.modalities) { calls.text.push(body); return json({ choices: [{ message: { content: '{"voices":[{"name":"Nami","voicePitch":"Low","voiceAccent":"Kansai","voiceDesc":"Low, dry alto"}]}' } }] }); }
  if (u.endsWith('/chat/completions')) { calls.music.push(body); return new Response(`data: {"choices":[{"delta":{"audio":{"data":"${Buffer.from('ID3music').toString('base64')}"}}}]}\n\ndata: {"choices":[],"usage":{"cost":0.1}}\n\ndata: [DONE]\n`); }
  return json({}, 404);
};
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => realTimeout(fn, ms === 5000 ? 0 : ms, ...a);

function episode(sid, n = 8, extra = {}) {
  const art = Assets.add(sid, { kind: 'image', mime: 'image/png', buf: PNG.sync.write(new PNG({ width: 4, height: 4 })), name: 'front' }).id;
  const c = Entities.create(sid, 'character', 'Nami', { hair: 'black bob', views: [{ slot: 'Front', asset: art }] });
  const shots = Array.from({ length: n }, (_, i) => ({ id: `f${i}`, duration: 3, action: `beat ${i}`, cast: [{ id: c.id }], dialogue: i % 2 ? [{ id: `d${i}`, speaker: c.id, text: 'Hold the line' }] : [], key: i % 4 === 0, ...(i % 4 === 3 ? { bank: `f${i - 1}` } : {}) }));
  return Entities.create(sid, 'episode', 'Pilot', { number: 1, format: 'limited', scenes: [{ id: 's', shots }], cues: [{ id: 'm', kind: 'music', prompt: 'piano', duration: 40 }, { id: 'x', kind: 'sfx', prompt: 'thud' }], plan: { speech: false }, ...extra });
}
const reset = () => Object.values(calls).forEach((l) => { l.length = 0; });

test('a full run draws grids, reuses set-ups, animates key shots and voices lines with one OpenRouter key', async () => {
  Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
  const s = Series.create('T', {}), e = episode(s.id, 8);
  const est = await estimate(s, e);
  assert.equal(est.kinds.image.n, 8); assert.equal(est.kinds.image.reused, 2); assert.equal(est.kinds.image.calls, 3);
  assert.equal(est.clip.model, 'bytedance/seedance-2.0-mini');
  assert.ok(Math.abs(est.kinds.video.cost - 2 * 4 * 0.0756) < 1e-9);
  const seen = [];
  const r = await director.run(s.id, { id: e.id, emit: (ev) => ev.state === 'running' && seen.push(ev.id) });
  assert.equal(r.stopped, '');
  assert.deepEqual([r.ok, r.failed], [8 + 2 + 4 + 2, 0]);
  assert.equal(calls.sfx.length, 1); assert.match(calls.sfx[0].input, /sound effect.*: thud/); assert.ok(!('voice' in calls.sfx[0]));
  assert.deepEqual(calls.image.map((b) => b.resolution || '1K'), ['2K', '1K', '1K']);
  assert.match(calls.image[0].prompt, /2 by 2 grid/); assert.match(calls.image[0].prompt, /Reference image 1: Nami's design/);
  assert.match(calls.image[1].prompt, /an earlier shot of this scene/);
  assert.equal(calls.video.length, 2);
  assert.deepEqual([calls.video[0].duration, calls.video[0].resolution, calls.video[0].generate_audio], [4, '720p', true]);
  assert.equal(calls.speech[0].voice, 'kokoro:bm_george');
  assert.equal(calls.music[0].model, 'google/lyria-4');
  const d = Entities.get(e.id).data;
  assert.ok(d.scenes[0].shots.every((f) => f.image)); assert.equal(d.scenes[0].shots[3].image, d.scenes[0].shots[2].image);
  assert.ok(d.scenes[0].shots[0].video && d.scenes[0].shots[4].video); assert.ok(d.cues.every((c) => c.audio));
  assert.ok(seen.indexOf('vid:s0.f0') > seen.indexOf('img:s0.f7'), 'clips wait for every still');
  const bill = 0.1 + 2 * 0.067 + 2 * 0.3 + 0.1;
  assert.ok(spentOn(e.id) >= bill && spentOn(e.id) < bill + 0.01);
  assert.ok(Usage.total(0, Date.now() + 1) >= bill - 1e-9);
});

test('production stops before going over the spending limit', async () => {
  reset();
  const s = Series.create('L', {}), e = episode(s.id, 16, { plan: { limit: 0.45, sound: false } });
  const only = director.frames(e).flatMap((x) => [`img:${x.path}`, `vid:${x.path}`]);
  const r = await director.run(s.id, { id: e.id, only, emit() {} });
  assert.match(r.stopped, /limit/);
  assert.ok(spentOn(e.id) <= 0.45, String(spentOn(e.id)));
  assert.ok(calls.video.every((b) => b.generate_audio === false));
});

test('a model that ignores the grid falls back to single drawings', async () => {
  reset(); gridOk = false;
  const s = Series.create('G', {}), e = episode(s.id, 16);
  const r = await director.run(s.id, { id: e.id, only: director.frames(e).map((x) => `img:${x.path}`), emit() {} });
  gridOk = true;
  assert.equal(r.failed, 0);
  assert.equal(calls.image.filter((b) => b.resolution === '2K').length, 2);
  assert.ok(Entities.get(e.id).data.scenes[0].shots.every((f) => f.image));
});

test('results follow a shot that moved while the AI worked', async () => {
  reset();
  const s = Series.create('M', {}), e = episode(s.id, 1);
  const p = director.run(s.id, { id: e.id, only: ['img:s0.f0'], emit() {} });
  const d = structuredClone(Entities.get(e.id).data); d.scenes[0].shots.unshift({ id: 'new', dialogue: [], cast: [] });
  Entities.update(e.id, { data: d });
  await p;
  const now = Entities.get(e.id).data.scenes[0].shots;
  assert.ok(!now[0].image && now[1].image);
});

test('a 21-minute episode is priced in line with the study', async () => {
  const s = Series.create('Long', {}), scenes = [];
  for (let k = 0; k < 25; k++) scenes.push({ id: `k${k}`, shots: Array.from({ length: 16 }, (_, i) => ({ id: `k${k}f${i}`, duration: 3.15, cast: [], key: i % 4 === 0, dialogue: [], ...(i % 4 === 3 ? { bank: `k${k}f${i - 2}` } : {}) })) });
  const mk = (plan) => ({ id: 'long', type: 'episode', data: { format: 'limited', scenes, plan } });
  Settings.set('rates', {});
  const std = await estimate(s, mk({})), save = await estimate(s, mk({ tier: 'saver' }));
  console.log(`# standard ${JSON.stringify(std.kinds)} saver ${save.total}`);
  assert.ok(std.total > 30 && std.total < 45); assert.ok(save.total < std.total);
});

test('characters speak in their clips with one voice description; only the narrator is recorded, on this PC', async () => {
  reset();
  const s = Series.create('V', { narrator: { voiceId: 'kokoro:bf_emma', pace: 0.9 } }), e = episode(s.id, 4, { plan: { together: false }, cues: [] });
  const d0 = structuredClone(Entities.get(e.id).data); d0.scenes[0].shots[2].dialogue = [{ id: 'n', speaker: '', text: 'Long ago' }]; Entities.update(e.id, { data: d0 });
  const est = await estimate(s, Entities.get(e.id));
  assert.deepEqual([est.kinds.video.n, est.kinds.video.talking, est.kinds.voice.n], [3, 2, 1]);
  const r = await director.run(s.id, { id: e.id, emit() {} });
  assert.equal(r.failed, 0);
  assert.equal(calls.text.length, 1, 'the missing voice description is written once');
  const talk = calls.video.filter((b) => /Hold the line/.test(b.prompt));
  assert.equal(talk.length, 2); assert.equal(calls.video.length, 3);
  for (const b of talk) { assert.match(b.prompt, /Nami's voice, the same in every clip: The voice of .*low pitch.*Kansai accent.*Low, dry alto/); assert.match(b.prompt, /Nami says: \{Hold the line\}/); assert.equal(b.generate_audio, true); }
  assert.deepEqual(calls.speech.map((b) => [b.text, b.voice]), [['[Long](/lˈɒŋ/) [ago](/əɡˈQ/)', 'kokoro:bf_emma']]);
  const now = Entities.get(e.id), shots = now.data.scenes[0].shots;
  assert.ok(shots[1].spoken === shots[1].video && shots[1].duration >= 4);
  assert.ok(planJobs(now).every((j) => j.done));
  // An imported clip has no voices in it, so the narrator reads its line.
  shots[1].video = 'other';
  assert.equal(planJobs(now).filter((j) => !j.done).map((j) => j.kind).join(), 'voice');
});

test('a line too long for any clip is read by the narrator', async () => {
  reset();
  const s = Series.create('W', {}), e = episode(s.id, 2, { plan: { tier: 'saver' }, cues: [] });
  const d = structuredClone(Entities.get(e.id).data); d.scenes[0].shots[1].dialogue[0].text = 'word '.repeat(60); d.scenes[0].shots[1].key = true; Entities.update(e.id, { data: d });
  const r = await director.run(s.id, { id: e.id, emit() {} });
  assert.equal(r.failed, 0);
  assert.ok(calls.video.every((b) => !/word word/.test(b.prompt)));
  assert.ok(Entities.get(e.id).data.scenes[0].shots[1].dialogue[0].audio);
});

test('what speaking clips cost on a 20-minute episode', async () => {
  const s = Series.create('Long2', {}), scenes = [], c = Entities.create(s.id, 'character', 'A', { voiceDesc: 'x' });
  Settings.set('rates', {});
  // 12 shots a scene: 5 hold a line of about nine words, 2 more are key action.
  for (let k = 0; k < 25; k++) scenes.push({ id: `k${k}`, shots: Array.from({ length: 12 }, (_, i) => ({ id: `k${k}f${i}`, duration: i < 5 ? 5 : 3.3, key: i === 6 || i === 9, dialogue: i < 5 ? [{ speaker: c.id, text: 'We only get one chance at this, so move' }] : [], ...(i % 4 === 3 ? { bank: `k${k}f${i - 2}` } : {}) })) });
  const mk = (plan) => ({ id: 'l2', type: 'episode', data: { format: 'limited', scenes, plan } });
  for (const p of [{}, { tier: 'saver' }, { speech: false }, { tier: 'saver', speech: false }]) { const x = await estimate(s, mk(p)); console.log('#', JSON.stringify(p), x.total.toFixed(2), JSON.stringify(x.kinds.video), x.kinds.image.cost.toFixed(2)); assert.ok(x.known); }
});
