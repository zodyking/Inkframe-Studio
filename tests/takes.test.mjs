import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-takes-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Assets, Secrets, Settings } = await import('../server/db.mjs');
const director = await import('../server/ai/director.mjs');
const { spentOn } = await import('../server/ai/costs.mjs');
const T = await import('../shared/takes.js');
const G = await import('../shared/grammar.js');
const C = await import('../shared/continuity.js');
const S = await import('../shared/shots.js');
const { applyOps } = await import('../shared/editor.js');

const g = Object.fromEntries([['a', 'Aki'], ['b', 'Bo']].map(([id, name]) => [id, { id, type: 'character', name, data: { height: '170 cm', views: [{ slot: 'Front', asset: 'x' }] } }]).concat([['l', { id: 'l', type: 'location', name: 'Docks', data: {} }]]));
const cast = (...ids) => ids.map((id) => ({ id }));
const ep = (shots, data = {}) => ({ id: 'e', type: 'episode', name: 'E', data: { number: 1, format: 'limited', scenes: [{ id: 's', location: 'l', shots }], ...data } });
const say = (speaker, text = 'Hold the line') => ({ id: `${speaker}${text}`, speaker, text });

// ---------- Verdicts ----------
test('only plain faults count, and only about people the camera is set to see', () => {
  const two = { shot: 'Medium', on: 'all', cast: cast('a', 'b'), action: 'They wait' };
  const kinds = (f, a, o) => T.judgeStill(g, f, a, o).bad.map((x) => x.kind).join();
  assert.equal(kinds(two, { people: 2, missing: [], action: 'yes', place: 'yes', broken: '' }), '');
  assert.equal(kinds(two, { missing: ['Bo'] }), 'people'); assert.equal(kinds(two, { missing: ['Zed'], action: 'unsure', place: 'unsure', broken: 'none' }), '');
  assert.equal(kinds({ ...two, shot: 'Close-up', on: 'a', marks: { a: { x: -1.5, z: 0, face: 0 }, b: { x: 1.5, z: 0, face: 0 } } }, { missing: ['Bo'] }), '', 'outside the frame on purpose');
  assert.equal(kinds({ shot: 'Wide', cast: [], action: 'The empty pier' }, { people: 1 }), 'people'); assert.equal(kinds({ shot: 'Wide', cast: [], action: 'A crowd at the gate' }, { people: 9 }), '');
  assert.equal(kinds(two, { action: 'partly' }), ''); assert.equal(kinds(two, { action: 'no' }), 'action'); assert.equal(kinds(two, { action: 'finished' }, { opens: true }), 'action');
  assert.deepEqual(T.judgeStill(g, two, null || {}).bad, []);
});
test('a clip is heard against its line, in any script', () => {
  const f = { shot: 'Medium', on: 'all', cast: cast('a', 'b'), action: 'Aki turns' }, lines = [say('a', 'We only get one chance at this')], o = { lines, hears: true };
  const kinds = (a, x = o) => T.judgeClip(g, f, a, x).bad.map((y) => y.kind).join();
  assert.equal(kinds({ heard: 'We only get one chance at this!', talker: 'Aki' }), ''); assert.equal(kinds({ heard: 'we get one chance at this', talker: 'unsure' }), '');
  assert.equal(kinds({ heard: 'Banana boat' }), 'speech'); assert.equal(kinds({ heard: '' }), 'speech'); assert.equal(kinds({}), '', 'no answer is not a fault');
  assert.equal(kinds({ heard: 'We only get one chance at this. We only get one chance at this.' }), 'speech');
  assert.match(T.judgeClip(g, f, { heard: lines[0].text, talker: 'Bo' }, o).bad[0].text, /Bo speaks Aki's line/);
  assert.equal(kinds({ heard: 'hello there my friend' }, { lines: [], hears: true }), 'speech'); assert.equal(kinds({ heard: 'hello there my friend' }, { lines: [] }), '');
  assert.equal(T.heardLine('絶対に負けない', '絶対に負けない！').share, 1);
  assert.equal(kinds({ camera: 'pull out', heard: lines[0].text }, { ...o, move: 'Push in' }), 'camera'); assert.equal(kinds({ camera: 'other', cuts: true, heard: lines[0].text }, { ...o, move: 'Push in' }), 'cut');
});
test('a flag belongs to one take and can be waved through', () => {
  const f = { id: '1', image: 'p1', check: { image: { of: 'p1', bad: [{ kind: 'people', text: 'Bo is missing' }] } }, cast: cast('a', 'b'), shot: 'Medium' };
  const [x] = C.checkCut(ep([f]), g).filter((y) => y.kind === 'picture'); assert.equal(x.text, 'Bo is missing'); assert.equal(x.fix, 'redraw');
  assert.ok(!T.flagged({ ...f, image: 'p2' }, 'image')); assert.match(T.remedy(T.flagged(f, 'image')), /appears exactly once/);
  assert.ok(!C.checkCut({ ...ep([]), data: applyOps(ep([f]).data, x.ok) }, g).some((y) => y.kind === 'picture'));
});
test('old clips stay as takes, the first one included', () => {
  const f = { video: 'v1', spoken: 'v1', filmed: 's' }; const reels = T.addReel(f, { video: 'v2', spoken: false });
  assert.deepEqual(reels.map((r) => r.video), ['v1', 'v2']); assert.equal(T.reelSet(reels[0]).spoken, 'v1'); assert.equal(T.reelSet(reels[1]).spoken, undefined);
});

// ---------- Grammar ----------
test('a shot list gets one voice per clip and faces close enough to talk', () => {
  const [s] = G.polish([{ id: 's', shots: [{ id: '1', shot: 'Wide', duration: 9, action: 'They meet', cast: [{ id: 'a', holds: 'a lamp' }, { id: 'b' }], dialogue: [say('a', 'I looked everywhere for you tonight'), say('b', 'And here I was the whole time'), say('a', 'Come home')] }, { id: '2', shot: 'Full', cast: cast('b'), dialogue: [say('b')] }, { id: '3', shot: 'Full', key: true, cast: cast('b'), dialogue: [say('b')] }] }], { name: (id) => g[id].name });
  assert.deepEqual(s.shots.map((f) => [f.shot, (f.dialogue || []).map((d) => d.speaker).join()]), [['Wide', ''], ['Medium close-up', 'a'], ['Medium close-up', 'b'], ['Medium close-up', 'a'], ['Medium close-up', 'b'], ['Full', 'b']]);
  assert.equal(s.shots[0].id, '1'); assert.equal(s.shots[2].action, 'Bo answers'); assert.equal(new Set(s.shots.map((f) => f.id)).size, 6); assert.equal(s.shots[0].cast[0].holds, 'a lamp');
  const short = [{ id: 's', shots: [{ id: '1', shot: 'Medium', cast: cast('a', 'b'), dialogue: [say('a', 'Ready?'), say('b', 'Always.')] }] }]; assert.equal(G.polish(short)[0].shots.length, 1);
});
test('the check offers the same fixes on shots made by hand, and they clear', () => {
  const e = ep([{ id: '1', shot: 'Close-up', cast: cast('a'), dialogue: [say('a')] }, { id: '2', shot: 'Wide', cast: cast('b'), dialogue: [say('b')] }, { id: '3', shot: 'Medium', cast: cast('a', 'b'), dialogue: [say('a', 'One two three four five six seven'), say('b', 'One two three four five six seven')] }, { id: '4', shot: 'Close-up', cast: cast('a') }]);
  const mine = (x) => C.checkCut(x, g).filter((y) => ['small', 'voices', 'open', 'react'].includes(y.kind));
  const found = mine(e); assert.deepEqual(found.map((x) => x.kind).sort(), ['small', 'voices']);
  assert.deepEqual(mine({ ...e, data: applyOps(e.data, found.flatMap((x) => x.fix.ops)) }), []);
  const blind = ep(['a', 'b', 'a', 'b'].map((id, i) => ({ id: `${i}`, shot: 'Close-up', cast: cast(id), dialogue: [say(id)] }))), two = mine(blind);
  assert.deepEqual(two.map((x) => x.kind).sort(), ['open', 'react']); assert.deepEqual(mine({ ...blind, data: applyOps(blind.data, two.flatMap((x) => x.fix.ops)) }), []);
});

// ---------- Carrying on ----------
test('props stay in hand and damage stays done, until they change', () => {
  const e = ep([{ id: '1', cast: [{ id: 'a', holds: 'a red umbrella' }], leaves: 'the window smashed' }, { id: '2', cast: cast('a') }, { id: '3', cast: [{ id: 'a', holds: '' }] }, { id: '4', cast: cast('a'), leaves: '' }, { id: '5', cast: cast('a') }]), [s] = e.data.scenes;
  const at = (i) => C.settle(e, s, s.shots[i]);
  assert.equal(at(0).now, undefined, 'still happening in its own shot'); assert.equal(at(1).now, 'the window smashed'); assert.equal(at(4).now, undefined);
  assert.equal(at(1).cast[0].holds, 'a red umbrella'); assert.equal(at(3).cast[0].holds, '');
  const p = C.shotPrompt(g, { series: { data: {} }, e, scene: s, frame: s.shots[1] }); assert.match(p, /red umbrella/); assert.match(p, /window smashed/);
  assert.match(S.motionPrompt(g, { frame: at(1) }), /red umbrella/);
  assert.notEqual(C.pictureSig(e, s, s.shots[1]), C.pictureSig(ep([{ id: '1', cast: cast('a') }, { id: '2', cast: cast('a') }]), s, s.shots[1]));
});
test('a picture that becomes a clip is drawn as its opening frame; a held one is not', () => {
  const e = ep([{ id: '1', key: true, cast: cast('a'), action: 'Aki sits down' }, { id: '2', cast: cast('a'), action: 'Aki sits' }]), [s] = e.data.scenes;
  const p = (i) => C.shotPrompt(g, { series: { data: {} }, e, scene: s, frame: s.shots[i] });
  assert.match(p(0), /opening frame/); assert.doesNotMatch(p(1), /opening frame/);
});
test('a clip prompt keeps listeners silent and says who is spoken to', () => {
  const p = S.motionPrompt(g, { frame: { cast: cast('a', 'b'), dialogue: [say('a')] }, lines: [say('a')] });
  assert.match(p, /Bo listens in silence/); assert.match(p, /Aki says to Bo/); assert.doesNotMatch(p, /no cuts|no morphing/);
});

// ---------- Against a stand-in OpenRouter ----------
const calls = { image: [], video: [], check: [] }; let answer = () => ({}), sees = ['text', 'image', 'video', 'audio'];
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
  if (u.endsWith('/models') && !/images|videos/.test(u)) return json({ data: [{ id: 'google/gemini-3.8-flash', name: 'Flash', architecture: { input_modalities: sees, output_modalities: ['text'] } }] });
  if (u.endsWith('/images/models')) return json({ data: [{ id: 'google/gemini-3.1-flash-image', name: 'I', supported_parameters: { aspect_ratio: { values: ['16:9'] }, input_references: { max: 14 } } }] });
  if (u.endsWith('/videos/models')) return json({ data: [{ id: 'bytedance/seedance-2.0-mini', name: 'V', supported_durations: [4, 8], supported_resolutions: ['720p'], supported_frame_images: ['first_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'] }] });
  if (u.endsWith('/images')) { calls.image.push(body); return json({ data: [{ b64_json: PNG.sync.write(new PNG({ width: 32, height: 18 })).toString('base64'), media_type: 'image/png' }], usage: { cost: 0.05 } }); }
  if (u.endsWith('/videos')) { calls.video.push(body); return json({ id: 'v', polling_url: 'https://x/poll' }); }
  if (u === 'https://x/poll') return json({ status: 'completed', urls: ['https://x/c.mp4'], usage: { cost: 0.3 } });
  if (u.endsWith('.mp4')) return new Response(Buffer.from('mp4'), { headers: { 'content-type': 'video/mp4' } });
  if (u.endsWith('/chat/completions')) {
    const part = Array.isArray(body.messages.at(-1).content) && body.messages.at(-1).content[1]; if (!part) return json({ choices: [{ message: { content: '{}' } }] });
    calls.check.push(part.type); const a = answer(part.type, calls.check.filter((x) => x === part.type).length); if (a === 'down') return json({ error: { message: 'busy' } }, 500);
    return json({ choices: [{ message: { content: JSON.stringify(a) } }], usage: { cost: 0.002 } });
  }
  return json({}, 404);
};
const wait = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => wait(fn, ms >= 1000 && ms <= 10000 ? 0 : ms, ...a);
Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
async function shoot(plan, fn) {
  for (const k in calls) calls[k] = []; answer = fn;
  const s = Series.create('T', {}), art = Assets.add(s.id, { kind: 'image', mime: 'image/png', buf: PNG.sync.write(new PNG({ width: 4, height: 4 })), name: 'f' }).id;
  const aki = Entities.create(s.id, 'character', 'Aki', { voiceDesc: 'Low', views: [{ slot: 'Front', asset: art }] });
  const e = Entities.create(s.id, 'episode', 'One', { number: 1, format: 'limited', plan, scenes: [{ id: 's', shots: [{ id: '1', shot: 'Medium', key: true, duration: 3, cast: [{ id: aki.id }], action: 'Aki turns', dialogue: [{ id: 'd', speaker: aki.id, text: 'Hold the line' }] }] }] });
  const r = await director.run(s.id, { id: e.id, emit() {} }); assert.equal(r.failed, 0, r.error);
  return { f: Entities.get(e.id).data.scenes[0].shots[0], spent: spentOn(e.id) };
}
const good = { missing: [], action: 'yes', heard: 'Hold the line', talker: 'Aki' };

test('a broken picture is drawn once more, told what to put right, before the clip is bought', async () => {
  const { f, spent } = await shoot({}, (t, n) => (t === 'image_url' && n === 1 ? { missing: ['Aki'], fix: 'Aki stands in the middle of the frame' } : good));
  assert.equal(calls.image.length, 2); assert.match(calls.image[1].prompt, /Aki stands in the middle of the frame/); assert.equal(calls.video.length, 1);
  assert.equal(f.takes.length, 2); assert.equal(f.image, f.takes[1]); assert.deepEqual(f.check.image.bad, []); assert.ok(Math.abs(spent - (0.1 + 0.3 + 3 * 0.002)) < 1e-6, String(spent));
});
test('a second try that is no better leaves the first one in place, flagged', async () => {
  const { f } = await shoot({}, (t) => (t === 'image_url' ? { missing: ['Aki'] } : good));
  assert.equal(calls.image.length, 2); assert.equal(f.image, f.takes[0]); assert.ok(T.flagged(f, 'image'));
});
test('a broken clip is only flagged, unless reshooting is on', async () => {
  const wrong = (t, n) => (t === 'video_url' && n === 1 ? { ...good, heard: 'Something else entirely' } : good);
  let { f } = await shoot({}, wrong); assert.equal(calls.video.length, 1); assert.match(T.flagged(f, 'video').bad[0].text, /wrong words/);
  ({ f } = await shoot({ reshoot: true }, wrong)); assert.equal(calls.video.length, 2); assert.match(calls.video[1].prompt, /Most important in this take/); assert.equal(f.reels.length, 2); assert.equal(f.video, f.reels[1].video); assert.equal(f.spoken, f.video); assert.ok(!T.flagged(f, 'video'));
});
test('a retake never goes over the spending limit', async () => {
  const { spent } = await shoot({ limit: 0.4, reshoot: true }, (t) => (t === 'video_url' ? { ...good, cuts: true } : good));
  assert.equal(calls.video.length, 1); assert.ok(spent <= 0.4);
});
test('checks that fail, are switched off or have no model for them never hold up the work', async () => {
  let { f } = await shoot({}, () => 'down'); assert.ok(f.video && !f.check);
  ({ f } = await shoot({ check: false }, () => good)); assert.equal(calls.check.length, 0); assert.ok(f.video);
});
