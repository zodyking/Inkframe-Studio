import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { renamer } from '../shared/rename.js';
import { stageState } from '../shared/director.js';

const root = mkdtempSync(join(tmpdir(), 'ink-rename-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state');
const { Entities, Series, Assets } = await import('../server/db.mjs');
const { Jobs } = await import('../server/jobs.mjs');
const { seed } = await import('../server/seed.mjs');

const go = (from, to, text, o) => renamer(from, to, o)?.(text) ?? text;

test('full names, first names, case, possessives and stutters', () => {
  const o = { others: ['Kaede Akabane'], places: ['Akabane Clan'] };
  const r = (t) => go('Goro Akabane', 'Kenji Kurosawa', t, o);
  assert.equal(r('Goro Akabane trains Kaede Akabane. Goro\'s laugh, "G-Goro!" GORO! (Goro-san)'), 'Kenji Kurosawa trains Kaede Akabane. Kenji\'s laugh, "K-Kenji!" KENJI! (Kenji-san)');
  assert.equal(r('goro akabane and goro fight near Gorou'), 'kenji kurosawa and kenji fight near Gorou');
  assert.equal(r('The Akabane Clan mourns.'), 'The Akabane Clan mourns.');
  assert.equal(go('Goro Akabane', 'Kenji Kurosawa', 'Captain Akabane'), 'Captain Kurosawa');
  assert.equal(go('Goro Akabane', 'Goro Kurosawa', 'Goro Akabane, Goro, Akabane'), 'Goro Kurosawa, Goro, Kurosawa');
  assert.equal(go('Goro Akabane', 'Akabane Goro', 'Goro Akabane or Goro'), 'Akabane Goro or Goro');
  assert.equal(go('Goro', 'Goro Akabane', 'Goro ran.'), 'Goro ran.');
  assert.equal(go('Goro', 'Kenji Sato', 'Goro ran.'), 'Kenji ran.');
  assert.equal(go('Goro Akabane', 'Kenji', 'Goro Akabane, Goro'), 'Kenji, Kenji');
  assert.equal(go('五郎', '健二', '五郎は走る'), '健二は走る');
  assert.equal(go('Goro', 'Kenji$&', 'Goro (x)'), 'Kenji$& (x)');
});

test('ordinary words and other people are left alone', () => {
  assert.equal(go('Will Stone', 'Jack Stone', 'Will you follow Will? The king will. Will\'s sword.'), 'Will you follow Jack? The king will. Jack\'s sword.');
  assert.equal(go('Hunter', 'Rin', 'A hunter saw Hunter. Hunter season.'), 'A hunter saw Rin. Hunter season.');
  assert.equal(go('Falcon', 'Rin', 'The falcon circles Falcon', { texts: 'the falcon circles' }), 'The falcon circles Rin');
  assert.equal(go('Blonde Guard', 'Hana Sato', 'Blonde Guard joins the Royal Guard'), 'Hana Sato joins the Royal Guard');
  assert.equal(go('Goro Sato', 'Kenji Sato', 'Goro Tanaka and Goro', { others: ['Goro Tanaka'] }), 'Goro Tanaka and Goro');
  assert.equal(renamer('New character', 'Goro'), null);
  assert.equal(renamer('Goro', 'Kenji', { others: ['goro'] }), null);
});

test('one rename reaches every record, the story and waiting drafts, and keeps approvals', async () => {
  const s = seed(), of = (t) => Entities.byType(s.id, t);
  const ritsu = of('character').find((c) => c.name === 'Ritsu Kagura');
  Series.update(s.id, { data: { ...s.data, story: 'Ritsu Kagura guards the bell. Ritsu never quits.' } });
  Entities.create(s.id, 'item', "Ritsu's Katana", { owner: ritsu.id, kind: 'Weapon' });
  Entities.update(ritsu.id, { data: { ...ritsu.data, aliases: ['Ritsu the Giant'] } });
  const ch = of('chapter')[0], ep = of('episode')[0], before = [stageState(ch), stageState(ep)];
  let end; const running = new Promise((ok) => { end = ok; });
  const done = Jobs.submit({ sid: s.id, kind: 'story', lane: 'text', keep: true }, async () => ({ patch: { story: 'Ritsu sails.' } }));
  const live = Jobs.submit({ sid: s.id, kind: 'summary', lane: 'text', keep: true }, () => running);
  await new Promise((r) => setTimeout(r, 20));

  const t = performance.now();
  const r = Entities.update(ritsu.id, { name: 'Kenji Kagura' });
  assert.ok(performance.now() - t < 1000);
  assert.ok(r.linked.length && r.series);
  assert.equal(Series.get(s.id).data.story, 'Kenji Kagura guards the bell. Kenji never quits.');
  assert.ok(of('item').some((x) => x.name === "Kenji's Katana" && x.data.owner === ritsu.id));
  const left = JSON.stringify([Series.get(s.id), Entities.all(s.id).map((e) => (e.id === ritsu.id ? { ...e.data, aliases: [] } : [e.name, e.data])), Assets.list(s.id).map((a) => a.name)]);
  assert.ok(!/ritsu/i.test(left), left.match(/.{40}ritsu.{20}/i)?.[0]);
  assert.deepEqual(Entities.get(ritsu.id).data.aliases, ['Ritsu the Giant']);
  assert.ok(of('character').some((c) => c.name === 'Suzu Amagiri'));
  assert.deepEqual([stageState(of('chapter')[0]), stageState(of('episode')[0])], before);
  assert.equal(Jobs.get(done.id).result.patch.story, 'Kenji sails.');
  end({ text: 'Ritsu laughs.' }); await new Promise((r) => setTimeout(r, 20));
  assert.equal(Jobs.get(live.id).result.text, 'Kenji laughs.');

  // Going back to an earlier version of the character takes the name back everywhere.
  Entities.restore(ritsu.id, Entities.history(ritsu.id)[0].id);
  assert.equal(Series.get(s.id).data.story, 'Ritsu Kagura guards the bell. Ritsu never quits.');
});
