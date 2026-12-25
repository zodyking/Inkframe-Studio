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
// heads: a grid of heads instead, where tears and sweat fly further off and long streaks are dirt.
export function findFigures(bg, w, h, heads = 0) {
  const count = heads || SHEET_VIEWS.length, near = w * (heads ? 0.03 : 0.01);
  const { label, parts } = shapes(bg, w, h);
  const top = parts.map((p) => p.mass).sort((a, b) => b - a).slice(0, count);
  const usual = top[top.length >> 1] || 0, main = parts.filter((p) => p.mass >= usual * 0.3 && p.mass > w * h * 0.002);
  const owner = new Uint16Array(parts.length + 1);
  const away = (a, b) => Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b);
  main.forEach((p) => { p.box = { ...p, core: p }; });
  // Rows first (a figure starting below another row's feet), then left to right.
  const rows = [];
  for (const p of [...main].sort((a, b) => a.t - b.t)) { const r = rows.at(-1); if (r && p.t < r.end) { r.list.push(p); r.end = Math.min(r.end, p.b); } else rows.push({ list: [p], end: p.b }); }
  const figures = rows.flatMap((r) => r.list.sort((a, b) => a.l + a.r - b.l - b.r));
  rows.forEach((r, i) => r.list.forEach((p) => { p.box.row = i; }));
  figures.forEach((p, i) => { owner[p.id] = i + 1; });
  for (const p of parts) {
    if (owner[p.id]) continue;
    let k = -1; figures.forEach((f, i) => { if (away(p, f) <= near && !(heads && (p.r - p.l > (f.r - f.l) * 0.7 || Math.min(p.r - p.l, p.b - p.t) < 2)) && (k < 0 || away(p, f) < away(p, figures[k]))) k = i; });
    if (k < 0) continue;
    owner[p.id] = k + 1; const b = figures[k].box;
    b.l = Math.min(b.l, p.l); b.r = Math.max(b.r, p.r); b.t = Math.min(b.t, p.t); b.b = Math.max(b.b, p.b);
  }
  return { label: label.map((x) => owner[x]), figures: figures.map((f) => f.box) };
}

// Two rows of views as one long row, or null when nothing empty runs across the middle.
export function oneRow(img, a = backgroundMask(img)) {
  const { width: w, height: h } = img, row = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!a.bg[y * w + x]) row[y]++;
  let y = 0; for (let i = Math.ceil(h * 0.35); i < h * 0.65; i++) if (!y || row[i] < row[y] || (row[i] === row[y] && Math.abs(i - h / 2) < Math.abs(y - h / 2))) y = i;
  const mass = (from, to) => row.subarray(from, to).reduce((s, v) => s + v, 0), all = mass(0, h);
  if (!y || row[y] > w * 0.02 || Math.min(mass(0, y), mass(y, h)) < all * 0.2) return null;
  const out = blank(w * 2, Math.max(y, h - y), a.transparent ? null : a.color);
  paste(out, crop(img, { x: 0, y: 0, w, h: y }), 0, out.height - y); paste(out, crop(img, { x: 0, y, w, h: h - y }), w, out.height - (h - y));
  return out;
}

// Split with nobody checking: { views: [{ slot, img }], found }. All six views, or only the Front when the
// drawing holds a different number: cutting through a body to reach six is worse than leaving it.
export function splitViews(img, whole = true) {
  const a = backgroundMask(img), { width: w, height: h } = img, n = SHEET_VIEWS.length;
  const { label, figures } = findFigures(a.bg, w, h);
  const cut = (i) => {
    const own = label.map((x) => (x === i + 1 ? 0 : 1)), f = figures[i];
    const keyed = keyOut({ data: new Uint8ClampedArray(img.data), width: w, height: h }, own, a.color);
    return { slot: SHEET_VIEWS[i], img: crop(keyed, contentBox(own, w, h, f.l, f.r + 1)) };
  };
  if (figures.length === n) return { views: figures.map((_, i) => cut(i)), found: n };
  // Two rows whose views touch: straight cuts need them in one row.
  const row = whole && oneRow(img, a), r = row && splitViews(row, false);
  if (r?.found === n) return r;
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

// ---------- Laying pictures out again, evenly spaced ----------
function blank(width, height, color) {
  const data = new Uint8ClampedArray(width * height * 4);
  if (color) for (let i = 0; i < data.length; i += 4) { data[i] = color[0]; data[i + 1] = color[1]; data[i + 2] = color[2]; data[i + 3] = 255; }
  return { data, width, height };
}
function paste(to, img, x, y) { for (let r = 0; r < img.height; r++) to.data.set(img.data.subarray(r * img.width * 4, (r + 1) * img.width * 4), ((y + r) * to.width + x) * 4); }
const trim = (img) => { const bg = new Uint8Array(img.width * img.height); for (let i = 0; i < bg.length; i++) bg[i] = img.data[i * 4 + 3] < 24 ? 1 : 0; return crop(img, contentBox(bg, img.width, img.height, 0, img.width, 0)); };

// Both sides by the same factor, so nothing is ever stretched or squeezed.
function toHeight(img, height) {
  const k = height / img.height, width = Math.max(1, Math.round(img.width * k));
  if (height === img.height) return img;
  const out = blank(width, height), { data: s, width: w, height: h } = img, px = [0, 0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const fx = Math.min(w - 1, Math.max(0, (x + 0.5) / k - 0.5)), fy = Math.min(h - 1, Math.max(0, (y + 0.5) / k - 0.5)), x0 = fx | 0, y0 = fy | 0;
    px.fill(0);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const at = (Math.min(h - 1, y0 + j) * w + Math.min(w - 1, x0 + i)) * 4, q = (i ? fx - x0 : 1 - fx + x0) * (j ? fy - y0 : 1 - fy + y0) * s[at + 3];
      px[0] += s[at] * q; px[1] += s[at + 1] * q; px[2] += s[at + 2] * q; px[3] += q;
    }
    if (px[3] > 0) out.data.set([px[0] / px[3], px[1] / px[3], px[2] / px[3], px[3]], (y * width + x) * 4);
  }
  return out;
}

// The finished model sheet: every view in one row at one height, each as wide as it needs, the same space between them.
// Null when the drawing does not hold all the views.
export function layOut(img) {
  const { views, found } = splitViews(img);
  if (found !== SHEET_VIEWS.length || views.length !== found) return null;
  const cut = views.map((v) => trim(v.img)), tall = cut.slice(0, -1).map((v) => v.height).sort((a, b) => a - b)[(cut.length - 1) >> 1];
  const row = cut.map((v) => toHeight(v, tall)), gap = Math.round(tall * 0.12);
  const out = blank(row.reduce((s, v) => s + v.width + gap, gap), tall + gap * 2);
  let x = gap; for (const v of row) { paste(out, v, x, gap); x += v.width + gap; }
  return out;
}

// Expressions: every head in a cell of its own, the same space between all of them. Heads joined by a few hairs are
// parted there. Null when the drawing is not a set of heads, or they overlap too much to part cleanly.
const GRID = { cols: 6, rows: 4 };
export function spaceHeads(img) {
  const { width: w, height: h } = img, a = backgroundMask(img), mid = (list) => list.sort((x, y) => x - y)[list.length >> 1];
  let label, figures;
  for (let pass = 0; ; pass++) {
    ({ label, figures } = findFigures(a.bg, w, h, GRID.cols * GRID.rows));
    const size = figures.map((f, i) => ({ f: f.core, id: i + 1, w: f.core.r - f.core.l + 1, h: f.core.b - f.core.t + 1 })), one = size.filter((s) => s.w < s.h * 1.5 && s.h < s.w * 2);
    const uw = one.length > 2 ? mid(one.map((s) => s.w)) : w / GRID.cols, uh = one.length > 2 ? mid(one.map((s) => s.h)) : h / GRID.rows;
    const joined = size.filter((s) => s.w > uw * 1.55 || s.h > uh * 1.55);
    if (!joined.length) break;
    if (pass === 3) return null;
    for (const s of joined) {
      const { id } = s, across = s.w / uw >= s.h / uh, len = across ? s.w : s.h, side = across ? s.h : s.w, from = across ? s.f.l : s.f.t;
      const pixel = (i, j) => (across ? (s.f.t + j) * w + i : i * w + s.f.l + j), line = new Uint32Array(len);
      for (let i = 0; i < len; i++) for (let j = 0; j < side; j++) if (label[pixel(from + i, j)] === id) line[i]++;
      // The thinnest place near each of n - 1 even cuts.
      const parts = (n) => Array.from({ length: n - 1 }, (_, k) => {
        const c = (len * (k + 1)) / n, reach = (len / n) * 0.25; let at = Math.round(c);
        for (let i = Math.ceil(c - reach); i <= c + reach; i++) if (line[i] < line[at] || (line[i] === line[at] && Math.abs(i - c) < Math.abs(at - c))) at = i;
        return at;
      });
      const worst = (cuts) => Math.max(...cuts.map((i) => line[i]));
      // No head stands alone to measure by: a head is about as wide as it is tall, so try the counts that fit.
      const alone = one.length > 2 || !across, n = Math.max(2, Math.round(len / (across ? uw : uh))), tries = alone ? [n] : [];
      if (!alone) for (let i = Math.max(2, Math.round(len / (side * 1.3))); i <= Math.round(len / (side * 0.55)); i++) tries.push(i);
      const cuts = tries.map(parts).reduce((x, y) => (x && worst(x) < worst(y) ? x : y), null);
      if (!cuts || worst(cuts) > side * 0.15) return null;
      for (const i of cuts) for (let j = 0; j < side; j++) if (label[pixel(from + i, j)] === id) a.bg[pixel(from + i, j)] = 1;
    }
  }
  if (figures.length < 4) return null;
  const cw = Math.max(...figures.map((f) => f.r - f.l + 1)), ch = Math.max(...figures.map((f) => f.b - f.t + 1)), gap = Math.round(Math.max(cw, ch) * 0.14);
  const rows = figures.reduce((o, f) => { (o[f.row] ||= []).push(f); return o; }, []), cols = Math.max(...rows.map((r) => r.length));
  const own = label.map((x) => (x ? 0 : 1)), keyed = keyOut({ data: new Uint8ClampedArray(img.data), width: w, height: h }, own, a.color);
  const out = blank(cols * (cw + gap) + gap, rows.length * (ch + gap) + gap);
  rows.forEach((r, y) => r.forEach((f, x) => {
    const id = figures.indexOf(f) + 1, fw = f.r - f.l + 1, fh = f.b - f.t + 1, cut = crop(keyed, { x: f.l, y: f.t, w: fw, h: fh });
    // Boxes may overlap where hair curls past a neighbour: keep only this head's own pixels.
    for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) if (label[(f.t + j) * w + f.l + i] !== id) cut.data[(j * fw + i) * 4 + 3] = 0;
    paste(out, cut, gap + x * (cw + gap) + ((cw - fw) >> 1), gap + y * (ch + gap) + ch - fh);
  }));
  return out;
}

// How much of a trimmed figure is above its head, 0 to 0.4: horns, antennae, a raised blade or a stray lock are thin.
// Height is measured to the first part as thick as a head, so none of them make somebody shorter.
export function riseOf(img) {
  const { width: w, height: h, data } = img, thick = Math.max(2, h * 0.055), deep = Math.max(2, Math.round(h * 0.025));
  const solid = (y) => { let run = 0; for (let x = 0; x < w; x++) { run = data[(y * w + x) * 4 + 3] > 127 ? run + 1 : 0; if (run >= thick) return true; } return false; };
  for (let y = 0, n = 0; y < h * 0.4 + deep; y++) { n = solid(y) ? n + 1 : 0; if (n >= deep) { const rise = (y - n + 1) / h; return rise < 0.02 ? 0 : rise; } }
  return 0;
}
