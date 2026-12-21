import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyOps, cut, captionCues, captionsOf, toSrt, legible, smartColor, speakerColor, anchor, presetOf, ratioOf, cutDigest, carryMedia, onlyMedia, mixOf } from '../shared/editor.js';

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

test('splitting keeps dialogue, cues and total length where they were', () => {
  const d0 = { scenes: [{ id: 's', shots: [{ id: 'a', duration: 6, video: 'v', dialogue: [{ id: 'l1', text: 'one two three' }, { id: 'l2', text: 'four five six' }] }] }], cues: [{ id: 'q', kind: 'sfx', at: 'a', offset: 3 }] };
  const was = cut(ep(d0)), d = applyOps(d0, [{ op: 'split_shot', shot: 'a', at: 1 }]), now = cut(ep(d));
  assert.equal(now.total, was.total);
  assert.deepEqual(now.lines.map((l) => +l.start.toFixed(1)), was.lines.map((l) => +l.start.toFixed(1)));
  assert.equal(now.cues[0].start, was.cues[0].start);
  assert.notEqual(d.cues[0].at, 'a');
  assert.equal(cut(ep(applyOps(d0, [{ op: 'split_shot', shot: 'a', at: 0.3 }]))).total, 6);
});

test('deleting a shot leaves its sounds and titles in place in time', () => {
  const d = applyOps({ ...base(), titles: [{ id: 't', at: 'b', offset: 0.5 }] }, [{ op: 'delete_shot', shot: 'b' }]);
  const c = cut(ep(d));
  assert.equal(c.cues[0].start, 5);
  assert.equal(c.titles[0].start, 4.5);
});

test('lines follow one another, move between shots and take recorded length', () => {
  let d = applyOps(base(), [{ op: 'add_line', shot: 'a', set: { text: 'five', audio: 'x' } }, { op: 'time_lines', lengths: { x: 5 } }]);
  let l = cut(ep(d)).lines;
  assert.ok(l[1].start >= l[0].start + l[0].dur);
  assert.equal(l[1].dur, 5);
  assert.equal(l[1].over, true);
  assert.ok(!cut(ep(applyOps(d, [{ op: 'fit_lines' }]))).lines.some((x) => x.over));
  d = applyOps(d, [{ op: 'move_line', shot: 'a', line: 0, to: 'c', at: 1 }]);
  l = cut(ep(d)).lines.find((x) => x.shot === 'c');
  assert.equal(l.start, 7);
});

test('split cue plays on from where it was cut', () => {
  const [a, b] = applyOps(base(), [{ op: 'split_cue', id: 'm', at: 4 }]).cues;
  assert.deepEqual([a.duration, b.offset, b.duration, b.seek], [4, 5, 6, 4]);
  assert.equal(mixOf({}).clips.vol, 1);
});

test('AI media landing during an edit is merged by id, not position', () => {
  const b = base(), theirs = structuredClone(b); theirs.scenes[0].shots[1].video = 'clip'; theirs.scenes[0].shots[0].dialogue[0].audio = 'vo';
  assert.ok(onlyMedia(b, theirs));
  const mine = applyOps(b, [{ op: 'move_shot', shot: 'b', before: 'a' }, { op: 'set_shot', shot: 'a', set: { duration: 9 } }]);
  const m = carryMedia(b, theirs, mine);
  assert.deepEqual(m.scenes[0].shots.map((f) => [f.id, f.video, f.duration]), [['b', 'clip', 2], ['a', undefined, 9]]);
  assert.equal(m.scenes[0].shots[1].dialogue[0].audio, 'vo');
  assert.ok(!onlyMedia(b, mine));
});
