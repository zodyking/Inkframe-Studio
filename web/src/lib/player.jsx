// Playing a cut: the clock, its picture and its sound. Used by the video editor and the storyboard.
import { useEffect, useMemo, useRef, useState } from 'react';
import { settle, peopleIn, plateOf } from '@shared/continuity.js';
import { Media, drawFrame, audioItems, syncClips } from './render.js';
import { Mixer } from './sound.js';
import { onArt } from './stage.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function useClock(total) {
  const c = useRef(null);
  if (!c.current) c.current = { t: 0, playing: false, subs: new Set(), total, set(t) { this.t = clamp(t, 0, this.total); this.subs.forEach((f) => f(this.t)); }, sub(f) { this.subs.add(f); return () => this.subs.delete(f); } };
  c.current.total = total;
  return c.current;
}
export function useClockValue(clock, hz = 8) {
  const [t, setT] = useState(clock.t);
  useEffect(() => { let last = 0; return clock.sub((x) => { const now = performance.now(); if (!clock.playing || now - last > 1000 / hz) { last = now; setT(x); } }); }, [clock, hz]);
  return t;
}

// The clock drives the picture (Screen) and the sound mix.
export function usePlayer({ data, ents, tl, mix }) {
  const clock = useClock(tl.total), [playing, setPlaying] = useState(false);
  const tlRef = useRef(tl); tlRef.current = tl;
  const media = useRef(null);
  if (!media.current) media.current = new Media(() => { media.current.dirty = true; });
  media.current.sets = (s) => { const e = { type: 'episode', data }, scene = data.scenes[s.scene], f = settle(e, scene, s.f); return { f, people: peopleIn(ents, f), ents, plate: plateOf(e, scene) }; };
  useEffect(() => { const off = onArt(() => { media.current.dirty = true; }); return () => { off(); media.current.dispose(); }; }, []);

  const mixer = useRef(null); mixer.current ||= new Mixer();
  const items = useMemo(() => audioItems(tl, mix), [tl, mix]);
  const itemsRef = useRef(items); itemsRef.current = items;
  useEffect(() => {
    clock.playing = playing;
    if (!playing) return;
    if (clock.t >= tlRef.current.total - 0.05) clock.set(0);
    let raf, last = performance.now();
    const tick = (now) => {
      const nt = clock.t + Math.max(0, now - last) / 1000; last = now;
      if (nt >= tlRef.current.total) { clock.set(tlRef.current.total); setPlaying(false); return; }
      clock.set(nt);
      mixer.current.sync(itemsRef.current, nt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); mixer.current.silence(); };
  }, [playing, clock]);
  useEffect(() => () => mixer.current.close(), []);
  useEffect(() => { if (clock.t > tl.total) clock.set(tl.total); }, [tl.total, clock]);
  return { clock, playing, setPlaying, media: media.current, tlRef };
}

// model: { tl, cues, cfg, preset, guides }. onFrame(t) runs whenever a new picture is drawn.
export function Screen({ player: { clock, media }, model: now, onFrame, ...rest }) {
  const cv = useRef(), model = useRef(now), frame = useRef(); model.current = now; frame.current = onFrame;
  media.dirty = true;
  useEffect(() => {
    let raf, lastT = -1;
    const loop = () => {
      const c = cv.current; if (!c) return;
      const t = clock.t, m = model.current, p = m.preset;
      // keep clips in step with the clock
      const vid = syncClips(m.tl, t, media, clock.playing);
      if (media.dirty || t !== lastT || (vid && !vid.paused)) {
        media.dirty = false; lastT = t;
        const dpr = Math.min(2, devicePixelRatio || 1), W = Math.min(p.w, Math.round(c.clientWidth * dpr)), H = Math.round((W * p.h) / p.w);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        drawFrame(c.getContext('2d'), W, H, t, m, media);
        frame.current?.(t);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [clock, media]);
  return <canvas ref={cv} {...rest} />;
}
