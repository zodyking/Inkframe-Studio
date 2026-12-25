import test from 'node:test';
import assert from 'node:assert/strict';
import { barSteps, unitSteps, currentStep, nextFor, seriesSteps, nextUp } from '../shared/workflow.js';
import { approve } from '../shared/director.js';

const scene = { id: 's', beats: [{ id: 'b', kind: 'action', text: 'x' }] };
const chapter = (data = {}) => ({ id: 'c1', type: 'chapter', name: 'One', updated: 1, data: { number: 1, synopsis: 'plan', ...data } });
const signed = (e, ...stages) => stages.reduce((x, s) => ({ ...x, data: { ...x.data, stages: approve(x, s) } }), e);
const pages = (image) => [{ id: 'p', layout: 'splash', panels: [{ id: 'f', image, cast: [{ id: 'k' }] }] }];

test('a chapter walks script, storyboard, art, publish, finished', () => {
  assert.equal(nextFor(chapter({ synopsis: '' })).label, 'Write the summary');
  assert.equal(nextFor(chapter()).label, 'Write the script');
  const written = chapter({ script: { scenes: [scene] } });
  assert.equal(nextFor(written).label, 'Approve the script');
  assert.equal(nextFor(signed(written, 'script')).label, 'Storyboard the pages');
  const boarded = signed(chapter({ script: { scenes: [scene] }, pages: pages() }), 'script', 'board');
  assert.equal(nextFor(boarded).label, 'Draw 1 panel');
  const drawn = signed(chapter({ script: { scenes: [scene] }, pages: pages('img') }), 'script', 'board');
  assert.equal(currentStep(drawn).id, 'delivery');
  assert.ok(unitSteps({ ...drawn, data: { ...drawn.data, status: 'Done' } }).every((s) => s.status === 'approved'));
});

test('episode steps are never locked and route to the editor', () => {
  const ep = { id: 'e', type: 'episode', name: 'Ep', updated: 1, data: { number: 1, scenes: [{ id: 's', shots: [{ id: 'f', duration: 3 }] }] } };
  assert.ok(unitSteps(ep).every((s) => s.open && s.status !== 'locked'));
  assert.equal(currentStep(ep).id, 'board', 'shots without a script do not go back for one');
  assert.equal(nextFor(ep).label, 'Draw 1 panel');
  assert.deepEqual(unitSteps(ep).map((s) => s.label), ['Summary', 'Script', 'Storyboard', 'Shoot', 'Edit']);
  const drawn = structuredClone(ep); drawn.data.scenes[0].shots[0].image = 'i';
  assert.equal(unitSteps(drawn)[2].status, 'approved', 'a drawn board is done'); assert.equal(currentStep(drawn).id, 'production');
  assert.equal(unitSteps(ep).at(-1).sub, 'edit');
});

test('home starts at the premise and puts undrawn cast before their pictures', () => {
  assert.deepEqual(nextUp({ data: {} }, {}).map((n) => n.view), ['story', 'story', 'characters', 'story']);
  const series = { data: { logline: 'x', artStyle: 'y', tone: 'z', story: 's' } };
  const boarded = signed(chapter({ script: { scenes: [scene] }, pages: pages() }), 'script', 'board');
  const kai = { id: 'k', type: 'character', name: 'Kai', data: {} };
  assert.deepEqual(nextUp(series, { character: [kai], chapter: [boarded] }).map((n) => n.label), ['Design Kai', 'Draw 1 panel']);
  assert.equal(seriesSteps(series, {}).find((s) => s.id === 'story').status, 'done');
});

test('work written before summaries existed does not go back for one', () => {
  const old = chapter({ synopsis: '', script: { scenes: [scene] } });
  assert.equal(nextFor(old).label, 'Approve the script');
  assert.equal(unitSteps(old)[0].status, 'todo');
});

test('of many planned chapters only the first is next', () => {
  const series = { data: { logline: 'x', artStyle: 'y', story: 's' } };
  const list = [3, 1, 2].map((n) => ({ ...chapter({ number: n }), id: 'c' + n, name: 'N' + n, updated: n }));
  const kai = { id: 'k', type: 'character', name: 'Kai', data: { views: [{ slot: 'Front', asset: 'a' }] } };
  const todo = nextUp(series, { character: [kai], chapter: list });
  assert.deepEqual(todo.map((n) => [n.label, n.id]), [['Write the script', 'c1']]);
});

test('the step bar ends an episode with its export, without counting it as work', () => {
  const ep = (scenes, status) => ({ id: 'e1', type: 'episode', name: 'One', updated: 1, data: { number: 1, scenes, status } });
  const bare = barSteps(ep([])).at(-1), cut = ep([{ id: 's', shots: [{ id: 'f', image: 'img' }] }]);
  assert.deepEqual([bare.id, bare.open], ['export', false]);
  assert.equal(barSteps(cut).at(-1).open, true);
  assert.equal(barSteps(ep(cut.data.scenes, 'Done')).at(-1).status, 'approved');
  assert.ok(!unitSteps(cut).some((s) => s.id === 'export'));
  assert.equal(barSteps(chapter()).at(-1).id, 'delivery');
});
