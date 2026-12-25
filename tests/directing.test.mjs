import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeVoicebox } from './fake-voicebox.mjs';
import { writeWav } from '../shared/wave.js';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-direct-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = ''; process.env.INKFRAME_VOICEBOX = 'http://vb';
const { Series, Entities, Assets, Secrets, Settings } = await import('../server/db.mjs');
const { makeEpisode } = await import('../server/ai/episode.mjs');
const director = await import('../server/ai/director.mjs');
const { estimate, engineFor, keepEngine } = await import('../server/ai/costs.mjs');
const { drawGuide } = await import('../server/ai/guide.mjs');
const { planJobs, frames } = await import('../shared/director.js');
const T = await import('../shared/stage.js');
const C = await import('../shared/continuity.js');
const H = await import('../shared/thrift.js');
const S = await import('../shared/shots.js');
const { applyOps } = await import('../shared/editor.js');

const person = (id, extra = {}) => ({ id, type: 'character', name: id.toUpperCase(), data: { height: '170 cm', views: [{ slot: 'Front', asset: `art-${id}` }], ...extra } });
const g = { a: person('a'), b: person('b'), l: { id: 'l', type: 'location', name: 'Docks', data: {} } };
const ep = (scenes, data = {}) => ({ id: 'e', type: 'episode', name: 'E', data: { number: 1, format: 'limited', scenes, ...data } });
const cast = (...ids) => ids.map((id) => ({ id }));

// ---------- The set ----------
test('the camera frames who it is on, and every lens keeps their size', () => {
  const people = [{ id: 'a', x: -0.8, z: 0, face: 62, h: 1.7 }, { id: 'b', x: 0.8, z: 0, face: -62, h: 1.7 }];
  for (const mm of [14, 35, 135]) {
    const c = T.cameraFor({ shot: 'Close-up', lens: mm, on: 'b' }, people), face = T.projector(c)([0.8, 1.55, 0]);
    assert.ok(Math.abs(face.x) < 0.05 && Math.abs(face.y) < 0.1, `${mm}mm centers the face`);
  }
  assert.deepEqual(T.sides({ shot: 'Medium', on: 'all' }, people), ['a', 'b']);
  assert.deepEqual(T.sides({ shot: 'Medium', on: 'all', view: { az: 180 } }, people), ['b', 'a']);
  assert.ok(T.eye(T.cameraFor({ shot: 'Full', angle: "Worm's eye" }, people)).pos[1] > 0, 'never under the floor');
});

test('a shot without a cast still has somebody to look at, in every framing, move and set-up', () => {
  const inView = (f) => T.seen(f, T.standIns(f)).some((x) => x.inside);
  for (const shot of Object.keys(T.SIZES)) for (const angle of Object.keys(T.ANGLE_EL)) assert.ok(inView({ shot, angle }), `${shot} ${angle}`);
  for (const move of T.MOVE_NAMES) assert.ok(inView({ shot: 'Medium', move }), move);
  for (const s of T.SETUPS) assert.ok(inView(T.applySetup(s, ['1', '2'])), s.id);
  assert.equal(T.standIns({ shot: 'Medium' }).length, 1); assert.equal(T.standIns({ shot: 'Over-the-shoulder' }).length, 2);
  assert.ok(T.LANDMARKS.every((b) => Math.max(Math.abs(b.x) - b.w / 2, Math.abs(b.z) - b.d / 2) > 4), 'clear of where people can stand');
  const e = ep([{ id: 's', shots: [{ id: '1', cast: [] }] }]), f = C.settle(e, e.data.scenes[0], e.data.scenes[0].shots[0]);
  assert.equal(C.peopleIn(g, f).length, 0); assert.doesNotMatch(C.stagingLines(g, f).join(' '), /stand-in|mannequin/i);
});

test('old camera names still mean something and every move keeps a camera', () => {
  assert.equal(T.moveOf('Pan').id, 'Pan right'); assert.equal(T.moveOf('Crane').id, 'Crane down'); assert.equal(T.moveOf('').id, 'Static');
  const c = T.cameraFor({ shot: 'Medium' }, [{ id: 'a', x: 0, z: 0, face: 0, h: 1.7 }]);
  for (const m of T.CAMERA_MOVES) for (const p of [0, 0.5, 1]) assert.ok(Object.values(m.go(c, p)).flat().every((v) => typeof v !== 'number' || Number.isFinite(v)), m.id);
});

test('set-ups and sequences only use camera words the app knows, and replace the last one whole', () => {
  for (const s of T.SETUPS) { const x = T.applySetup(s, ['a', 'b']); assert.ok(T.SIZES[x.shot], s.id); assert.ok(T.MOVE_NAMES.includes(x.move), s.id); assert.equal(T.effectsOf(x.fx).length, (x.fx || []).length, s.id); }
  assert.ok('fx' in T.applySetup(T.setupOf('Talk'), ['a']) && T.applySetup(T.setupOf('Talk'), ['a']).fx === undefined);
  const shots = T.sequenceShots(T.SEQUENCES.find((s) => s.id === 'Fight exchange'), cast('a', 'b'), (id) => g[id].name);
  assert.equal(shots.length, 6); assert.ok(shots.every((x) => x.cast.length && !/\bthe opponent\b/.test(x.action)));
});

test('the layout sketch shows each person in their own color on their side', () => {
  const people = [{ id: 'a', x: -0.8, z: 0, face: 62, h: 1.7 }, { id: 'b', x: 0.8, z: 0, face: -62, h: 1.7 }], png = drawGuide({ shot: 'Full', on: 'all' }, people, { w: 320, h: 180 });
  const img = png.data?.length ? png : PNG.sync.read(png), mean = (want) => { let n = 0, sum = 0; for (let i = 0; i < img.data.length; i += 4) { const [r, , b] = img.data.subarray(i, i + 3); if (want(r, b)) { n++; sum += (i / 4) % 320; } } return sum / n; };
  assert.ok(mean((r, b) => r > 200 && b < 90) < 150); assert.ok(mean((r, b) => b > 180 && r < 100) > 170);
});

// ---------- Following on ----------
test('clothes and positions carry forward, and the place is drawn once for the scenes that share it', () => {
  const e = ep([{ id: 's0', location: 'l', time: 'Night', plate: 'set1', shots: [{ id: '1', cast: [{ id: 'a', outfit: 'Coat' }], marks: { a: { x: 2, z: 1, face: 0 } } }, { id: '2', cast: cast('a') }] }, { id: 's1', location: 'l', time: 'night', shots: [{ id: '3', cast: cast('a') }] }]);
  const [s0, s1] = e.data.scenes;
  assert.equal(C.settle(e, s0, s0.shots[1]).cast[0].outfit, 'Coat'); assert.equal(C.settle(e, s0, s0.shots[1]).marks.a.x, 2);
  assert.equal(C.settle(e, s1, s1.shots[0]).cast[0].outfit, 'Coat', 'same place and time, next scene');
  assert.equal(C.plateOf(e, s1), 'set1');
  assert.match(C.shotPrompt(g, { series: { data: {} }, e, scene: s0, frame: s0.shots[1] }), /A/);
});

test('the continuity check finds swapped sides, stale art and mixed models, and its fixes clear them', () => {
  let e = ep([{ id: 's', location: 'l', shots: [{ id: '1', shot: 'Wide', cast: cast('a', 'b') }, { id: '2', shot: 'Medium', on: 'all', cast: cast('a', 'b'), view: { az: 180 } }, { id: '3', shot: 'Full', cast: cast('a'), image: 'x', drawn: 'old', by: 'm1' }, { id: '4', shot: 'Close-up', cast: cast('b'), image: 'y', by: 'm2' }, { id: '5', shot: 'Wide', cast: cast('b'), image: 'z', by: 'm2' }] }]);
  const found = C.checkCut(e, g), kinds = found.map((x) => `${x.id}:${x.kind}`);
  assert.ok(kinds.includes('2:line')); assert.ok(kinds.includes('3:stale')); assert.ok(kinds.includes('3:maker'));
  e = { ...e, data: applyOps(e.data, found.find((x) => x.kind === 'line').fix.ops) };
  assert.ok(!C.checkCut(e, g).some((x) => x.kind === 'line'));
});

// ---------- Saving like a studio ----------
const talk = (n) => Array.from({ length: n }, (_, i) => ({ id: `t${i}`, shot: 'Medium close-up', move: 'Static', duration: 4, cast: cast(i % 2 ? 'b' : 'a'), dialogue: [{ id: `d${i}`, speaker: i % 2 ? 'b' : 'a', text: 'Some words to say here' }] }));
test('every character line is a speaking clip, and a turned-away set-up reuses its drawing', () => {
  const list = talk(12); for (const i of [1, 5]) list[i] = H.lookAway({ shots: list }, list[i]);
  const [s] = H.economize([{ id: 's', location: 'l', shots: list }]), first = s.shots[1]; assert.equal(s.shots.filter((f) => f.off).length, 2);
  assert.equal(first.shot, 'Over-the-shoulder'); assert.notEqual(first.on, first.dialogue[0].speaker);
  assert.equal(s.shots[5].bank, 't1');
  const jobs = planJobs(ep([s]));
  assert.equal(jobs.filter((j) => j.kind === 'video').length, 12); assert.equal(jobs.filter((j) => j.kind === 'voice').length, 0);
  const line = C.shotPrompt(g, { series: { data: {} }, e: ep([s]), scene: s, frame: first }); assert.match(line, /mouth hidden|seen from behind/);
  assert.doesNotMatch(S.motionPrompt(g, { frame: first }), /mouth movement/);
});
test('full animation keeps its drawings still, and a place shown again opens on the same drawing', () => {
  const scenes = [0, 1].map((i) => ({ id: `s${i}`, location: 'l', time: 'Day', shots: [{ id: `o${i}`, shot: 'Extreme wide', move: 'Static', duration: 3, cast: [] }] }));
  const held = H.economize(scenes), full = H.economize(scenes, { format: 'full' });
  assert.equal(held[1].shots[0].bank, 'o0'); assert.notEqual(held[0].shots[0].move, 'Static'); assert.equal(full[0].shots[0].move, 'Static');
});
test('stock offers silent finished shots and brings their art along', () => {
  const past = { ...ep([{ id: 's', location: 'l', shots: [{ id: 'k', shot: 'Full', cast: cast('a'), action: 'A transforms', image: 'im', video: 'vi', duration: 5 }, { id: 'm', image: 'im2', cast: cast('a'), dialogue: [{ speaker: 'a', text: 'Hi' }] }] }]), id: 'past' };
  const [x, ...more] = H.stockOf({ ...g, past }, { skip: 'e' }); assert.equal(more.length, 0);
  const f = H.fromStock(x); assert.deepEqual([f.image, f.video, f.key, f.location], ['im', 'vi', true, 'l']); assert.ok(!('id' in f));
});

// ---------- Script to episode, against a stand-in OpenRouter ----------
const calls = { image: [], video: [], speech: [], shots: 0 }; let fail = [];
const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const chat = (x) => json({ choices: [{ message: { content: JSON.stringify(x) } }] });
// Voicebox, standing in.
const wavOf = () => new Response(writeWav({ rate: 24000, data: new Float32Array(2400) }), { headers: { 'content-type': 'audio/wav' } });
const voicebox = fakeVoicebox(calls.speech, wavOf);
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url), body = opt.body ? JSON.parse(opt.body) : null;
  if (u.endsWith('/images/models')) return json({ data: ['new', 'old'].map((x, i) => ({ id: i ? 'google/gemini-3.1-flash-image' : 'google/gemini-9-flash-image', name: x, supported_parameters: { aspect_ratio: { values: ['16:9'] }, input_references: { max: 14 } } })) });
  if (u.endsWith('/videos/models')) return json({ data: [{ id: 'bytedance/seedance-2.0-mini', name: 'Mini', supported_durations: [4, 5, 6, 8, 10], supported_resolutions: ['720p'], supported_frame_images: ['first_frame', 'last_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'] }] });
  if (u.startsWith('http://vb/')) return voicebox(u.slice(9), body, opt.method);
  if (u.includes('output_modalities=audio')) return json({ data: [] });
  if (u.endsWith('/images')) { calls.image.push(body); if (fail.includes(calls.image.length)) return json({ error: { message: 'busy' } }, 400); return json({ data: [{ b64_json: PNG.sync.write(new PNG({ width: 32, height: 18 })).toString('base64'), media_type: 'image/png' }], usage: { cost: 0.05 } }); }
  if (u.endsWith('/videos')) { calls.video.push(body); return json({ id: 'v', polling_url: 'https://x/poll' }); }
  if (u === 'https://x/poll') return json({ status: 'completed', urls: ['https://x/clip.mp4'], usage: { cost: 0.3 } });
  if (u.endsWith('.mp4')) return new Response(Buffer.from('mp4'), { headers: { 'content-type': 'video/mp4' } });
  if (u.endsWith('/chat/completions')) {
    const all = JSON.stringify(body.messages);
    if (/sound director/.test(all)) return chat({ cues: [], key: ['s0.f0'] });
    if (/anime series director/.test(all)) {
      calls.shots++;
      const line = (who) => ({ shot: 'Medium', cast: ['Nami', 'Kai'], duration: 3, action: `${who} speaks`, dialogue: [{ speaker: who, text: 'Hold the line' }] });
      return chat({ scenes: [{ location: 'Pier', time: 'Dusk', light: 'Golden hour', summary: 'Talk', shots: [{ shot: 'Extreme wide', action: 'The pier', cast: [], duration: 3 }, { shot: 'Wide', cast: [], duration: 3, action: 'The sea', dialogue: [{ speaker: '', text: 'Nobody slept.' }] }, line('Nami'), line('Kai'), { ...line('Nami'), off: true }, { shot: 'Full', move: 'Made up move', fx: ['Nope', 'Dust'], cast: ['Nami'], action: 'She runs', link: true, key: true, duration: 3 }] }] });
    }
    return chat({ Nami: 'Low alto', Kai: 'Dry tenor' });
  }
  return json({}, 404);
};
const wait = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => wait(fn, ms >= 1000 && ms <= 10000 ? 0 : ms, ...a);
Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
function story(name) {
  const s = Series.create(name, {}), art = () => Assets.add(s.id, { kind: 'image', mime: 'image/png', buf: PNG.sync.write(new PNG({ width: 4, height: 4 })), name: 'f' }).id;
  const nami = Entities.create(s.id, 'character', 'Nami', { views: [{ slot: 'Front', asset: art() }] }), kai = Entities.create(s.id, 'character', 'Kai', { views: [{ slot: 'Front', asset: art() }] }), pier = Entities.create(s.id, 'location', 'Pier', {});
  return { s, e: Entities.create(s.id, 'episode', 'One', { number: 1, format: 'limited', targetMinutes: 1, script: { scenes: [{ id: 'x', heading: 'Pier', location: pier.id, beats: [{ id: 'b', kind: 'line', speaker: nami.id, text: 'Hold the line' }, { id: 'c', kind: 'line', speaker: kai.id, text: 'Hold the line' }] }] } }) };
}

test('one task takes a script to a finished episode, retries a failed drawing and can be run again for nothing', async () => {
  const { s, e } = story('Auto'), notes = []; Entities.update(e.id, { data: { ...Entities.get(e.id).data, plan: { ...Entities.get(e.id).data.plan, together: false } } });
  assert.ok((await estimate(s, e)).guess > 0, 'priced before there are shots');
  fail = [1, 4]; // the set, then a shot
  const r = await makeEpisode(s.id, { id: e.id, step: (p) => p.note && notes.push(p.note) });
  fail = [];
  assert.equal(r.failed, 0, r.error);
  const d = Entities.get(e.id).data, shots = d.scenes[0].shots;
  assert.deepEqual([...new Set(notes)], ['Storyboard', 'Sound cues', 'Pictures', 'Staging scenes', 'Staging scenes, 1 of 1', 'Clips', 'Narrator and sound']);
  assert.ok(shots.every((f) => f.image)); assert.ok(d.scenes[0].plate, 'the set is drawn'); assert.ok(shots[0].key, 'key shots from the sound pass');
  assert.equal(shots.at(-1).move === 'Made up move', false); assert.deepEqual(shots.at(-1).fx, ['Dust']);
  assert.deepEqual(calls.speech.map((b) => [b.text, b.voice]), [['[Nobody](/nˈQbədi/) slept.', 'kokoro:bm_george']], 'only the narrator is recorded');
  assert.ok(shots.filter((f) => f.dialogue?.some((d) => d.speaker)).every((f) => f.video && f.spoken === f.video));
  // The shot before the one that runs on ends on its opening picture.
  assert.equal(calls.video.filter((b) => (b.frame_images || []).some((x) => x.frame_type === 'last_frame')).length, 1);
  const spent = [calls.image.length, calls.video.length, calls.speech.length, calls.shots];
  await makeEpisode(s.id, { id: e.id });
  assert.deepEqual([calls.image.length, calls.video.length, calls.speech.length, calls.shots], spent);
});

test('stopping after the key frames buys no clips; a run without a script or summary says so', async () => {
  const { s, e } = story('Frames'), before = calls.video.length;
  await makeEpisode(s.id, { id: e.id, until: 'frames' });
  assert.ok(frames(Entities.get(e.id)).every((x) => x.f.image)); assert.equal(calls.video.length, before);
  const bare = Entities.create(s.id, 'episode', 'Bare', { number: 2 });
  await assert.rejects(makeEpisode(s.id, { id: bare.id }), /summary or script/);
});

test('stopping mid-run keeps what is done and the next run finishes it', async () => {
  const { s, e } = story('Stop'), ac = new AbortController();
  await assert.rejects(makeEpisode(s.id, { id: e.id, signal: ac.signal, step: (p) => p.done >= 2 && p.note === undefined && Entities.get(e.id).data.scenes?.[0]?.plate && ac.abort() }));
  const n = frames(Entities.get(e.id)).filter((x) => x.f.image).length; assert.ok(n < 6);
  assert.equal((await makeEpisode(s.id, { id: e.id })).failed, 0);
});

test('a silent repeat takes the clip of the shot it returns to', async () => {
  const { s, e } = story('Reel');
  Entities.update(e.id, { data: { ...Entities.get(e.id).data, cues: [{ id: 'q', kind: 'sfx' }], scenes: [{ id: 's', shots: [{ id: '1', key: true, duration: 3, cast: [], action: 'Waves' }, { id: '2', key: true, bank: '1', duration: 3, cast: [] }] }] } });
  const n = calls.video.length; await director.run(s.id, { id: e.id, emit() {} });
  const [a, b] = Entities.get(e.id).data.scenes[0].shots; assert.ok(a.video && a.video === b.video); assert.equal(calls.video.length, n + 1);
});

test('an episode keeps the model it was started with until the choice is changed', async () => {
  const { e } = story('Lock'), now = await engineFor(e, 'image');
  const other = ['google/gemini-9-flash-image', 'google/gemini-3.1-flash-image'].find((m) => m !== now.model);
  keepEngine(e.id, 'image', now, other);
  assert.equal((await engineFor(Entities.get(e.id), 'image')).model, other);
  Settings.set('routing', { mode: 'cheap' }); assert.equal((await engineFor(Entities.get(e.id), 'image')).model, (await engineFor(e, 'image')).model); Settings.set('routing', { mode: 'balanced' });
});
