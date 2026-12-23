import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Jobs } from '../server/jobs.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await wait(5); };

test('tasks run in the background with lane limits and report progress', async () => {
  let running = 0, peak = 0;
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(Jobs.submit({ sid: 's', kind: 'image', lane: 'image' }, async (ctx) => { running++; peak = Math.max(peak, running); ctx.step({ total: 2, done: 1 }); await wait(20); running--; return i; }).id);
  assert.equal(Jobs.get(ids[4]).state, 'queued');
  await until(() => ids.every((id) => Jobs.get(id).state === 'done'));
  assert.equal(peak, 3);
  assert.equal(Jobs.get(ids[2]).result, 2);
  assert.equal(Jobs.get(ids[0]).done, 1);
});

test('cancel aborts a running task and failures keep their message', async () => {
  const a = Jobs.submit({ sid: 's', kind: 'video', lane: 'video' }, (ctx) => new Promise((_, no) => ctx.signal.addEventListener('abort', () => no(new Error('aborted')))));
  const b = Jobs.submit({ sid: 's', kind: 'draft', lane: 'text' }, async () => { throw Object.assign(new Error('bad model'), { code: 'x' }); });
  await until(() => Jobs.get(a.id).state === 'running');
  Jobs.cancel(a.id);
  await until(() => Jobs.get(a.id).state === 'cancelled' && Jobs.get(b.id).state === 'error');
  assert.equal(Jobs.get(a.id).state, 'cancelled');
  assert.equal(Jobs.get(b.id).error, 'bad model');
  assert.ok(!('run' in Jobs.list()[0]));
});

test('work the user is waiting for does not queue behind background writing', async () => {
  let free; const held = new Promise((ok) => { free = ok; });
  const back = [1, 2, 3, 4].map(() => Jobs.submit({ sid: 's', kind: 'profile', lane: 'text' }, () => held).id);
  const a = Jobs.submit({ sid: 's', kind: 'story', lane: 'front' }, async () => 'told');
  await until(() => Jobs.get(a.id).state === 'done');
  assert.equal(Jobs.get(a.id).result, 'told');
  assert.equal(Jobs.get(back[3]).state, 'queued');
  free(); await until(() => back.every((id) => Jobs.get(id).state === 'done'));
});
