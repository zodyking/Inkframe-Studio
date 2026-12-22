import test from 'node:test';
import assert from 'node:assert/strict';
import { toDoc, fromDoc, plain, plainLine, scriptToDoc, docToScript, readScript, toInline, fromInline } from '../shared/rich.js';
import { storyTree, pathOf, filesIn, searchFiles } from '../shared/files.js';
import { scriptText, sig } from '../shared/director.js';

test('writing nobody formatted survives the editor untouched', () => {
  for (const s of ['', 'One line.', 'Two\nlines', 'A\n\nB\n\nC', 'Gap\n\n\n\nafter', 'Odd\n\n\nbreak', '2 * 3 = 6 and 5*', 'She said "no" - twice.', 'a_b_c <3 ~ 5', '1945. The war ends.', 'Notes:\nfirst', 'C:\\dir\\file', '- one\n- two', '# not\n\ntext'])
    assert.equal(fromDoc(toDoc(s)), s, JSON.stringify(s));
});
test('formatting round-trips', () => {
  const s = '# Title\n\nSome **bold *both*** and *it* <u>under</u> ~~gone~~.\n\n- one\n- two\n  - deep\n\n3. three\n4. four\n\n> quoted\n>\n> twice\n\n---\n\nEnd';
  assert.equal(fromDoc(toDoc(s)), s);
  assert.equal(toDoc(s).content[2].content.length, 2);
  assert.equal(plain(s), 'Title\n\nSome bold both and it under gone.\n\none\ntwo\ndeep\n\nthree\nfour\n\nquoted\ntwice\n\nEnd');
});
test('typed characters that look like formatting are kept as typed', () => {
  const p = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  for (const t of ['*sigh* he said', '# hash', '- dash', '**', '1. one', '> x', '<u>x</u>', '---', '\\*']) assert.deepEqual(toDoc(fromDoc(p(t))), p(t), t);
  assert.equal(plainLine('**Run!** now'), 'Run! now');
  const n = [{ type: 'text', text: 'a ', marks: [{ type: 'strong' }] }, { type: 'text', text: 'b' }];
  assert.equal(fromInline(n), '**a** b'); assert.deepEqual(toInline('a\nb').length, 3);
});
const scenes = [
  { id: 's1', heading: 'Harbor', location: 'l1', time: 'Dawn', summary: 'She dives.', extra: 7, beats: [{ id: 'b1', kind: 'action', text: 'Waves.', x: 1 }, { id: 'b2', kind: 'line', speaker: 'c1', text: 'Go!\nNow!', direction: 'loud' }] },
  { id: 's2', heading: 'Deck', beats: [{ id: 'b3', kind: 'sfx', text: 'BOOM' }] },
];
test('a script comes back from the page exactly as it was', () => {
  assert.deepEqual(docToScript(scriptToDoc(scenes)), scenes);
  assert.equal(sig(docToScript(scriptToDoc(scenes))), sig(scenes));
  assert.deepEqual(docToScript(scriptToDoc([{ id: 'a', beats: [] }])), []);
});
test('blank lines are not saved, and marks stay out of what writers read', () => {
  const doc = scriptToDoc(scenes); doc.content.push({ type: 'beat', attrs: { id: 'n', kind: 'action' } });
  assert.equal(docToScript(doc)[1].beats.length, 1);
  assert.match(scriptText({ scenes: [{ heading: 'X', beats: [{ kind: 'line', speaker: 'c', text: '**Go**' }] }] }), /C: Go$/);
});
test('pasted scripts are read into scenes and dialogue', () => {
  const r = readScript('INT. SHIP - NIGHT\nRain.\nGORO (laughing): "Ha!"\nTime: late\n[sfx] crack', [{ id: 'c1', names: ['Goro Akabane', 'Goro'] }]);
  assert.deepEqual(r.map((x) => x.attrs.kind || x.type), ['scene', 'action', 'line', 'action', 'sfx']);
  assert.equal(r[2].attrs.speaker, 'c1'); assert.equal(r[2].attrs.direction, 'laughing'); assert.equal(r[2].content[0].text, 'Ha!');
});

const E = (id, type, name, data) => ({ id, type, name, data });
const ents = Object.fromEntries([
  E('c2', 'chapter', 'Chapter 2', { number: 2 }), E('c1', 'chapter', 'The Dive', { number: 1, arc: 'a1', synopsis: 'She finds *singing* glass', script: { scenes } }),
  E('e1', 'episode', 'Pilot', { number: 1, arc: 'gone' }),
  E('n1', 'note', 'Ideas', { folder: true }), E('n2', 'note', 'Twist', { parent: 'n1', text: 'The bell lies' }), E('n3', 'note', 'Cut lines', { parent: 'c1' }),
  E('n4', 'note', 'Loop A', { folder: true, parent: 'n5' }), E('n5', 'note', 'Loop B', { folder: true, parent: 'n4' }), E('n6', 'note', 'Lost', { parent: 'nowhere' }),
].map((e) => [e.id, e]));
const series = { name: 'S', data: { story: 'All of it', arcs: [{ id: 'a1', name: 'Glass', summary: 'x' }, { id: 'a2', name: '' }] } };
test('every piece of writing has one place in the tree', () => {
  const t = storyTree(series, ents), names = (k) => pathOf(t, k).map((n) => n.name).join('/');
  assert.equal(names('c1/script'), 'Manga/Glass/1. The Dive/Script');
  assert.equal(names('c2/summary'), 'Manga/Chapter 2/Summary');
  assert.equal(names('e1/script'), 'Anime/1. Pilot/Script');
  assert.equal(names('a2'), 'Series/Arcs/Arc 2');
  assert.equal(names('n2'), 'Notes/Ideas/Twist'); assert.equal(names('n3'), 'Manga/Glass/1. The Dive/Cut lines');
  assert.equal(names('n6'), 'Notes/Lost'); assert.equal(names('n4'), 'Notes/Loop A'); assert.equal(names('n5'), 'Notes/Loop B');
  const keys = filesIn(t).map((f) => f.key); assert.equal(new Set(keys).size, keys.length);
});
test('search reads inside files', () => {
  const t = storyTree(series, ents), find = (q) => searchFiles(t, series, ents, q).map((r) => r.f.key);
  assert.deepEqual(find('bell'), ['n2']); assert.deepEqual(find('singing glass'), ['c1/summary']); assert.deepEqual(find('BOOM'), ['c1/script']);
});
