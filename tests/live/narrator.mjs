// Sets up the real narrator from nothing and records a line with it. Downloads about 1 GB, so it is run by hand or
// by the "Narrator" workflow, never by npm test. Usage: node tests/live/narrator.mjs [output folder]
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// A space in the path, like the real one.
const root = mkdtempSync(join(tmpdir(), 'ink narrator-')); process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'InkFrame Studio'); process.env.INKFRAME_LEGACY = '';
const V = await import('../../server/ai/voicebox.mjs'), { narratorOf } = await import('../../shared/narrator.js'), { Series, Assets } = await import('../../server/db.mjs');
const out = process.argv[2]; if (out) mkdirSync(out, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`, ...a);
let said = 0;
const s = await V.setup({ step: (p) => { if (p.note !== 'Ready' && Date.now() - said < 5000) return; said = Date.now(); log(`${p.done}/${p.total}`, p.note); } });
assert.equal(s.ready, true); log('kept:', readdirSync(join(process.env.INKFRAME_STATE, 'voicebox')).join(', '));
const seconds = (b) => { const at = b.indexOf('data'); return b.readUInt32LE(at + 4) / b.readUInt32LE(28); };
const loud = (b) => { let m = 0; for (let i = b.indexOf('data') + 8; i + 1 < b.length; i += 2) m = Math.max(m, Math.abs(b.readInt16LE(i))); return m; };
const text = 'Long ago, before the towers rose, the sea sang to us. Nobody remembers the words.';
const record = async (name, narrator, line = text) => { const a = Date.now(), r = await V.speak({ text: line, narrator: narratorOf({ data: { narrator } }) }); log(name, `${seconds(r.buf).toFixed(1)}s of sound in ${((Date.now() - a) / 1000).toFixed(1)}s`); assert.ok(seconds(r.buf) > 2 && seconds(r.buf) < 20, 'length'); assert.ok(loud(r.buf) > 3000, 'silent'); if (out) writeFileSync(join(out, `${name}.wav`), r.buf); return r.buf; };
const george = await record('george', {}), slow = await record('george-slow', { pace: 0.8 }); assert.ok(seconds(slow) > seconds(george) * 1.1, 'pace');
await record('emma', { voiceId: 'kokoro:bf_emma' });
// The narrator's own recording, cloned.
const sid = Series.create('Live', {}).id, asset = Assets.add(sid, { kind: 'audio', mime: 'audio/wav', buf: george, name: 'me' }).id;
await record('own', { voiceId: 'own', own: { asset, text } }, 'The gate opens at dawn, and it will not open twice.');
await V.stop(); log('stopped'); await V.remove(); assert.equal(V.status().ready, false); log('removed');
process.exit(0);
