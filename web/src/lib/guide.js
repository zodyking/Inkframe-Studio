// The narrator talking to the author: the wizard, the first launch, the assistant and the director. Fixed lines come
// recorded with the app, so they play before any voice is set up; everything else is read live.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LINES } from '@shared/wizard.js';
import { clockOf, lettersAt } from '@shared/living.js';
import { useStudio } from './store.jsx';
import { loadNarrator } from './narrator.js';
import { level as liveLevel, reading, spot, useAloud } from './aloud.js';
import { decodeSound, now, playTake, stopTake } from './voiceplay.js';

const opened = new Map(), clocks = new WeakMap(), LATE = 20e3;
const recorded = (id) => {
  if (!opened.has(id)) opened.set(id, fetch(`/guide/${id}.mp3`).then(async (r) => (r.ok && /audio/.test(r.headers.get('content-type')) ? decodeSound(await r.arrayBuffer()) : null)).catch(() => null));
  return opened.get(id);
};
const ours = (k) => typeof k === 'string' && k.startsWith('guide:');
const blocks = (text) => text.split('\n').map((t) => ({ text: t }));

// say(id, extra, line, any): a recorded line, then anything made up on the spot. any: too good to miss, so without the
// narrator the voice built into the system reads that. read(text): words the AI just wrote.
// heard(text): how many letters of that text have been said, or null when nobody is saying it.
export function useGuide() {
  const a = useAloud(), { series } = useStudio(), [key, setKey] = useState(''), turn = useRef(0), live = useRef(), script = useRef(null);
  live.current = { a, own: !!series?.data.narrator?.voiceId };
  const stop = useCallback(() => { turn.current++; script.current = null; if (ours(now.key)) stopTake(); if (ours(reading().key)) live.current.a.stop(); setKey(''); }, []);
  const begin = (k, s) => { stop(); script.current = s; setKey(k); return turn.current; };
  // A page being read aloud is not interrupted. A voice that takes too long to start stays silent: the words are read by then.
  const aloud = useCallback(async (text, k, mine, any) => {
    if (turn.current !== mine || (!(await loadNarrator())?.ready && !any) || turn.current !== mine || reading().page) return false;
    let begun = false; const late = setTimeout(() => { if (!begun && turn.current === mine) stop(); }, any ? 90e3 : LATE), watch = setInterval(() => { begun ||= !!spot()?.live; }, 100);
    await live.current.a.speak(blocks(text), { key: k, bar: false }); clearTimeout(late); clearInterval(watch); return true;
  }, [stop]);
  const say = useCallback(async (id, extra = '', line = LINES[id], any = false) => {
    const full = [line, extra].filter(Boolean).join('\n'), mine = begin(id, { full, from: 0, rec: `guide:${id}` });
    const { own } = live.current, take = own ? null : await recorded(id);
    if (turn.current !== mine) return;
    if (take) await new Promise((ok) => { playTake(`guide:${id}`, take, 0, ok).then(() => { if (turn.current !== mine) { if (now.key === `guide:${id}`) stopTake(); ok(); } }, ok); });
    else if (!reading().page) await live.current.a.speak(line, { key: `guide:${id}`, bar: false });
    if (turn.current !== mine) return;
    // Made up lines wait for the real narrator: a second voice taking over mid-sentence is worse than silence.
    if (extra) { script.current = { full, from: line.length + 1 }; await aloud(extra, 'guide:extra', mine, any); }
    if (turn.current === mine) { script.current = null; setKey(''); }
  }, [stop, aloud]);
  const read = useCallback(async (text) => {
    if (!text) return stop();
    const mine = begin('text', { full: text, from: 0 });
    await aloud(text, 'guide:text', mine);
    if (turn.current === mine) { script.current = null; setKey(''); }
  }, [stop, aloud]);
  const heard = useCallback((text) => {
    const s = script.current; if (!s) return null;
    // A line can be shown under something that is not read; the voice is then that much further along.
    if (s.full !== text) { if (!text.endsWith(`\n${s.full}`)) return null; const n = heard(s.full); return n === null ? null : n + text.length - s.full.length; }
    if (s.rec && now.key === s.rec && now.sound) {
      let c = clocks.get(now.sound); if (!c) clocks.set(now.sound, (c = clockOf(now.sound.getChannelData(0), now.sound.sampleRate, text.split('\n')[0])));
      return lettersAt(c, now.at);
    }
    const p = ours(reading().key) && spot(); if (!p) return s.from;
    const lines = text.slice(s.from).split('\n'); return s.from + lines.slice(0, p.block).reduce((n, l) => n + l.length + 1, 0) + p.letters;
  }, []);
  useEffect(() => stop, [stop]);
  return useMemo(() => ({
    say, read, stop, key, heard, auto: a.auto, setAuto: a.setAuto, warm: a.warm, expect: a.expect, ready: recorded,
    level: () => (ours(now.key) ? now.level : ours(reading().key) ? liveLevel() : 0),
  }), [say, read, stop, heard, key, a.auto, a.setAuto]);
}
