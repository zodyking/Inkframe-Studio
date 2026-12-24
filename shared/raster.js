// Draws a coded scene: a grey set with everyone in their own color. Plain JavaScript with a depth buffer, so the page,
// the server and the tests all get exactly the same picture. It also says which figure every pixel belongs to.
import { basis } from './stage.js';
import { WALKABLE } from './blocking.js';

export const FIGURES = [['orange', [236, 132, 36]], ['blue', [58, 112, 210]], ['green', [52, 160, 92]], ['purple', [142, 82, 190]], ['red', [205, 58, 58]], ['yellow', [226, 192, 44]]];
export const figureOf = (i) => FIGURES[((i % FIGURES.length) + FIGURES.length) % FIGURES.length];
const LIGHT = [0.42, 0.78, 0.46], NEAR = 0.05;
export const GREYS = { grey: [176, 182, 188], light: [206, 211, 216], dark: [112, 119, 128], wood: [178, 156, 128], stone: [160, 164, 160], water: [140, 176, 198], green: [150, 172, 144] };
const SKY = [[214, 224, 233], [238, 241, 243]], NIGHT = [[44, 52, 64], [74, 82, 94]], FLOOR = [196, 201, 205], FLOOR_DARK = [92, 99, 108];

// ---------- Shapes as triangles ----------
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const CORNERS = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]];
const SIDES = [[[3, 2, 6, 7], [0, 0, 1]], [[1, 0, 4, 5], [0, 0, -1]], [[2, 1, 5, 6], [1, 0, 0]], [[0, 3, 7, 4], [-1, 0, 0]], [[7, 6, 5, 4], [0, 1, 0]], [[0, 1, 2, 3], [0, -1, 0]]];
const turned = (deg) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return ([x, y, z]) => [x * c + z * s, y, -x * s + z * c]; };
function box(out, { x, y, z, w, h, d, turn = 0 }, look) {
  const R = turned(turn), P = CORNERS.map(([a, b, c]) => { const q = R([(a * w) / 2, b * h, (c * d) / 2]); return [q[0] + x, q[1] + y, q[2] + z]; });
  for (const [idx, n] of SIDES) { const N = R(n), q = idx.map((i) => P[i]), rule = look.top && n[1] > 0; out.push({ v: [q[0], q[1], q[2]], n: [N, N, N], ...look, rule }, { v: [q[0], q[2], q[3]], n: [N, N, N], ...look, rule }); }
}
function wedge(out, { x, y, z, w, h, d, turn = 0 }, look) {
  const R = turned(turn), at = (a, b, c) => { const q = R([(a * w) / 2, b * h, (c * d) / 2]); return [q[0] + x, q[1] + y, q[2] + z]; };
  const A = at(-1, 0, 1), B = at(1, 0, 1), C = at(1, 1, -1), D = at(-1, 1, -1), E = at(1, 0, -1), F = at(-1, 0, -1), put = (a, b, c, n) => { const N = R(unit(n)); out.push({ v: [a, b, c], n: [N, N, N], ...look }); };
  put(A, B, C, [0, d, h]); put(A, C, D, [0, d, h]); put(E, F, D, [0, 0, -1]); put(E, D, C, [0, 0, -1]); put(B, E, C, [1, 0, 0]); put(F, A, D, [-1, 0, 0]);
}
// A tapered round bar with domed ends.
function bar(out, a, b, ra, rb, look, sides = 9, caps = 2) {
  let ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; if (Math.hypot(...ax) < 1e-5) ax = [0, 1e-4, 0];
  const w = unit(ax), t = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = unit([w[1] * t[2] - w[2] * t[1], w[2] * t[0] - w[0] * t[2], w[0] * t[1] - w[1] * t[0]]), v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
  const rings = [];
  const ring = (c, r, k) => { const s = Math.sin(k), q = Math.cos(k), P = [], N = []; for (let i = 0; i < sides; i++) { const g = (i / sides) * Math.PI * 2, x = Math.cos(g), y = Math.sin(g), n = [0, 1, 2].map((j) => (u[j] * x + v[j] * y) * q + w[j] * s); N.push(n); P.push([0, 1, 2].map((j) => c[j] + n[j] * r)); } rings.push([P, N]); };
  for (let i = 0; i <= caps; i++) ring(a, ra, ((i / caps) - 1) * (Math.PI / 2) * 0.98);
  for (let i = 0; i <= caps; i++) ring(b, rb, (i / caps) * (Math.PI / 2) * 0.98);
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides, [P, N] = rings[r], [Q, M] = rings[r + 1];
    out.push({ v: [P[i], P[j], Q[j]], n: [N[i], N[j], M[j]], ...look }, { v: [P[i], Q[j], Q[i]], n: [N[i], M[j], M[i]], ...look });
  }
}
const colorOf = (c, base = GREYS.grey) => GREYS[c] || (/^#[0-9a-f]{6}$/i.test(c || '') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : base);
const TONE = { body: 1, limb: 0.9, dark: 0.45 };

// Ids in the picture: 0 sky, 1 floor, 2 and up the set, 100 and up things, 200 and up people.
export const PERSON = 200, THING = 100;
const sets = new WeakMap();
function setMesh(b) {
  const had = sets.get(b.set || b); if (had) return had;
  const out = []; (b.set || []).forEach((s, i) => {
    const look = { color: colorOf(s.color, WALKABLE.has(s.k) ? GREYS.light : GREYS.grey), id: 2 + (i % 97), top: s.k === 'platform' }, at = { ...s, y: s.y || 0 };
    if (s.k === 'pillar') bar(out, [s.x, at.y, s.z], [s.x, at.y + s.h, s.z], s.w / 2, s.w / 2, look, 14, 1);
    else if (s.k === 'ball') bar(out, [s.x, at.y + s.w / 2, s.z], [s.x, at.y + s.w / 2 + 0.001, s.z], s.w / 2, s.w / 2, look, 16, 5);
    else if (s.k === 'ramp') wedge(out, at, look);
    else if (s.k === 'steps') { const n = Math.max(1, Math.round(s.h / 0.18)), R = turned(s.turn || 0); for (let k = 0; k < n; k++) { const d = s.d * (1 - k / n), q = R([0, 0, -(s.d - d) / 2]); box(out, { ...at, x: s.x + q[0], z: s.z + q[2], y: at.y + (s.h * k) / n, h: s.h / n, d }, look); } }
    else box(out, at, look);
  });
  sets.set(b.set || b, out); return out;
}
function thingMesh(out, { p, mid, dir, turn }, i) {
  const look = { color: colorOf(p.color, [232, 214, 120]), id: THING + i };
  if (p.k === 'stick') { const L = Math.max(p.w, p.h, p.d) / 2, r = Math.max(0.012, [p.w, p.h, p.d].sort((a, b) => a - b)[1] / 2); return bar(out, mid.map((v, j) => v - dir[j] * L), mid.map((v, j) => v + dir[j] * L), r, r * 0.7, look, 7, 1); }
  if (p.k === 'ball') return bar(out, mid, [mid[0], mid[1] + 0.001, mid[2]], p.w / 2, p.w / 2, look, 12, 4);
  box(out, { x: mid[0], y: mid[1] - p.h / 2, z: mid[2], w: p.w, h: p.h, d: p.d, turn }, look);
}
export function bodyMesh(out, p, color, id) {
  for (const k of p.bones) bar(out, k.a, k.b, k.ra, k.rb, { color: k.tone === 'eye' ? [28, 30, 34] : k.tone === 'skin' ? color.map((c) => Math.round(c + (255 - c) * 0.55)) : color.map((c) => Math.round(c * TONE[k.tone])), id, flat: k.tone === 'eye' }, k.tone === 'eye' ? 5 : 9);
}

// ---------- The picture ----------
let pool = null, stage = null, lately = '';
const buffers = (n) => (pool?.depth.length === n ? pool : (pool = { depth: new Float32Array(n), ids: new Uint16Array(n) }));
// view: what openScene().look() returns. order: ids in the order colors are given out. only: draw nothing but this person.
// Returns { w, h, data (RGBA), ids, depth }. ids and depth belong to the next call as well, so copy them to keep them.
export function drawView(sc, view, { w = 960, h = 540, order = sc.ids, only, plain, dark, data = new Uint8ClampedArray(w * h * 4), sun } = {}) {
  const { pos, F, R, U, s, cr, sr } = basis(view.cam), { depth, ids } = buffers(w * h);
  depth.fill(Infinity); ids.fill(0);
  const S = s * h, cx = w / 2, cy = h / 2, light = unit(sun == null ? LIGHT : [Math.sin((sun * Math.PI) / 180) * 0.7, 0.72, Math.cos((sun * Math.PI) / 180) * 0.7]);
  const back = only ? [] : setMesh(sc.b), tris = [];
  if (!only) { if (!plain) for (const p of view.people) shadow(tris, p); view.props.forEach((x) => thingMesh(tris, x, sc.b.props.indexOf(x.p))); }
  for (const p of view.people) if (!only || only === p.id) bodyMesh(tris, p, figureOf(Math.max(0, order.indexOf(p.id)))[1], PERSON + sc.ids.indexOf(p.id));
  // Into camera space, then roll, then triangles.
  const cam = (p) => { const a = p[0] - pos[0], b = p[1] - pos[1], c = p[2] - pos[2]; return [a * R[0] + b * R[1] + c * R[2], a * U[0] + b * U[1] + c * U[2], a * F[0] + b * F[1] + c * F[2]]; };
  const shade = (n) => { const l = n[0] * light[0] + n[1] * light[1] + n[2] * light[2]; return 0.62 + 0.4 * Math.max(0, l) + 0.1 * n[1] - (l < 0 ? 0.1 * -l : 0); };
  const paint = (T) => {
    let P = T.v.map(cam), I = T.shade || (T.flat ? [1, 1, 1] : T.n.map(shade)), G = T.rule && T.v; if (P[0][2] < NEAR && P[1][2] < NEAR && P[2][2] < NEAR) return;
    if (P.some((q) => q[2] < NEAR)) {
      // Cut off what is behind the lens.
      const N = [], J = [], M = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3, a = P[i], b = P[j]; if (a[2] >= NEAR) { N.push(a); J.push(I[i]); if (G) M.push(G[i]); } if ((a[2] >= NEAR) !== (b[2] >= NEAR)) { const t = (NEAR - a[2]) / (b[2] - a[2]); N.push(a.map((v, k) => v + (b[k] - v) * t)); J.push(I[i] + (I[j] - I[i]) * t); if (G) M.push(G[i].map((v, k) => v + (G[j][k] - v) * t)); } }
      P = N; I = J; if (G) G = M;
    }
    const Q = P.map((q) => { const k = S / q[2], x = q[0] * k, y = -q[1] * k; return [cx + x * cr - y * sr, cy + x * sr + y * cr, 1 / q[2]]; });
    for (let i = 2; i < Q.length; i++) fill(Q[0], Q[i - 1], Q[i], I[0], I[i - 1], I[i], T, G && [G[0], G[i - 1], G[i]]);
  };
  // While the camera stands still the empty set is the same picture, so it is drawn once.
  const tag = only || plain ? null : [w, h, !!dark, ...light, S, cr, sr, ...pos, ...F, ...R].join();
  if (tag && stage?.tag === tag && stage.mesh === back) { data.set(stage.data); depth.set(stage.depth); ids.set(stage.ids); } else {
    if (tag) backdrop(data, depth, ids, w, h, { pos, F, R, U, S, cr, sr, cx, cy, dark }); else if (!only) data.fill(255);
    back.forEach(paint);
    if (tag && lately === tag) stage = { tag, mesh: back, data: data.slice(), depth: depth.slice(), ids: ids.slice() }; lately = tag;
  }
  tris.forEach(paint);
  function fill(a, b, c, ia, ib, ic, T, G) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    if (x1 < x0 || y1 < y0) return;
    const k = 1 / area, A0 = (b[1] - c[1]) * k, B0 = (c[0] - b[0]) * k, A1 = (c[1] - a[1]) * k, B1 = (a[0] - c[0]) * k, [r, g, bl] = T.color || [0, 0, 0], dk = dark ? 0.8 : 1;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5; let u = A0 * (x0 + 0.5 - c[0]) + B0 * (py - c[1]), v = A1 * (x0 + 0.5 - c[0]) + B1 * (py - c[1]), i = y * w + x0;
      for (let x = x0; x <= x1; x++, i++, u += A0, v += A1) {
        const q = 1 - u - v; if (u < -1e-6 || v < -1e-6 || q < -1e-6) continue;
        const z = 1 / (u * a[2] + v * b[2] + q * c[2]), o = i * 4;
        // Shadows darken the ground they lie on, and nothing in front of or above it.
        if (T.shade) { if (z < depth[i] + 0.02 && z > depth[i] - 0.25 && ids[i] < THING) { const l = 1 - (u * ia + v * ib + q * ic); data[o] *= l; data[o + 1] *= l; data[o + 2] *= l; } continue; }
        if (z >= depth[i]) continue;
        depth[i] = z; ids[i] = T.id; let l = (u * ia + v * ib + q * ic) * dk;
        if (G) { const U1 = u * a[2] * z, V1 = v * b[2] * z, W1 = q * c[2] * z; l *= ruled(U1 * G[0][0] + V1 * G[1][0] + W1 * G[2][0], U1 * G[0][2] + V1 * G[1][2] + W1 * G[2][2], z, S); } data[o] = r * l; data[o + 1] = g * l; data[o + 2] = bl * l; data[o + 3] = 255;
      }
    }
  }
  if (!only) outline(data, depth, ids, w, h, dark);
  return { w, h, data, ids, depth };
}

// Sky, and a floor ruled in meters.
function backdrop(data, depth, ids, w, h, { pos, F, R, U, S, cr, sr, cx, cy, dark }) {
  const [[t0, t1, t2], [b0, b1, b2]] = dark ? NIGHT : SKY, [f0, f1, f2] = dark ? FLOOR_DARK : FLOOR, [px, py, pz] = pos, [Fx, Fy, Fz] = F, [Rx, Ry, Rz] = R, [Ux, Uy, Uz] = U;
  for (let y = 0, i = 0, o = 0; y < h; y++) {
    // Undo the roll, then find where each pixel's ray meets the floor.
    const v = y + 0.5 - cy, u0 = 0.5 - cx; let qx = (u0 * cr + v * sr) / S, qy = (u0 * sr - v * cr) / S; const dx = cr / S, dq = sr / S;
    for (let x = 0; x < w; x++, i++, o += 4, qx += dx, qy += dq) {
      const dy = Fy + Ry * qx + Uy * qy, up = dy <= 0 ? 0 : dy > 0.4545 ? 1 : dy * 2.2; let c0 = b0 + (t0 - b0) * up, c1 = b1 + (t1 - b1) * up, c2 = b2 + (t2 - b2) * up;
      if (dy < -1e-4) {
        const t = -py / dy;
        if (t < 160) {
          let l = 1; if (t < 70) l = ruled(px + (Fx + Rx * qx + Ux * qy) * t, pz + (Fz + Rz * qx + Uz * qy) * t, t, S);
          const far = t < 70 ? t / 70 : 1, k = 1 - far * far; c0 += (f0 * l - c0) * k; c1 += (f1 * l - c1) * k; c2 += (f2 * l - c2) * k; depth[i] = t; ids[i] = 1;
        }
      }
      data[o] = c0; data[o + 1] = c1; data[o + 2] = c2; data[o + 3] = 255;
    }
  }
}
// Lines every meter, heavier every five, softening with distance.
function ruled(X, Z, t, S) {
  const soft = 1.2 * t / S, near = t > 22 ? Math.sqrt((22 / t) ** 3) : 1; let a = X - Math.round(X), b = Z - Math.round(Z), l = 0; if (a < 0) a = -a; if (b < 0) b = -b; const d = a < b ? a : b;
  if (d < 0.008 + soft) l = 0.13 * near * (d < 0.008 ? 1 : 1 - (d - 0.008) / soft);
  a = X / 5; a = Math.abs(a - Math.round(a)) * 5; b = Z / 5; b = Math.abs(b - Math.round(b)) * 5; const e = a < b ? a : b;
  if (e < 0.018 + soft) l += 0.12 * near * (e < 0.018 ? 1 : 1 - (e - 0.018) / soft);
  return 1 - l;
}
const GROUND = (p) => p.parts.head[1] - p.y < p.h * 0.5;
// A soft round shadow under somebody, laid on whatever they stand on.
function shadow(out, p) {
  const r = 0.4 * p.h * (GROUND(p) ? 1.35 : 1), y = p.y - (p.air || 0) + 0.012, dark = 0.34 / (1 + 2.5 * (p.air || 0)), [x, , z] = p.parts.hips, n = 14, rim = (i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y, z + Math.sin((i / n) * Math.PI * 2) * r];
  for (let i = 0; i < n; i++) out.push({ v: [[x, y, z], rim(i), rim(i + 1)], shade: [dark, 0, 0] });
}
// A thin line where one thing ends and another begins.
function outline(data, depth, ids, w, h, dark) {
  const k = dark ? 0.55 : 0.5;
  for (let y = 0; y < h - 1; y++) for (let x = 0, i = y * w; x < w - 1; x++, i++) {
    const a = ids[i], r = ids[i + 1], d = ids[i + w]; if (a === r && a === d) { if (a < 2 || a >= THING) continue; const z = depth[i]; if (Math.abs(depth[i + 1] - z) < 0.25 && Math.abs(depth[i + w] - z) < 0.25) continue; }
    if ((a < 2 && r < 2 && d < 2)) continue; const o = i * 4; data[o] *= k; data[o + 1] *= k; data[o + 2] *= k;
  }
}

// Depth as a picture: near is bright, the way depth-guided models expect it.
export function depthPicture({ w, h, depth }) {
  let a = Infinity, b = 0; for (const z of depth) if (z < 60) { if (z < a) a = z; if (z > b) b = z; }
  const out = new Uint8ClampedArray(w * h * 4), A = 1 / Math.max(a, 0.05), B = 1 / Math.max(b, 0.1);
  for (let i = 0; i < w * h; i++) { const v = depth[i] < 160 ? 255 * Math.max(0, Math.min(1, (1 / depth[i] - B) / (A - B || 1))) : 0; out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
// How much of each person the camera sees: { [id]: { part: share of the whole body that is visible, size: share of the picture } }.
export function visible(sc, view, ids, aspect = 16 / 9) {
  const h = 108, w = Math.round(h * aspect), of = (list, id) => { let n = 0; for (const x of list) if (x === id) n++; return n; }, all = drawView(sc, view, { w, h, plain: true }).ids.slice(), out = {};
  for (const id of ids) {
    const at = PERSON + sc.ids.indexOf(id), p = view.people.find((x) => x.id === id), seen = of(all, at); if (!p) { out[id] = { part: 0, size: 0, hidden: 0 }; continue; }
    const alone = of(drawView(sc, view, { w, h, plain: true, only: id }).ids, at), pts = Object.values(p.parts).map(view.at), inside = pts.filter((q) => q.d > 0.05 && Math.abs(q.x) <= aspect / 2 && Math.abs(q.y) <= 0.5).length;
    out[id] = { size: seen / (w * h), hidden: alone ? 1 - seen / alone : 0, inside, of: pts.length };
  }
  return out;
}
