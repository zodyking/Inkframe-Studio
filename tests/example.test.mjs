// The example series: a finished project, so nothing in it may be missing or point nowhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const root = mkdtempSync(join(tmpdir(), 'ink-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state');
const { Assets, Entities, Series } = await import('../server/db.mjs');
const { seed } = await import('../server/seed.mjs');
const { LAYOUTS } = await import('../shared/pages.js');
const { stageState, planJobs } = await import('../shared/director.js');
const { MOVE_NAMES, lightOf } = await import('../shared/stage.js');
const { isId } = await import('../shared/schema.js');
const { SAMPLE } = await import('../shared/welcome.js');

const mine = Series.create('Tidebound', { logline: 'Made with an older version' }), s = seed(), all = Entities.all(s.id), of = (t) => all.filter((e) => e.type === t);

test('it comes next to what is already there', () => {
  assert.equal(s.name, SAMPLE); assert.equal(Series.get(mine.id).data.logline, 'Made with an older version');
});

test('every link leads to a record or a picture', () => {
  const ids = new Set([...all.map((e) => e.id), ...Assets.list(s.id).map((a) => a.id)]), own = new Set();
  const walk = (v, k) => { if (Array.isArray(v)) v.forEach((x) => walk(x, k)); else if (v && typeof v === 'object') { if (v.id) own.add(v.id); Object.entries(v).forEach(([a, x]) => walk(x, a)); } };
  all.forEach((e) => walk(e.data)); walk(s.data);
  const check = (v) => { if (Array.isArray(v)) v.forEach(check); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { if (k !== 'id') check(x); }); else if (isId(v)) assert.ok(ids.has(v) || own.has(v), v); };
  all.forEach((e) => check(e.data)); check(s.data);
});

test('the chapter and the episode are finished and hold together', () => {
  const [ch] = of('chapter'), [ep] = of('episode');
  for (const p of ch.data.pages) { assert.ok(LAYOUTS[p.layout], p.layout); assert.equal(p.panels.length, +p.layout[0], p.layout); }
  for (const x of ep.data.scenes) { assert.ok(lightOf(x.light), x.light); for (const f of x.shots) assert.ok(MOVE_NAMES.includes(f.move), f.move); }
  for (const e of [ch, ep]) { const st = stageState(e); assert.equal(st.script.status, 'approved'); assert.equal(st.board.status, 'approved'); }
  for (const e of [ch, ep]) assert.deepEqual(planJobs(e).filter((j) => !j.done).map((j) => `${e.type} ${j.label}`), []);
});

test('everybody and everything has its pictures', () => {
  for (const c of of('character')) assert.equal(c.data.views.length, 8, c.name);
  for (const e of all.filter((x) => ['location', 'item', 'power', 'creature', 'uniform', 'world'].includes(x.type) && x.name !== 'Tokinoma')) assert.ok(e.data.images?.length, e.name);
  for (const f of of('faction')) assert.ok(f.data.crest?.length, f.name);
  assert.ok(s.data.titleArt && s.data.coverArt);
});
