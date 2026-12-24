// Turns flat lettering into vector shapes: finds its inks, how much of every pixel each ink covers, then follows the
// edges between pixels and fits curves to them. No blur and no steps at any size. Works on { width, height, data } RGBA.
const MAX_INKS = 12, NEAR = 30, APART = 46;
const gap = (r, g, b, p) => Math.hypot(r - p[0], g - p[1], b - p[2]);

// The inks: colors that lie flat somewhere, not the in-between shades of an edge.
function inksOf({ width: w, height: h, data: d }) {
  const bins = new Map(); let flat = 0;
  for (let y = 0; y < h - 2; y++) for (let x = 0; x < w - 2; x++) {
    const i = (y * w + x) * 4, a = i + 8, b = i + w * 8;
    if (d[i + 3] < 250 || d[a + 3] < 250 || d[b + 3] < 250) continue;
    if (Math.max(Math.abs(d[i] - d[a]), Math.abs(d[i + 1] - d[a + 1]), Math.abs(d[i + 2] - d[a + 2]), Math.abs(d[i] - d[b]), Math.abs(d[i + 1] - d[b + 1]), Math.abs(d[i + 2] - d[b + 2])) > 14) continue;
    const k = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3), v = bins.get(k) || bins.set(k, [0, 0, 0, 0]).get(k);
    v[0] += d[i]; v[1] += d[i + 1]; v[2] += d[i + 2]; v[3]++; flat++;
  }
  const list = [...bins.values()].sort((a, b) => b[3] - a[3]).map((v) => [v[0] / v[3], v[1] / v[3], v[2] / v[3], v[3]]);
  let inks = [];
  for (const c of list) if (!inks.some((p) => gap(...c.slice(0, 3), p) < APART)) inks.push(c.slice(0, 3));
  for (let pass = 0; pass < 3; pass++) {
    const sum = inks.map(() => [0, 0, 0, 0]);
    for (const c of list) { let at = 0, best = 1e9; inks.forEach((p, i) => { const e = gap(c[0], c[1], c[2], p); if (e < best) { best = e; at = i; } }); const s = sum[at]; s[0] += c[0] * c[3]; s[1] += c[1] * c[3]; s[2] += c[2] * c[3]; s[3] += c[3]; }
    inks = sum.filter((s) => s[3] > flat * 0.002).sort((a, b) => b[3] - a[3]).slice(0, MAX_INKS).map((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]]);
  }
  return inks;
}

// How much of each pixel every ink covers. An edge pixel is a mix of the two inks that meet there, or of one ink and nothing.
function coverage({ width: w, height: h, data: d }, inks) {
  const n = w * h, own = new Uint8Array(n), cov = inks.map(() => new Float32Array(n)), nearest = (r, g, b) => { let at = 0, best = 1e9, second = 1e9; for (let k = 0; k < inks.length; k++) { const e = gap(r, g, b, inks[k]); if (e < best) { second = best; best = e; at = k; } else if (e < second) second = e; } return [at, best, second]; };
  let off = 0, seen = 0;
  // own: 255 nothing there, 1.. an ink, 0 not clear yet.
  for (let i = 0; i < n; i++) { const a = d[i * 4 + 3]; if (a < 8) { own[i] = 255; continue; } if (a < 250) continue; const [k, e, e2] = nearest(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); if (e < NEAR && e < e2 * 0.2) { own[i] = k + 1; cov[k][i] = 1; } }
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 3] < 8) continue;
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], a = d[i * 4 + 3] / 255; seen++;
    if (own[i]) { off += gap(r, g, b, inks[own[i] - 1]); continue; }
    const x = i % w, y = (i / w) | 0, near = new Set(); let bare = false;
    for (let s = 2; s <= 4 && near.size + bare < 2; s += 2) for (let v = Math.max(0, y - s); v <= Math.min(h - 1, y + s); v++) for (let u = Math.max(0, x - s); u <= Math.min(w - 1, x + s); u++) { const o = own[v * w + u]; if (o === 255) bare = true; else if (o) near.add(o - 1); }
    const list = [...near]; let best = 1e9, A = -1, B = -1, t = 1;
    for (const k of list) { const e = gap(r, g, b, inks[k]); if (e < best) { best = e; A = k; B = -1; } }
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const P = inks[list[p]], Q = inks[list[q]], v = [P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]], len = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, m = Math.max(0, Math.min(1, ((r - Q[0]) * v[0] + (g - Q[1]) * v[1] + (b - Q[2]) * v[2]) / len)), e = gap(r, g, b, [Q[0] + v[0] * m, Q[1] + v[1] * m, Q[2] + v[2] * m]);
      if (e < best - 4) { best = e; A = list[p]; B = list[q]; t = m; }
    }
    if (A < 0) [A, best] = nearest(r, g, b);
    off += best; if (B < 0) t = 1;
    cov[A][i] = t * a; if (B >= 0) cov[B][i] = (1 - t) * a;
  }
  return { cov, off: seen ? off / seen : 0 };
}

// Closed outlines of everywhere a field is over one half, placed between pixels.
function outlines(f, w, h) {
  const W = w + 2, H = h + 2, at = (x, y) => (x < 1 || y < 1 || x > w || y > h ? 0 : f[(y - 1) * w + x - 1]), next = new Map(), pt = new Map();
  // An edge of the grid is known by its corner and direction: 0 to the right, 1 down.
  const cross = (x, y, down) => { const id = (y * W + x) * 2 + down; if (!pt.has(id)) { const a = at(x, y), b = down ? at(x, y + 1) : at(x + 1, y), t = (0.5 - a) / (b - a); pt.set(id, down ? [x - 0.5, y - 0.5 + t] : [x - 0.5 + t, y - 0.5]); } return id; };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), e = at(x, y + 1), k = (a > 0.5 ? 8 : 0) | (b > 0.5 ? 4 : 0) | (c > 0.5 ? 2 : 0) | (e > 0.5 ? 1 : 0);
    if (!k || k === 15) continue;
    const T = () => cross(x, y, 0), R = () => cross(x + 1, y, 1), D = () => cross(x, y + 1, 0), L = () => cross(x, y, 1), go = (p, q) => next.set(p, q), solid = (a + b + c + e) / 4 > 0.5;
    // The inside stays on the right hand.
    if (k === 8) go(T(), L()); else if (k === 4) go(R(), T()); else if (k === 2) go(D(), R()); else if (k === 1) go(L(), D());
    else if (k === 12) go(R(), L()); else if (k === 6) go(D(), T()); else if (k === 3) go(L(), R()); else if (k === 9) go(T(), D());
    else if (k === 14) go(D(), L()); else if (k === 13) go(R(), D()); else if (k === 11) go(T(), R()); else if (k === 7) go(L(), T());
    else if (k === 10) { if (solid) { go(T(), R()); go(D(), L()); } else { go(T(), L()); go(D(), R()); } } else if (solid) { go(R(), D()); go(L(), T()); } else { go(R(), T()); go(L(), D()); }
  }
  const loops = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const loop = []; let id = start;
    while (next.has(id)) { const to = next.get(id), p = pt.get(id), q = loop.at(-1); next.delete(id); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.05) loop.push(p); id = to; }
    if (loop.length > 5) loops.push(loop);
  }
  return loops;
}
const area = (l) => Math.abs(l.reduce((s, p, i) => { const q = l[(i + 1) % l.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const unit = (v) => { const n = Math.hypot(v[0], v[1]) || 1; return [v[0] / n, v[1] / n]; };
const bez = (c, t) => { const s = 1 - t, a = s * s * s, b = 3 * s * s * t, e = 3 * s * t * t, f = t * t * t; return [a * c[0][0] + b * c[1][0] + e * c[2][0] + f * c[3][0], a * c[0][1] + b * c[1][1] + e * c[2][1] + f * c[3][1]]; };
// Cubic curves through a run of points (Schneider, Graphics Gems), split where one curve is not close enough.
function fit(pts, t1, t2, tol, out) {
  const n = pts.length, a = pts[0], z = pts[n - 1], span = Math.hypot(...sub(z, a));
  if (n < 3) { out.push([a, [a[0] + (z[0] - a[0]) / 3, a[1] + (z[1] - a[1]) / 3], [z[0] - (z[0] - a[0]) / 3, z[1] - (z[1] - a[1]) / 3], z]); return; }
  let u = [0]; for (let i = 1; i < n; i++) u.push(u[i - 1] + Math.hypot(...sub(pts[i], pts[i - 1]))); const all = u[n - 1] || 1; u = u.map((x) => x / all);
  let worst = 0, cut = n >> 1, c;
  for (let round = 0; round < 5; round++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < n; i++) {
      const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t, A = [t1[0] * b1, t1[1] * b1], B = [t2[0] * b2, t2[1] * b2], p = b1 + s * s * s, q = b2 + t * t * t, r = [pts[i][0] - a[0] * p - z[0] * q, pts[i][1] - a[1] * p - z[1] * q];
      c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B); x0 += dot(A, r); x1 += dot(B, r);
    }
    const det = c00 * c11 - c01 * c01; let l = det ? (x0 * c11 - x1 * c01) / det : 0, r = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(l > span * 0.01 && r > span * 0.01) || l > all * 2 || r > all * 2) l = r = all / 3;
    c = [a, [a[0] + t1[0] * l, a[1] + t1[1] * l], [z[0] + t2[0] * r, z[1] + t2[1] * r], z]; worst = 0;
    for (let i = 1; i < n - 1; i++) { const e = Math.hypot(...sub(bez(c, u[i]), pts[i])); if (e > worst) { worst = e; cut = i; } }
    if (worst < tol) { out.push(c); return; }
    if (worst > tol * 6) break;
    u = u.map((t, i) => {
      if (!i || i === n - 1) return t;
      const p = sub(bez(c, t), pts[i]), s = 1 - t, d1 = [0, 1].map((k) => 3 * (s * s * (c[1][k] - c[0][k]) + 2 * s * t * (c[2][k] - c[1][k]) + t * t * (c[3][k] - c[2][k]))), d2 = [0, 1].map((k) => 6 * (s * (c[2][k] - 2 * c[1][k] + c[0][k]) + t * (c[3][k] - 2 * c[2][k] + c[1][k]))), den = dot(d1, d1) + dot(p, d2);
      return den ? Math.max(0, Math.min(1, t - dot(p, d1) / den)) : t;
    });
  }
  const mid = unit(sub(pts[Math.max(0, cut - 3)], pts[Math.min(n - 1, cut + 3)]));
  fit(pts.slice(0, cut + 1), t1, mid, tol, out); fit(pts.slice(cut), [-mid[0], -mid[1]], t2, tol, out);
}

const REACH = 3.2; // px along the outline to look for the direction it comes from and goes to
function curves(loop, tol) {
  const n = loop.length, along = (i, dir) => { let k = i, d = 0, m = 0; while (d < REACH && m++ < n) { const q = (k + dir + n) % n; d += Math.hypot(...sub(loop[q], loop[k])); k = q; } return loop[k]; };
  const turn = loop.map((p, i) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(p, along(i, -1))), unit(sub(along(i, 1), p)))))));
  const corner = []; for (let i = 0; i < n; i++) { if (turn[i] < 0.72) continue; let top = true; for (let k = -4; k <= 4; k++) { const o = turn[(i + k + n) % n]; if (o > turn[i] || (o === turn[i] && k < 0)) top = false; } if (top) corner.push(i); }
  const out = [], ends = corner.length ? corner : [0];
  for (let k = 0; k < ends.length; k++) {
    const i = ends[k], j = k + 1 < ends.length ? ends[k + 1] : ends[0] + n, run = []; for (let m = i; m <= j; m++) run.push(loop[m % n]);
    let t1, t2; const far = Math.min(3, run.length - 1);
    if (corner.length) { t1 = unit(sub(run[far], run[0])); t2 = unit(sub(run.at(-1 - far), run.at(-1))); } else { t1 = unit(sub(loop[3 % n], loop[(n - 3) % n])); t2 = [-t1[0], -t1[1]]; }
    fit(run, t1, t2, tol, out);
  }
  return out;
}
const f1 = (v) => +v.toFixed(1);
const pathOf = (loops, tol) => loops.map((l) => { const c = curves(l, tol); return `M${f1(c[0][0][0])} ${f1(c[0][0][1])}${c.map((s) => `C${s.slice(1).map((p) => `${f1(p[0])} ${f1(p[1])}`).join(' ')}`).join('')}Z`; }).join('');
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

// { svg, off, inks }   off: how far its flat inks are from the drawing, 0 to 255 on average. null: nothing to trace.
export function trace(img) {
  const { width: w, height: h } = img, inks = inksOf(img); if (!inks.length) return null;
  const { cov, off } = coverage(img, inks), least = Math.max(3, (w * h) / 250000), tol = Math.max(0.6, w / 2600);
  const all = new Float32Array(w * h); for (const c of cov) for (let i = 0; i < c.length; i++) all[i] += c[i];
  // The ink along the outer edge lies under everything, so no seam shows between two shapes.
  const rim = cov.map((c) => { let n = 0; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (c[i] > 0.5 && (all[i - 1] < 0.5 || all[i + 1] < 0.5 || all[i - w] < 0.5 || all[i + w] < 0.5)) n++; } return n; }), base = rim.indexOf(Math.max(...rim));
  const shape = (field, ink) => { const loops = outlines(field, w, h).filter((l) => area(l) > least); return loops.length ? `<path fill="${hex(ink)}" stroke="${hex(ink)}" d="${pathOf(loops, tol)}"/>` : ''; };
  const parts = [shape(all, inks[base]).replace(/ stroke="[^"]*"/, ''), ...cov.map((c, k) => (k === base ? '' : shape(c, inks[k])))].join('');
  if (!parts) return null;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" fill-rule="evenodd" stroke-width=".4" stroke-linejoin="round">${parts}</svg>`, off, inks: inks.length };
}
