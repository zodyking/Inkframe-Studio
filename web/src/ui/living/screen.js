// What the voice can do to the whole app: shake it, darken it, throw things at it.
import { play } from '../../lib/foley.js';
import { burst } from './sparks.js';

const app = () => document.getElementById('root');
let last = 0;
// A sheet over everything for as long as an effect lasts. x, y: where the word is.
function veil(name, ms, { x, y }) {
  const el = document.createElement('div'); el.className = `lw-veil v-${name}`; el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--x', `${x}px`); el.style.setProperty('--y', `${y}px`); el.style.animationDuration = `${ms}ms`;
  document.body.append(el); setTimeout(() => el.remove(), ms);
}
const move = (frames, duration, easing = 'ease-out') => app()?.animate(frames, { duration, easing });
const wide = (y, h = 10) => ({ left: 0, top: y, width: innerWidth, height: h });
const DO = {
  quake() {
    const n = 16; play('boom');
    move(Array.from({ length: n + 1 }, (_, i) => { const k = (1 - i / n) ** 1.4 * 15, s = i % 2 ? 1 : -1; return { transform: i === n ? 'none' : `translate(${(s * k).toFixed(1)}px, ${((Math.random() - 0.5) * k * 1.6).toFixed(1)}px) rotate(${(s * k * 0.045).toFixed(2)}deg)` }; }), 900, 'linear');
    burst('slam', wide(innerHeight - 20), 3); burst('shake', wide(0), 1);
  },
  flash(at) { play('zap'); veil('flash', 620, at); },
  blackout(at) { play('ghost'); veil('blackout', 2300, at); },
  zoom(at) { play('grow'); app().style.transformOrigin = `${at.x}px ${at.y}px`; move([{ transform: 'none' }, { transform: 'scale(1.14)', offset: 0.3 }, { transform: 'scale(1.12)', offset: 0.65 }, { transform: 'none' }], 1300, 'ease-in-out').finished.then(() => { app().style.transformOrigin = ''; }, () => {}); veil('focus', 1300, at); },
  tilt() { play('twist'); move([{ transform: 'none' }, { transform: 'rotate(-3deg) scale(1.07)', offset: 0.3 }, { transform: 'rotate(2deg) scale(1.05)', offset: 0.62 }, { transform: 'none' }], 1150, 'ease-in-out'); },
  glitch(at) { play('zap'); move([['0,0', 0], ['-14px,3px', 70], ['10px,-4px', -50], ['-5px,0', 120], ['8px,2px', 0], ['0,0', 0]].map(([t, h]) => ({ transform: `translate(${t})`, filter: h ? `hue-rotate(${h}deg) saturate(1.6)` : 'none' })), 460, 'steps(5)'); veil('glitch', 460, at); },
  rain(at) { play('wave'); for (let i = 0; i < 5; i++) setTimeout(() => burst('rain', wide(-20), 1), i * 170); veil('rain', 1900, at); },
  party() { play('glow'); play('hop'); for (const x of [0.12, 0.5, 0.88]) burst('hop', { left: innerWidth * x - 80, top: innerHeight * 0.62, width: 160, height: 60 }, 2.2); },
  pulse(at) { play('love'); move([{ transform: 'none' }, { transform: 'scale(1.025)', offset: 0.14 }, { transform: 'none', offset: 0.3 }, { transform: 'scale(1.04)', offset: 0.46 }, { transform: 'none' }], 1000, 'ease-in-out'); veil('pulse', 1000, at); },
};
// One at a time, with air between them: a screen that never stops moving says nothing, and must never flicker.
export function perform(name, el) {
  const now = performance.now(); if (!DO[name] || now - last < 1300 || document.hidden) return; last = now;
  const b = el?.getBoundingClientRect(); DO[name](b?.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 });
}
