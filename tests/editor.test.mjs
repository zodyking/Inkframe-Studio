import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, cut, captionCues, captionsOf, toSrt, legible, smartColor, speakerColor, anchor, presetOf, ratioOf, cutDigest } from '../shared/editor.js';

const ep = (data) => ({ id: 'e1', type: 'episode', name: 'Ep', data: { number: 1, ...data } });
const base = () => ({ scenes: [
  { id: 's0', summary: 'Harbor', shots: [{ id: 'a', duration: 4, dialogue: [{ id: 'l1', speaker: 'c1', text: 'one two three four' }] }, { id: 'b', duration: 2, dialogue: [] }] },
  { id: 's1', summary: 'Pier', shots: [{ id: 'c', duration: 3, dialogue: [] }] },
], cues: [{ id: 'm', kind: 'music', at: 'b', offset: 1, duration: 10 }] });
const ents = { c1: { id: 'c1', type: 'character', name: 'Nami', data: { palette: [{ hex: '#1a237e', name: 'navy' }] } } };

test('trim, split, move, delete keep anchored cues attached', () => {
  let d = applyOps(base(), [{ op: 'set_shot', shot: 'a', set: { duration: 5 } }]);
  assert.equal(cut(ep(d)).cues[0].start, 6);
  d = applyOps(d, [{ op: 'split_shot', shot: 'a', at: 2 }]);
  const shots = d.scenes[0].shots;
  assert.equal(shots.length, 3);
  assert.deepEqual(shots.map((f) => f.duration), [2, 3, 2]);
  assert.equal(shots[0].dialogue.length, 1); // line starts in first half
  assert.equal(shots[1].seek, 2);
  d = applyOps(d, [{ op: 'move_shot', shot: 'c', before: 'a' }]);
  assert.equal(d.scenes.length, 1); // empty scene removed
  assert.equal(d.scenes[0].shots[0].id, 'c');
  assert.equal(cut(ep(d)).cues[0].start, 3 + 5 + 1);
  d = applyOps(d, [{ op: 'delete_shot', shot: 'c' }]);
  assert.equal(cut(ep(d)).total, 7);
});

test('add, duplicate and line ops', () => {
  let d = applyOps(base(), [{ op: 'add_shot', after: 'a', set: { action: 'Close on her eyes', dialogue: [{ speaker: 'c1', text: 'Now.' }] } }]);
  assert.equal(d.scenes[0].shots[1].action, 'Close on her eyes');
  assert.ok(d.scenes[0].shots[1].dialogue[0].id);
  assert.ok(d._last);
  d = applyOps(d, [{ op: 'duplicate_shot', shot: 'b' }, { op: 'add_line', shot: 'b', set: { text: 'Hey' } }, { op: 'set_line', shot: 'a', line: 0, set: { color: '#ff0000' } }, { op: 'delete_line', shot: 'a', line: 5 }]);
  assert.equal(d.scenes[0].shots.length, 4);
  assert.equal(d.scenes[0].shots.find((f) => f.id === 'b').dialogue[0].text, 'Hey');
  assert.equal(d.scenes[0].shots[0].dialogue[0].color, '#ff0000');
  d = applyOps(d, [{ op: 'set_captions', set: { prefix: 'caps', colors: { c1: '#00ff00' } } }, { op: 'set_output', set: { preset: 'tiktok' } }, { op: 'set_mix', set: { music: { mute: true } } }]);
  assert.equal(d.captions.colors.c1, '#00ff00');
  assert.equal(d.output.preset, 'tiktok');
  assert.equal(d.mix.music.mute, true);
});

test('captions: smart colors are legible, prefixes and word chunks', () => {
  const tl = cut(ep(base()));
  const cfg = captionsOf({ captions: { prefix: 'caps' } });
  const [c] = captionCues(tl, cfg, ents);
  assert.equal(c.prefix, 'NAMI: ');
  assert.notEqual(c.color, '#1a237e');
  assert.equal(c.color, smartColor(ents.c1));
  assert.equal(legible('#ffffff'), '#ffffff');
  assert.equal(speakerColor({ ...cfg, mode: 'mono', color: '#abcdef' }, 'c1', ents), '#abcdef');
  assert.equal(speakerColor({ ...cfg, mode: 'manual', colors: { c1: '#123456' } }, 'c1', ents), '#123456');
  const chunks = captionCues(tl, captionsOf({ captions: { words: 2 } }), ents);
  assert.equal(chunks.length, 2);
  assert.ok(chunks[0].end <= chunks[1].start + 1e-9);
  assert.match(toSrt(chunks), /^1\n00:00:00,250 --> /);
});

test('anchor, presets and digest', () => {
  const tl = cut(ep(base()));
  assert.deepEqual(anchor(tl, 5), { at: 'b', offset: 1 });
  assert.equal(ratioOf(presetOf('ig-portrait')), '4:5');
  assert.equal(ratioOf(presetOf('tiktok')), '9:16');
  assert.equal(ratioOf(presetOf('scope')), '2.39:1');
  assert.match(cutDigest(ep(base()), ents), /shot a 0:00\.0\+4s/);
});
