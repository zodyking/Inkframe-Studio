// How soon the real narrator starts reading a page, and whether it stays ahead of the listener, on a PC without a
// graphics card. Downloads about 1 GB. Usage: node tests/live/aloud.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const root = mkdtempSync(join(tmpdir(), 'ink aloud-')); process.env.INKFRAME_HOME = join(root, 'home'); process.env.INKFRAME_STATE = join(root, 'state'); process.env.INKFRAME_LEGACY = '';
const V = await import('../../server/ai/voicebox.mjs'), { aloud } = await import('../../server/ai/aloud.mjs'), { Series } = await import('../../server/db.mjs'), { pieces } = await import('../../shared/aloud.js'), { readWav } = await import('../../shared/wave.js');
await V.setup(); await V.stop();
const page = [{ text: 'Goro Akabane (“The Laughing Blade”) — Captain of the Spiral Crew and the man who raised Nami. Laughs through storms, and through sword fights.' }, { text: 'Backstory' },
  { text: 'Goro was born on the back of the leviathan the city now sleeps on. When the bells of Lanternwake fell silent he was the only sailor who went back for the children, and he carried eleven of them through the flooded streets on a door. He has never told Nami that she was the twelfth. The scar across his palm is from the rope he would not let go of.' },
  { text: 'He sings badly, cooks worse, and has not lost a duel in nineteen years. Those who sail with him say the sea itself moves out of his way, which he denies, loudly, usually while the sea is moving out of his way.' }];
const sid = Series.create('Live', {}).id, list = pieces(page), t0 = Date.now(); let free = 0, gaps = 0, sound = 0;
for (const [i, p] of list.entries()) {
  const a = Date.now(), { data, rate } = readWav(await aloud(sid, { text: p.say })), long = data.length / rate, at = (Date.now() - t0) / 1000;
  if (!i) { free = at; console.log(`first words after ${at.toFixed(1)}s, engine closed before`); } else if (at > free) { gaps += at - free; free = at; }
  free += long + p.pause; sound += long; console.log(`${p.say.length} letters, ${long.toFixed(1)}s of sound in ${((Date.now() - a) / 1000).toFixed(1)}s: ${p.say.slice(0, 50)}`);
}
console.log(`${sound.toFixed(1)}s of sound, ${gaps.toFixed(1)}s of waiting after the start`);
const b = Date.now(); await aloud(sid, { text: 'She was the twelfth.' }); console.log(`first words while running: ${((Date.now() - b) / 1000).toFixed(1)}s`);
const c = Date.now(); await aloud(sid, { text: list[0].say }); console.log(`again: ${Date.now() - c} ms`); assert.ok(Date.now() - c < 200);
await V.stop(); process.exit(0);
