// Seeded procedural world map: fBm value noise + continent shaping + hillshade.
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function makeNoise(seed) {
  const r = rng(seed), P = new Uint8Array(512), G = new Float32Array(256);
  for (let i = 0; i < 256; i++) { P[i] = i; G[i] = r(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  for (let i = 0; i < 256; i++) P[i + 256] = P[i];
  const f = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
    const a = G[P[P[X] + Y]], b = G[P[P[X + 1] + Y]], c = G[P[P[X] + Y + 1]], d = G[P[P[X + 1] + Y + 1]];
    const u = f(xf), v = f(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
export const STYLES = {
  parchment: { sea: [[0, '#6f8a8c'], [1, '#a9bdb5']], land: [[0, '#dccb9c'], [.3, '#c9b27a'], [.6, '#a98f5a'], [.85, '#8a7148'], [1, '#e6dcc2']], paper: true },
  atlas: { sea: [[0, '#1b3b6f'], [1, '#4f86c6']], land: [[0, '#7fb069'], [.3, '#4f8a3b'], [.6, '#c2a55c'], [.85, '#8d7b68'], [1, '#f4f4f4']] },
  anime: { sea: [[0, '#1d5f8a'], [1, '#5fc6d9']], land: [[0, '#b7e07a'], [.35, '#6cc06a'], [.65, '#e8c37a'], [.85, '#b9a39a'], [1, '#ffffff']] },
  ink: { sea: [[0, '#1a1a1f'], [1, '#2a2a33']], land: [[0, '#d8d4cc'], [1, '#f5f2ea']], ink: true },
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops, t) => {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a || 1), A = hex(ca), B = hex(cb);
    return [0, 1, 2].map((j) => A[j] + (B[j] - A[j]) * k);
  }
  return hex(stops.at(-1)[1]);
};

export function renderMap(canvas, { seed = 1, sea = 0.52, style = 'parchment', shape = 'continents', w = 1200, h = 750 } = {}) {
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h), D = img.data;
  const n1 = makeNoise(seed), n2 = makeNoise(seed * 7 + 3);
  const S = STYLES[style] || STYLES.parchment;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    let e = 0, amp = 1, fr = 3, norm = 0;
    const wx = u + 0.08 * (n2(u * 4, v * 4) - .5), wy = v + 0.08 * (n2(u * 4 + 9, v * 4 + 9) - .5);
    for (let o = 0; o < 6; o++) { e += amp * n1(wx * fr * (w / h), wy * fr); norm += amp; amp *= 0.5; fr *= 2.03; }
    e /= norm;
    const dx = u - .5, dy = v - .5, dist = Math.sqrt(dx * dx * 1.2 + dy * dy * 1.9);
    if (shape === 'continents') e = e * 1.1 - dist * 0.55 + 0.2;
    else if (shape === 'archipelago') e = e * 0.9 + (n2(u * 12, v * 12) - .5) * 0.25 - dist * 0.3 + 0.1;
    else if (shape === 'pangaea') e = e * 0.8 - dist * 0.9 + 0.48;
    H[y * w + x] = e;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, e = H[i];
    let c;
    if (e < sea) { c = ramp(S.sea, Math.pow(e / sea, 3)); if (sea - e < 0.012) c = c.map((v) => v * 0.8 + 50); }
    else {
      const t = (e - sea) / (1 - sea);
      c = ramp(S.land, Math.pow(t, 0.9) * 1.25);
      const sh = (H[i] - (H[i - w - 1] ?? H[i])) * 900;
      c = c.map((v) => Math.max(0, Math.min(255, v + sh)));
      if (S.ink && (e - sea) < 0.006) c = [40, 40, 46];
    }
    if (S.paper) { const g = (n2(x * 0.9, y * 0.9) - .5) * 18; c = c.map((v) => v + g); }
    D[i * 4] = c[0]; D[i * 4 + 1] = c[1]; D[i * 4 + 2] = c[2]; D[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (S.paper) { const g = ctx.createRadialGradient(w / 2, h / 2, h * .3, w / 2, h / 2, w * .7); g.addColorStop(0, '#0000'); g.addColorStop(1, '#3a2a1288'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  return canvas;
}
