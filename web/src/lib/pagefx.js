// The effects drawn along the edges of the PDF's pages: fire, water, ice, lightning and so on, plus the ink of a manga
// page (speed lines, dots, torn paper, brush). Flat, hard-edged tones, like cel animation. Each one fills a box; it grows
// out of the box's lower edge unless said otherwise. The same seed always draws the same picture.
const PX = 7; // dots per mm, about 180 to the inch

const rand = (seed) => { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const seedOf = (text) => [...String(text)].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;

function noise(seed) {
  const r = rand(seed), p = new Uint8Array(512), a = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; a[i] = r() * 2 - 1; }
  for (let i = 255; i; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  p.copyWithin(256, 0, 256);
  const at = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), X = i & 255, Y = j & 255;
    const q = (m, n) => a[p[p[(X + m) & 255] + ((Y + n) & 255)]];
    return (q(0, 0) * (1 - s) + q(1, 0) * s) * (1 - t) + (q(0, 1) * (1 - s) + q(1, 1) * s) * t;
  };
  return (x, y, n = 4) => { let sum = 0, w = .5; for (let k = 0; k < n; k++) { sum += w * at(x, y); x = x * 2 + 17.3; y = y * 2 + 9.1; w /= 2; } return sum; };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

// Paints the bands of a smooth field, worked out coarsely and cut sharply. tones: [from, color] rising.
function bands(g, w, h, field, tones) {
  const step = 5, W = Math.ceil(w / step) + 2, H = Math.ceil(h / step) + 2, f = new Float32Array(W * H), out = g.createImageData(w, h), px = out.data, cols = tones.map(([t, c]) => [t, rgb(c)]);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) f[j * W + i] = field(i * step / PX, (h - j * step) / PX);
  for (let y = 0, o = 0; y < h; y++) {
    const j = Math.floor(y / step), t = y / step - j;
    for (let x = 0; x < w; x++, o += 4) {
      const i = Math.floor(x / step), s = x / step - i, k = j * W + i;
      const v = (f[k] * (1 - s) + f[k + 1] * s) * (1 - t) + (f[k + W] * (1 - s) + f[k + W + 1] * s) * t;
      for (let n = cols.length - 1; n >= 0; n--) if (v > cols[n][0]) { px[o] = cols[n][1][0]; px[o + 1] = cols[n][1][1]; px[o + 2] = cols[n][1][2]; px[o + 3] = 255; break; }
    }
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(out, 0, 0);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
}

const shape = (g, pts, fill) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = fill; g.fill(); };
const spark = (g, x, y, r, fill) => { g.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, b = a + Math.PI / 4; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.lineTo(x + Math.cos(b) * r * .16, y + Math.sin(b) * r * .16); } g.closePath(); g.fillStyle = fill; g.fill(); };

const FX = {
  // Tongues of flame with embers above them.
  fire({ g, w, h, W, H, r, n }) {
    bands(g, w, h, (x, y) => {
      const up = y / H, sway = n(x / 34, y / 40 + 5, 2) * 16 * (.3 + up), tongue = 1 - Math.abs(n((x + sway) / 15, y / 62 + 40, 2)) * 3.4, lick = n((x + sway * 1.4) / 9, y / 24, 3);
      return .74 - up * 1.32 + tongue * .3 * (.35 + up) + lick * .62 * (.4 + up) + n(x / 60, 3, 2) * .5;
    }, [[.2, '#8f1a0c'], [.29, '#d8330f'], [.42, '#f7701a'], [.58, '#ffab2b'], [.78, '#ffe07a']]);
    for (let i = 0; i < W * H / 260; i++) { const x = r() * W, y = H * (1 - .35 - r() ** 1.3 * .65), s = .3 + r() ** 3 * 1.7, a = r() * 6; shape(g, [[x, y - s * 1.6], [x + s * .6, y], [x + Math.cos(a) * s * .3, y + s], [x - s * .6, y]], ['#ffab2b', '#f7701a', '#d8330f'][Math.floor(r() * 3)]); }
  },
  // Rolling smoke, or darkness.
  shadow({ g, w, h, W, H, r, n, c }) {
    bands(g, w, h, (x, y) => {
      const up = y / H, a = n(x / 26, y / 26, 2) * 22, b = n(x / 26 + 60, y / 26, 2) * 22, curl = Math.abs(n((x + a) / 20, (y + b) / 20, 3));
      return .78 - up * 1.25 + curl * 1.1 + n(x / 48, 8, 2) * .55;
    }, [[.3, c.mist], [.42, c.dusk], [.56, c.dark]]);
    for (let i = 0; i < W / 9; i++) { const x = r() * W, y = H * (.1 + r() * .5), s = .3 + r() ** 2 * 1.4; g.beginPath(); g.ellipse(x, y, s, s, 0, 0, 7); g.fillStyle = c.dusk; g.fill(); }
  },
  // Rows of breaking waves.
  water({ g, W, H, r, n }) {
    const rowsOf = ['#0d3b66', '#17649a', '#2b8fc4', '#6cc3e4'].reverse();
    rowsOf.forEach((fill, k) => {
      const base = H * (.42 + k * .15), len = 58 - k * 7, off = r() * len, top = (x) => { const at = (x + off + n(x / 50, k * 5, 1) * 16) / len, t = (at % 1 + 1) % 1; return base - (H * .3 - k * H * .035) * (.55 + Math.abs(Math.sin(Math.floor(at) * 7.3 + k)) * .6) * (t < .72 ? (t / .72) ** 2.4 : ((1 - t) / .28) ** 1.5) - n(x / 30, k * 9, 2) * 6; };
      const line = (dy) => { for (let x = -1; x <= W + 1; x += .4) g.lineTo(x, top(x) + dy); };
      g.beginPath(); g.moveTo(-1, H + 1); line(0); g.lineTo(W + 1, H + 1); g.closePath(); g.fillStyle = '#f3fbff'; g.fill();
      g.beginPath(); g.moveTo(-1, H + 1); for (let x = -1; x <= W + 1; x += .4) g.lineTo(x, top(x) + 1.3 + Math.abs(Math.sin(x * 1.15 + k)) * 1.8 * (.5 + Math.abs(n(x / 9, k, 2)) * 2)); g.lineTo(W + 1, H + 1); g.closePath(); g.fillStyle = fill; g.fill();
      g.strokeStyle = '#ffffff66'; g.lineWidth = .45; for (let q = 1; q < 3; q++) { g.beginPath(); for (let x = 0; x <= W; x += .5) { const on = n(x / 14, q * 7 + k * 3, 2) > -.06; on ? g.lineTo(x, top(x) + 5 + q * 4.5) : g.moveTo(x, top(x) + 5 + q * 4.5); } g.stroke(); }
    });
    for (let i = 0; i < W / 3; i++) { const x = r() * W, y = H * (.02 + r() * .4), s = .25 + r() ** 3 * 1.5; g.beginPath(); g.moveTo(x, y - s * 1.9); g.quadraticCurveTo(x + s * 1.3, y + s, x, y + s); g.quadraticCurveTo(x - s * 1.3, y + s, x, y - s * 1.9); g.fillStyle = r() < .5 ? '#6cc3e4' : '#2b8fc4'; g.fill(); }
  },
  ice: (o) => shards(o, ['#e9f8ff', '#a9dcf2', '#5fb0d8', '#2d78ab'], '#ffffff'),
  stone: (o) => shards(o, ['#c9b79c', '#93806a', '#645443', '#3d3229'], '#c9b79c'),
  // Bolts struck from the upper edge.
  bolt({ g, W, H, r }) {
    const strike = (x, y, a, len, wide, fill, seed) => {
      const q = rand(seed), left = [], right = []; let px = x, py = y; const steps = Math.max(4, Math.round(len / 11));
      for (let i = 0; i <= steps; i++) { const w = wide * (1 - i / steps) ** .8 * (.7 + q() * .6), t = a + (i % 2 ? 1 : -1) * (.3 + q() * .55); left.push([px - w, py]); right.unshift([px + w, py + q() * w]); const l = len / steps * (.6 + q() * .8); px += Math.sin(t) * l; py += Math.cos(t) * l; if (i > 1 && i < steps - 1 && q() < .42 && wide > .7) strike(px, py, a + (q() < .5 ? -1 : 1) * (.5 + q() * .5), len * (1 - i / steps) * .6, wide * .5, fill, seed + i * 31); }
      left.push([px, py]); shape(g, [...left, ...right], fill);
      g.lineJoin = 'round';
    };
    const many = Math.max(2, Math.round(W / 70));
    for (let i = 0; i < many; i++) { const x = W * (i + .2 + r() * .6) / many, a = (.5 - (i + .5) / many) * 1.5 + (r() - .5) * .5, len = H * (.9 + r() * .7), s = Math.floor(r() * 1e9); g.save(); g.shadowColor = '#ffd23f'; g.shadowBlur = 5 * PX; strike(x, -3, a, len, 3.1, '#ffc21f', s); g.restore(); strike(x, -3, a, len, 1.5, '#fffbe0', s); }
  },
  // Long ribbons of air carrying leaves.
  wind({ g, W, H, r, c }) {
    const leaves = [];
    for (let i = 0; i < 15; i++) {
      const y = H * (.12 + r() * .9), x = -W * .1 + r() * W * .4, len = W * (.5 + r() * .6), lift = H * (.1 + r() * .4), wide = .35 + r() ** 2 * 3.2, up = [], down = [];
      for (let t = 0; t <= 1.001; t += .02) { const px = x + len * t, py = y - Math.sin(t * Math.PI * .95 + i) * lift * .5 - t * lift * .5, w = wide * Math.sin(t * Math.PI) ** .8; up.push([px, py - w]); down.unshift([px, py + w * .5]); if (r() < .02) leaves.push([px, py]); }
      shape(g, [...up, ...down], [c.mist, c.dusk, c.pale][i % 3]);
    }
    for (const [x, y] of leaves) petal(g, x, y + (r() - .5) * 14, 1.4 + r() * 2.2, r() * 7, r() < .5 ? c.gold : c.dark, true);
  },
  // Petals coming down, thickest at the lower edge.
  bloom({ g, W, H, r }) {
    for (let i = 0; i < W * H / 95; i++) { const y = H * (1 - r() ** 1.9), s = 1 + r() * 3.1; petal(g, r() * W, y, s, r() * 7, ['#ffc9d8', '#f79ab5', '#e8688f', '#fff0f4'][Math.floor(r() * 4)]); }
  },
  // Clockwork.
  gears({ g, W, H, r, c }) {
    const at = [[W * .1, H * .98, H * .5], [W * .1 + H * .76, H * 1.12, H * .36], [W * .93, H * 1.02, H * .62], [W * .93 - H * .86, H * 1.13, H * .32], [W * .02, H * .36, H * .19], [W * .985, H * .24, H * .2]];
    at.forEach(([x, y, R], i) => gear(g, x, y, R, r() * 3, [c.gold, c.brass, c.gold, c.brass, c.brass, c.brass][i], i));
    for (let i = 0; i < W / 9; i++) spark(g, r() * W, H * r() * .8, .6 + r() ** 3 * 3, c.gold);
  },
  // Rays and glints.
  light({ g, W, H, r, c }) {
    const x = W * .5, y = H * 1.15; for (let i = 0; i < 26; i++) { const a = Math.PI + (i + r() * .7) * Math.PI / 26, b = a + .02 + r() * .05, R = Math.max(W, H) * (.45 + r() * .55); shape(g, [[x, y], [x + Math.cos(a) * R, y + Math.sin(a) * R], [x + Math.cos(b) * R, y + Math.sin(b) * R]], i % 2 ? c.gold : '#fff0b0'); }
    for (let i = 0; i < W / 6; i++) spark(g, r() * W, H * r(), .6 + r() ** 3 * 4.5, r() < .4 ? '#ffffff' : c.gold);
  },

  // ---- Manga ink ----
  // Lines rushing at a point (data-x, data-y, in parts of the box) that stays clear.
  focus({ g, W, H, r, o, c }) {
    const x = W * (o.x ?? .5), y = H * (o.y ?? .5), R = Math.hypot(W, H), clear = Math.min(W, H) * (o.r ?? .42);
    for (let a = 0; a < Math.PI * 2; a += .012 + r() * .05) { const near = clear * (.92 + r() ** 2 * 1.1), t = .002 + r() ** 2 * .017; shape(g, [[x + Math.cos(a) * near, y + Math.sin(a) * near], [x + Math.cos(a - t) * R, y + Math.sin(a - t) * R], [x + Math.cos(a + t) * R, y + Math.sin(a + t) * R]], c.line); }
  },
  speed({ g, W, H, r, c }) {
    g.save(); g.transform(1, -.22, 0, 1, 0, W * .11);
    for (let y = -W * .2; y < H + W * .2; y += .5 + r() * 2.6) { const x = r() < .5 ? -5 : W * r() * .6, len = W * (.25 + r() * .9), t = .08 + r() ** 3 * .9; shape(g, x < 0 ? [[x, y - t], [x + len, y], [x, y + t]] : [[W + 5, y - t], [x, y], [W + 5, y + t]], c.line); }
    g.restore();
  },
  // Printer's dots, fading out upward.
  dots({ g, W, H, c }) {
    const s = 2.5; g.fillStyle = c.line; g.beginPath();
    for (let j = 0, y = H; y > 0; y -= s * .5, j++) { const q = 1.32 * (y / H) ** 1.5; if (q < .12) break; for (let x = j % 2 ? 0 : s / 2; x < W + s; x += s) { g.moveTo(x + q, y); g.arc(x, y, q, 0, 7); } }
    g.fill();
  },
  // The page below, its upper edge torn.
  torn({ g, W, H, r, n, c }) {
    const s = r() * 90, edge = (x, k) => H * .3 + n(x / 26 + s, k, 2) * H * .5 + n(x / 3.4 + s, k + 4, 3) * 3.4;
    for (const [k, dy, fill] of [[0, -3.2, c.edge], [2, 0, c.page]]) { g.beginPath(); g.moveTo(-1, H + 1); for (let x = -1; x <= W + 1; x += .25) g.lineTo(x, edge(x, 0) + dy + n(x / 5 + s, k, 3) * (k ? 1.4 : 3.6)); g.lineTo(W + 1, H + 1); g.closePath(); g.fillStyle = fill; g.fill(); }
  },
  // A broad dry brush stroke with drops flung off it.
  brush({ g, W, H, r, n, c }) {
    const m = H / 2, s = r() * 50;
    for (let i = 0; i < 230; i++) { const t = i / 229 * 2 - 1, y = m + t * H * .36, a = W * (.015 + r() ** 2 * .07 + Math.abs(t) ** 3 * .05), b = W * (1 - r() ** 2.2 * .17 - Math.abs(t) ** 3 * .05), gap = r() < .3 ? W * (.55 + r() * .4) : W * 2; g.beginPath(); for (let x = a; x < b; x += 2) { const py = y + Math.sin(x / W * 3 + .3) * H * .07 + n(x / 40 + s, i / 60, 2) * 2.4; x > gap && x < gap + 14 ? g.moveTo(x, py) : g.lineTo(x, py); } g.strokeStyle = c.ink; g.lineWidth = H * .0055 * (.6 + r()); g.stroke(); }
    splat(g, W, H, r, c.ink, 26);
  },
  ink({ g, W, H, r, n, c }) {
    const s = r() * 70; g.beginPath(); g.moveTo(-1, H + 1); for (let x = -1; x <= W + 1; x += .3) { const d = Math.max(0, n(x / 7 + s, 2, 2)) ** 1.6; g.lineTo(x, H * .68 - n(x / 34 + s, 7, 2) * H * .5 - d * H * 1.6); } g.lineTo(W + 1, H + 1); g.closePath(); g.fillStyle = c.ink; g.fill();
    splat(g, W, H, r, c.ink, W / 2.4);
  },
};

function splat(g, W, H, r, fill, many) { g.fillStyle = fill; for (let i = 0; i < many; i++) { const s = .2 + r() ** 5 * 3.4, x = s + r() * (W - 2 * s), y = s + r() * Math.max(0, H * .8 - 2 * s); g.beginPath(); g.ellipse(x, y, s, s * (.7 + r() * .6), r() * 3, 0, 7); g.fill(); } }

function petal(g, x, y, s, a, fill, leaf) {
  g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s * (leaf ? .55 : .8)); g.beginPath(); g.moveTo(-1, 0); g.bezierCurveTo(-.5, -1, .6, -.95, 1, leaf ? 0 : -.3); if (!leaf) { g.lineTo(.72, 0); g.lineTo(1, .3); } g.bezierCurveTo(.6, .95, -.5, 1, -1, 0); g.fillStyle = fill; g.fill(); g.restore();
}

function gear(g, x, y, R, turn, fill, i) {
  const teeth = Math.max(10, Math.round(R / 2.3)), at = (a, q) => [x + Math.cos(a) * q, y + Math.sin(a) * q];
  g.beginPath();
  for (let k = 0; k < teeth; k++) { const a = turn + k / teeth * Math.PI * 2, u = Math.PI * 2 / teeth; for (const [t, q] of [[0, .86], [.14, 1], [.42, 1], [.56, .86]]) g.lineTo(...at(a + u * t, R * q)); }
  g.closePath();
  const spokes = i % 2 ? 4 : 6;
  for (let k = 0; k < spokes; k++) { const a = turn + k / spokes * Math.PI * 2, e = Math.PI * 2 / spokes - .24; g.moveTo(...at(a + e, R * .68)); g.arc(x, y, R * .68, a + e, a, true); g.lineTo(...at(a + e * .3, R * .3)); g.arc(x, y, R * .3, a + e * .3, a + e * .7); g.closePath(); }
  g.moveTo(...at(0, R * .1)); g.arc(x, y, R * .1, 0, Math.PI * 2, true); g.closePath();
  g.fillStyle = fill; g.fill('evenodd');
}

// Crystals or rocks standing on the lower edge, taller toward the sides.
function shards({ g, W, H, r }, [lit, mid, dim, deep], chip) {
  const all = Array.from({ length: Math.round(W / 4.2) }, () => { const x = W * (r() * 1.06 - .03), side = Math.abs(x / W * 2 - 1); return { x, h: H * (.14 + side ** 1.5 * .5 + r() ** 2 * .34), w: 3 + r() ** 2 * 11, a: (x / W - .5) * -.9 + (r() - .5) * 1.1 }; }).sort((a, b) => b.h - a.h);
  for (const { x, h, w, a } of all) { g.save(); g.translate(x, H + 2); g.rotate(a); const s = w * .5; shape(g, [[-w, 0], [-w * .8, -h * .8], [-s * .3, -h], [-s * .1, 0]], r() < .5 ? lit : mid); shape(g, [[-s * .1, 0], [-s * .3, -h], [s * .9, -h * .86], [w, 0]], r() < .5 ? dim : deep); shape(g, [[-w * .8, -h * .8], [-s * .3, -h], [s * .9, -h * .86], [-s * .2, -h * .72]], chip); g.restore(); }
  for (let i = 0; i < W / 6; i++) { const x = r() * W, y = H * r() * .7, s = .4 + r() ** 3 * 3; g.save(); g.translate(x, y); g.rotate(r() * 6); shape(g, [[-s, 0], [0, -s * .7], [s, 0], [0, s * .5]], r() < .5 ? mid : dim); g.restore(); }
}

// Draws one effect into a box of W by H mm.
export function drawFx(name, W, H, { seed = 1, up, colors, ...o } = {}) {
  const el = document.createElement('canvas'), w = el.width = Math.round(W * PX), h = el.height = Math.round(H * PX), g = el.getContext('2d');
  if (!FX[name]) return el;
  g.scale(PX, PX);
  FX[name]({ g, w, h, W, H, r: rand(seed), n: noise(seed), c: colors, o });
  if (up && name === 'bolt') el.style.transform = 'scaleY(-1)'; // struck from below on a lower edge
  return el;
}

// What someone's page is made of, from the words about them.
const SIGNS = {
  fire: /\b(fire|flam|burn|ember|blaz|dawn|sun|dusk|forge|lava|heat|ash|explo|phoenix|dragon)\w*/gi, water: /\b(water|river|rain|sea|tide|wave|ocean|flood|mist|fish)\w*/gi, ice: /\b(ice|icy|snow|frost|winter|frozen|freez|cold|crystal)\w*/gi,
  bolt: /\b(lightning|thunder|electr|storm|shock|volt|spark)\w*/gi, wind: /\b(wind|breeze|gust|feather|swallow|wing|fly|flight|courier|runner|leaf|leaves)\w*/gi, shadow: /\b(shadow|dark|night|midnight|void|ghost|death|dead|silen|hush|curse|demon|poison)\w*/gi,
  bloom: /\b(flower|petal|blossom|cherry|garden|bloom|rose|spring|love)\w*/gi, gears: /\b(clock|gear|machine|mechan|engineer|time|hour|steam|robot|cog|workshop|tinker)\w*/gi, light: /\b(light|holy|star|heal|angel|shin|moon|glow|divine|heaven)\w*/gi, stone: /\b(earth|stone|rock|mountain|metal|iron|steel|sand|mud|giant)\w*/gi,
};
// Two different ones, strongest first. parts: [weight, text].
export function signsOf(parts, seed = 0) {
  const names = Object.keys(SIGNS), score = names.map((k) => [k, parts.reduce((n, [w, t]) => n + w * Math.min(4, (String(t || '').match(SIGNS[k]) || []).length), 0)]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const rest = ['fire', names[seed % names.length], 'shadow'];
  return [...new Set([...score, ...rest])].slice(0, 3);
}
