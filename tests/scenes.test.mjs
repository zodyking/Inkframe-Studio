import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PNG } from 'pngjs';

const root = mkdtempSync(join(tmpdir(), 'ink-scenes-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Assets, Secrets, Settings } = await import('../server/db.mjs');
const B = await import('../shared/blocking.js');
const T = await import('../shared/scenetext.js');
const { reviewCode } = await import('../shared/scenecheck.js');
const { drawView, visible, PERSON } = await import('../shared/raster.js');
const { POSE_NAMES } = await import('../shared/poses.js');
const C = await import('../shared/continuity.js');
const S = await import('../shared/shots.js');
const { cameraAt, eye, seen, sides } = await import('../shared/stage.js');
const { keepBoard } = await import('../shared/board.js');
const { block, blockAll, toBlock } = await import('../server/ai/blocking.mjs');
const { film } = await import('../server/ai/film.mjs');
const { savePack } = await import('../server/ai/pack.mjs');
const { generateFor } = await import('../server/ai/media.mjs');
const director = await import('../server/ai/director.mjs');
const host = await import('../server/ai/host.mjs');
const { follows, videoPrice } = await import('../shared/budget.js');
// Stands in for Cloudflare's program: it announces the address it was given.
const TUNNEL = process.env.INKFRAME_TUNNEL = join(root, 'tunnel.mjs');
writeFileSync(TUNNEL, `#!${process.execPath}\nconsole.error('| ' + process.argv.at(-1) + ' |'); setInterval(() => {}, 1e3);\n`, { mode: 0o755 });
after(() => host.stop());

const g = { k: { id: 'k', type: 'character', name: 'Kaede Akabane', data: { height: '160 cm' } }, o: { id: 'o', type: 'character', name: 'Goro', data: { height: '190 cm' } }, l: { id: 'l', type: 'location', name: 'Dojo', data: {} } };
const cast = (...ids) => ids.map((id) => ({ id }));
const frames = [{ id: 'a', label: '1', duration: 2, cast: cast('k', 'o') }, { id: 'b', label: '2', duration: 2, cast: cast('k', 'o') }], people = { k: 'Kaede Akabane', o: 'Goro' }, heights = { k: 1.6, o: 1.9 };
const EXAMPLE = T.SCENE_LANGUAGE.split('shots of 2 s:\n')[1];
const read = (text, more = {}) => { const r = T.parseScene(text, { people, frames, ...more }); assert.deepEqual(r.errors, []); return r.blocking; };

test('scene code reads back as it was written, and the example given to the AI is sound', () => {
  const b = read(EXAMPLE), text = T.printScene(b, { people, frames });
  assert.deepEqual(read(text), b);
  assert.equal(b.people.k.keys[2].pace, 'dash'); assert.equal(b.shots.b.cam[1].look.part, 'chest'); assert.equal(b.props[0].keys[0].by, 'k');
  // Renaming somebody changes the code people see, never the scene.
  assert.match(T.printScene(b, { people: { ...people, o: 'Gorou' }, frames }), /faces "Gorou"/);
  const sc = B.openScene(b, { frames, heights }); assert.deepEqual(reviewCode(sc, { name: (x) => people[x] }), []);
  const p = T.parseScene(T.PANEL_LANGUAGE.split('two panels:\n')[1], { people, frames: [{ id: 'a', label: '1.1' }, { id: 'b', label: '1.2' }] }); assert.deepEqual(p.errors, []); assert.equal(p.blocking.shots.b.from, 2.8);
});

test('mistakes are named by line and the rest is still read', () => {
  const r = T.parseScene('wall "W" at 0 0 size 4 3\nperson "Kaede"\n  0 at 1 1 moonwalk\n  2 at 2 1\nshot 9 from 0\nshot 1 from 0\n  0 at 0 5 look "Nobody"\nhello', { people, frames });
  assert.deepEqual(r.errors.map((e) => e.line), [3, 5, 7, 8]); assert.equal(r.blocking.people.k.keys.length, 2); assert.ok(r.blocking.shots.a);
  assert.deepEqual(Object.keys(T.parseScene('person "Gate guard"\n 0 at 0 0', { people, frames }).blocking.people), ['extra:Gate guard']);
});

test('people walk the way they were told: no jumps, feet on the ground, facing where they go', () => {
  const b = read('platform "Stage" at 6 0 size 4 0.5 4\nperson "Kaede"\n 0 at 0 0 faces 180\n 1 at 0 0\n 4 at 4 0\n 6 at 6 2\n 7 at 6 0 sit'), sc = B.openScene(b, { frames, heights });
  let was = null;
  for (let t = 0; t <= 8; t += 1 / 24) {
    const p = sc.person('k', t); if (was) assert.ok(Math.hypot(p.x - was.x, p.z - was.z) < 0.16, `jumps at ${t.toFixed(2)}`); was = p;
    const low = Math.min(...p.bones.flatMap((q) => [q.a[1] - q.ra, q.b[1] - q.rb])) - p.y; assert.ok(low > -0.03 && low < 0.06, `${low} off the floor at ${t.toFixed(2)}`);
  }
  assert.equal(Math.round(sc.person('k', 0.5).face), -180); assert.ok(Math.abs(sc.person('k', 2.5).face - 90) < 8, 'turns into the path');
  assert.equal(sc.person('k', 7.5).y, 0.5, 'stands on the stage'); assert.ok(sc.person('k', 7.5).parts.head[1] < 1.9, 'sitting');
});

test('every pose keeps the body in one piece and on the floor', () => {
  for (const pose of POSE_NAMES) { const sc = B.openScene({ people: { k: { keys: [{ t: 0, x: 0, z: 0, pose }] } } }, { frames, heights }), p = sc.person('k', 1); assert.ok(p.parts.head.every(Number.isFinite), pose); assert.ok(Math.min(...p.bones.flatMap((q) => [q.a[1] - q.ra, q.b[1] - q.rb])) > -0.04, pose); assert.ok(p.top < 2.2 && p.top > 0.1, pose); }
});

test('a cut changes the camera and never the people', () => {
  const b = read(EXAMPLE), sc = B.openScene(b, { frames, heights }), end = sc.look('a', 2), next = sc.look('b', 0);
  assert.equal(end.t, next.t); assert.deepEqual(end.people.map((p) => p.parts.head), next.people.map((p) => p.parts.head));
  assert.notDeepEqual(eye(end.cam).pos, eye(next.cam).pos);
  // Without its own start, a shot carries on where the last one ended.
  const c = B.clockOf({ shots: {} }, frames); assert.equal(c.get('b').from, 2);
});

test('a shot without camera lines is framed from its size, and goes along with somebody who walks', () => {
  const b = read('person "Kaede"\n 0 at -4 0\n 3 at 4 0'), list = [{ ...frames[0], duration: 3, cast: cast('k'), shot: 'Medium', move: 'Tracking' }], sc = B.openScene(b, { frames: list, heights });
  for (const t of [0, 0.75, 1.5, 2.25, 3]) { const v = sc.look('a', t), q = v.at(v.people[0].parts.head); assert.ok(Math.abs(q.x) < 0.8 && Math.abs(q.y) < 0.5, `in frame at ${t}`); }
});

test('the look-over finds who is hidden, repeated, through a wall or swapped', () => {
  const b = read(`wall "Gate" at 0 0 size 6 3 0.3\nperson "Kaede"\n 0 at 0 -2\n 2 at 0 2\nperson "Goro"\n 0 at 2 -2\n 2 at 2 -2\nshot 1 from 0\n 0 at 0 6 up 1.4 look "Goro"\nshot 2 from 0\n 0 at 0 -8 up 1.4 look "Goro"`);
  const kinds = (x) => reviewCode(B.openScene(x, { frames, heights }), { name: (id) => people[id] }).map((n) => n.kind);
  const k = kinds(b); for (const x of ['wall', 'hidden', 'again', 'line']) assert.ok(k.includes(x), `${x} in ${k}`);
  assert.ok(kinds(read('person "Kaede"\n 0 at 0 0\n 1 at 30 0')).includes('speed')); assert.ok(!kinds(read('person "Kaede"\n 0 at 0 0\n 1 at 30 0 dash')).includes('speed'));
});

test('the picture knows which pixel is whom, and hides what is behind a wall', () => {
  const b = read('wall "W" at 0 0 size 2 3 0.2\nperson "Kaede"\n 0 at 0 -1\nperson "Goro"\n 0 at 2 0\nshot 1 from 0 lens 24\n 0 at 0 6 up 1.4 look 0 0 up 1'), sc = B.openScene(b, { frames, heights }), v = sc.look('a', 0), r = drawView(sc, v, { w: 320, h: 180 }), n = (id) => r.ids.reduce((a, x) => a + (x === PERSON + sc.ids.indexOf(id)), 0);
  assert.equal(n('k'), 0); assert.ok(n('o') > 100); const see = visible(sc, v, ['k', 'o']); assert.ok(see.k.hidden > 0.95); assert.ok(see.o.hidden < 0.1);
});

const episode = (blocking) => ({ id: 'e', type: 'episode', name: 'One', data: { number: 1, scenes: [{ id: 's', location: 'l', time: 'Dusk', shots: [{ id: 'a', duration: 3, cast: cast('k', 'o'), action: 'Kaede strikes', shot: 'Wide' }, { id: 'b', duration: 2, cast: cast('k', 'o'), shot: 'Medium' }], blocking }] } });
test('pictures, words and checks all follow the code', () => {
  const b = read(EXAMPLE), e = episode(b), scene = e.data.scenes[0], [a, z] = scene.shots, f = C.settle(e, scene, a);
  assert.equal(f.lens, 28); assert.ok(f.staged); assert.deepEqual(sides(f, C.peopleIn(g, f)), ['k', 'o']);
  assert.ok(Math.abs(eye(cameraAt(f, C.peopleIn(g, f))).pos[2] - 6.4) < 0.01);
  assert.match(C.shotPrompt(g, { series: { data: {} }, e, scene, frame: a }), /Kaede Akabane on the left of the frame.*in a fighting stance/);
  const words = S.motionPrompt(g, { frame: C.settle(e, scene, z) }); assert.match(words, /Camera: starts/); assert.match(words, /mid-slash/); assert.doesNotMatch(words, /locked off/);
  assert.match(S.motionPrompt(g, { frame: C.settle(e, scene, z), film: true }), /the orange figure is Kaede Akabane/);
  // A change later in the scene leaves a finished picture alone; moving somebody in it does not.
  const sig = (x) => C.pictureSig(x, x.data.scenes[0], x.data.scenes[0].shots[0]), later = structuredClone(b), moved = structuredClone(b); later.people.o.keys.at(-1).x = 9; moved.people.o.keys[0].x = 3;
  assert.equal(sig(episode(later)), sig(e)); assert.notEqual(sig(episode(moved)), sig(e));
  assert.equal(keepBoard(e.data.scenes, [{ id: 'n', location: 'l', time: 'Dusk', shots: [{ id: 'q', action: 'Kaede strikes', cast: cast('k', 'o') }] }])[0].blocking, b);
  assert.equal(seen(f, C.peopleIn(g, f)).length, 2);
});

test('manga panels in one place share a scene, and code ties them together', () => {
  const p = (id, location) => ({ id, location, cast: cast('k') }), e = { id: 'c', type: 'chapter', data: { number: 1, pages: [{ id: '1', panels: [p('1', 'l'), p('2', '')] }, { id: '2', panels: [p('3', 'l'), p('4', 'm'), p('5', 'l')] }] } };
  const list = B.scenesOf(e); assert.deepEqual(list.map((s) => s.labels), [['1.1', '1.2', '2.1'], ['2.2'], ['2.3']]);
  const b = T.parseScene('person "Kaede"\n 0 at 0 0 guard\n 2 at 3 0 kick\npanel 1.1 from 0\n 0 at 0 4 up 1.4 look "Kaede"\npanel 1.2 from 2\n 0 at 3 4 up 1.4 look "Kaede"', { people, frames: list[0].frames.map((f, i) => ({ ...f, label: list[0].labels[i] })) }).blocking;
  const data = B.withBlocking(e, list[0].key, b, 'st1'), now = { ...e, data }, again = B.scenesOf(now); assert.equal(again[0].key, 'st1'); assert.equal(Object.keys(data.stagings[0].blocking.shots).length, 3);
  const f = C.settle(now, null, now.data.pages[0].panels[1]); assert.equal(f.marks.k.x, 3); assert.match(C.shotPrompt(g, { series: { data: {} }, e: now, scene: null, frame: now.data.pages[0].panels[1] }), /mid-kick/);
  assert.equal(C.settle(now, null, now.data.pages[1].panels[1]).staged, undefined);
  assert.deepEqual(B.withBlocking(now, 'st1', undefined).stagings, []);
});

test('the motion film is a real video, as long as asked', async () => {
  const b = read(EXAMPLE), r = await film({ b, frames, heights, ids: ['b'], w: 320, h: 180, fps: 12, seconds: 3 });
  assert.equal(r.seconds, 3); assert.equal(r.buf.subarray(4, 8).toString(), 'ftyp'); assert.ok(r.buf.includes('avc1'));
});

// ---------- With a stand-in OpenRouter ----------
const calls = { chat: [], image: [], video: [] }; let replies = [], refuse = 0;
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
const OMNI = { id: 'google/gemini-omni-1.2-flash', name: 'Omni', created: 9, supported_durations: [3, 4, 5, 6, 8, 10], supported_resolutions: ['720p'], supported_frame_images: ['first_frame', 'last_frame'], generate_audio: true, supported_aspect_ratios: ['16:9'] };
const online = globalThis.fetch; let seenFilm;
globalThis.fetch = async (url, opt = {}) => {
  const u = String(url); if (u.startsWith('http://127.0.0.1')) return online(url, opt);
  if (u.includes('dns-query')) return json({ Answer: [{ data: '1.1.1.1' }] });
  const body = opt.body ? JSON.parse(opt.body) : null;
  if (u.endsWith('/images/models')) return json({ data: [{ id: 'openai/gpt-image-2.6-sunburst', name: 'S', supported_parameters: { aspect_ratio: { values: ['16:9', '3:4', '1:1'] }, input_references: { max: 6 } } }] });
  if (u.endsWith('/videos/models')) return json({ data: [{ ...OMNI, id: 'bytedance/seedance-2.0-mini', created: 1, supported_durations: [4, 5, 6] }, OMNI] });
  if (u.endsWith('/models')) return json({ data: [{ id: 'openai/gpt-6.2-sol', name: 'Sol', created: 5, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] } }] });
  if (u.endsWith('/images')) { calls.image.push(body); return json({ data: [{ b64_json: PNG.sync.write(new PNG({ width: 32, height: 18 })).toString('base64'), media_type: 'image/png' }], usage: { cost: 0.04 } }); }
  if (u.endsWith('/videos')) { calls.video.push(body); if (refuse-- > 0) return json({ error: { message: 'video references are not supported' } }, 400); return json({ id: 'v', polling_url: 'https://x/poll' }); }
  if (u === 'https://x/poll') { const at = calls.video.at(-1)?.input_references?.[0]?.video_url?.url; if (at?.startsWith('http')) seenFilm = await online(at, { headers: { range: 'bytes=4-7' } }).then(async (r) => ({ status: r.status, type: r.headers.get('content-type'), text: await r.text(), robots: await online(new URL('/robots.txt', at)).then((x) => x.text()), other: (await online(new URL('/x.mp4', at))).status })); }
  if (u === 'https://x/poll') return json({ status: 'completed', urls: ['https://x/clip.mp4'], usage: { cost: 0.3 } });
  if (u.endsWith('.mp4')) return new Response(Buffer.from('mp4'), { headers: { 'content-type': 'video/mp4' } });
  if (u.endsWith('/chat/completions')) { calls.chat.push(body); return json({ choices: [{ message: { content: replies.length > 1 ? replies.shift() : replies[0] } }], usage: { cost: 0.02 } }); }
  return json({}, 404);
};
const wait = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => wait(fn, ms >= 1000 && ms <= 10000 ? 0 : ms, ...a);
Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
function story() {
  const s = Series.create('Duel', {}), art = () => Assets.add(s.id, { kind: 'image', mime: 'image/png', buf: PNG.sync.write(new PNG({ width: 4, height: 4 })), name: 'f' }).id;
  const k = Entities.create(s.id, 'character', 'Kaede', { views: [{ slot: 'Front', asset: art() }] }), o = Entities.create(s.id, 'character', 'Goro', { views: [{ slot: 'Front', asset: art() }] }), l = Entities.create(s.id, 'location', 'Dojo', {});
  const shots = (n) => [1, 2].map((i) => ({ id: `${n}${i}`, duration: 2, cast: cast(k.id, o.id), action: 'They fight', key: true, dialogue: [] }));
  const e = Entities.create(s.id, 'episode', 'One', { number: 1, format: 'full', plan: { check: false, grid: false }, scenes: [{ id: 's1', location: l.id, time: 'Day', shots: shots('a') }, { id: 's2', location: l.id, time: 'Night', shots: shots('b') }] });
  return { s, k, o, l, e, art };
}

test('the AI writes a scene, sees it drawn, and fixes what was wrong', async () => {
  const { s, e, l } = story(), broken = EXAMPLE.replace('windup', 'charging');
  replies = [broken, `\`\`\`\n${EXAMPLE}\n\`\`\``]; calls.chat = [];
  const r = await block(s.id, { id: e.id, key: 's1' }); assert.equal(r.errors, 0); assert.ok(Math.abs(r.cost - 0.04) < 1e-9);
  const now = Entities.get(e.id).data.scenes[0]; assert.equal(Object.keys(now.blocking.people).length, 2); assert.ok(now.blocking.shots.a2.cam.length === 2);
  const second = JSON.stringify(calls.chat[1].messages); assert.match(second, /charging/); assert.match(second, /image_url/);
  assert.equal(Entities.get(l.id).data.stage.length, 2, 'the place keeps its set');
  // The next scene there gets the same set, whatever the writer does.
  replies = [EXAMPLE.replace('size 12 3.4 0.2', 'size 5 9 1')]; await block(s.id, { id: e.id, key: 's2' }); assert.equal(Entities.get(e.id).data.scenes[1].blocking.set[1].w, 12); assert.match(JSON.stringify(calls.chat.at(-1).messages), /already has its set/);
  // A comment changes the code, says where it points, and keeps the old version.
  replies = [EXAMPLE.replace('slide guard', 'slide knees')]; await block(s.id, { id: e.id, key: 's1', instruction: 'Goro should drop to his knees', at: { frameId: 'a2', t: 1.2, who: ['Goro'] } });
  const b = Entities.get(e.id).data.scenes[0].blocking; assert.equal(b.past.length, 1); assert.equal(b.past[0].label, 'Goro should drop to his knees'); assert.match(JSON.stringify(calls.chat.at(-1).messages), /about shot 2 at 1.2 s into it, pointing at Goro/);
  // Comments kept with the scene go to the AI together, and each one gets its answer back.
  const put = (talk) => { const c = Entities.get(e.id); Entities.update(e.id, { data: { ...c.data, scenes: c.data.scenes.map((x, i) => (i ? x : { ...x, blocking: { ...x.blocking, talk } })) } }); };
  put([{ id: 'c1', text: 'Lower the sword', f: 'a1', t: 0.5, f2: 'a2', t2: 1, who: ['Goro'], box: [0.1, 0.1, 0.4, 0.5] }, { id: 'c2', text: 'Closer', f: 'a2', t: 0, box: [0.5, 0.25] }, { id: 'c3', text: 'Not yet', f: 'a1', t: 0 }]);
  replies = [`# 1: The sword is down now.\n${EXAMPLE}`]; await block(s.id, { id: e.id, key: 's1', talk: ['c1', 'c2'] });
  const asked = JSON.stringify(calls.chat.at(-1).messages) + JSON.stringify(calls.chat.at(-2).messages); assert.match(asked, /1\. from 0\.5 s into shot 1 to 1 s into shot 2, pointing at Goro: Lower the sword/); assert.match(asked, /2\. 0 s into shot 2, pointing 50% across and 25% down the picture: Closer/); assert.doesNotMatch(asked, /Not yet/);
  const said = Entities.get(e.id).data.scenes[0].blocking; assert.deepEqual(said.talk.map((c) => [c.done, c.reply]), [[true, 'The sword is down now.'], [true, 'Changed'], [undefined, undefined]]); assert.equal(said.past.at(-1).label, 'Lower the sword'); assert.equal(said.past.at(-1).b.talk, undefined);
  await assert.rejects(block(s.id, { id: e.id, key: 's1', talk: ['c1'] }), /comments are gone/);
  replies = ['I cannot help with that']; await assert.rejects(block(s.id, { id: e.id, key: 's1' }), /did not write a scene/); assert.equal(Entities.get(e.id).data.scenes[0].blocking.past.length, 2);
});

test('a run stages new scenes, draws from the code and films clips that follow it', async () => {
  const { s, e } = story(); replies = [EXAMPLE]; Object.assign(calls, { chat: [], image: [], video: [] }); Entities.update(e.id, { data: { ...Entities.get(e.id).data, plan: { ...Entities.get(e.id).data.plan, together: false } } });
  assert.equal(toBlock(e).length, 2);
  const r = await director.run(s.id, { id: e.id, emit() {} }); assert.equal(r.failed, 0, r.error);
  const d = Entities.get(e.id).data; assert.ok(d.scenes.every((x) => x.blocking)); assert.equal(toBlock(Entities.get(e.id)).length, 0);
  assert.ok(calls.image.filter((b) => /Reference image 1: the exact 3D layout/.test(b.prompt)).length === 4);
  assert.equal(calls.video.length, 4);
  for (const b of calls.video) { assert.equal(b.model, OMNI.id); assert.equal(b.task, 'generate'); assert.equal(b.frame_images, undefined); assert.match(b.input_references[0].video_url.url, /^data:video\/mp4;base64,/); assert.equal(b.input_references.length, 4); assert.match(b.prompt, /rough 3D blocking/); }
  assert.equal(calls.video.find((b) => b.duration !== 3), undefined, '2 s shots are bought at 3 s');
  // The user's own clip model wins, and fetches the film from a link that is gone once the clip is made.
  const mini = 'bytedance/seedance-2.0-mini', own = { ...d, plan: { ...d.plan, model: mini } }; Entities.update(e.id, { data: own }); await director.makeClip(s.id, { id: e.id, frame: 's0.f0' });
  const b = calls.video.at(-1), at = b.input_references[0].video_url.url; assert.equal(b.model, mini); assert.equal(b.frame_images, undefined); assert.match(at, /^http:.*\/[0-9a-f]{36}\.mp4$/); assert.equal(b.task, undefined);
  assert.deepEqual(seenFilm, { status: 206, type: 'video/mp4', text: 'ftyp', robots: 'User-agent: *\nAllow: /\n', other: 404 }); assert.equal((await online(at)).status, 404);
  // With links off it is told the moves in words.
  Settings.set('prefs', { filmLinks: false }); await director.makeClip(s.id, { id: e.id, frame: 's0.f0' }); Settings.set('prefs', {});
  assert.ok(calls.video.at(-1).frame_images); assert.match(calls.video.at(-1).prompt, /Camera: starts/);
  // No link, no clip: nothing is bought that ignores the scene.
  await host.stop(); const n = calls.video.length; process.env.INKFRAME_TUNNEL = join(root, 'missing'); await assert.rejects(director.makeClip(s.id, { id: e.id, frame: 's0.f0' }), /No link could be made/); assert.equal(calls.video.length, n); process.env.INKFRAME_TUNNEL = TUNNEL;
  // Refused films fall back to the picture.
  Entities.update(e.id, { data: d }); refuse = 1; await director.makeClip(s.id, { id: e.id, frame: 's0.f0' }); refuse = 0; assert.ok(calls.video.at(-1).frame_images);
});

test('a chapter works the same way', async () => {
  const { s, k, l } = story(), panel = (id) => ({ id, location: l.id, cast: cast(k.id), action: 'Kaede waits', dialogue: [] });
  const c = Entities.create(s.id, 'chapter', 'Ch', { number: 1, pages: [{ id: 'p', layout: '2-rows', panels: [panel('x'), panel('y')] }] });
  replies = ['person "Kaede"\n 0 at 0 0 crossed\n 2 kneel\npanel 1.1 from 0 lens 50\n 0 at 0 3 up 1.4 look "Kaede"\npanel 1.2 from 2 lens 35\n 0 at 1.5 2 up 1 look "Kaede"'];
  const r = await blockAll(s.id, { id: c.id }); assert.deepEqual([r.ok, r.failed], [1, 0]);
  const now = Entities.get(c.id); assert.equal(now.data.stagings.length, 1); calls.image = [];
  await generateFor(s.id, { id: c.id, frame: 'p0.f1' }); assert.match(calls.image[0].prompt, /Reference image 1: the exact 3D layout of this picture: the orange figure is Kaede/); assert.match(calls.image[0].prompt, /down on one knee/); assert.ok(framesDrawn(c.id));
});
test('a narrow panel steps back to fit its people', () => {
  const b = read(EXAMPLE), one = [{ id: 'a', shot: 'Medium', cast: cast('k', 'o') }], bare = { ...b, shots: { a: { from: 0 } } };
  const far = (shapes) => B.openScene(bare, { frames: one, still: true, shapes }).camera('a', 0).dist; assert.ok(far({ a: 0.6 }) > far({}) * 1.3); assert.equal(far({ a: 16 / 9 }), far({}));
  const sc = B.openScene(bare, { frames: one, still: true, shapes: { a: 0.6 } }), v = sc.look('a', 0); for (const p of v.people) assert.ok(Math.abs(v.at(p.parts.head).x) < 0.3, p.id);
});
const framesDrawn = (id) => Entities.get(id).data.pages[0].panels[1].drawn;

test('a scene can be taken to other programs', async () => {
  const { s, e } = story(); replies = [EXAMPLE]; await block(s.id, { id: e.id, key: 's1' });
  const r = await savePack(s.id, { id: e.id, key: 's1', all: true, w: 320, h: 180 }, join(root, 'out')); const files = readdirSync(r.dir);
  for (const f of ['whole scene.mp4', 'scene code.txt', 'shot 1.mp4', 'shot 1 depth.mp4', 'shot 2 first frame.png', 'shot 2 prompt.txt']) assert.ok(files.includes(f), f);
});

test('film links: which models, what they cost, which program is run', () => {
  assert.ok(follows({ id: 'google/gemini-omni-1.2-flash' })); assert.ok(!follows({ id: 'bytedance/seedance-2.6' })); assert.ok(follows({ id: 'bytedance/seedance-2.6' }, true)); assert.ok(!follows({ id: 'google/veo-3.1' }, true));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
  near(videoPrice({ skus: { video_tokens: '0.0000035', video_tokens_with_video_input: '0.0000021' } }, { film: true }), 0.09072);
  near(videoPrice({ skus: { duration_seconds_720p: '0.1', input_video_seconds_720p: '0.1' } }, { film: true }), 0.2);
  near(videoPrice({ skus: { duration_seconds: '0.13' } }, { film: true }), 0.13);
  const from = 'https://github.com/cloudflare/cloudflared/releases/download/', a = { name: 'c.exe', size: 5, digest: `sha256:${'a'.repeat(64)}`, browser_download_url: `${from}1/c.exe` };
  assert.equal(host.pickBuild({ assets: [a] }, 'c.exe', from).size, 5);
  for (const bad of [{ digest: null }, { browser_download_url: 'https://evil.example/c.exe' }, { name: 'other' }]) assert.equal(host.pickBuild({ assets: [{ ...a, ...bad }] }, 'c.exe', from), null);
});
