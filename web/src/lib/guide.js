// The narrator guiding the wizard. Its fixed lines come recorded with the app, so they play before any voice is set up;
// everything else, and every line of a series with another narrator, is read live.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LINES as SETUP } from '@shared/wizard.js';
import { WELCOME } from '@shared/welcome.js';
import { useStudio } from './store.jsx';
import { loadNarrator } from './narrator.js';
import { useAloud, level as liveLevel } from './aloud.js';
import { decodeSound, now, playTake, stopTake } from './voiceplay.js';

const LINES = { ...SETUP, ...WELCOME };
const opened = new Map();
const recorded = (id) => {
  if (!opened.has(id)) opened.set(id, fetch(`/guide/${id}.mp3`).then(async (r) => (r.ok && /audio/.test(r.headers.get('content-type')) ? decodeSound(await r.arrayBuffer()) : null)).catch(() => null));
  return opened.get(id);
};

// say(id, extra): a line of the wizard, then anything made up on the spot. at(): how much of the line has been said, 0..1.
export function useGuide() {
  const a = useAloud(), { series } = useStudio(), [key, setKey] = useState(''), turn = useRef(0), live = useRef();
  live.current = { a, own: !!series?.data.narrator?.voiceId };
  const stop = useCallback(() => { turn.current++; if (now.key?.startsWith?.('guide:')) stopTake(); live.current.a.stop(); setKey(''); }, []);
  const say = useCallback(async (id, extra = '') => {
    stop();
    const mine = turn.current, { a, own } = live.current;
    setKey(id);
    const take = own ? null : await recorded(id);
    if (turn.current !== mine) return;
    if (take) await new Promise((ok) => { playTake(`guide:${id}`, take, 0, ok).then(() => { if (turn.current !== mine) { if (now.key === `guide:${id}`) stopTake(); ok(); } }, ok); });
    else await a.speak(LINES[id], { key: `guide:${id}`, bar: false });
    // Made up lines wait for the real narrator: a second voice taking over mid-sentence is worse than silence.
    if (extra && turn.current === mine && (await loadNarrator())?.ready && turn.current === mine) await live.current.a.speak(extra, { key: 'guide:extra', bar: false });
    if (turn.current === mine) setKey('');
  }, [stop]);
  // Words the AI just wrote: only in the real narrator's voice, never a stand-in.
  const read = useCallback(async (text) => {
    stop();
    const mine = turn.current; if (!text || !(await loadNarrator())?.ready || turn.current !== mine) return;
    setKey('text'); await live.current.a.speak(text, { key: 'guide:text', bar: false });
    if (turn.current === mine) setKey('');
  }, [stop]);
  useEffect(() => stop, [stop]);
  return useMemo(() => ({
    say, read, stop, key, auto: a.auto, setAuto: a.setAuto, warm: a.warm, ready: recorded,
    at: () => (now.key?.startsWith?.('guide:') && now.dur ? now.at / now.dur : 1), level: () => (now.key?.startsWith?.('guide:') ? now.level : liveLevel()),
  }), [say, read, stop, key, a.auto, a.setAuto]);
}
