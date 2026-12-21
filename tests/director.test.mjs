import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stageState, approve, builtFrom, planJobs, timeline, fitDurations, layoutFor, sig, scriptText, panelAspect } from '../shared/director.js';

const ep = (data) => ({ id: 'e1', type: 'episode', name: 'Ep', data: { number: 1, ...data } });
const script = { scenes: [{ id: 'a', heading: 'Harbor', beats: [{ id: 'b', kind: 'line', speaker: 'c1', text: 'Hello there' }] }] };
const scenes = [{ id: 's', shots: [
  { id: 'f1', duration: 1, dialogue: [{ id: 'd', speaker: 'c1', text: 'one two three four five six seven eight nine ten' }] },
  { id: 'f2', duration: 4, image: 'img', key: true, dialogue: [] },
] }];

test('stages gate and go stale when an earlier stage changes', () => {
  let e = ep({ script });
  let st = stageState(e);
  assert.equal(st.script.status, 'draft');
  assert.equal(st.board.open, false);
  e = ep({ script, stages: approve(e, 'script') });
  assert.equal(stageState(e).script.status, 'approved');
  assert.equal(stageState(e).board.open, true);
  e = ep({ ...e.data, scenes });
  e = ep({ ...e.data, stages: builtFrom(e) });
  assert.equal(stageState(e).board.status, 'draft');
  // edit the approved script
  e = ep({ ...e.data, script: { scenes: [{ ...script.scenes[0], heading: 'Pier' }] } });
  st = stageState(e);
  assert.equal(st.script.status, 'edited');
  assert.equal(st.board.status, 'stale');
});

test('generated media does not re-open an approved stage', () => {
  const e = ep({ scenes });
  const a = ep({ scenes, stages: approve(e, 'board') });
  const withArt = ep({ ...a.data, scenes: [{ ...scenes[0], shots: scenes[0].shots.map((f) => ({ ...f, image: 'x', video: 'y' })) }] });
  assert.equal(sig(a.data.scenes), sig(withArt.data.scenes));
});

test('jobs follow the delivery format', () => {
  const full = planJobs(ep({ format: 'full', scenes })).map((j) => j.kind);
  assert.deepEqual(full.filter((k) => k === 'video').length, 2);
  const limited = (plan) => planJobs(ep({ format: 'limited', scenes, plan })).filter((j) => j.kind === 'video').map((j) => j.path);
  assert.deepEqual(limited({ speech: false }), ['s0.f1']);
  // Characters speak in clips, so a shot with their lines is animated too.
  assert.deepEqual(limited(), ['s0.f0', 's0.f1']);
  const motion = planJobs(ep({ format: 'motion', scenes, cues: [{ id: 'c', kind: 'music', prompt: 'piano' }] }));
  assert.ok(!motion.some((j) => j.kind === 'video'));
  assert.ok(motion.some((j) => j.kind === 'music'));
  const manga = planJobs({ type: 'chapter', data: { format: 'stills', pages: [{ panels: [{ dialogue: [{ text: 'hi' }] }] }] } });
  assert.deepEqual(manga.map((j) => j.kind), ['image']);
});

test('timeline places shots, lines and cues; fit stretches short shots', () => {
  const tl = timeline(ep({ scenes, cues: [{ id: 'c', kind: 'sfx', at: 'f2', offset: 0.5, duration: 1, prompt: 'x' }] }));
  assert.equal(tl.total, 5);
  assert.equal(tl.shots[1].start, 1);
  assert.equal(tl.cues[0].start, 1.5);
  assert.equal(tl.lines[0].over, true);
  const fit = fitDurations(scenes);
  assert.ok(fit[0].shots[0].duration >= 4);
  assert.equal(fit[0].shots[1].duration, 4);
});

test('helpers', () => {
  assert.equal(layoutFor(4), '4');
  assert.equal(layoutFor(1), '1');
  assert.match(scriptText(script, (x) => (x === 'c1' ? 'Nami' : x)), /NAMI: Hello there/);
});

test('panel art is generated in the shape of its panel', () => {
  assert.equal(panelAspect('splash', 0), '2:3');
  assert.equal(panelAspect('2h', 0), '3:2');
  assert.equal(panelAspect('3', 0), '16:9');
  assert.equal(panelAspect('6', 0), '1:1');
  assert.equal(panelAspect('4', 9), '2:3');
});
