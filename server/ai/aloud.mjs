// The narrator reading a piece of a page. Nothing is saved: what was said lately is kept in memory, so reading it again is instant.
import * as voicebox from './voicebox.mjs';
import { Series } from '../db.mjs';
import { narrator } from './voiceuse.mjs';

const KEEP = 60e6, said = new Map(); let held = 0; // about 20 minutes of speech

// guide: the app itself is talking (the wizards, the welcome, the chats), always in the voice its fixed lines are recorded in.
export async function aloud(sid, { text, guide }, signal) {
  const t = String(text || '').trim().slice(0, 600); if (!t) throw Object.assign(new Error('Nothing to read.'), { status: 400 });
  if (!voicebox.status().ready) throw Object.assign(new Error('Set up the narrator first.'), { status: 409, code: 'no_voicebox' });
  const s = Series.get(sid); if (!s) throw Object.assign(new Error('missing'), { status: 404 });
  const voice = narrator(guide ? null : s, 'aloud'), key = JSON.stringify([t, voice]), had = said.get(key);
  if (had) { said.delete(key); said.set(key, had); return had; }
  const { buf } = await voicebox.speak({ text: t, voice, signal });
  if (!said.has(key)) { said.set(key, buf); held += buf.length; }
  for (const [k, b] of said) { if (held <= KEEP || k === key) break; said.delete(k); held -= b.length; }
  return buf;
}
