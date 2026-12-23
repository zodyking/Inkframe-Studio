// The narrator reading a piece of a page. Nothing is saved: what was said lately is kept in memory, so reading it again is instant.
import * as voicebox from './voicebox.mjs';
import { Assets, Series } from '../db.mjs';
import { aloudVoice, keepsUp } from '../../shared/aloud.js';
import { narratorVoice, speakable } from '../../shared/voices.js';
import { pitchOf, readWav } from '../../shared/wave.js';

const KEEP = 60e6, said = new Map(); let held = 0; // about 20 minutes of speech
const heights = new Map();
function height(v) {
  const id = v.src === 'own' && v.samples[0]?.asset; if (!id) return 0;
  if (!heights.has(id)) { let hz = 0; try { hz = pitchOf(readWav(Assets.bytes(id))).mid; } catch {} heights.set(id, hz); }
  return heights.get(id);
}
const voiceFor = (sid, exact) => {
  const s = Series.get(sid); if (!s) throw Object.assign(new Error('missing'), { status: 404 });
  const v = narratorVoice(s), { card } = voicebox.status();
  return { ...aloudVoice(s, { exact, card, hz: exact || keepsUp(v, card) ? 0 : height(v) }), slow: speakable(v) && !keepsUp(v, card) };
};
// Which voice reads, for the page: quick is a stand-in for a narrator too slow to listen to live.
export const readerVoice = (sid, exact) => { const { quick, slow, model, preset } = voiceFor(sid, exact); return { quick, slow, model, preset }; };

export async function aloud(sid, { text, exact }, signal) {
  const t = String(text || '').trim().slice(0, 600); if (!t) throw Object.assign(new Error('Nothing to read.'), { status: 400 });
  if (!voicebox.status().ready) throw Object.assign(new Error('Set up the narrator first.'), { status: 409, code: 'no_voicebox' });
  const { quick, slow, ...voice } = voiceFor(sid, exact), key = JSON.stringify([t, voice]), had = said.get(key);
  if (had) { said.delete(key); said.set(key, had); return had; }
  const { buf } = await voicebox.speak({ text: t, voice, signal });
  if (!said.has(key)) { said.set(key, buf); held += buf.length; }
  for (const [k, b] of said) { if (held <= KEEP || k === key) break; said.delete(k); held -= b.length; }
  return buf;
}
