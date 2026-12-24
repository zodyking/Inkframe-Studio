// The welcome's own noises: cables, plugs, paper and a cat, made from notes like the launch chime.
import { kit } from '../../lib/chime.js';

let ctx, k;
export const soundOn = () => localStorage.getItem('ink.welcome.sound') !== 'off';
export const setSound = (on) => localStorage.setItem('ink.welcome.sound', on ? 'on' : 'off');

// A pitch that slides, with a growl or a vowel when it is filtered.
function slide(t, from, to, sec, vol, type = 'sine', cut = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + sec);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + sec);
  if (cut) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 2.4; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * 2.1, t + sec * 0.4); f.frequency.exponentialRampToValueAtTime(cut * 0.8, t + sec); o.connect(f).connect(g); } else o.connect(g);
  g.connect(ctx.destination); o.start(t); o.stop(t + sec + 0.05);
}
const D = [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66];
const SOUNDS = {
  torch: (t) => { k.air(t, 0.03, 0.5, 3000, 1800, 2, 0.002); k.air(t + 0.07, 0.03, 0.4, 2200, 1400, 2, 0.002); },
  drop: (t) => { slide(t, 900, 190, 0.45, 0.07); k.pluck(t + 0.42, 98, 0.5, 0); },
  grab: (t) => slide(t, 260, 430, 0.09, 0.09),
  boing: (t) => { for (let i = 0; i < 5; i++) slide(t + i * 0.075, 230 - i * 18, 330 - i * 26, 0.09, 0.09 - i * 0.015, 'triangle'); },
  pop: (t) => { slide(t, 260, 920, 0.08, 0.16); k.air(t, 0.05, 0.4, 1800, 700, 1, 0.002); },
  plug: (t) => { k.drum(t, 0.9); for (let i = 0; i < 6; i++) slide(t + 0.03 + i * 0.045, 1900 + Math.random() * 1800, 300, 0.035, 0.035, 'sawtooth'); },
  wake: (t) => { slide(t, 70, 620, 0.7, 0.05, 'sawtooth', 500); D.slice(2).forEach((hz, i) => k.bell(t + 0.35 + i * 0.075, hz, 0.12, 1.1, i * 0.15 - 0.3)); },
  flood: (t) => { k.air(t, 0.55, 0.9, 300, 6200); k.drum(t + 0.42, 1); D.forEach((hz, i) => k.pluck(t + 0.46 + i * 0.06, hz, 0.8, i * 0.12 - 0.36)); k.pad(t + 0.45, 146.83, 0.1, 2.6, 0); k.bell(t + 0.95, 1479.98, 0.13, 2, 0.2); },
  score: (t) => D.slice(3, 7).forEach((hz, i) => k.bell(t + i * 0.06, hz, 0.12, 0.7, 0)),
  paper: (t) => { for (let i = 0; i < 4; i++) k.air(t + i * 0.035, 0.03, 0.22, 2600 + Math.random() * 2600, 1500, 1.4, 0.004); },
  meow: (t) => { slide(t, 520, 800, 0.16, 0.16, 'sawtooth', 900); slide(t + 0.13, 800, 400, 0.38, 0.2, 'sawtooth', 1100); },
};
export function sound(name) {
  if (!soundOn()) return;
  try { ctx ||= new AudioContext(); k ||= kit(ctx); } catch { return; }
  if (ctx.state === 'suspended') { ctx.resume().catch(() => {}); if (!navigator.userActivation?.hasBeenActive) return; }
  SOUNDS[name]?.(ctx.currentTime + 0.01);
}
