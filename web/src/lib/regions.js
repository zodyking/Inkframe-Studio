// Region borders: polygons in normalized map space [0..1]², stored on location.data.area as [[x,y],…].
import { ringsOf } from '../../../shared/world.js';
import { makeNoise } from './mapgen.js';

export const ASPECT = 1.6;
export const REGION_KINDS = ['Continent', 'Nation', 'Region', 'Province', 'Realm', 'Wilderness', 'Ocean'];
export const REGION_COLORS = ['#e8566f', '#7a63f5', '#2aa198', '#f29e38', '#3f8fd8', '#c2459a', '#5fae4f', '#d4703a', '#8a6cff', '#1f9fb8', '#b8a12b', '#e0607e'];
export const isRegion = (l) => !!l?.data?.area?.length || REGION_KINDS.includes(l?.data?.kind);
export const colorOf = (l, i = 0) => l?.data?.color || REGION_COLORS[(hashStr(l?.id || '') + i) % REGION_COLORS.length];

function hashStr(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const BOX = [[0, 0], [1, 0], [1, 1], [0, 1]];
const sc = ([x, y]) => [x * ASPECT, y], un = ([x, y]) => [x / ASPECT, y];

// Keep the part of a convex polygon closer to a than to b.
function clipHalf(poly, a, b) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [b[0] - a[0], b[1] - a[1]];
  const side = (p) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1];
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], sp = side(p), sq = side(q);
    if (sp <= 0) out.push(p);
    if ((sp < 0 && sq > 0) || (sp > 0 && sq < 0)) { const t = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

// Voronoi cells for seed points, clipped to a convex polygon (default: the whole map).
export function voronoi(seeds, clip = BOX) {
  const S = seeds.map((s) => sc([s.x, s.y])), C = clip.map(sc);
  return S.map((a, i) => { let poly = C; for (let j = 0; j < S.length && poly.length; j++) if (j !== i) poly = clipHalf(poly, a, S[j]); return poly.map(un); });
}

// Turn straight cell edges into natural-looking borders. The warp is a continuous field,
// so an edge shared by two cells bends the same way on both sides.
export function organic(poly, seed = 1, amp = 0.03) {
  if (poly.length < 3) return poly;
  const n1 = makeNoise(seed * 13 + 5), n2 = makeNoise(seed * 17 + 11), step = 0.008;
  const warp = ([x, y]) => {
    const X = x * ASPECT;
    const dx = (n1(X * 6, y * 6) - .5) * 2 * amp + (n1(X * 22, y * 22) - .5) * amp * 0.5;
    const dy = (n2(X * 6, y * 6) - .5) * 2 * amp + (n2(X * 22, y * 22) - .5) * amp * 0.5;
    const edge = (v) => (v <= 0.0001 || v >= 0.9999 ? 0 : 1);
    return [Math.min(1, Math.max(0, x + dx / ASPECT * edge(x))), Math.min(1, Math.max(0, y + dy * edge(y)))];
  };
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = sc(poly[i]), q = sc(poly[(i + 1) % poly.length]);
    const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 0; k < n; k++) out.push(warp(un([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n])));
  }
  return simplify(out.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]));
}

function simplify(pts) { return pts.filter((p, i) => i === 0 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]); }

export function contains(poly, { x, y }) {
  if (!poly?.length) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const covers = (d, pt) => ringsOf(d).some((r) => contains(r, pt));

export function area(poly) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  return Math.abs(a / 2);
}

export function centroid(poly) {
  let x = 0, y = 0, a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const f = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    x += (poly[j][0] + poly[i][0]) * f; y += (poly[j][1] + poly[i][1]) * f; a += f;
  }
  if (!a) return { x: poly.reduce((s, p) => s + p[0], 0) / poly.length, y: poly.reduce((s, p) => s + p[1], 0) / poly.length };
  const c = { x: x / (3 * a), y: y / (3 * a) };
  if (contains(poly, c)) return c;
  // Concave shape: fall back to the vertex mean nudged toward the inside.
  const m = { x: poly.reduce((s, p) => s + p[0], 0) / poly.length, y: poly.reduce((s, p) => s + p[1], 0) / poly.length };
  return contains(poly, m) ? m : { x: poly[0][0], y: poly[0][1] };
}

const bbox = (poly) => { const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]); return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.max(...ys)]]; };

// Borders for sibling regions from their pins. Inside a parent region the cells are cut
// from the parent's bounds and clipped to its shape when drawn.
export function divide(regions, parentArea, seed = 1) {
  const pts = regions.map((r) => r.pin);
  const cells = voronoi(pts, parentArea?.length ? bbox(parentArea) : BOX);
  return regions.map((r, i) => ({ id: r.id, area: organic(cells[i], seed, parentArea ? 0.015 : 0.03) }));
}

// The innermost region (by area) that contains a point; ancestors must contain it too.
export function regionAt(regions, pt, ents) {
  const inside = (r) => { let c = r, n = 0; while (c && n++ < 12) { if (c.data.area?.length && !covers(c.data, pt)) return false; c = ents[c.data.parent]; } return true; };
  return regions.filter((r) => r.data.area?.length && inside(r)).sort((a, b) => area(a.data.area) - area(b.data.area))[0] || null;
}

// Chain of ancestor ids, innermost first.
export function ancestors(l, ents) { const out = []; let c = ents[l?.data?.parent], n = 0; while (c && n++ < 20) { out.push(c.id); c = ents[c.data.parent]; } return out; }
