// Launch sound, played from notes so it stays locked to the animation: plucked strings as the frame draws,
// a drum as the brush lands, a run up the scale with the name, bells on the credit.

// A plucked string (Karplus-Strong): a burst of noise circulating in a delay the length of one wave.
function pluckBuffer(ctx, hz, sec = 1.9) {
  const rate = ctx.sampleRate, n = Math.floor(rate * sec), size = rate / hz - 0.5, len = Math.floor(size), frac = size - len;
  const buf = ctx.createBuffer(1, n, rate), out = buf.getChannelData(0);
  const keep = Math.pow(0.001, 1 / (hz * sec * 1.1));
  let soft = 0;
  for (let i = 0; i < n; i++) {
    if (i <= len + 1) { soft += ((Math.random() * 2 - 1) - soft) * 0.62; out[i] = soft; continue; }
    const a = out[i - len], b = out[i - len - 1], c = out[i - len - 2] || 0;
    out[i] = keep * 0.5 * ((a + b) * (1 - frac) + (b + c) * frac);
  }
  return buf;
}

function noiseBuffer(ctx, sec, fall = 0) {
  const n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (fall ? Math.pow(1 - i / n, fall) : 1); }
  return buf;
}

export function kit(ctx, out = ctx.destination) {
  const master = ctx.createGain(), squeeze = ctx.createDynamicsCompressor(), room = ctx.createConvolver(), wet = ctx.createGain();
  master.gain.value = 0.6; wet.gain.value = 0.34;
  squeeze.threshold.value = -12; squeeze.ratio.value = 4; squeeze.attack.value = 0.004; squeeze.release.value = 0.2;
  room.buffer = noiseBuffer(ctx, 2.6, 3.4);
  room.connect(wet).connect(master); master.connect(squeeze).connect(out);

  const voice = (t, peak, attack, fall, pan = 0) => {
    const g = ctx.createGain(), p = ctx.createStereoPanner();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + fall);
    p.pan.value = pan; g.connect(p); p.connect(master); p.connect(room);
    return g;
  };
  const tone = (t, hz, to, sec, type = 'sine') => { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(hz, t); if (to !== hz) o.frequency.exponentialRampToValueAtTime(to, t + sec); o.start(t); o.stop(t + sec + 0.1); return o; };
  return {
    tone(t, hz, to, sec, type, vol, pan) { tone(t, hz, to, sec, type).connect(voice(t, vol, 0.005, sec, pan)); },
    pluck(t, hz, vol, pan) { const s = ctx.createBufferSource(); s.buffer = pluckBuffer(ctx, hz); s.connect(voice(t, vol, 0.002, 3.2, pan)); s.start(t); },
    // Struck metal: partials that are not whole multiples, the high ones dying first.
    bell(t, hz, vol, sec, pan) { for (const [k, v, d] of [[1, 1, 1], [2.0, 0.42, 0.7], [2.99, 0.2, 0.45], [4.21, 0.1, 0.25], [5.43, 0.05, 0.14]]) tone(t, hz * k, hz * k, sec * d).connect(voice(t, vol * v, 0.003, sec * d, pan)); },
    drum(t, vol) { tone(t, 128, 46, 0.7).connect(voice(t, vol, 0.004, 0.75)); this.air(t, 0.07, vol * 0.35, 900, 300, 0.8, 0.002); },
    pad(t, hz, vol, sec, pan) { for (const cents of [-6, 5]) { const o = tone(t, hz, hz, sec + 1, 'triangle'); o.detune.value = cents; o.connect(voice(t, vol, sec * 0.35, sec * 0.65, pan)); } },
    // Moving air: a band of noise sliding from one pitch to another.
    air(t, sec, vol, from, to, q = 1.1, attack = sec * 0.6) {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      s.buffer = noiseBuffer(ctx, sec + 0.05); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + sec);
      s.connect(f).connect(voice(t, vol, attack, Math.max(0.03, sec - attack))); s.start(t);
    },
  };
}

const D3 = 146.83, A3 = 220, D4 = 293.66, FS4 = 369.99, A4 = 440, D5 = 587.33, E5 = 659.26, FS5 = 739.99, A5 = 880, B5 = 987.77, D6 = 1174.66, FS6 = 1479.98, A6 = 1760;

// [seconds into the animation, what sounds]. Times follow the delays in ui/launch.css.
export const OPENING = [
  [0.2, (k, t) => k.pluck(t, D4, 0.8, -0.35)],
  [0.36, (k, t) => k.pluck(t, A4, 0.75, 0.35)],
  [0.8, (k, t) => k.air(t, 0.34, 1.1, 500, 5200)],
  [1.08, (k, t) => { k.drum(t, 1); k.pluck(t, D3, 0.9, 0); }],
  ...[D5, E5, FS5, A5, B5, D6].map((hz, i) => [1.16 + i * 0.085, (k, t) => k.pluck(t, hz, 0.95 + i * 0.05, -0.4 + i * 0.16)]),
  [1.3, (k, t) => { k.pad(t, D3, 0.11, 3.4, -0.3); k.pad(t, A3, 0.09, 3.4, 0.3); k.pad(t, FS4, 0.06, 3.4, 0); }],
  [1.78, (k, t) => { k.bell(t, D6, 0.2, 2.6, -0.2); k.bell(t, FS5, 0.16, 2.8, 0.2); k.bell(t, A5, 0.16, 2.8, 0); k.drum(t, 0.4); }],
  [2.06, (k, t) => k.bell(t, FS6, 0.1, 2, 0.35)],
  [2.24, (k, t) => k.bell(t, A6, 0.1, 2.4, -0.35)],
];
export const CUT = [
  [0, (k, t) => { k.air(t, 0.24, 0.6, 1400, 9000, 1.6, 0.05); k.bell(t, A6 * 1.5, 0.05, 0.6, 0.3); }],
  [0.24, (k, t) => { k.drum(t, 0.9); k.pluck(t, D4, 0.7, -0.3); k.pluck(t, A4, 0.7, 0.3); k.bell(t, D6, 0.14, 1.8, 0); k.air(t, 0.5, 0.22, 2400, 300, 0.8, 0.04); }],
];

// `late` is how far into the score we already are; notes that were missed stay silent.
export function perform(ctx, score, late = 0, k = kit(ctx)) {
  const now = ctx.currentTime + 0.01;
  for (const [at, play] of score) if (at >= late - 0.03) play(k, now + Math.max(0, at - late));
  return k;
}

// Sound for one launch. Where the browser holds sound back until a click, the opening stays silent and only the cut is heard.
export function launchSound() {
  let ctx, k;
  try { ctx = new AudioContext(); } catch { return { cut() {}, close() {} }; }
  const began = performance.now();
  let cutting = false;
  ctx.resume().then(() => { if (!cutting) k = perform(ctx, OPENING, (performance.now() - began) / 1000); }).catch(() => {});
  return {
    cut() { cutting = true; const at = performance.now(); ctx.resume().then(() => { const late = (performance.now() - at) / 1000; k = perform(ctx, CUT, late, k); }).catch(() => {}); },
    close() { ctx.close().catch(() => {}); },
  };
}
