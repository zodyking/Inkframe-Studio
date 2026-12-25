// The lineup's camera. It follows the cursor sideways, frames whoever is in the shot, and lets the user
// zoom with a pinch or spread (trackpad, touch, or Ctrl and the wheel) until they have left it alone for a while.
import { useEffect, useRef } from 'react';
import { frameFor } from '@shared/lineup.js';

export const UNIT = 600; // world px of the tallest ordinary figure
const GROUND = 40; // px from the bottom of the stage to the front row's feet
const HEAD = 64; // px kept free above the tallest head
const SIDE = 48; // px kept free at both ends
const SPEED = 130; // px per second with the cursor at the very edge
const REST = 0.5; // half-width of the still zone in the middle
const SETTLE = 350; // ms the cursor has to be on the stage before the shot starts to move
const QUIET = 700; // ms the shot stays put after the page was scrolled
const IDLE = 4000, AWAY = 1500; // ms before the user's zoom lets go: cursor resting on the stage, or gone

const loop = (n) => -(((n % 900) + 900) % 900); // the clouds repeat every 900 px
const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));

export function useCamera(refs, plan) {
  const live = useRef(plan), api = useRef({ show() {}, dragged: () => false, wake() {} });
  live.current = plan;
  useEffect(() => { api.current.wake(); }, [plan]);
  useEffect(() => {
    const el = refs.box.current, world = refs.world.current;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = el.clientWidth, H = el.clientHeight;
    // focus: where the shot is aimed, x: where it ends up, y: how far it is lifted off the ground, z: zoom. World px.
    let focus = 0, x = 0, y = 0, z = 0;
    let aim = 0, lift = 0, v = 0, vy = 0; // drift from the cursor, px per second
    let user = 0, hold = null, until = 0, still = null; // the user's own zoom, the point it keeps in place, when it lets go
    let away = 0; // how far the shot has walked, for the clouds. Zooming alone leaves them still.
    let glide = null, raf = 0, last = 0, moved = 0;
    let came = 0, quiet = 0, at = null, swipe = 0; // when the cursor arrived, until when it is ignored, where it was, end of a sideways swipe
    const touches = new Map();

    const wide = () => live.current.width * UNIT;
    const close = () => (H - GROUND - HEAD) / (live.current.frame * UNIT);
    const range = (zoom) => {
      const lo = W / 2 / zoom - SIDE / zoom, hi = wide() - lo, ends = live.current.ends?.map((n) => n * UNIT);
      return !ends ? [lo, hi] : lo > hi ? ends : [Math.min(lo, ends[0]), Math.max(hi, ends[1])];
    };
    // The shot's own zoom depends only on where it is aimed, on who is in the middle half of it, so opening up can't pull more giants in and chase itself.
    let framed = 0;
    const own = () => { const half = W / 4 / close(); framed = frameFor(live.current, (focus - half) / UNIT, (focus + half) / UNIT, framed); return (H - GROUND - HEAD) / (framed * UNIT); };
    const loft = () => Math.max(0, frameFor(live.current, (x - W / 2 / z) / UNIT, (x + W / 2 / z) / UNIT) * UNIT - (H - GROUND - HEAD) / z);

    const paint = () => {
      world.style.transform = `translate(${W / 2 - x * z}px, ${y * z - GROUND}px) scale(${z})`;
      world.style.setProperty('--z', z);
      // The part of the world in view, where a name tag has to stay even when a giant's head is out of the shot.
      world.style.setProperty('--top', `${y + (H - GROUND - 34) / z}px`);
      world.style.setProperty('--lo', `${x - (W / 2 - 110) / z}px`); world.style.setProperty('--hi', `${x + (W / 2 - 110) / z}px`);
      refs.near.current.style.transform = `translate(${loop(away * 0.3)}px, ${y * z * 0.3}px)`;
      refs.far.current.style.transform = `translate(${loop(away * 0.14)}px, ${y * z * 0.14}px)`;
      refs.floor.current.style.transform = `translateY(${Math.min(88, y * z)}px)`;
    };
    const step = (t) => {
      raf = 0;
      const from = x, dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t;
      if (user && t > until && !touches.size) { user = 0; hold = null; }
      v += (aim - v) * Math.min(1, dt * 5); vy += ((user ? lift : 0) - vy) * Math.min(1, dt * 5);
      if (glide != null) { focus += (glide - focus) * (calm ? 1 : Math.min(1, dt * 6)); if (Math.abs(glide - focus) < 0.5) glide = null; }
      const goal = user || own();
      // Walking pace of the shot it is becoming, so leaving a giant doesn't race past the people next to it.
      if (glide == null && !hold) focus += (v / Math.max(z, goal)) * dt;
      focus = clamp(focus, ...range(Math.max(z, close())));
      const rate = user ? 16 : 2.6;
      z *= Math.exp(Math.log(goal / z) * (calm && !user ? 1 : Math.min(1, dt * rate)));
      const there = Math.abs(goal / z - 1) < 0.001;
      if (there) z = goal;
      if (hold) { focus = hold.x - (hold.px - W / 2) / z; y = hold.y - (hold.up - GROUND) / z; if (there && !touches.size) { focus = clamp(focus, ...range(z)); hold = null; } }
      x = clamp(focus, ...range(z));
      y = user ? clamp(y + (hold ? 0 : (vy / z) * dt), 0, loft()) : Math.min(y * Math.exp(-dt * 4), loft());
      if (y < 0.05) y = 0;
      away += (x - from) * z;
      paint();
      if (aim || Math.abs(v) > 1 || Math.abs(vy) > 1 || !there || glide != null || user || y) wake();
    };
    const wake = () => { if (!raf) { const idle = performance.now() - last > 100; if (idle) last = performance.now(); raf = requestAnimationFrame(step); } };

    // Zoom by a factor around a point of the stage.
    const zoom = (by, cx, cy, px = cx, py = cy) => {
      const r = el.getBoundingClientRect(), now = performance.now();
      if (!user) { user = z; focus = x; }
      const least = Math.min(own(), close() / 3, Math.max(close() / 5, (W - SIDE * 2) / wide())), was = user;
      user = clamp(user * by, least, close() * 3.5);
      if (user !== was || !hold || px !== cx || py !== cy) hold = { x: x + (px - r.left - W / 2) / z, y: y + (r.bottom - py - GROUND) / z, px: cx - r.left, up: r.bottom - cy };
      aim = lift = v = vy = 0; glide = null; still = [cx, cy]; until = now + IDLE;
      wake();
    };
    const settle = () => { quiet = performance.now() + QUIET; if (aim || lift) { aim = lift = 0; wake(); } };
    const wheel = (e) => {
      if (e.ctrlKey) { e.preventDefault(); zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -25, 25) * 0.012), e.clientX, e.clientY); return; }
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
      const now = performance.now();
      // Only a clear sideways swipe walks along the cast. Anything else scrolls the page and leaves the shot alone.
      if (!dx || (!e.shiftKey && Math.abs(dx) < Math.abs(e.deltaY) * (now < swipe ? 1 : 2.5))) { settle(); return; }
      e.preventDefault(); swipe = now + 200; if (user) until = now + IDLE;
      hold = null; glide = null; aim = 0; quiet = now + QUIET;
      focus = clamp(focus + clamp(dx * (e.deltaMode ? 16 : 1), -60, 60) * 0.6 / z, ...range(Math.max(z, close()))); wake();
    };
    const down = (e) => { moved = 0; if (e.pointerType !== 'touch') return; touches.set(e.pointerId, [e.clientX, e.clientY]); aim = lift = v = 0; glide = null; };
    const move = (e) => {
      if (e.pointerType === 'touch') {
        const was = touches.get(e.pointerId); if (!was) return;
        const now = [e.clientX, e.clientY], other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
        moved += Math.hypot(now[0] - was[0], now[1] - was[1]);
        touches.set(e.pointerId, now);
        if (other) {
          const far = (a) => Math.max(20, Math.hypot(a[0] - other[0], a[1] - other[1])), mid = (a) => [(a[0] + other[0]) / 2, (a[1] + other[1]) / 2];
          zoom(far(now) / far(was), ...mid(now), ...mid(was));
        } else {
          if (user) { until = performance.now() + IDLE; y = clamp(y + (now[1] - was[1]) / z, 0, loft()); }
          hold = null; focus = clamp(x - (now[0] - was[0]) / z, ...range(Math.max(z, close()))); wake();
        }
        return;
      }
      if (user) until = performance.now() + IDLE;
      if (still) { if (Math.hypot(e.clientX - still[0], e.clientY - still[1]) < 8) return; still = null; } // stay on what was just zoomed into
      // The page scrolling under a resting cursor also reports a move.
      const same = at && at[0] === e.clientX && at[1] === e.clientY, now = performance.now();
      at = [e.clientX, e.clientY]; came ||= now;
      if (calm || same || now < quiet || now - came < SETTLE) return;
      const r = el.getBoundingClientRect(), pull = (p) => Math.sign(p) * (Math.max(0, Math.abs(p) - REST) / (1 - REST)) ** 1.5;
      aim = pull(((e.clientX - r.left) / r.width) * 2 - 1) * SPEED;
      lift = pull(1 - ((e.clientY - r.top) / r.height) * 2) * SPEED;
      if (aim || user) { glide = null; hold = null; wake(); }
    };
    const up = (e) => { touches.delete(e.pointerId); };
    const leave = (e) => { if (e.pointerType === 'touch') return; aim = lift = 0; still = null; at = null; came = 0; if (user) until = Math.min(until, performance.now() + AWAY); };
    const size = new ResizeObserver(() => { W = el.clientWidth; H = el.clientHeight; wake(); });
    size.observe(el);
    focus = range(close())[0]; focus = clamp(focus, ...range(close())); z = own(); x = clamp(focus, ...range(z)); paint();
    api.current = { wake, show: (at) => { glide = clamp(at * UNIT, ...range(close())); aim = v = 0; user = 0; hold = null; wake(); }, dragged: () => moved > 8 };
    const on = [['wheel', wheel, { passive: false }], ['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['pointerleave', leave]];
    for (const [n, f, o] of on) el.addEventListener(n, f, o);
    addEventListener('scroll', settle, true);
    return () => { removeEventListener('scroll', settle, true); cancelAnimationFrame(raf); size.disconnect(); for (const [n, f, o] of on) el.removeEventListener(n, f, o); };
  }, []);
  return api;
}
