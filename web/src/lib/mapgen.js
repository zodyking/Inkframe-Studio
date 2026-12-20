// Seeded procedural world map: fBm value noise + continent shaping + hillshade.
// The height field is pure (testable, reusable for land checks); renderMap paints it.
export function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export function makeNoise(seed) {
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
  parchment: { label: 'Parchment', sea: [[0, '#6f8a8c'], [1, '#a9bdb5']], land: [[0, '#dccb9c'], [.3, '#c9b27a'], [.6, '#a98f5a'], [.85, '#8a7148'], [1, '#e6dcc2']], paper: true },
  atlas: { label: 'Atlas', sea: [[0, '#1b3b6f'], [1, '#4f86c6']], land: [[0, '#7fb069'], [.3, '#4f8a3b'], [.6, '#c2a55c'], [.85, '#8d7b68'], [1, '#f4f4f4']] },
  anime: { label: 'Anime', sea: [[0, '#1d5f8a'], [1, '#5fc6d9']], land: [[0, '#b7e07a'], [.35, '#6cc06a'], [.65, '#e8c37a'], [.85, '#b9a39a'], [1, '#ffffff']] },
  ink: { label: 'Ink', sea: [[0, '#1a1a1f'], [1, '#2a2a33']], land: [[0, '#d8d4cc'], [1, '#f5f2ea']], ink: true },
};
export const SHAPES = { continents: 'Continents', twin: 'Twin continents', pangaea: 'Supercontinent', archipelago: 'Archipelago', ring: 'Inner sea' };
export const CLIMATES = { temperate: 'Temperate', tropical: 'Tropical', arid: 'Arid', frozen: 'Frozen' };
export const DEFAULTS = { seed: 1, sea: 0.52, style: 'parchment', shape: 'continents', climate: 'temperate', rough: 0.5, coast: 0.375, relief: 0.43, scale: 0.333 };
export const MAP_W = 1200, MAP_H = 750;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops, t) => {
  t = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) {
    const [a, ca] = stops[i - 1], [b, cb] = stops[i], k = (t - a) / (b - a || 1), A = hex(ca), B = hex(cb);
    return [0, 1, 2].map((j) => A[j] + (B[j] - A[j]) * k);
  }
  return hex(stops.at(-1)[1]);
};
const mix = (c, to, k) => c.map((v, i) => v + (to[i] - v) * k);

let cache = { key: '', H: null };
// Height field in [~0..1]; land where H >= sea.
export function heightField(params, w = MAP_W, h = MAP_H) {
  const p = { ...DEFAULTS, ...params };
  const key = [p.seed, p.shape, p.rough, p.coast, p.scale, w, h].join('|');
  if (cache.key === key) return cache.H;
  const n1 = makeNoise(p.seed), n2 = makeNoise(p.seed * 7 + 3);
  const H = new Float32Array(w * h);
  const pers = 0.35 + p.rough * 0.3, warp = 0.02 + p.coast * 0.16, base = 2 + p.scale * 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h;
    let e = 0, amp = 1, fr = base, norm = 0;
    const wx = u + warp * (n2(u * 4, v * 4) - .5), wy = v + warp * (n2(u * 4 + 9, v * 4 + 9) - .5);
    for (let o = 0; o < 6; o++) { e += amp * n1(wx * fr * (w / h), wy * fr); norm += amp; amp *= pers; fr *= 2.03; }
    e /= norm;
    const dx = u - .5, dy = v - .5, dist = Math.sqrt(dx * dx * 1.2 + dy * dy * 1.9);
    if (p.shape === 'archipelago') e = e * 0.9 + (n2(u * 12, v * 12) - .5) * 0.25 - dist * 0.3 + 0.1;
    else if (p.shape === 'pangaea') e = e * 0.8 - dist * 0.9 + 0.48;
    else if (p.shape === 'twin') { const d2 = Math.min(Math.hypot((u - .28) * 1.3, (v - .5) * 1.1), Math.hypot((u - .72) * 1.3, (v - .5) * 1.1)); e = e * 1.05 - d2 * 0.95 + 0.38; }
    else if (p.shape === 'ring') e = e * 0.95 - Math.abs(dist - 0.3) * 2.2 + 0.44;
    else e = e * 1.1 - dist * 0.55 + 0.2;
    H[y * w + x] = e;
  }
  cache = { key, H };
  return H;
}

export function isLand(params, x, y) {
  const p = { ...DEFAULTS, ...params }, H = heightField(p);
  const i = Math.min(MAP_H - 1, Math.max(0, Math.round(y * (MAP_H - 1)))) * MAP_W + Math.min(MAP_W - 1, Math.max(0, Math.round(x * (MAP_W - 1))));
  return H[i] >= p.sea;
}

// Nearest land point to (x,y), searched on a coarse spiral. Returns the input if already land.
export function toLand(params, pt) {
  if (isLand(params, pt.x, pt.y)) return pt;
  for (let r = 0.01; r < 0.5; r += 0.01) for (let a = 0; a < 24; a++) {
    const x = pt.x + Math.cos(a / 24 * Math.PI * 2) * r, y = pt.y + Math.sin(a / 24 * Math.PI * 2) * r * 1.6;
    if (x > 0.02 && x < 0.98 && y > 0.03 && y < 0.97 && isLand(params, x, y)) return { x: +x.toFixed(4), y: +y.toFixed(4) };
  }
  return pt;
}

// Fraction of the map that is land (for "land amount" readouts and sanity checks).
export function landShare(params) {
  const p = { ...DEFAULTS, ...params }, H = heightField(p);
  let n = 0; for (let i = 0; i < H.length; i += 37) if (H[i] >= p.sea) n++;
  return n / Math.ceil(H.length / 37);
}

export function renderMap(canvas, params = {}) {
  const p = { ...DEFAULTS, ...params }, w = MAP_W, h = MAP_H;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h), D = img.data;
  const H = heightField(p), n2 = makeNoise(p.seed * 7 + 3), sea = p.sea;
  const S = STYLES[p.style] || STYLES.parchment;
  const shade = 300 + p.relief * 1400, iceAt = { frozen: 0.28, temperate: 0.43, tropical: 0.5, arid: 0.5 }[p.climate] ?? 0.43;
  const tint = { arid: [[217, 183, 122], 0.42], tropical: [[63, 159, 79], 0.22], frozen: [[226, 232, 240], 0.35] }[p.climate];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, e = H[i];
    let c;
    if (e < sea) { c = ramp(S.sea, Math.pow(Math.max(0, e) / sea, 3)); if (sea - e < 0.012) c = c.map((v) => v * 0.8 + 50); }
    else {
      const t = (e - sea) / (1 - sea);
      c = ramp(S.land, Math.pow(t, 0.9) * (0.9 + p.relief * 0.7));
      if (tint && !S.ink) c = mix(c, tint[0], tint[1]);
      const lat = Math.abs(y / h - .5);
      if (!S.ink && lat > iceAt) c = mix(c, [244, 247, 250], Math.min(1, (lat - iceAt) * 14));
      const sh = (H[i] - (H[i - w - 1] ?? H[i])) * shade;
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

// White-on-transparent land mask as a data URL, used to keep borders off the sea.
export function landMaskUrl(params) {
  const p = { ...DEFAULTS, ...params }, w = MAP_W / 2, h = MAP_H / 2, H = heightField(p);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const on = H[(y * 2) * MAP_W + x * 2] >= p.sea, i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = on ? 255 : 0;
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}
