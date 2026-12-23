import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { keepBoard, unapproves, runtime, cutNo } from '../shared/board.js';
import { applyOps } from '../shared/editor.js';
import { checkCut } from '../shared/continuity.js';

const shot = (id, action, more = {}) => ({ id, action, shot: 'Medium', cast: [{ id: 'a' }], dialogue: [], duration: 3, ...more });
const scene = (id, shots, more = {}) => ({ id, location: 'l', time: 'Day', shots, ...more });
const ids = (scenes) => scenes.map((s) => s.shots.map((f) => f.id));
const ep = (scenes) => ({ id: 'e', type: 'episode', name: 'E', data: { number: 1, format: 'limited', scenes } });

test('panels are numbered by scene and add up to the running time', () => {
  assert.equal(cutNo(1, 0), '2-1');
  assert.equal(runtime([scene('s', [shot('x', ''), shot('y', '', { duration: 1.5 }), { id: 'z' }])]), 7.5);
});

test('a rewritten scene keeps the art, clips and recorded lines of the shots still in it', () => {
  const before = [scene('s1', [
    shot('x', 'Goro opens the gate', { image: 'i1', video: 'v1', dialogue: [{ id: 'd1', speaker: 'a', text: 'Who goes there?', audio: 'snd', seconds: 2 }] }),
    shot('y', 'Rain falls on the empty street', { image: 'i2', cast: [] }),
  ], { plate: 'set1' })];
  const after = [scene('n1', [
    shot('n2', 'Rain falls on the empty street', { cast: [] }),
    shot('n3', 'A brand new moment'),
    shot('n4', 'Goro kicks it open', { shot: 'Close-up', dialogue: [{ id: 'd9', speaker: 'a', text: 'Who goes there?!' }] }),
  ])];
  const [s] = keepBoard(before, after);
  assert.deepEqual(ids([s]), [['y', 'n3', 'x']]);
  assert.equal(s.id, 's1'); assert.equal(s.plate, 'set1');
  assert.equal(s.shots[0].image, 'i2'); assert.equal(s.shots[1].image, undefined);
  assert.deepEqual([s.shots[2].image, s.shots[2].video, s.shots[2].shot, s.shots[2].action], ['i1', 'v1', 'Close-up', 'Goro kicks it open']);
  assert.deepEqual([s.shots[2].dialogue[0].id, s.shots[2].dialogue[0].audio, s.shots[2].dialogue[0].text], ['d1', 'snd', 'Who goes there?!']);
});

test('one old shot is never used twice, and a moved scene lets go of its set', () => {
  const before = [scene('s1', [shot('x', 'Goro waits', { image: 'i1' })], { plate: 'set1' })];
  const [s] = keepBoard(before, [scene('n', [shot('n1', 'Goro waits'), shot('n2', 'Goro waits')], { location: 'elsewhere' })]);
  assert.deepEqual(ids([s]), [['x', 'n2']]);
  assert.equal(s.shots[1].image, undefined); assert.equal(s.plate, undefined);
});

test('reused drawings still point at the shot they came from', () => {
  const [s] = keepBoard([scene('s1', [shot('x', 'Goro waits', { image: 'i1' })])], [scene('n', [shot('n1', 'Goro waits'), shot('n2', 'Later', { bank: 'n1' })])]);
  assert.equal(s.shots[1].bank, 'x');
});

test('approved shots come back exactly as they were, even when the rewrite drops them', () => {
  const kept = shot('y', 'Goro bows', { image: 'i2', final: true }), before = [scene('s1', [shot('x', 'Goro waits'), kept, shot('z', 'Goro leaves')])];
  const [same] = keepBoard(before, [scene('n', [shot('n1', 'Goro bows', { shot: 'Wide', duration: 9 })])]);
  assert.deepEqual(same.shots, [kept]);
  const [dropped] = keepBoard(before, [scene('n', [shot('n1', 'Goro waits'), shot('n2', 'Goro leaves')])]);
  assert.deepEqual(ids([dropped]), [['x', 'y', 'z']]);
  assert.deepEqual(ids(keepBoard(before, [])), [['y']]);
});

test('changing the look takes back an approval; timing, sound and the first clip do not', () => {
  const f = shot('x', 'Goro waits', { image: 'i1', final: true });
  assert.ok(unapproves(f, { shot: 'Wide' })); assert.ok(unapproves(f, { image: 'i2' }));
  assert.ok(!unapproves(f, { shot: 'Medium' })); assert.ok(!unapproves(f, { duration: 5, volume: 0.5 })); assert.ok(!unapproves(f, { video: 'v1' }));
  assert.ok(unapproves({ ...f, video: 'v1' }, { video: 'v2' }));
  const run = (op) => applyOps(ep([scene('s', [f])]).data, [op]).scenes[0].shots;
  assert.equal(run({ op: 'set_shot', shot: 'x', set: { angle: 'Low angle' } })[0].final, undefined);
  assert.equal(run({ op: 'set_shot', shot: 'x', set: { duration: 5 } })[0].final, true);
  assert.deepEqual(run({ op: 'duplicate_shot', shot: 'x' }).map((s) => !!s.final), [true, false]);
});

test('scenes move whole, and never off the end', () => {
  const data = ep([scene('s1', [shot('x', '')]), scene('s2', [shot('y', '')]), scene('s3', [shot('z', '')])]).data;
  const order = (op) => applyOps(data, [op]).scenes.map((s) => s.id).join();
  assert.equal(order({ op: 'move_scene', scene: 0, to: 1 }), 's2,s1,s3');
  assert.equal(order({ op: 'move_scene', scene: 0, to: 9 }), 's2,s3,s1');
  assert.equal(order({ op: 'move_scene', scene: 7, to: 0 }), 's1,s2,s3');
});

test('a rule broken on purpose can be waved through', () => {
  const e = ep([scene('s', [shot('x', 'Goro waits'), shot('y', 'Goro waits on')])]), g = { a: { id: 'a', type: 'character', name: 'A', data: { views: [{ slot: 'Front', asset: 'p' }] } }, l: { id: 'l', type: 'location', name: 'L', data: {} } };
  const jump = (x) => checkCut(x, g).find((i) => i.kind === 'jump');
  assert.ok(jump(e)?.ok);
  assert.equal(jump(ep(applyOps(e.data, jump(e).ok).scenes)), undefined);
});

// ---------- Redirecting a scene, through the writer ----------
const root = mkdtempSync(join(tmpdir(), 'ink-board-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const { Series, Entities, Secrets, Settings } = await import('../server/db.mjs');
const { draft } = await import('../server/ai/media.mjs');

test('redirecting one scene gives reworked shots back their pictures, whatever order they come in', async () => {
  Secrets.set('key:openrouter', 'sk'); Settings.set('routing', { mode: 'balanced' });
  const s = Series.create('Board', {}), goro = Entities.create(s.id, 'character', 'Goro', {});
  const f = (id, action, more) => shot(id, action, { cast: [{ id: goro.id }], ...more });
  const scenes = [scene('s1', [f('p', 'Goro sleeps', { image: 'i0' })]), scene('s2', [f('x', 'Goro waits', { image: 'i1' }), f('y', 'Goro bows', { image: 'i2', video: 'v2' })])];
  const e = Entities.create(s.id, 'episode', 'One', { number: 1, format: 'limited', scenes });
  const reply = { scenes: [{ summary: 'Tense', shots: [
    { was: '2.2', shot: 'Close-up', action: 'A slow, cold nod', cast: ['Goro'], duration: 4 },
    { shot: 'Wide', action: 'Wind over the yard', cast: [], duration: 2 },
    { was: '2.2', shot: 'Wide', action: 'Twice claimed', cast: [], duration: 2 },
    { was: '9.9', shot: 'Wide', action: 'Never existed', cast: [], duration: 2 }] }] };
  let asked = '';
  const real = globalThis.fetch;
  globalThis.fetch = async (url, opt = {}) => {
    const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });
    if (!String(url).endsWith('/chat/completions')) return json({ data: [] });
    asked = JSON.parse(opt.body).messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    return json({ choices: [{ message: { content: JSON.stringify(reply) }, finish_reason: 'stop' }], usage: {} });
  };
  try {
    const { patch } = await draft(s.id, { id: e.id, kind: 'scenes', scope: 1, instruction: 'Tense' });
    assert.match(asked, /"was":"2\.1"/); assert.match(asked, /"was":"2\.2"/); assert.doesNotMatch(asked, /"was":"1\.1"/);
    const [next] = keepBoard([scenes[1]], patch.scenes);
    assert.equal(next.shots[0].id, 'y');
    assert.deepEqual([next.shots[0].image, next.shots[0].video, next.shots[0].action], ['i2', 'v2', 'A slow, cold nod']);
    assert.ok(next.shots.slice(1).every((x) => !x.image && x.id && x.id !== 'y'));
    assert.ok(next.shots.every((x) => !('was' in x)));
  } finally { globalThis.fetch = real; }
});
