// Character sheet splitting: find the figures on a multi-view sheet, cut them apart, key out the background.
// Pure functions on RGBA image data ({ data, width, height }) so they run in the browser, on the server and in tests.

import { SHEET_ORDER } from './charprompt.js';

export const SHEET_VIEWS = SHEET_ORDER;

const at = (img, i) => [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2], img.data[i * 4 + 3]];
const dist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

function borderPixels(img) {
  const { width: w, height: h } = img, out = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  for (let x = 0; x < w; x += step) out.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y += step) out.push(y * w, y * w + w - 1);
  return out;
}

// Background mask (1 = background). Transparent sheets use alpha; opaque sheets flood-fill from the
// edges over pixels close to the border colour, so white inside a figure is kept.
export function backgroundMask(img, tol = 28) {
  const { width: w, height: h } = img, n = w * h, bg = new Uint8Array(n);
  const border = borderPixels(img);
  const clear = border.filter((i) => img.data[i * 4 + 3] < 16).length;
  if (clear > border.length * 0.6) {
    for (let i = 0; i < n; i++) bg[i] = img.data[i * 4 + 3] < 24 ? 1 : 0;
    return { bg, transparent: true };
  }
  const px = border.map((i) => at(img, i));
  const med = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((a, b) => a - b)[px.length >> 1]);
  const stack = new Uint32Array(n); let sp = 0;
  const push = (i) => { if (!bg[i] && (img.data[i * 4 + 3] < 16 || dist(at(img, i), med) <= tol)) { bg[i] = 1; stack[sp++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (sp) {
    const i = stack[--sp], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < n - w) push(i + w);
  }
  return { bg, transparent: false, color: med };
}

// Split points (normalized 0..1, including 0 and 1) between figures laid out left to right.
// Columns that are (nearly) empty separate figures; specks are ignored; figures that touch are
// split at the thinnest column inside the widest blob until the expected count is reached.
export function findCuts(bg, w, h, count = SHEET_VIEWS.length) {
  const col = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!bg[y * w + x]) col[x]++;
  const peak = [...col].sort((a, b) => a - b)[Math.floor(w * 0.9)] || 0;
  const min = Math.max(1, h * 0.004, peak * 0.02);
  let runs = [];
  for (let x = 0; x < w; x++) {
    if (col[x] < min) continue;
    const last = runs[runs.length - 1];
    if (last && x - last.b <= 1) last.b = x; else runs.push({ a: x, b: x });
  }
  const mass = (r) => { let m = 0; for (let x = r.a; x <= r.b; x++) m += col[x]; return m; };
  const big = Math.max(0, ...runs.map(mass));
  runs = runs.filter((r) => r.b - r.a >= w * 0.004 && mass(r) >= big * 0.02);
  const join = (i) => { runs[i] = { a: runs[i].a, b: runs[i + 1].b }; runs.splice(i + 1, 1); };
  // Glue fragments (a detached hand, a hair tip) to their neighbour across tiny gaps.
  for (let i = 0; i < runs.length - 1;) {
    const gap = runs[i + 1].a - runs[i].b, small = Math.min(mass(runs[i]), mass(runs[i + 1])) < big * 0.15;
    if (gap < w * 0.006 && small && runs.length > count) join(i); else i++;
  }
  while (runs.length > count) {
    let k = 0;
    for (let i = 1; i < runs.length - 1; i++) if (runs[i + 1].a - runs[i].b < runs[k + 1].a - runs[k].b) k = i;
    join(k);
  }
  while (runs.length && runs.length < count) {
    let k = 0;
    for (let i = 1; i < runs.length; i++) if (runs[i].b - runs[i].a > runs[k].b - runs[k].a) k = i;
    const r = runs[k], span = r.b - r.a;
    if (span < w * 0.02) break;
    const lo = r.a + Math.floor(span * 0.2), hi = r.b - Math.floor(span * 0.2);
    let m = lo, best = Infinity;
    for (let x = lo; x <= hi; x++) {
      let v = 0; for (let d = -2; d <= 2; d++) v += col[Math.min(r.b, Math.max(r.a, x + d))];
      if (v < best) { best = v; m = x; }
    }
    runs.splice(k, 1, { a: r.a, b: m - 1 }, { a: m + 1, b: r.b });
  }
  if (runs.length < 2) return Array.from({ length: count + 1 }, (_, i) => i / count);
  return [0, ...runs.slice(1).map((r, i) => (runs[i].b + r.a) / 2 / w), 1];
}

// Tight box around the figure between two columns, with padding.
export function contentBox(bg, w, h, x0, x1, pad = 0.04) {
  let l = x1, r = x0 - 1, t = h, b = -1;
  for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) if (!bg[y * w + x]) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
  if (r < l) return { x: x0, y: 0, w: x1 - x0, h };
  const p = Math.round(Math.max(r - l, b - t) * pad);
  l = Math.max(x0, l - p); r = Math.min(x1 - 1, r + p); t = Math.max(0, t - p); b = Math.min(h - 1, b + p);
  return { x: l, y: t, w: r - l + 1, h: b - t + 1 };
}

// Clear background pixels in place; pixels on the figure's edge that are close to the background fade out.
export function keyOut(img, bg, color) {
  const { width: w, data } = img;
  for (let i = 0; i < bg.length; i++) {
    if (bg[i]) { data[i * 4 + 3] = 0; continue; }
    if (!color) continue;
    const x = i % w, edge = (x > 0 && bg[i - 1]) || (x < w - 1 && bg[i + 1]) || bg[i - w] || bg[i + w];
    if (edge) data[i * 4 + 3] = Math.min(data[i * 4 + 3], Math.round(255 * Math.min(1, dist(at(img, i), color) / 90)));
  }
  return img;
}

export function crop(img, box) {
  const data = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++) { const s = ((box.y + y) * img.width + box.x) * 4; data.set(img.data.subarray(s, s + box.w * 4), y * box.w * 4); }
  return { data, width: box.w, height: box.h };
}

// Transparent, trimmed pictures, one per segment.
export function cutViews(img, a, cuts) {
  const keyed = keyOut({ data: new Uint8ClampedArray(img.data), width: img.width, height: img.height }, a.bg, a.color);
  return cuts.slice(1).map((x, i) => crop(keyed, contentBox(a.bg, img.width, img.height, Math.round(cuts[i] * img.width), Math.round(x * img.width))));
}

// Split with nobody checking: [{ slot, img }], or null when the sheet doesn't clearly hold every view.
// Reaching the count by cutting through a body, or by calling a loose arm a view, is worse than not splitting.
export function splitViews(img) {
  const a = backgroundMask(img), { width: w, height: h } = img, cuts = findCuts(a.bg, w, h);
  if (cuts.length !== SHEET_VIEWS.length + 1) return null;
  const col = new Uint32Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!a.bg[y * w + x]) col[x]++;
  const at = cuts.map((x) => Math.round(x * w));
  if (at.slice(1, -1).some((x) => col[x] > h * 0.08)) return null;
  const mass = at.slice(1).map((x, i) => col.subarray(at[i], x).reduce((n, v) => n + v, 0));
  const usual = [...mass].sort((x, y) => x - y)[mass.length >> 1];
  if (!usual || mass.some((m) => m < usual * 0.3)) return null;
  return cutViews(img, a, cuts).map((v, i) => ({ slot: SHEET_VIEWS[i], img: v }));
}
