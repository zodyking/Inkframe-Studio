// Voice effects, worked out here rather than in Voicebox: heard at once while a knob turns, and the same in the page
// as in a recorded line. Every effect takes and gives a mono Float32Array.
import { stretch } from './wave.js';

const P = (k, label, min, max, step, def, off, unit = '') => ({ k, label, min, max, step, def, off, unit }); // off: where it does nothing
export const EFFECTS = {
  pitch_shift: { name: 'Pitch', params: [P('semitones', 'Shift', -12, 12, 0.5, 0, 0, ' st')] },
  size: { name: 'Body size', params: [P('semitones', 'Smaller', -8, 8, 0.5, -3, 0)] },
  monotone: { name: 'Monotone', params: [P('hz', 'Note', 60, 400, 1, 120, null, ' Hz'), P('amount', 'Amount', 0, 1, 0.01, 1, 0)] },
  whisper: { name: 'Whisper', params: [P('amount', 'Amount', 0, 1, 0.01, 1, 0)] },
  layer: { name: 'Second voice', params: [P('semitones', 'Shift', -12, 12, 0.5, -12, null, ' st'), P('late_ms', 'Late', 0, 120, 1, 12, null, ' ms'), P('mix', 'Mix', 0, 1, 0.01, 0.6, 0)] },
  ring: { name: 'Metal', params: [P('hz', 'Note', 10, 2000, 1, 60, null, ' Hz'), P('mix', 'Mix', 0, 1, 0.01, 0.5, 0)] },
  drive: { name: 'Distortion', params: [P('amount', 'Amount', 0, 1, 0.01, 0.4, 0)] },
  crush: { name: 'Digital grit', params: [P('rate_hz', 'Detail', 1000, 24000, 1, 7000, 24000, ' Hz'), P('bits', 'Bits', 3, 16, 1, 8, 16)] },
  highpass: { name: 'Low cut', params: [P('cutoff_frequency_hz', 'Below', 20, 8000, 1, 80, 20, ' Hz')] },
  lowpass: { name: 'High cut', params: [P('cutoff_frequency_hz', 'Above', 200, 20000, 1, 8000, 20000, ' Hz')] },
  peak: { name: 'Resonance', params: [P('hz', 'At', 80, 8000, 1, 1200, null, ' Hz'), P('gain_db', 'Boost', -24, 24, 0.5, 8, 0, ' dB'), P('q', 'Narrow', 0.3, 12, 0.1, 1.5, null)] },
  compressor: { name: 'Compressor', params: [P('threshold_db', 'Threshold', -60, 0, 0.5, -20, null, ' dB'), P('ratio', 'Ratio', 1, 20, 0.1, 4, 1, ':1'), P('attack_ms', 'Attack', 0.1, 100, 0.1, 10, null, ' ms'), P('release_ms', 'Release', 10, 1000, 1, 100, null, ' ms')] },
  chorus: { name: 'Chorus', params: [P('rate_hz', 'Rate', 0.01, 20, 0.01, 1, null, ' Hz'), P('depth', 'Depth', 0, 1, 0.01, 0.5, null), P('feedback', 'Feedback', 0, 0.95, 0.01, 0, 0), P('centre_delay_ms', 'Delay', 0.5, 50, 0.1, 7, null, ' ms'), P('mix', 'Mix', 0, 1, 0.01, 0.5, 0)] },
  wobble: { name: 'Wobble', params: [P('rate_hz', 'Rate', 0.1, 12, 0.1, 4, null, ' Hz'), P('depth', 'Depth', 0, 1, 0.01, 0.3, 0)] },
  tremolo: { name: 'Tremble', params: [P('rate_hz', 'Rate', 0.5, 40, 0.5, 6, null, ' Hz'), P('depth', 'Depth', 0, 1, 0.01, 0.4, 0)] },
  delay: { name: 'Echo', params: [P('delay_seconds', 'Time', 0.01, 2, 0.01, 0.3, null, ' s'), P('feedback', 'Repeats', 0, 0.95, 0.01, 0.3, null), P('mix', 'Mix', 0, 1, 0.01, 0.3, 0)] },
  reverb: { name: 'Room', params: [P('room_size', 'Size', 0, 1, 0.01, 0.5, null), P('damping', 'Damping', 0, 1, 0.01, 0.5, null), P('wet_level', 'Wet', 0, 1, 0.01, 0.33, 0), P('dry_level', 'Dry', 0, 1, 0.01, 0.4, 1)] },
  noise: { name: 'Static', params: [P('level_db', 'Hiss', -60, -10, 1, -34, -60, ' dB'), P('crackle', 'Crackle', 0, 1, 0.01, 0, 0)] },
  squelch: { name: 'Radio click', params: [P('level', 'Level', 0, 1, 0.01, 0.4, 0)] },
  gain: { name: 'Volume', params: [P('gain_db', 'Level', -40, 40, 0.5, 0, 0, ' dB')] },
};
export const effect = (type, params = {}) => ({ type, enabled: true, params: { ...Object.fromEntries(EFFECTS[type].params.map((p) => [p.k, p.def])), ...params } });
export const cleanFx = (fx) => (Array.isArray(fx) ? fx : []).filter((x) => EFFECTS[x?.type]).slice(0, 12).map((x) => ({ type: x.type, enabled: x.enabled !== false, params: Object.fromEntries(EFFECTS[x.type].params.map((p) => [p.k, Math.min(p.max, Math.max(p.min, Number.isFinite(+x.params?.[p.k]) && x.params?.[p.k] != null ? +x.params[p.k] : p.def))])) }));

const cut = (lo, hi) => [...(lo ? [effect('highpass', { cutoff_frequency_hz: lo })] : []), ...(hi ? [effect('lowpass', { cutoff_frequency_hz: hi })] : [])];
const room = (room_size, damping, wet_level, dry_level) => effect('reverb', { room_size, damping, wet_level, dry_level }), e = effect;
export const FX_PRESETS = {
  Devices: [
    ['Phone', [...cut(380, 3300), e('compressor', { threshold_db: -24, ratio: 5, attack_ms: 4, release_ms: 80 }), e('crush', { rate_hz: 8000, bits: 9 }), e('drive', { amount: 0.12 })]],
    ['Radio', [...cut(280, 4200), e('compressor', { threshold_db: -26, ratio: 7, attack_ms: 3, release_ms: 90 }), e('drive', { amount: 0.25 }), e('peak', { hz: 1800, gain_db: 5, q: 1 }), e('noise', { level_db: -40, crackle: 0.12 })]],
    ['Walkie-talkie', [...cut(550, 2700), e('compressor', { threshold_db: -30, ratio: 12, attack_ms: 1, release_ms: 60 }), e('drive', { amount: 0.55 }), e('crush', { rate_hz: 6000, bits: 7 }), e('noise', { level_db: -34, crackle: 0.2 }), e('squelch', { level: 0.5 })]],
    ['Megaphone', [...cut(500, 4500), e('drive', { amount: 0.65 }), e('peak', { hz: 1500, gain_db: 9, q: 2 }), e('delay', { delay_seconds: 0.11, feedback: 0.25, mix: 0.22 })]],
    ['Intercom', [...cut(420, 3000), e('peak', { hz: 950, gain_db: 9, q: 3 }), e('drive', { amount: 0.3 }), room(0.35, 0.3, 0.25, 0.8)]],
    ['Old recording', [...cut(320, 3400), e('wobble', { rate_hz: 0.8, depth: 0.22 }), e('drive', { amount: 0.25 }), e('noise', { level_db: -36, crackle: 0.6 })]],
  ],
  Places: [
    ['Small room', [room(0.25, 0.6, 0.3, 0.8)]],
    ['Hall', [e('highpass', { cutoff_frequency_hz: 110 }), room(0.72, 0.45, 0.38, 0.75)]],
    ['Cathedral', [e('highpass', { cutoff_frequency_hz: 130 }), room(0.96, 0.25, 0.5, 0.62)]],
    ['Cave', [e('delay', { delay_seconds: 0.19, feedback: 0.38, mix: 0.3 }), room(0.85, 0.7, 0.42, 0.7)]],
    ['Behind a door', [...cut(0, 620), e('peak', { hz: 240, gain_db: 5, q: 1 }), room(0.3, 0.8, 0.22, 0.85)]],
    ['Underwater', [...cut(0, 950), e('wobble', { rate_hz: 1.6, depth: 0.4 }), e('chorus', { rate_hz: 0.7, depth: 0.7, feedback: 0.2, centre_delay_ms: 12, mix: 0.4 }), room(0.6, 0.8, 0.3, 0.7)]],
  ],
  Creatures: [
    ['Demon', [e('pitch_shift', { semitones: -5 }), e('size', { semitones: -4 }), e('layer', { semitones: -7, late_ms: 18, mix: 0.65 }), e('drive', { amount: 0.3 }), room(0.6, 0.5, 0.22, 0.85)]],
    ['Monster', [e('pitch_shift', { semitones: -7 }), e('size', { semitones: -6 }), e('tremolo', { rate_hz: 26, depth: 0.45 }), e('drive', { amount: 0.45 })]],
    ['Giant', [e('pitch_shift', { semitones: -4 }), e('size', { semitones: -6 }), e('peak', { hz: 120, gain_db: 6, q: 0.8 }), room(0.55, 0.6, 0.18, 0.9)]],
    ['Tiny creature', [e('pitch_shift', { semitones: 6 }), e('size', { semitones: 6 }), e('highpass', { cutoff_frequency_hz: 220 })]],
    ['Ghost', [e('whisper', { amount: 0.45 }), e('wobble', { rate_hz: 3.2, depth: 0.2 }), e('highpass', { cutoff_frequency_hz: 260 }), room(0.93, 0.25, 0.55, 0.5)]],
    ['Possessed', [e('layer', { semitones: -12, late_ms: 25, mix: 0.75 }), e('layer', { semitones: 5, late_ms: 45, mix: 0.35 }), room(0.5, 0.4, 0.2, 0.85)]],
    ['Deity', [e('size', { semitones: -2 }), e('layer', { semitones: -12, late_ms: 8, mix: 0.45 }), e('chorus', { rate_hz: 0.4, depth: 0.4, centre_delay_ms: 16, mix: 0.4 }), room(0.94, 0.35, 0.42, 0.7)]],
    ['Robot', [e('monotone', { hz: 110, amount: 1 }), e('ring', { hz: 55, mix: 0.35 }), e('crush', { rate_hz: 11000, bits: 8 }), e('peak', { hz: 2200, gain_db: 5, q: 1.5 })]],
    ['Android', [e('monotone', { hz: 170, amount: 0.7 }), e('chorus', { rate_hz: 0.15, depth: 0.25, feedback: 0.55, centre_delay_ms: 5, mix: 0.4 }), e('highpass', { cutoff_frequency_hz: 160 })]],
  ],
  Mind: [
    ['Inner thought', [e('highpass', { cutoff_frequency_hz: 150 }), e('compressor', { threshold_db: -26, ratio: 4, attack_ms: 6, release_ms: 140 }), e('peak', { hz: 3500, gain_db: 4, q: 0.8 }), room(0.42, 0.65, 0.3, 0.75)]],
    ['Memory', [...cut(240, 3800), e('delay', { delay_seconds: 0.24, feedback: 0.35, mix: 0.24 }), room(0.88, 0.5, 0.42, 0.6)]],
    ['Dream', [e('chorus', { rate_hz: 0.35, depth: 0.6, centre_delay_ms: 18, mix: 0.5 }), e('delay', { delay_seconds: 0.33, feedback: 0.4, mix: 0.25 }), room(0.92, 0.3, 0.45, 0.55)]],
    ['Whisper', [e('whisper', { amount: 1 }), e('highpass', { cutoff_frequency_hz: 180 })]],
  ],
  Masks: [
    ['Cloth mask', [e('lowpass', { cutoff_frequency_hz: 2600 }), e('peak', { hz: 420, gain_db: 4, q: 1 })]],
    ['Helmet', [...cut(140, 3600), e('peak', { hz: 520, gain_db: 10, q: 3 }), e('delay', { delay_seconds: 0.012, feedback: 0.45, mix: 0.35 })]],
    ['Gas mask', [...cut(200, 2100), e('peak', { hz: 780, gain_db: 12, q: 4 }), e('delay', { delay_seconds: 0.02, feedback: 0.5, mix: 0.35 }), e('drive', { amount: 0.18 })]],
  ],
};
export const presetFx = (name) => Object.values(FX_PRESETS).flat().find(([n]) => n === name)?.[1];
// The same effect, weaker or stronger: every knob moved between doing nothing (0) and its place in the preset (1).
export const strength = (fx, k) => (k === 1 ? cleanFx(fx) : cleanFx(fx.map((x) => ({ ...x, params: Object.fromEntries(EFFECTS[x.type].params.map((p) => { const v = x.params[p.k]; return [p.k, p.off == null ? v : p.unit === ' Hz' ? p.off * (v / p.off) ** k : p.off + (v - p.off) * k]; })) }))));

// ---------- Sound maths ----------
const sat = (x) => Math.tanh(x), lin = (db) => 10 ** (db / 20);
const dice = (seed = 1) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
function biquad(x, b0, b1, b2, a0, a1, a2) { const o = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0; for (let i = 0; i < x.length; i++) { const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = y; o[i] = y; } return o; }
const angle = (hz, rate, q) => { const w = (2 * Math.PI * Math.min(hz, rate * 0.49)) / rate; return [Math.cos(w), Math.sin(w) / (2 * q)]; };
const low = (x, rate, hz, q = 0.707) => { if (hz >= rate * 0.49) return x; const [c, a] = angle(hz, rate, q); return biquad(x, (1 - c) / 2, 1 - c, (1 - c) / 2, 1 + a, -2 * c, 1 - a); };
const high = (x, rate, hz, q = 0.707) => { if (hz <= 20) return x; const [c, a] = angle(hz, rate, q); return biquad(x, (1 + c) / 2, -1 - c, (1 + c) / 2, 1 + a, -2 * c, 1 - a); };
const bell = (x, rate, hz, db, q) => { const [c, a] = angle(hz, rate, q), g = 10 ** (db / 40); return biquad(x, 1 + a * g, -2 * c, 1 - a * g, 1 + a / g, -2 * c, 1 - a / g); };
const tail = (x, n) => { const o = new Float32Array(x.length + Math.round(n)); o.set(x); return o; };
const read = (x, p) => { const i = Math.floor(p), f = p - i; return i < 0 || i + 1 >= x.length ? 0 : x[i] * (1 - f) + x[i + 1] * f; };

// The length of every wave of the voice, in samples, 200 times a second: 0 where nothing is sung.
function periods(x, rate) {
  const k = Math.max(1, Math.floor(rate / 8000)), r = rate / k, d = new Float32Array(Math.floor(x.length / k)); let peak = 0;
  for (let i = 0; i < d.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; d[i] = s / k; peak = Math.max(peak, Math.abs(d[i])); }
  const hop = Math.round(r / 100), lo = Math.floor(r / 420), hi = Math.ceil(r / 60), out = [];
  for (let o = 0; o < d.length; o += hop) {
    const n = hi * 2, from = o - hi; let e0 = 1e-9; for (let i = 0; i < n; i++) e0 += (d[from + i] || 0) ** 2;
    if (Math.sqrt(e0 / n) < peak * 0.03) { out.push(0); continue; }
    const c = new Float32Array(hi + 2); let top = 0;
    for (let l = lo; l <= hi; l++) { let s = 0, a = 1e-9, b = 1e-9; const m = from + ((hi - l) >> 1); for (let i = 0; i < n - hi + lo; i++) { const p = d[m + i] || 0, q = d[m + i + l] || 0; s += p * q; a += p * p; b += q * q; } c[l] = s / Math.sqrt(a * b); if (c[l] > top) top = c[l]; }
    if (top < 0.55) { out.push(0); continue; }
    let l = lo + 1; while (l < hi && !(c[l] > top * 0.87 && c[l] >= c[l - 1] && c[l] >= c[l + 1])) l++;
    const q = c[l - 1] - 2 * c[l] + c[l + 1], f = q ? (c[l - 1] - c[l + 1]) / (2 * q) : 0; out.push((l + (Math.abs(f) < 1 ? f : 0)) * k);
  }
  // One frame that disagrees with both sides is a slip.
  const mid = out.map((v, i) => { const w = [out[i - 2], out[i - 1], v, out[i + 1], out[i + 2]].filter(Boolean).sort((a, b) => a - b); return v && w.length > 2 ? w[w.length >> 1] : v && w.length < 2 ? 0 : v; });
  return { at: (i) => mid[Math.min(mid.length - 1, Math.round(i / (hop * k)))] || 0 };
}
// Pitch and body size, each on its own: the voice is cut into single waves, which are laid closer together or further
// apart (pitch) and each squeezed or widened (size). to(period) gives the new wave length.
export function revoice(x, rate, to, size = 1) {
  const w = periods(x, rate), rest = rate * 0.006, marks = []; let last = -1;
  for (let i = 0; i < x.length;) {
    const p = w.at(i), n = p || rest; let at = i;
    if (p) { let top = -Infinity; const near = last >= 0 && marks.at(-1)?.p; for (let j = Math.round(i - (near ? n * 0.2 : n / 2)); j <= i + (near ? n * 0.2 : n / 2); j++) { if (j <= last) continue; let s = 0; if (near) for (let q = -Math.round(n * 0.5); q < n * 0.5; q += 3) s += (x[j + q] || 0) * (x[last + q] || 0); else s = x[j] || 0; if (s > top) { top = s; at = j; } } }
    at = Math.max(at, last + 1); marks.push({ at, p, n }); last = at; i = at + Math.round(n);
  }
  const out = new Float32Array(x.length); let m = 0;
  for (let o = 0; o < x.length;) {
    while (m + 1 < marks.length && Math.abs(marks[m + 1].at - o) <= Math.abs(marks[m].at - o)) m++;
    const k = marks[m], next = k.p ? Math.max(rate / 900, to(k.p)) : k.n, half = k.n, len = Math.min(half / size, k.p ? half * 1.6 : half), loud = Math.sqrt(next / k.n);
    for (let j = -Math.floor(len); j <= len; j++) { const y = o + j; if (y >= 0 && y < out.length) out[y] += read(x, k.at + j * (k.p ? size : 1)) * (0.5 + 0.5 * Math.cos((Math.PI * j) / len)) * loud; }
    o += Math.max(8, Math.round(next));
  }
  return out;
}
// The mouth without the throat: what the voice's resonances do to plain noise.
function whispered(x, rate, amount) {
  const N = Math.round(rate * 0.024), hop = N >> 1, L = Math.round(rate / 1000) + 4, out = new Float32Array(x.length + N), rnd = dice(7), pre = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) pre[i] = x[i] - 0.9 * (x[i - 1] || 0);
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let o = -hop; o < x.length; o += hop) {
    const f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = (pre[o + i] || 0) * win[i];
    const r = new Float64Array(L + 1); for (let l = 0; l <= L; l++) for (let i = l; i < N; i++) r[l] += f[i] * f[i - l];
    if (r[0] < 1e-7) continue;
    r[0] *= 1.0005; const a = new Float64Array(L + 1); a[0] = 1; let err = r[0];
    for (let i = 1; i <= L; i++) { let s = r[i]; for (let j = 1; j < i; j++) s += a[j] * r[i - j]; const k = -s / err, b = a.slice(); for (let j = 1; j < i; j++) a[j] = b[j] + k * b[i - j]; a[i] = k; err *= 1 - k * k; }
    const g = Math.sqrt(err / N / 0.375) * 1.7, y = new Float32Array(N);
    for (let i = 0; i < N; i++) { let s = rnd() * g; for (let j = 1; j <= L && j <= i; j++) s -= a[j] * y[i - j]; y[i] = s; if (o + i >= 0) out[o + i] += s * win[i]; }
  }
  const o = new Float32Array(x.length); for (let i = 0; i < o.length; i++) o[i] = x[i] * (1 - amount) + out[i] * 1.6 * amount;
  return o;
}
function freeverb(x, rate, { room_size, damping, wet_level, dry_level }) {
  const s = rate / 44100, fb = 0.7 + room_size * 0.28, damp = damping * 0.4, y = tail(x, rate * (0.25 + room_size ** 2 * 3)), wet = new Float32Array(y.length), late = Math.round(rate * 0.025 * room_size), g = 2.6 * Math.sqrt(1 - fb * fb); // a big room rings longer, not louder
  for (const n of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) { const b = new Float32Array(Math.round(n * s)); let p = 0, h = 0; for (let i = 0; i < y.length; i++) { const v = b[p]; wet[i] += v; h = v * (1 - damp) + h * damp; b[p] = y[i] * 0.03 + h * fb; if (++p >= b.length) p = 0; } }
  for (const n of [556, 441, 341, 225]) { const b = new Float32Array(Math.round(n * s)); let p = 0; for (let i = 0; i < y.length; i++) { const v = b[p], t = wet[i]; wet[i] = v - t; b[p] = t + v * 0.5; if (++p >= b.length) p = 0; } }
  for (let i = 0; i < y.length; i++) y[i] = y[i] * dry_level + (wet[i - late] || 0) * wet_level * g;
  return y;
}
const RUN = {
  pitch_shift: (x, rate, p) => (p.semitones ? revoice(x, rate, (n) => n / 2 ** (p.semitones / 12)) : x),
  size: (x, rate, p) => (p.semitones ? revoice(x, rate, (n) => n, 2 ** (p.semitones / 12)) : x),
  monotone: (x, rate, p) => (p.amount ? revoice(x, rate, (n) => n ** (1 - p.amount) * (rate / p.hz) ** p.amount) : x),
  whisper: (x, rate, p) => (p.amount ? whispered(x, rate, p.amount) : x),
  layer: (x, rate, p) => { if (!p.mix) return x; const y = revoice(x, rate, (n) => n / 2 ** (p.semitones / 12), 2 ** (p.semitones / 40)), late = Math.round((p.late_ms * rate) / 1000), o = tail(x, late); for (let i = 0; i < y.length; i++) o[i + late] += y[i] * p.mix; return o; },
  ring: (x, rate, p) => x.map((v, i) => v * (1 - p.mix) + v * p.mix * 1.4 * Math.sin((2 * Math.PI * p.hz * i) / rate)),
  drive: (x, rate, p) => { if (!p.amount) return x; let top = 1e-6; for (const v of x) top = Math.max(top, Math.abs(v)); const g = (1 + p.amount * p.amount * 24) / top, d = top / sat(g * top); return x.map((v) => sat(v * g + 0.12 * p.amount) * d - sat(0.12 * p.amount) * d); },
  crush: (x, rate, p) => { const step = Math.max(1, rate / p.rate_hz), q = 2 ** (p.bits - 1), y = step > 1.02 ? low(x, rate, p.rate_hz * 0.6) : x; let hold = 0, n = 0; return y.map((v) => { if (n <= 0) { hold = Math.round(v * q) / q; n += step; } n--; return hold; }); },
  highpass: (x, rate, p) => high(high(x, rate, p.cutoff_frequency_hz), rate, p.cutoff_frequency_hz),
  lowpass: (x, rate, p) => low(low(x, rate, p.cutoff_frequency_hz), rate, p.cutoff_frequency_hz),
  peak: (x, rate, p) => bell(x, rate, p.hz, p.gain_db, p.q),
  compressor: (x, rate, p) => { const a = Math.exp(-1000 / (p.attack_ms * rate)), r = Math.exp(-1000 / (p.release_ms * rate)); let env = 0; return x.map((v) => { const l = Math.abs(v), k = l > env ? a : r; env = l + k * (env - l); const over = 20 * Math.log10(env + 1e-9) - p.threshold_db; return over > 0 ? v * lin(over * (1 / p.ratio - 1)) : v; }); },
  chorus: (x, rate, p) => { const c = (p.centre_delay_ms * rate) / 1000, y = new Float32Array(x.length), o = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const d = Math.max(1, c * (1 + 0.5 * p.depth * Math.sin((2 * Math.PI * p.rate_hz * i) / rate))), v = i > d + 1 ? read(y, i - d) : 0; y[i] = x[i] + v * p.feedback; o[i] = x[i] * (1 - p.mix) + v * p.mix; } return o; },
  wobble: (x, rate, p) => { const d = (p.depth * rate * 0.06) / (2 * Math.PI * p.rate_hz); return x.map((_, i) => read(x, i + d * Math.sin((2 * Math.PI * p.rate_hz * i) / rate))); },
  tremolo: (x, rate, p) => x.map((v, i) => v * (1 - p.depth * (0.5 + 0.5 * Math.sin((2 * Math.PI * p.rate_hz * i) / rate)))),
  delay: (x, rate, p) => { const d = Math.round(p.delay_seconds * rate), n = p.feedback > 0.05 ? Math.min(8, Math.ceil(Math.log(0.03) / Math.log(p.feedback))) : 1, y = tail(x, Math.min(rate * 4, d * n)), b = new Float32Array(y.length); for (let i = 0; i < y.length; i++) { const v = i >= d ? b[i - d] : 0; b[i] = y[i] + v * p.feedback; y[i] = y[i] * (1 - p.mix * 0.5) + v * p.mix; } return y; },
  reverb: freeverb,
  noise: (x, rate, p, loud) => { const g = lin(p.level_db) * (p.level_db > -60), rnd = dice(3); let pop = 0, sign = 1; return x.map((v) => { if (rnd() > 1 - p.crackle * 0.0012) { pop = 0.25 + 0.75 * Math.abs(rnd()); sign = -sign; } pop *= 0.72; return v + (rnd() * g * 6 + sign * pop * p.crackle * 1.6) * loud; }); },
  squelch: (x, rate, p, loud) => { const n = Math.round(rate * 0.07), o = new Float32Array(x.length + 2 * n), rnd = dice(5); o.set(x, n); const burst = low(high(Float32Array.from({ length: n }, () => rnd()), rate, 700), rate, 3200); for (let i = 0; i < n; i++) { const g = p.level * loud * 2.4 * Math.min(1, i / 60, (n - i) / 60); o[i] += burst[i] * g; o[o.length - n + i] += burst[i] * g * 1.2; } return o; },
};
// How loud the voiced parts are.
function level(x) { const n = 480, l = []; for (let o = 0; o + n <= x.length; o += n) { let s = 0; for (let i = 0; i < n; i++) s += x[o + i] ** 2; l.push(s / n); } const top = Math.max(1e-9, ...l), on = l.filter((v) => v > top * 0.02); return Math.sqrt(on.reduce((a, v) => a + v, 0) / (on.length || 1)); }
// A spoken line with its pace and effects. An effect changes the sound and not how loud it is; only Volume does that.
export function dress({ rate, data }, { fx, pace = 1 } = {}) {
  let x = stretch({ rate, data }, pace).data; const chain = cleanFx(fx).filter((f) => f.enabled), db = chain.reduce((a, f) => a + (f.type === 'gain' ? f.params.gain_db : 0), 0), was = level(x), work = chain.filter((f) => f.type !== 'gain');
  if (!chain.length) return { rate, data: x };
  for (const f of work) x = RUN[f.type](x, rate, f.params, level(x));
  const g = lin(db) * (work.length ? was / (level(x) || 1) : 1);
  // Peaks bend instead of breaking.
  return { rate, data: Float32Array.from(x, (v) => { const y = v * g, a = Math.abs(y); return a < 0.8 ? y : Math.sign(y) * (0.8 + 0.19 * sat((a - 0.8) / 0.19)); }) };
}
export const tune = ({ rate, data }, semitones) => ({ rate, data: RUN.pitch_shift(data, rate, { semitones }) });
