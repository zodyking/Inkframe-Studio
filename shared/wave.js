// Plain sound maths for spoken lines: reading and writing WAV, changing the pace without the pitch, and measuring pitch.
export function readWav(buf) {
  const b = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), tag = (o) => String.fromCharCode(b.getUint8(o), b.getUint8(o + 1), b.getUint8(o + 2), b.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF') throw new Error('Not a WAV file');
  let rate = 24000, ch = 1, bits = 16, float = false;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const id = tag(o), len = b.getUint32(o + 4, true), at = o + 8;
    if (id === 'fmt ') { const f = b.getUint16(at, true); float = f === 3 || (f === 0xfffe && b.getUint16(at + 24, true) === 3); ch = b.getUint16(at + 2, true); rate = b.getUint32(at + 4, true); bits = b.getUint16(at + 14, true); }
    if (id === 'data') {
      const step = (bits / 8) * ch, n = Math.floor(Math.min(len, buf.byteLength - at) / step), out = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = at + i * step; out[i] = float ? b.getFloat32(p, true) : bits === 16 ? b.getInt16(p, true) / 32768 : bits === 24 ? ((b.getUint8(p) | (b.getUint8(p + 1) << 8) | (b.getInt8(p + 2) << 16)) / 8388608) : b.getInt32(p, true) / 2147483648; }
      return { rate, data: out };
    }
    o = at + len + (len & 1);
  }
  throw new Error('Not a WAV file');
}
export function writeWav({ rate, data }) {
  const out = new Uint8Array(44 + data.length * 2), b = new DataView(out.buffer), put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); b.setUint32(4, 36 + data.length * 2, true); put(8, 'WAVE'); put(12, 'fmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); put(36, 'data'); b.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
  return out;
}

// Faster or slower at the same pitch: overlapping pieces are laid closer together or further apart, each slid to where
// it lines up best with the sound before it (WSOLA).
export function stretch({ rate, data }, speed) {
  if (Math.abs(speed - 1) < 0.005 || data.length < rate / 10) return { rate, data };
  const win = 2 * Math.round(rate * 0.015), hop = win / 2, seek = Math.round(rate * 0.008), n = Math.ceil(data.length / speed), out = new Float32Array(n + win), w = new Float32Array(win);
  for (let i = 0; i < win; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
  const at = (i) => (i >= 0 && i < data.length ? data[i] : 0);
  let from = 0;
  for (let o = 0; o < n; o += hop) {
    let best = o ? Math.round(o * speed) : 0;
    if (o) {
      const want = from + hop, mid = best; let top = -Infinity;
      for (let d = -seek; d <= seek; d += 2) { let s = 0, e = 1e-9; for (let i = 0; i < win; i += 4) { const x = at(mid + d + i); s += x * at(want + i); e += x * x; } s /= Math.sqrt(e); if (s > top) { top = s; best = mid + d; } }
    }
    for (let i = 0; i < win; i++) out[o + i] += at(best + i) * (o || i >= hop ? w[i] : 1);
    from = best;
  }
  return { rate, data: out.subarray(0, n) };
}

// The voice's pitch over time: { hz: [0 where nobody is voiced], step: seconds, mid: median }.
export function pitchOf({ rate, data }) {
  const k = Math.max(1, Math.floor(rate / 8000)), r = rate / k, x = new Float32Array(Math.floor(data.length / k));
  for (let i = 0; i < x.length; i++) { let s = 0; for (let j = 0; j < k; j++) s += data[i * k + j]; x[i] = s / k; }
  const size = Math.round(r * 0.032), hop = Math.round(r * 0.02), lo = Math.floor(r / 480), hi = Math.ceil(r / 62), hz = []; let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  for (let o = 0; o + size + hi < x.length; o += hop) {
    let e0 = 0; for (let i = 0; i < size; i++) e0 += x[o + i] ** 2;
    if (Math.sqrt(e0 / size) < peak * 0.04 || !peak) { hz.push(0); continue; }
    const c = new Float32Array(hi + 1); let top = 0;
    for (let l = lo; l <= hi; l++) { let s = 0, e = 1e-9; for (let i = 0; i < size; i++) { const y = x[o + i + l]; s += x[o + i] * y; e += y * y; } c[l] = s / Math.sqrt(e * e0); if (c[l] > top) top = c[l]; }
    if (top < 0.6) { hz.push(0); continue; }
    // The first strong peak, or a deep voice would be read an octave too low.
    let l = lo + 1; while (l < hi && !(c[l] > top * 0.88 && c[l] >= c[l - 1] && c[l] >= c[l + 1])) l++;
    const a = c[l - 1], b = c[l], d = c[l + 1] || 0, off = a - 2 * b + d ? (a - d) / (2 * (a - 2 * b + d)) : 0;
    hz.push(r / (l + (Math.abs(off) < 1 ? off : 0)));
  }
  const on = hz.filter(Boolean).sort((a, b) => a - b);
  return { hz, step: hop / r, mid: on.length > 4 ? on[on.length >> 1] : 0 };
}
export const semitones = (from, to) => 12 * Math.log2(to / from);
