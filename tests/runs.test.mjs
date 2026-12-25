import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-runs-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Assets, Secrets, Settings } = await import('../server/db.mjs');
const director = await import('../server/ai/director.mjs');
const { estimate, spentOn } = await import('../server/ai/costs.mjs');
const { lighter } = await import('../server/ai/grid.mjs');
const R = await import('../shared/runs.js');
const C = await import('../shared/continuity.js');
const T = await import('../shared/takes.js');
const { pickClipModel } = await import('../shared/budget.js');
const { keepBoard } = await import('../shared/board.js');

const shot = (id, o = {}) => ({ id, shot: 'Medium', duration: 2.5, key: true, image: 'x', action: `beat ${id}`, cast: [], dialogue: [], ...o });
const ep = (scenes, data = {}) => ({ id: 'e', type: 'episode', name: 'E', data: { number: 1, format: 'limited', scenes: scenes.map((shots, i) => ({ id: `s${i}`, shots })), ...data } });
const ids = (runs) => runs.map((r) => r.map((x) => x.f.id).join(''));
const say = (speaker) => [{ id: 'l' + speaker, speaker, text: 'Hold the line' }];

// ---------- Which shots go together ----------
test('neighbouring animated shots of one scene are filmed together', () => {
  assert.deepEqual(ids(R.runsOf(ep([['a', 'b', 'c'].map((x) => shot(x)), ['d', 'e'].map((x) => shot(x))]))), ['abc', 'de']);
  assert.deepEqual(ids(R.runsOf(ep([[shot('a'), shot('b'), shot('c', { key: false }), shot('d'), shot('e')]]))), ['ab', 'de'], 'a held drawing breaks the run');
  assert.deepEqual(ids(R.runsOf(ep([['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((x) => shot(x, { duration: 1 }))]))), ['abcde', 'fg'], 'nobody is left over alone');
  assert.deepEqual(ids(R.runsOf(ep([['a', 'b', 'c', 'd'].map((x) => shot(x, { duration: 6 }))]))), ['ab', 'cd'], 'at most 15 seconds');
  assert.deepEqual(ids(R.runsOf(ep([[shot('a', { dialogue: say('p') }), shot('b', { dialogue: say('q') }), shot('c', { dialogue: say('r') }), shot('d')]]))), ['ab', 'cd'], 'at most two voices');
  assert.deepEqual(ids(R.runsOf(ep([['a', 'b', 'c'].map((x) => shot(x))]), { want: new Set(['a', 'c']) })), []);
  assert.deepEqual(ids(R.runsOf(ep([['a', 'b'].map((x) => shot(x))], { plan: { together: false } }))), []);
});
test('a scene somebody worked on is still filmed shot by shot, one the app staged is not', () => {
  const b = { set: [], people: { p: { keys: [{ t: 0, x: 0, z: 0, face: 0 }] } }, shots: {} }, e = ep([['a', 'b'].map((x) => shot(x))]);
  e.data.scenes[0].blocking = { ...b, auto: R.codeMark(b), past: [], talk: [] }; assert.deepEqual(ids(R.runsOf(e)), ['ab']);
  e.data.scenes[0].blocking = { ...e.data.scenes[0].blocking, people: { p: { keys: [{ t: 0, x: 2, z: 0, face: 0 }] } } }; assert.deepEqual(ids(R.runsOf(e)), []);
  e.data.scenes[0].blocking = b; assert.deepEqual(ids(R.runsOf(e)), [], 'scenes from before count as worked on');
});

// ---------- Cuts ----------
test('planned cuts move to where the picture really jumps, and stay put where it never does', () => {
  const steps = Array.from({ length: 239 }, (_, i) => ({ t: (i + 1) / 24, d: 0.01 + (i % 5) / 1000 })), jump = (t, d) => { steps[Math.round(t * 24) - 1].d = d; };
  jump(2.5, 0.3); jump(6, 0.25); jump(2.75, 0.09); // the last one is a flash
  const at = R.snapCuts([0, 2, 4, 6.5, 10], steps); assert.deepEqual(at.map((x) => Math.round(x * 100) / 100), [0, 2.5, 4, 6, 10]);
  assert.deepEqual(R.snapCuts([0, 2.2, 10], steps, { fixed: [1] }), [0, 2.2, 10], 'a move without a cut');
  assert.deepEqual(R.snapCuts([0, 5, 10], []), [0, 5, 10]); assert.deepEqual(R.timesOf([2, 2, 1], 6), [0, 2.4, 4.8, 6]);
});
test('measured cuts reach the shots, unless they were trimmed meanwhile', () => {
  const e = ep([[shot('a', { video: 'v', loose: 'v', duration: 2 }), shot('b', { video: 'v', loose: 'v', seek: 2, duration: 3, reels: [{ video: 'v', seek: 2, duration: 3, part: true }] }), shot('c', { video: 'w' })]]), was = R.looseCuts(e).v;
  assert.deepEqual(was.times, [0, 2, 5]);
  const d = R.setCuts(e.data, 'v', was, [0, 2.4, 5]).scenes[0].shots;
  assert.deepEqual(d.map((f) => [f.seek, f.duration, f.loose]), [[undefined, 2.4, undefined], [2.4, 2.6, undefined], [undefined, 2.5, undefined]]); assert.equal(d[1].reels[0].seek, 2.4);
  const cut = structuredClone(e.data); cut.scenes[0].shots[1].duration = 1; assert.equal(R.setCuts(cut, 'v', was, [0, 2.4, 5]).scenes[0].shots[1].duration, 1);
  assert.equal(T.reelSet(d[1].reels[0]).seek, 2.4);
  const again = keepBoard(e.data.scenes, [{ id: 's0', shots: [shot('b', { image: undefined, duration: 6 })] }]); assert.equal(again[0].shots[0].duration, 3, 'a rewrite keeps the stretch it owns');
});

// ---------- Wounds ----------
test('a wound stays from its shot on, until it is gone', () => {
  const e = ep([[shot('a', { cast: [{ id: 'k' }] }), shot('b', { cast: [{ id: 'k', state: 'a cut across the left cheek' }] }), shot('c', { cast: [{ id: 'k' }] }), shot('d', { cast: [{ id: 'k', state: '' }] })]]), s = e.data.scenes[0], g = { k: { id: 'k', type: 'character', name: 'Kai', data: {} } };
  assert.deepEqual(s.shots.map((f) => C.settle(e, s, f).cast[0].state || ''), ['', 'a cut across the left cheek', 'a cut across the left cheek', '']);
  assert.match(C.shotPrompt(g, { series: { data: {} }, e, scene: s, frame: s.shots[2] }), /Kai still shows.*left cheek/);
});

test('Standard prefers the newest fast Seedance; one verdict comes back per shot', () => {
  const m = (id, created) => ({ id, created, frames: ['first_frame'] });
  assert.equal(pickClipModel('standard', [m('bytedance/seedance-2.0-mini', 1), m('bytedance/seedance-2.6-flash', 9), m('bytedance/seedance-2.5-flash', 5)]).id, 'bytedance/seedance-2.6-flash');
  const v = T.judgeRun({}, [shot('a'), shot('b'), shot('c')], { shots: [{ shot: 1, shown: 'yes', action: 'yes' }, { shot: 3, shown: 'no' }] }); assert.deepEqual(v.map((x) => x.bad.length), [0, 0, 1]);
});
test('big reference pictures are sent smaller', () => {
  const p = new PNG({ width: 2600, height: 1400 }); for (let i = 0; i < p.data.length; i++) p.data[i] = i % 4 === 3 ? 255 : (i * 2654435761) >>> 24;
  const b64 = PNG.sync.write(p).toString('base64'), x = lighter({ mime: 'image/png', b64, note: 'n' }); assert.equal(x.mime, 'image/jpeg'); assert.equal(x.note, 'n'); assert.ok(x.b64.length < b64.length / 5);
});

// ---------- Against a stand-in OpenRouter ----------
const calls = { video: [], check: 0 }; let refuse = () => false, verdict = () => ({});
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
  if (u.endsWith('/models') && !/images|videos/.test(u)) return json({ data: [{ id: 'google/gemini-3.8-flash', name: 'Flash', architecture: { input_modalities: ['text', 'image', 'video', 'audio'], output_modalities: ['text'] } }] });
  if (u.endsWith('/videos/models')) return json({ data: [{ id: 'bytedance/seedance-2.6-flash', name: 'V', supported_durations: Array.from({ length: 27 }, (_, i) => i + 4), supported_resolutions: ['720p'], supported_frame_images: ['first_frame', 'last_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'], pricing_skus: { video_tokens: '0.0000047' } }] });
  if (u.endsWith('/videos')) { calls.video.push(body); return refuse(body) ? json({ error: { message: 'no' } }, 400) : json({ id: 'v', polling_url: 'https://x/poll' }); }
  if (u === 'https://x/poll') return json({ status: 'completed', urls: ['https://x/c.mp4'], usage: { cost: 0.9 } });
  if (u.endsWith('.mp4')) return new Response(Buffer.from('mp4'), { headers: { 'content-type': 'video/mp4' } });
  if (u.endsWith('/chat/completions')) return json({ choices: [{ message: { content: JSON.stringify(verdict(++calls.check)) } }], usage: { cost: 0.002 } });
  return json({}, 404);
};
const wait = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => wait(fn, ms >= 1000 && ms <= 10000 ? 0 : ms, ...a);
Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
async function shoot({ plan = {}, no = () => false, seen = () => ({}) } = {}) {
  Settings.set('rates', {}); calls.video = []; calls.check = 0; refuse = no; verdict = seen;
  const s = Series.create('T', {}), art = (name) => Assets.add(s.id, { kind: 'image', mime: 'image/png', buf: PNG.sync.write(new PNG({ width: 4, height: 4 })), name }).id;
  const who = ['Aki', 'Bo'].map((n) => Entities.create(s.id, 'character', n, { voiceDesc: 'Low', hair: 'black', views: [{ slot: 'Front', asset: art(n) }] }).id), at = Entities.create(s.id, 'location', 'Docks', {}).id;
  const cast = who.map((id) => ({ id })), shots = [shot('1', { image: art('1'), cast, action: 'Aki lunges with the sword at Bo\'s left shoulder' }), shot('2', { image: art('2'), shot: 'Close-up', cast: [cast[1]], dialogue: [{ id: 'd', speaker: who[1], text: 'No, no, no' }] }), shot('3', { image: art('3'), cast, duration: 3 })];
  const e = Entities.create(s.id, 'episode', 'One', { number: 1, format: 'limited', plan: { block: false, ...plan }, scenes: [{ id: 's', location: at, light: 'Firelight', plate: art('set'), shots }] });
  const est = await estimate(s, e), r = await director.run(s.id, { id: e.id, emit() {} });
  return { r, est, shots: Entities.get(e.id).data.scenes[0].shots, spent: spentOn(e.id) };
}
test('three shots become one clip with timed cuts, everybody shown once, and one bill', async () => {
  const { r, est, shots, spent } = await shoot(); assert.equal(r.failed, 0, r.error); assert.equal(calls.video.length, 1); assert.equal(calls.check, 1);
  const b = calls.video[0], p = b.prompt; assert.equal(b.frame_images, undefined); assert.equal(b.input_references.length, 6, 'two people, three shots, the set');
  assert.match(p, /3 shots, 2 hard cuts/); assert.match(p, /Shot 1 \[0-[\d.]+s\]/); assert.match(p, /Shot 3 \[[\d.]+-\d+s\], after a hard cut/); assert.match(p, /Bo says: \{No, no, no\}/); assert.match(p, /@Image1: Aki's design/); assert.match(p, /how shot 2 opens/); assert.match(p, /smear frames/); assert.match(p, /flickering orange firelight/);
  assert.equal(new Set(shots.map((f) => f.video)).size, 1); assert.ok(shots.every((f) => f.loose === f.video && f.filmed)); assert.equal(shots[1].spoken, shots[1].video); assert.equal(shots[0].spoken, undefined);
  assert.equal(shots[0].seek, undefined); assert.ok(Math.abs(shots[1].seek - shots[0].duration) < 1e-6); assert.ok(Math.abs(shots.reduce((a, f) => a + f.duration, 0) - b.duration) < 1e-6);
  assert.equal(est.kinds.video.takes, 1); assert.ok(Math.abs(est.kinds.video.cost - b.duration * 0.10152) < 1e-3); assert.ok(est.clip.together); assert.ok(Math.abs(spent - 0.902) < 1e-6, String(spent));
});
test('a model that will not take the references opens on the first picture; one that will not cut films shots alone', async () => {
  let x = await shoot({ no: (b) => !!b.input_references }); assert.equal(x.r.failed, 0); assert.equal(calls.video.length, 2); assert.equal(calls.video[1].frame_images.length, 1); assert.match(calls.video[1].prompt, /first frame of shot 1/); assert.equal(new Set(x.shots.map((f) => f.video)).size, 1);
  x = await shoot({ no: (b) => /hard cuts/.test(b.prompt) }); assert.equal(x.r.failed, 0, x.r.error); assert.equal(calls.video.length, 5); assert.equal(new Set(x.shots.map((f) => f.video)).size, 3); assert.ok(x.shots.every((f) => !f.loose));
});
test('only the broken shot of a clip is made again, and only when asked to', async () => {
  const seen = (n) => (n === 1 ? { shots: [1, 2, 3].map((k) => ({ shot: k, shown: 'yes', action: k === 3 ? 'no' : 'yes', heard: k === 2 ? 'No, no, no' : '', talker: k === 2 ? 'Bo' : '' })) } : { action: 'yes', heard: '' });
  let x = await shoot({ seen }); assert.equal(calls.video.length, 1); assert.deepEqual(x.shots.map((f) => !!T.flagged(f, 'video')), [false, false, true]);
  x = await shoot({ seen, plan: { reshoot: true } }); assert.equal(calls.video.length, 2); assert.equal(calls.video[1].frame_images.length, 1); assert.equal(x.shots[0].video, x.shots[1].video); assert.notEqual(x.shots[2].video, x.shots[0].video); assert.equal(x.shots[2].seek, undefined); assert.ok(!T.flagged(x.shots[2], 'video')); assert.equal(x.shots[2].reels.length, 2);
  x = await shoot({ seen, plan: { reshoot: true, limit: 1.1 } }); assert.equal(calls.video.length, 1, 'never over the limit');
});
