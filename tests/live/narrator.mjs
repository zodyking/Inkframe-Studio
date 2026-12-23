// Sets up the real narrator from nothing and records a line with it. Downloads about 1 GB, so it is run by hand or
// by the "Narrator" workflow, never by npm test. Usage: node tests/live/narrator.mjs <presets|own|expressive> [output folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// A space in the path, like the real one.
const root = mkdtempSync(join(tmpdir(), 'ink narrator-')); process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'InkFrame Studio'); process.env.INKFRAME_LEGACY = '';
const V = await import('../../server/ai/voicebox.mjs'), { narratorOf } = await import('../../shared/narrator.js'), { Series, Assets } = await import('../../server/db.mjs');
const [part = 'presets', out] = process.argv.slice(2); if (out) mkdirSync(out, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a);
let said = 0;
const s = await V.setup({ step: (p) => { if (p.note !== 'Ready' && Date.now() - said < 5000) return; said = Date.now(); log(`${p.done}/${p.total}`, p.note); } });
assert.equal(s.ready, true); log('kept:', readdirSync(join(process.env.INKFRAME_STATE, 'voicebox')).join(', '));
const seconds = (b) => { const at = b.indexOf('data'); return b.readUInt32LE(at + 4) / b.readUInt32LE(28); };
const loud = (b) => { let m = 0; for (let i = b.indexOf('data') + 8; i + 1 < b.length; i += 2) m = Math.max(m, Math.abs(b.readInt16LE(i))); return m; };
const text = 'Long ago, before the towers rose, the sea sang to us. Nobody remembers the words.', other = 'The gate opens at dawn, and it will not open twice. Bring the lantern, and come alone.';
const words = (t) => t.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(Boolean);
await V.fetchModel('whisper-base');
// Spoken, heard back by Whisper: nearly every word has to be there, at a speed people talk at.
async function record(name, narrator, line = text, model) {
  const a = Date.now(), r = await V.speak({ text: line, narrator: { ...narratorOf({ data: { narrator } }), ...(model && { model }) } }), took = (Date.now() - a) / 1000, long = seconds(r.buf);
  if (out) writeFileSync(join(out, `${name}.wav`), r.buf);
  const form = new FormData(); form.set('file', new Blob([r.buf], { type: 'audio/wav' }), 'a.wav'); form.set('model', 'base'); form.set('language', 'en');
  const heard = (await V.call('/transcribe', { form })).text, said = words(line), have = new Set(words(heard)), share = said.filter((w) => have.has(w)).length / said.length;
  log(name, `${long.toFixed(1)}s of sound in ${took.toFixed(1)}s, ${(said.length / long).toFixed(1)} words a second, ${Math.round(share * 100)}% heard: ${heard}`);
  return { buf: r.buf, ok: share >= 0.8 && said.length / long < 4.5 && said.length / long > 1.2 && loud(r.buf) > 3000, name };
}
const all = []; const add = async (...a) => { all.push(await record(...a)); return all.at(-1).buf; };
if (part === 'presets') {
  const george = await add('george', {}), slow = await add('george-slow', { pace: 0.8 }); assert.ok(seconds(slow) > seconds(george) * 1.1, 'pace');
  await add('emma', { voiceId: 'kokoro:bf_emma' });
} else if (part === 'expressive') await add('ryan', { voiceId: 'qwen_custom_voice:Ryan' });
else {
  // A recording, cloned: here the first voice stands in for the user's.
  const buf = await add('recording', {}), sid = Series.create('Live', {}).id, asset = Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf, name: 'me' }).id;
  for (const model of (process.env.ENGINES || '').split(' ').filter(Boolean)) { await V.fetchModel(model); log('has', model); for (const n of [1, 2]) await add(`own-${model}-${n}`, { voiceId: 'own', own: { asset, text } }, n === 1 ? other : text, model).catch((e) => log(model, e.message)); }
}
await V.stop(); log('stopped'); await V.remove(); assert.equal(V.status().ready, false); log('removed');
assert.deepEqual(all.filter((x) => !x.ok).map((x) => x.name), [], 'not spoken well');
process.exit(0);
