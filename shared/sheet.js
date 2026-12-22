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

const spread = (bg, w, h, stack, sp, ok) => {
  const push = (i) => { if (!bg[i] && ok(i)) { bg[i] = 1; stack[sp++] = i; } };
  while (sp) {
    const i = stack[--sp], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < w * (h - 1)) push(i + w);
  }
};

// Connected shapes: a label per pixel (0 = background) and each shape's box and pixel count.
function shapes(bg, w, h) {
  const label = new Uint16Array(w * h), stack = new Uint32Array(w * h), parts = [];
  for (let s = 0; s < w * h; s++) {
    if (bg[s] || label[s] || parts.length > 65000) continue;
    const p = { id: parts.length + 1, l: w, r: 0, t: h, b: 0, mass: 0 }; let sp = 0;
    const push = (i) => { if (!bg[i] && !label[i]) { label[i] = p.id; stack[sp++] = i; } };
    push(s);
    while (sp) {
      const i = stack[--sp], x = i % w, y = (i - x) / w;
      p.mass++; if (x < p.l) p.l = x; if (x > p.r) p.r = x; if (y < p.t) p.t = y; if (y > p.b) p.b = y;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (y > 0) push(i - w);
      if (y < h - 1) push(i + w);
    }
    parts.push(p);
  }
  return { label, parts };
}

// Panel frames and divider lines: long, and almost all empty inside their box.
const isRule = (p, w, h) => {
  const pw = p.r - p.l + 1, ph = p.b - p.t + 1;
  return (ph > h * 0.6 && pw < w * 0.012) || (pw > w * 0.6 && ph < h * 0.02) || (ph > h * 0.4 && pw > w * 0.1 && p.mass < pw * ph * 0.15);
};

// Background mask (1 = background). Transparent sheets use alpha; opaque sheets flood-fill from the
// edges over pixels close to the border colour, so white inside a figure is kept. Drawn frames count as background.
export function backgroundMask(img, tol = 28) {
  const { width: w, height: h } = img, n = w * h, bg = new Uint8Array(n), stack = new Uint32Array(n);
  const border = borderPixels(img);
  const clear = border.filter((i) => img.data[i * 4 + 3] < 16).length, transparent = clear > border.length * 0.6;
  let med, sp = 0;
  const back = (i) => img.data[i * 4 + 3] < 24 || (!transparent && dist(at(img, i), med) <= tol);
  if (transparent) for (let i = 0; i < n; i++) bg[i] = back(i) ? 1 : 0;
  else {
    const px = border.map((i) => at(img, i));
    med = [0, 1, 2].map((c) => px.map((p) => p[c]).sort((a, b) => a - b)[px.length >> 1]);
    const start = (i) => { if (!bg[i] && back(i)) { bg[i] = 1; stack[sp++] = i; } };
    for (let x = 0; x < w; x++) { start(x); start((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { start(y * w); start(y * w + w - 1); }
    spread(bg, w, h, stack, sp, back);
  }
  // A closed panel frame hides the background inside it: a solid rectangle is opened from within, then its frame dropped.
  for (let pass = 0; pass < 4; pass++) {
    const { label, parts } = shapes(bg, w, h), rules = new Set(parts.filter((p) => isRule(p, w, h)).map((p) => p.id));
    sp = 0;
    if (!transparent) for (const p of parts) {
      const pw = p.r - p.l + 1, ph = p.b - p.t + 1, in_ = Math.ceil(Math.min(pw, ph) * 0.05);
      if (ph < h * 0.35 || pw < w * 0.08 || p.mass < pw * ph * 0.97) continue;
      const seed = (x, y) => { const i = y * w + x; if (!bg[i] && back(i)) { bg[i] = 1; stack[sp++] = i; } };
      for (let x = p.l + in_; x <= p.r - in_; x++) { seed(x, p.t + in_); seed(x, p.b - in_); }
      for (let y = p.t + in_; y <= p.b - in_; y++) { seed(p.l + in_, y); seed(p.r - in_, y); }
    }
    if (!rules.size && !sp) break;
    for (let i = 0; i < n; i++) if (rules.has(label[i])) { bg[i] = 1; stack[sp++] = i; }
    if (!transparent) spread(bg, w, h, stack, sp, back);
  }
  return transparent ? { bg, transparent } : { bg, transparent, color: med };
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

// Figures by shape, so ones that share a column but don't touch still come apart. Returns the label of
// every pixel's figure (0 = none) and the figures in reading order; loose bits join the figure they sit on.
export function findFigures(bg, w, h) {
  const { label, parts } = shapes(bg, w, h);
  const top = parts.map((p) => p.mass).sort((a, b) => b - a).slice(0, SHEET_VIEWS.length);
  const usual = top[top.length >> 1] || 0, main = parts.filter((p) => p.mass >= usual * 0.3 && p.mass > w * h * 0.002);
  const near = w * 0.01, owner = new Uint16Array(parts.length + 1);
  const away = (a, b) => Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b);
  main.forEach((p) => { p.box = { ...p }; });
  // Rows first (a figure starting below another row's feet), then left to right.
  const rows = [];
  for (const p of [...main].sort((a, b) => a.t - b.t)) { const r = rows.at(-1); if (r && p.t < r.end) { r.list.push(p); r.end = Math.min(r.end, p.b); } else rows.push({ list: [p], end: p.b }); }
  const figures = rows.flatMap((r) => r.list.sort((a, b) => a.l + a.r - b.l - b.r));
  figures.forEach((p, i) => { owner[p.id] = i + 1; });
  for (const p of parts) {
    if (owner[p.id]) continue;
    let k = -1; figures.forEach((f, i) => { if (away(p, f) <= near && (k < 0 || away(p, f) < away(p, figures[k]))) k = i; });
    if (k < 0) continue;
    owner[p.id] = k + 1; const b = figures[k].box;
    b.l = Math.min(b.l, p.l); b.r = Math.max(b.r, p.r); b.t = Math.min(b.t, p.t); b.b = Math.max(b.b, p.b);
  }
  return { label: label.map((x) => owner[x]), figures: figures.map((f) => f.box) };
}

// Split with nobody checking: { views: [{ slot, img }], found }. All six views, or only the Front when the
// drawing holds a different number: cutting through a body to reach six is worse than leaving it.
export function splitViews(img) {
  const a = backgroundMask(img), { width: w, height: h } = img, n = SHEET_VIEWS.length;
  const { label, figures } = findFigures(a.bg, w, h);
  const cut = (i) => {
    const own = label.map((x) => (x === i + 1 ? 0 : 1)), f = figures[i];
    const keyed = keyOut({ data: new Uint8ClampedArray(img.data), width: w, height: h }, own, a.color);
    return { slot: SHEET_VIEWS[i], img: crop(keyed, contentBox(own, w, h, f.l, f.r + 1)) };
  };
  if (figures.length === n) return { views: figures.map((_, i) => cut(i)), found: n };
  // Fewer shapes than views: some may just touch, so try straight cuts where hardly anything is in the way.
  if (figures.length && figures.length < n) {
    const cuts = findCuts(a.bg, w, h), at = cuts.map((x) => Math.round(x * w)), col = new Uint32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!a.bg[y * w + x]) col[x]++;
    const mass = at.slice(1).map((x, i) => col.subarray(at[i], x).reduce((s, v) => s + v, 0)), usual = [...mass].sort((x, y) => x - y)[mass.length >> 1];
    if (cuts.length === n + 1 && at.slice(1, -1).every((x) => col[x] <= h * 0.08) && mass.every((m) => m >= usual * 0.3)) return { views: cutViews(img, a, cuts).map((v, i) => ({ slot: SHEET_VIEWS[i], img: v })), found: n };
    // A front view stands alone: no wider than it is tall, or it is several people joined up.
    const f = figures[0];
    if (figures.length > 1 && f.r - f.l < f.b - f.t) return { views: [cut(0)], found: figures.length };
  }
  return { views: [], found: figures.length };
}

export const splitProblem = (found) => (found === SHEET_VIEWS.length ? '' : `The image has ${found || 'no'} clear view${found === 1 ? '' : 's'} instead of ${SHEET_VIEWS.length}. Redo it or split it by hand.`);
