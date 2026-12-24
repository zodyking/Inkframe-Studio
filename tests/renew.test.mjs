// People who already had the app get the current example once, and lose the old one only if it is as it came.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const root = mkdtempSync(join(tmpdir(), 'ink-'));
process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state');
const { Assets, Chats, Entities, Series, Settings, Wipe } = await import('../server/db.mjs');
const { renewSample } = await import('../server/seed.mjs');
const { SAMPLE, OLD_SAMPLE } = await import('../shared/welcome.js');

const real = Date.now, HOUR = 3600e3;
const later = (fn) => { Date.now = () => real() + HOUR; try { return fn(); } finally { Date.now = real; } };
const names = () => Series.list().map((s) => s.name).sort();
const old = () => {
  const s = Series.create(OLD_SAMPLE), hero = Entities.create(s.id, 'character', 'Nami', {}), rival = Entities.create(s.id, 'character', 'Kaito', { relations: [{ id: 'r1', target: hero.id, is: 'Rival' }] });
  Assets.add(s.id, { kind: 'image', mime: 'image/webp', buf: Buffer.from('x') });
  return { s, hero, rival };
};
const again = () => { Settings.set('sample.renewed', false); renewSample(); };
const clear = () => Series.list().forEach((s) => Wipe.series(s.id));

test('a new library stays empty, also after its first own series', () => {
  renewSample(); assert.deepEqual(names(), []);
  Series.create('Mine'); renewSample(); assert.deepEqual(names(), ['Mine']);
});

test('the new example replaces an untouched old one, once', () => {
  clear(); Series.create('Mine'); old(); again();
  assert.deepEqual(names(), ['Mine', SAMPLE]);
  Wipe.series(Series.list().find((s) => s.name === SAMPLE).id); renewSample();
  assert.deepEqual(names(), ['Mine']);
});

test('it is not added twice', () => { clear(); Series.create(SAMPLE); again(); assert.deepEqual(names(), [SAMPLE]); });

test('upkeep by the app is not a change', () => {
  clear(); const { s, hero } = old();
  later(() => Entities.link({ ...hero, data: { relations: [] } }, { ...hero, data: { relations: [{ id: 'r2', target: Entities.byType(s.id, 'character').find((c) => c.name === 'Kaito').id, is: 'Friend' }] } }));
  assert.equal(Series.changed(s.id), false);
});

const EDITS = {
  'a changed record': ({ hero }) => Entities.update(hero.id, { data: { age: '17' } }),
  'a new record': ({ s }) => Entities.create(s.id, 'item', 'Lamp', {}),
  'a deleted record': ({ hero }) => Wipe.record(hero.id),
  'a record taken out': ({ hero }) => Entities.remove(hero.id),
  'a changed series': ({ s }) => Series.update(s.id, { data: { tone: 'Dark' } }),
  'a new picture': ({ s }) => Assets.add(s.id, { kind: 'image', mime: 'image/webp', buf: Buffer.from('y') }),
  'a chat': ({ s }) => Chats.set(s.id, [{ role: 'user', content: 'Hi' }]),
};
for (const [what, edit] of Object.entries(EDITS)) test(`the old one stays after ${what}`, () => {
  clear(); const o = old(); later(() => edit(o)); again();
  assert.deepEqual(names(), [SAMPLE, OLD_SAMPLE]);
});
