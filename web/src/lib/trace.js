// Borders from pictures and brush strokes. A map is worked on as a grid of labels (0 = nobody's); the
// outlines are then read off the grid, and an edge shared by two regions comes out identical on both sides.
// Pure functions on { data: RGBA bytes, w, h }, so they run in tests without a browser.

// ---------- Outlines ----------
const EPS = 0.9; // cells a simplified border may stray from the drawn one

// Closed rings around every patch of the wanted labels: Map(label -> rings, biggest first), in 0..1 coordinates.
export function outlines(L, w, h, wanted, { min = 0.00012, eps = EPS } = {}) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : L[y * w + x]);
  const W = w + 1, out = new Map(), memo = new Map();
  // A corner where three or more labels meet (or two touch only by their tips) stays put in every outline.
  const node = (x, y) => {
    const a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x - 1, y), d = at(x, y), n = new Set([a, b, c, d]).size;
    return n > 2 || (n === 2 && a === d && b === c);
  };
  for (const id of wanted) {
    // Directed edges with the label on the right-hand side: start corner -> end corners.
    const next = new Map(), put = (x0, y0, x1, y1) => { const k = y0 * W + x0, v = y1 * W + x1; const l = next.get(k); if (l) l.push(v); else next.set(k, [v]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (L[y * w + x] !== id) continue;
      if (at(x, y - 1) !== id) put(x, y, x + 1, y);
      if (at(x + 1, y) !== id) put(x + 1, y, x + 1, y + 1);
      if (at(x, y + 1) !== id) put(x + 1, y + 1, x, y + 1);
      if (at(x - 1, y) !== id) put(x, y + 1, x, y);
    }
    const rings = [];
    while (next.size) {
      const start = next.keys().next().value, ring = [start]; let prev = -1, cur = start;
      for (;;) {
        const l = next.get(cur); let i = 0;
        // Two ways on at a tip-to-tip corner: turn right, which keeps diagonal patches apart.
        if (l.length > 1 && prev >= 0) { const dx = (cur % W) - (prev % W), dy = ((cur / W) | 0) - ((prev / W) | 0), right = cur + (-dy) + dx * W; i = Math.max(0, l.indexOf(right)); }
        const to = l.splice(i, 1)[0]; if (!l.length) next.delete(cur);
        prev = cur; cur = to;
        if (cur === start) break;
        ring.push(cur);
      }
      const pts = ring.map((k) => [k % W, (k / W) | 0]), a = signed(pts);
      if (a <= 0 || a < min * w * h) continue; // holes and specks
      rings.push({ a, pts });
    }
    rings.sort((p, q) => q.a - p.a);
    out.set(id, rings.map(({ pts }) => tidy(pts, node, memo, eps)).filter((r) => r.length > 2).map((r) => r.map(([x, y]) => [+(x / w).toFixed(4), +(y / h).toFixed(4)])));
  }
  return out;
}
const signed = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };

// Smooth and thin a ring piece by piece between fixed corners, always worked in the same direction, so both neighbors get the same line.
function tidy(pts, node, memo, eps) {
  const stops = pts.flatMap(([x, y], i) => (node(x, y) ? [i] : []));
  if (stops.length < 2) {
    // An island: start from its lowest corner, whichever way round it was walked.
    let s = 0; for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[s][1] || (pts[i][1] === pts[s][1] && pts[i][0] < pts[s][0])) s = i;
    if (stops.length) s = stops[0];
    let far = 0, d = -1; pts.forEach((p, i) => { const q = Math.hypot(p[0] - pts[s][0], p[1] - pts[s][1]); if (q > d) { d = q; far = i; } });
    stops.splice(0, stops.length, ...[s, far].sort((a, b) => a - b));
  }
  const out = [];
  stops.forEach((from, i) => {
    const to = stops[(i + 1) % stops.length], arc = [];
    for (let k = from; ; k = (k + 1) % pts.length) { arc.push(pts[k]); if (k === to && arc.length > 1) break; }
    const a = arc[0], b = arc.at(-1), flip = a[1] > b[1] || (a[1] === b[1] && a[0] > b[0]) || (a[0] === b[0] && a[1] === b[1] && String(arc[1]) > String(arc.at(-2)));
    const line = flip ? [...arc].reverse() : arc, mid = line[line.length >> 1], key = `${line[0]}|${line.at(-1)}|${line.length}|${mid}`;
    let done = memo.get(key); if (!done) memo.set(key, done = thin(soften(line), eps));
    out.push(...(flip ? [...done].reverse() : done).slice(0, -1));
  });
  return out;
}
const soften = (line) => { let p = line; for (let n = 0; n < 3; n++) p = p.map((v, i) => (i === 0 || i === p.length - 1 ? v : [(p[i - 1][0] + 2 * v[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * v[1] + p[i + 1][1]) / 4])); return p; };
export function thin(line, eps = EPS) {
  const keep = new Uint8Array(line.length); keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(), [x, y] = line[a], dx = line[b][0] - x, dy = line[b][1] - y, len = Math.hypot(dx, dy); let far = -1, d = eps;
    for (let i = a + 1; i < b; i++) { const q = len ? Math.abs((line[i][0] - x) * dy - (line[i][1] - y) * dx) / len : Math.hypot(line[i][0] - x, line[i][1] - y); if (q > d) { d = q; far = i; } }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

// ---------- Shapes to cells ----------
export function fillRings(L, w, h, rings, label, only) {
  for (const ring of rings) {
    const P = ring.map(([x, y]) => [x * w, y * h]), ys = P.map((p) => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(h, Math.ceil(Math.max(...ys))); y++) {
      const c = y + 0.5, xs = [];
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > c) !== (yj > c)) xs.push(((xj - xi) * (c - yi)) / (yj - yi) + xi); }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(w, xs[k + 1] - 0.5 + 1e-9); x++) { const i = y * w + x; if (!only || only(L[i])) L[i] = label; }
    }
  }
  return L;
}
export function stamp(L, w, h, path, r, label, only) {
  // path in 0..1; r in cells
  const dot = (cx, cy) => { for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, cy + r); y++) for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, cx + r); x++) { const i = y * w + x; if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r && (!only || only(L[i]))) L[i] = label; } };
  path.forEach(([x, y], i) => {
    const [u, v] = path[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(Math.hypot((x - u) * w, (y - v) * h) / Math.max(1, r / 3)));
    for (let k = i ? 1 : n; k <= n; k++) dot((u + ((x - u) * k) / n) * w, (v + ((y - v) * k) / n) * h);
  });
  return L;
}

// ---------- Reading colors ----------
const dist = (D, a, b) => { const r = D[a] - D[b], g = D[a + 1] - D[b + 1], u = D[a + 2] - D[b + 2]; return Math.sqrt(0.3 * r * r + 0.59 * g * g + 0.11 * u * u); };
// The usual color around a point, blind to a letter or line that happens to lie under it.
export function colorAt({ data: D, w, h }, p, r = 6) {
  const cx = Math.round(p.x * (w - 1)), cy = Math.round(p.y * (h - 1)), ch = [[], [], []];
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y += 2) for (let x = Math.max(0, cx - r); x <= Math.min(w - 1, cx + r); x += 2) for (let c = 0; c < 3; c++) ch[c].push(D[(y * w + x) * 4 + c]);
  return ch.map((l) => l.sort((a, b) => a - b)[l.length >> 1]);
}
const apart = (a, b) => Math.sqrt(0.3 * (a[0] - b[0]) ** 2 + 0.59 * (a[1] - b[1]) ** 2 + 0.11 * (a[2] - b[2]) ** 2);

// Magic wand: the area of one color around a point, with lettering and symbols inside it filled in.
// land: a mask that stops at the coast, for generated maps. Returns a mask, or null when nothing was hit.
export function wand(img, p, { tol = 26, land } = {}) {
  const { data: D, w, h } = img, M = new Uint8Array(w * h), start = Math.round(p.y * (h - 1)) * w + Math.round(p.x * (w - 1));
  const c = colorAt(img, p, 4), ok = land ? (i) => land[i] === land[start] && land[start] : (i) => { const k = i * 4; return Math.sqrt(0.3 * (D[k] - c[0]) ** 2 + 0.59 * (D[k + 1] - c[1]) ** 2 + 0.11 * (D[k + 2] - c[2]) ** 2) <= tol; };
  // The point may sit on a label: begin from the nearest cell of the area's own color.
  let from = -1;
  for (let r = 0; r < 14 && from < 0; r++) for (let a = 0; a < 16; a++) { const x = (start % w) + Math.round(Math.cos(a / 2.546) * r), y = ((start / w) | 0) + Math.round(Math.sin(a / 2.546) * r); if (x >= 0 && y >= 0 && x < w && y < h && ok(y * w + x)) { from = y * w + x; break; } }
  if (from < 0) return null;
  const Q = [from]; M[from] = 1; let n = 0;
  while (Q.length) {
    const i = Q.pop(), x = i % w; n++;
    if (x > 0 && !M[i - 1] && ok(i - 1)) { M[i - 1] = 1; Q.push(i - 1); }
    if (x < w - 1 && !M[i + 1] && ok(i + 1)) { M[i + 1] = 1; Q.push(i + 1); }
    if (i >= w && !M[i - w] && ok(i - w)) { M[i - w] = 1; Q.push(i - w); }
    if (i < w * (h - 1) && !M[i + w] && ok(i + w)) { M[i + w] = 1; Q.push(i + w); }
  }
  if (n < 30) return null;
  return plug(even(M, w, h), w, h, Math.max(60, n * 0.12));
}
// Fill enclosed gaps up to max cells: letters, city dots, small lakes.
export function plug(M, w, h, max) {
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < M.length; s++) {
    if (M[s] || seen[s]) continue;
    const list = [s]; seen[s] = 1; let edge = false;
    for (let q = 0; q < list.length; q++) {
      const i = list[q], x = i % w;
      if (x === 0 || x === w - 1 || i < w || i >= w * (h - 1)) edge = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < M.length && !M[j] && !seen[j]) { seen[j] = 1; list.push(j); }
    }
    if (!edge && list.length <= max) for (const i of list) M[i] = 1;
  }
  return M;
}
// Grow by one cell and shrink back, so hairline gaps close.
function even(M, w, h) {
  const step = (A, want) => { const B = A.slice(); for (let i = 0; i < A.length; i++) if (A[i] !== want) { const x = i % w; if ((x > 0 && A[i - 1] === want) || (x < w - 1 && A[i + 1] === want) || (i >= w && A[i - w] === want) || (i < w * (h - 1) && A[i + w] === want)) B[i] = want; } return B; };
  return step(step(M, 1), 0);
}

// ---------- Every border at once ----------
// Regions spread from their points over the picture until they meet. Crossing a drawn line or a change of
// color is expensive, so they stop at the map's own borders; leaving a region's color costs a little too.
// seeds: [{ id: label > 0, points: [{x,y}] }]. water: points on the sea. Returns labels, 0 where water won.
export function spread(img, seeds, { water = [], land, inside } = {}) {
  const { data: D, w, h } = img, N = w * h, L = new Int32Array(N).fill(-1), cost = new Float32Array(N).fill(Infinity);
  const all = [...seeds.map((s) => ({ ...s, colors: s.points.map((p) => colorAt(img, p)) })), ...(water.length ? [{ id: 0, points: water, colors: water.map((p) => colorAt(img, p)) }] : [])];
  const tone = new Map(all.map((s) => [s.id, s.colors]));
  // Buckets of cells by cost: a priority queue for small whole-number costs.
  const B = []; let top = 0;
  const push = (i, c) => { const k = Math.min(200000, c | 0); (B[k] ||= []).push(i); if (k < top) top = k; };
  const free = (i) => (!land || land[i]) && (!inside || inside[i]);
  for (const s of all) for (const p of s.points) {
    const cx = Math.round(p.x * (w - 1)), cy = Math.round(p.y * (h - 1));
    for (let y = Math.max(0, cy - 2); y <= Math.min(h - 1, cy + 2); y++) for (let x = Math.max(0, cx - 2); x <= Math.min(w - 1, cx + 2); x++) { const i = y * w + x; if (free(i) && cost[i] > 0) { cost[i] = 0; L[i] = s.id; push(i, 0); } }
  }
  const off = (i, colors) => { const k = i * 4; let m = 1e9; for (const c of colors) m = Math.min(m, apart([D[k], D[k + 1], D[k + 2]], c)); return m; };
  // How far a cell is from the closest color of any region: ground in a neighbor's color is the neighbor's.
  const palette = [...new Map([...tone.values()].flat().map((c) => [c.join(), c])).values()], closest = new Float32Array(N).fill(-1);
  const near = (i) => (closest[i] < 0 ? (closest[i] = off(i, palette)) : closest[i]);
  for (; top < B.length; top++) {
    const b = B[top]; if (!b) continue;
    for (let q = 0; q < b.length; q++) {
      const i = b[q]; if ((cost[i] | 0) < top) continue;
      const x = i % w, id = L[i], colors = tone.get(id);
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= N || !free(j)) continue;
        const e = Math.max(0, dist(D, i * 4, j * 4) - 4), t = off(j, colors), other = t - near(j);
        const c = cost[i] + 1 + (e * e) / 7 + (t > 14 ? Math.min(120, (t - 14) * 3) : 0) + (other > 5 ? Math.min(120, other * 4) : 0);
        if (c < cost[j] - 0.01) { cost[j] = c; L[j] = id; push(j, c); }
      }
    }
    B[top] = null;
  }
  for (let i = 0; i < N; i++) if (L[i] < 0) L[i] = 0;
  return majority(L, w, h, inside || land ? free : null);
}
// Cells that disagree with most of their surroundings join them: evens out borders that ran along lettering.
function majority(L, w, h, free) {
  let A = L;
  for (let pass = 0; pass < 2; pass++) {
    const B = A.slice();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, me = A[i], n = [A[i - 1], A[i + 1], A[i - w], A[i + w], A[i - w - 1], A[i - w + 1], A[i + w - 1], A[i + w + 1]];
      let same = 0; for (const v of n) if (v === me) same++;
      if (same > 3 || (free && !free(i))) continue;
      let best = me, c = same; for (const v of n) { let k = 0; for (const u of n) if (u === v) k++; if (k > c) { c = k; best = v; } }
      B[i] = best;
    }
    A = B;
  }
  return A;
}

// Points that look like open water along the picture's frame. taken: points known to be land.
export function guessWater(img, taken = []) {
  const land = taken.map((p) => colorAt(img, p)), spots = [];
  for (let i = 0; i < 10; i++) { const t = 0.04 + (i / 9) * 0.92; spots.push({ x: t, y: 0.03 }, { x: t, y: 0.97 }, { x: 0.02, y: t }, { x: 0.98, y: t }); }
  const seen = spots.map((p) => ({ p, c: colorAt(img, p, 4) })), blue = ([r, g, b]) => b > r + 14 && b > g - 4;
  const like = (a) => seen.filter((s) => apart(s.c, a) < 18).length;
  return seen.filter(({ c }) => (blue(c) || like(c) >= 20) && !land.some((l) => apart(l, c) < 20)).map((s) => s.p);
}

// ---------- Editing on the grid ----------
// Cut the cells of a label along a line. Returns the label for the smaller part, or 0 when the line does not divide it.
export function cut(L, w, h, id, path, fresh) {
  const wall = stamp(new Uint8Array(w * h), w, h, path, 1.1, 1), parts = [], seen = new Uint8Array(w * h);
  for (let s = 0; s < L.length; s++) {
    if (L[s] !== id || wall[s] || seen[s]) continue;
    const list = [s]; seen[s] = 1;
    for (let q = 0; q < list.length; q++) { const i = list[q], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < L.length && L[j] === id && !wall[j] && !seen[j]) { seen[j] = 1; list.push(j); } }
    parts.push(list);
  }
  // Only patches the line touches were divided by it; islands elsewhere stay with the larger part.
  const near = parts.filter((l) => l.some((i) => { const x = i % w; return (x > 0 && wall[i - 1]) || (x < w - 1 && wall[i + 1]) || wall[i - w] || wall[i + w]; })).sort((a, b) => b.length - a.length);
  if (near.length < 2 || near[1].length < 12) return 0;
  for (const i of near[1]) L[i] = fresh;
  // The line itself goes to whichever side is next to it.
  let rest = []; for (let i = 0; i < L.length; i++) if (wall[i] && L[i] === id) rest.push(i);
  const own = new Set(rest);
  for (let n = 0; n < 6 && rest.length; n++) {
    const now = [];
    for (const i of rest) { const x = i % w, side = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].find((j) => j >= 0 && j < L.length && !own.has(j) && (L[j] === fresh || L[j] === id)); if (side != null) now.push([i, L[side]]); }
    for (const [i, v] of now) { L[i] = v; own.delete(i); }
    rest = rest.filter((i) => own.has(i));
  }
  return fresh;
}

// Push a border: everything near the grab point moves with it, less the further away. Applied to every
// region alike, borders that touch stay together.
export const nudge = (ring, from, to, r, aspect) => {
  const dx = to.x - from.x, dy = to.y - from.y;
  return ring.map(([x, y]) => { const d = Math.hypot((x - from.x) * aspect, y - from.y) / r; if (d >= 1) return [x, y]; const k = (1 - d * d) ** 2; return [Math.min(1, Math.max(0, x + dx * k)), Math.min(1, Math.max(0, y + dy * k))]; });
};
// Extra points on long edges near the grab point, so a straight border can bend.
export const dense = (ring, at, r, aspect, step = 0.012) => ring.flatMap((p, i) => {
  const q = ring[(i + 1) % ring.length], len = Math.hypot((q[0] - p[0]) * aspect, q[1] - p[1]);
  if (len <= step) return [p];
  const t = Math.max(0, Math.min(1, ((at.x - p[0]) * aspect * (q[0] - p[0]) * aspect + (at.y - p[1]) * (q[1] - p[1])) / (len * len || 1)));
  if (Math.hypot((p[0] + (q[0] - p[0]) * t - at.x) * aspect, p[1] + (q[1] - p[1]) * t - at.y) > r) return [p];
  const n = Math.ceil(len / step); return Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
});
