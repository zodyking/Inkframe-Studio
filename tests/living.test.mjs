import test from 'node:test';
import assert from 'node:assert/strict';
import { FEELS, clockOf, cued, feelOf, lettersAt, plain, wordsOf } from '../shared/living.js';

const feels = (t) => wordsOf(t).filter((w) => w.feel).map((w) => `${w.t}:${w.feel}`);

test('words act out what they mean', () => {
  assert.equal(feelOf('bad'), 'burn'); assert.equal(feelOf('Terrified!'), 'shake'); assert.equal(feelOf('“war,”'), 'slam'); assert.equal(feelOf('table'), '');
  for (const w of ['sucks', 'bad', 'brain', 'boom', 'lights', 'wakes', 'robots', 'ridiculous']) assert.ok(FEELS.includes(feelOf(w)), w);
  // Looks alike, means something else.
  for (const w of ['start', 'story', 'season', 'kingdom', 'scarce', 'diet']) assert.equal(feelOf(w), '', w);
});
test('what is said not to be stays calm, and a text is never all effects', () => {
  assert.deepEqual(feels('That is not bad at all.'), []);
  assert.deepEqual(feels('No, bad idea.'), ['bad:burn']);
  assert.ok(feels('fire war blood death storm rage love magic hell doom fire war').length <= 4);
  assert.ok(feels(Array(200).fill('one two three fire').join(' ')).length <= 2);
});
test('every word keeps its place in the text', () => { const t = ' A  king,\nand a fire. '; for (const w of wordsOf(t)) assert.equal(t.slice(w.from, w.to), w.t); });

// A made up voice: a tone for every stretch of speech, silence in between.
const voice = (parts, rate = 8000) => { const n = parts.reduce((s, [, sec]) => s + Math.round(sec * rate), 0), d = new Float32Array(n); let at = 0; for (const [on, sec] of parts) { const e = at + Math.round(sec * rate); if (on) for (let i = at; i < e; i++) d[i] = Math.sin(i / 3) * 0.5; at = e; } return d; };
test('words follow the pauses of the recording', () => {
  const text = 'Well... before we get to the animating, we write.', d = voice([[0, 0.2], [1, 0.4], [0, 1.5], [1, 1.6], [0, 0.6], [1, 0.5], [0, 0.3]]), c = clockOf(d, 8000, text);
  assert.equal(c.length, 9);
  const at = (w) => c.find((x) => text.slice(x.from, x.to).startsWith(w)).at, near = (a, b) => assert.ok(Math.abs(a - b) < 0.08, `${a} is not ${b}`);
  near(at('Well'), 0.2); near(at('before'), 2.1); near(c[7].at, 4.3);
  c.forEach((x, i) => assert.ok(!i || x.at >= c[i - 1].at));
  assert.equal(lettersAt(c, 0), 0); assert.equal(lettersAt(c, 1), 1); assert.equal(lettersAt(c, 9), c.at(-1).from + 1);
});
test('silence and empty text have no clock to fail on', () => { assert.deepEqual(clockOf(new Float32Array(0), 8000, 'a b').map((x) => x.at), [0, 0]); assert.deepEqual(clockOf(voice([[1, 1]]), 8000, ''), []); assert.equal(clockOf(new Float32Array(8000), 8000, 'a').length, 1); });

test('the voice directs itself with cues that are never seen', () => {
  const { text, cues } = cued('And then the ~quake~ tower ~slam~ falls, about ~5 km ~nonsense~ down.');
  assert.equal(text, 'And then the tower falls, about ~5 km down.'); assert.deepEqual(cues, [[13, 'quake'], [19, 'slam']]);
  const w = wordsOf(text, cues); assert.deepEqual(w.filter((x) => x.feel || x.screen).map((x) => [x.t, x.feel, x.screen]), [['tower', '', 'quake'], ['falls,', 'slam', undefined]]);
  assert.deepEqual(cued(undefined), { text: '', cues: [] }); assert.equal(cued('~glow~ Yes').text, 'Yes');
  const said = cued(plain('It is **bad**, ~quake~ **very** bad.')); assert.equal(said.text, 'It is bad, very bad.'); assert.deepEqual(said.cues, [[11, 'quake']]); assert.equal(plain(said.text), said.text);
});
