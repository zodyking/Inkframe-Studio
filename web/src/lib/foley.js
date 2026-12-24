// Small sounds for words and touches, played from notes like the launch chime. One setting turns them all off.
import { useSyncExternalStore } from 'react';
import { kit } from './chime.js';
import { now } from './voiceplay.js';

const KEY = 'ink.sounds', subs = new Set(); let on = localStorage.getItem(KEY) !== 'off', ctx, k, out;
export const setSounds = (v) => { on = !!v; localStorage.setItem(KEY, on ? 'on' : 'off'); subs.forEach((f) => f()); };
export const soundsOn = () => on;
export const useSounds = () => [useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => on), setSounds];

const N = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.26, 739.99, 880, 987.77, 1174.66]; // D major without its sharp corners
const any = (a, b) => a + Math.random() * (b - a), side = () => any(-0.5, 0.5);
const S = {
  burn(t) { k.air(t, 0.5, 0.5, 260, 1500, 0.7, 0.12); for (let i = 0; i < 7; i++) k.air(t + any(0.05, 0.75), 0.03, any(0.2, 0.55), any(1800, 4200), 900, 2.5, 0.002); },
  zap(t) { for (let i = 0; i < 6; i++) k.tone(t + i * 0.035, any(900, 2600), any(90, 300), 0.05, 'sawtooth', 0.09, side()); k.air(t, 0.22, 0.5, 7000, 900, 0.8, 0.003); },
  slam(t) { k.drum(t, 1); k.drum(t + 0.02, 0.6); k.air(t, 0.45, 0.4, 700, 90, 0.7, 0.003); },
  cut(t) { k.air(t, 0.16, 0.8, 1600, 9500, 2.2, 0.06); k.bell(t + 0.09, 2349, 0.06, 0.7, 0.3); },
  bleed(t) { k.tone(t, 420, 130, 0.13, 'sine', 0.28, 0); k.tone(t + 0.22, 360, 110, 0.13, 'sine', 0.2, 0.2); k.drum(t, 0.4); },
  freeze(t) { for (let i = 0; i < 6; i++) k.bell(t + i * 0.055, 1760 * 2 ** (i * 2 / 12) * 1.12, 0.045, 0.7, side()); k.air(t, 0.4, 0.12, 9000, 5000, 3, 0.02); },
  shake(t) { for (let i = 0; i < 9; i++) k.tone(t + i * 0.055, 98 + (i % 2) * 7, 92, 0.05, 'triangle', 0.3, i % 2 ? 0.4 : -0.4); },
  rage(t) { k.drum(t, 0.8); k.drum(t + 0.14, 0.9); k.tone(t, 110, 73, 0.45, 'sawtooth', 0.12, 0); },
  ghost(t) { k.air(t, 0.9, 0.25, 500, 1500, 6, 0.4); k.tone(t, 660, 494, 0.9, 'sine', 0.05, 0.3); },
  love(t) { k.drum(t, 0.4); k.drum(t + 0.16, 0.28); k.bell(t + 0.05, N[7], 0.09, 1, -0.2); k.bell(t + 0.17, N[8], 0.09, 1.1, 0.2); },
  droop(t) { k.tone(t, 392, 294, 0.6, 'triangle', 0.13, 0); k.tone(t + 0.05, 311, 233, 0.6, 'triangle', 0.08, 0.2); },
  glow(t) { [5, 7, 8, 10].forEach((n, i) => k.bell(t + i * 0.06, N[n], 0.08, 1.3, side())); },
  coin(t) { k.bell(t, 1976, 0.1, 0.25, -0.1); k.bell(t + 0.08, 2637, 0.1, 0.8, 0.1); },
  wave(t) { k.air(t, 0.9, 0.35, 350, 1300, 0.9, 0.45); for (let i = 0; i < 3; i++) k.tone(t + 0.15 + i * 0.13, 300 + i * 90, 620 + i * 120, 0.08, 'sine', 0.1, side()); },
  drift(t) { k.air(t, 0.8, 0.22, 900, 2600, 1.4, 0.35); k.bell(t + 0.2, N[8], 0.04, 1.2, 0.3); },
  dash(t) { k.air(t, 0.24, 0.6, 700, 5200, 1.3, 0.1); },
  hop(t) { k.tone(t, 330, 700, 0.11, 'sine', 0.2, -0.1); k.tone(t + 0.13, 440, 920, 0.11, 'sine', 0.16, 0.1); },
  twist(t) { for (let i = 0; i < 4; i++) k.tone(t + i * 0.09, 330 + i * 80, 520 + i * 60, 0.09, 'triangle', 0.13, i % 2 ? 0.5 : -0.5); },
  grow(t) { k.tone(t, 90, 260, 0.45, 'triangle', 0.25, 0); k.air(t, 0.45, 0.25, 200, 2200, 0.8, 0.35); },
  tiny(t) { k.tone(t, 1500, 2100, 0.06, 'sine', 0.08, 0); k.tone(t + 0.09, 1800, 2500, 0.05, 'sine', 0.06, 0.1); },
  // Touches
  boom(t) { k.drum(t, 1.2); k.drum(t + 0.03, 1); k.air(t, 1.1, 0.7, 900, 60, 0.6, 0.004); },
  send(t) { k.air(t, 0.2, 0.4, 600, 3800, 1.2, 0.08); k.pluck(t + 0.05, N[5], 0.3, 0.2); },
  pop(t) { k.tone(t, any(420, 560), any(900, 1150), 0.06, 'sine', 0.16, side()); },
  string(t, n = 0) { k.pluck(t, N[n % N.length], 0.55, side()); },
  arrive(t) { k.pluck(t, N[3], 0.22, -0.2); k.pluck(t + 0.07, N[5], 0.22, 0.2); },
};
export const SOUNDS = Object.keys(S);

let last = 0;
export function play(name, arg) {
  if (!on || !S[name]) return;
  try {
    if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); k = kit(ctx, out); }
    if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); if (!navigator.userActivation?.hasBeenActive) return; }
    const t = ctx.currentTime; if (t - last < 0.03) return; last = t;
    // Under a voice the effects step back, so every word stays clear.
    out.gain.setTargetAtTime(now.key ? 0.34 : 0.62, t, 0.02);
    S[name](t + 0.01, arg);
  } catch { /* no sound device */ }
}
